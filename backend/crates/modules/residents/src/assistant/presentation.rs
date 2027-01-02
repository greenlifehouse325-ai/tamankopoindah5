use std::{convert::Infallible, sync::Arc, time::Duration};

use axum::{
    extract::{Extension, State},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};
use tki_http_common::{AppError, RateLimiter};
use tokio::sync::{mpsc, Semaphore};
use tokio_stream::{wrappers::ReceiverStream, StreamExt};
use utoipa::ToSchema;
use uuid::Uuid;

use super::{
    application,
    domain::{ChatEvent, Media, Model, Question, MAX_MEDIA_BYTES, PER_ACCOUNT},
    infrastructure::{OpenAi, Outcome},
};
use crate::{ResidentPrincipal, ResidentsState};

#[derive(Clone)]
struct Service {
    provider: Option<Arc<OpenAi>>,
    limiter: RateLimiter,
    capacity: Arc<Semaphore>,
}

pub(crate) fn router() -> Router<ResidentsState> {
    Router::new()
        .route("/ai/status", get(status))
        .route("/ai/chat", post(chat))
        .layer(Extension(Service {
            provider: OpenAi::configured().map(Arc::new),
            limiter: RateLimiter::new(6, Duration::from_secs(60)),
            capacity: Arc::new(Semaphore::new(8)),
        }))
}

#[derive(Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
enum ModelChoice {
    Kilat,
    Pandu,
}

#[derive(Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
enum FileKind {
    Photo,
    Pdf,
}

#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
struct Attachment {
    kind: FileKind,
    data: String,
}

#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
struct ChatRequest {
    #[serde(default)]
    message: String,
    model: ModelChoice,
    #[serde(default)]
    thinking: bool,
    #[serde(default)]
    web_search: bool,
    consent: bool,
    #[serde(default)]
    history: Vec<(String, String)>,
    #[serde(default)]
    files: Vec<Attachment>,
}

impl ChatRequest {
    fn into_question(mut self) -> Result<Question, AppError> {
        if !self.consent {
            return Err(AppError::BadRequest(
                "Baca pemberitahuan privasi asisten terlebih dahulu.".into(),
            ));
        }
        // Do not let a previous assistant response (e.g. a public phone number)
        // permanently block future turns or expose the number to the provider.
        if self.history.len() > 3 {
            return Err(AppError::BadRequest("Riwayat terlalu panjang.".to_owned()));
        }
        application::clean_history(&mut self.history);
        let question = Question {
            message: self.message.trim().to_owned(),
            thinking: self.thinking,
            web_search: application::public_search(
                &self.message,
                self.web_search,
                !self.files.is_empty(),
            ),
            history: self.history,
            model: match self.model {
                ModelChoice::Kilat => Model::Luna,
                ModelChoice::Pandu => Model::Mini,
            },
            files: self
                .files
                .into_iter()
                .map(|f| {
                    (
                        match f.kind {
                            FileKind::Photo => Media::Photo,
                            FileKind::Pdf => Media::Pdf,
                        },
                        f.data,
                    )
                })
                .collect(),
        };
        application::validate(&question)?;
        Ok(question)
    }
}

async fn status(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    Extension(service): Extension<Service>,
) -> Result<Json<Value>, AppError> {
    let enabled = service.provider.is_some();
    let remaining = if enabled {
        state
            .service
            .assistant_usage()?
            .remaining(principal.profile_id)
            .await
            .map_err(AppError::Internal)?
    } else {
        0
    };
    Ok(Json(json!({
        "enabled":enabled, "remaining":remaining, "monthly_limit":PER_ACCOUNT,
        "models":{"kilat":Model::Luna.name(),"pandu":Model::Mini.name()},
        "max_media_bytes":MAX_MEDIA_BYTES,
    })))
}

async fn chat(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    Extension(service): Extension<Service>,
    Json(payload): Json<ChatRequest>,
) -> Result<Response, AppError> {
    let provider = service.provider.ok_or_else(|| {
        AppError::ServiceUnavailable("Asisten AI belum diaktifkan oleh pengelola.".into())
    })?;
    if !service.limiter.check(&principal.profile_id.to_string()) {
        return Err(AppError::TooManyRequests(
            "Tunggu sebentar sebelum mengirim pesan berikutnya.".into(),
        ));
    }
    let permit = service.capacity.try_acquire_owned().map_err(|_| {
        AppError::ServiceUnavailable("Asisten sedang sibuk. Coba lagi sebentar.".into())
    })?;
    let q = payload.into_question()?;
    let context =
        application::context(&state.service, &principal, &q.message, q.web_search).await?;
    let id = Uuid::new_v4();
    let allowed = state
        .service
        .assistant_usage()?
        .reserve(principal.profile_id, id, q.model.name(), q.reserve_cost())
        .await
        .map_err(AppError::Internal)?;
    if !allowed {
        return Err(AppError::TooManyRequests(
            "Kuota asisten bulan ini sudah tercapai.".into(),
        ));
    }
    let (tx, rx) = mpsc::channel(32);
    tokio::spawn(async move {
        let _permit = permit;
        let result = tokio::select! {
            value = provider.stream(&q, &context, &tx) => value,
            () = tx.closed() => Outcome::Incomplete,
            () = tokio::time::sleep(Duration::from_secs(75)) => Outcome::Incomplete,
        };
        let (status, tokens, cost, event) = match result {
            Outcome::Completed(i, o) => (
                "completed",
                Some((i, o)),
                Some(
                    q.model.cost(i, o)
                        + if q.web_search {
                            super::domain::SEARCH_COST
                        } else {
                            0
                        },
                ),
                ChatEvent::Finished(i, o),
            ),
            Outcome::Rejected(message) => ("rejected", None, Some(0), ChatEvent::Failed(message)),
            Outcome::Incomplete => (
                "incomplete",
                None,
                None,
                ChatEvent::Failed("Jawaban terputus. Silakan coba lagi."),
            ),
        };
        // If settlement fails, the conservative reservation remains in force.
        if let Ok(usage) = state.service.assistant_usage() {
            if usage.settle(id, status, tokens, cost).await.is_err() {
                tracing::warn!("could not settle assistant usage");
            }
        }
        drop(tx.send(event).await);
    });
    let stream = ReceiverStream::new(rx).map(|event| -> Result<Event, Infallible> {
        let payload = match event {
            ChatEvent::Delta(text) => json!({"type":"delta","text":text}),
            ChatEvent::Searching => json!({"type":"searching"}),
            ChatEvent::Source(url, title) => json!({"type":"source","url":url,"title":title}),
            ChatEvent::Finished(_, tokens) => json!({"type":"done","output_tokens":tokens}),
            ChatEvent::Failed(message) => json!({"type":"error","message":message}),
        };
        Ok(Event::default().data(payload.to_string()))
    });
    Ok((
        [("x-accel-buffering", "no")],
        Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(10))),
    )
        .into_response())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cannot_choose_profile_or_unapproved_models() {
        let mut valid = json!({"message":"Halo","model":"kilat","consent":true});
        assert!(serde_json::from_value::<ChatRequest>(valid.clone())
            .unwrap()
            .into_question()
            .is_ok());
        valid["consent"] = json!(false);
        assert!(serde_json::from_value::<ChatRequest>(valid.clone())
            .unwrap()
            .into_question()
            .is_err());
        valid["profile_id"] = json!("foreign");
        assert!(serde_json::from_value::<ChatRequest>(valid).is_err());
        assert!(serde_json::from_value::<ChatRequest>(
            json!({"message":"Hi","model":"custom","consent":true})
        )
        .is_err());
    }
}
