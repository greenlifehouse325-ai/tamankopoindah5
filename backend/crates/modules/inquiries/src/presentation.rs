use std::net::SocketAddr;
use std::sync::Arc;

use axum::extract::{ConnectInfo, Path, Query, State};
use axum::http::header::CACHE_CONTROL;
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::routing::{get, patch, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::Value;
use tki_http_common::{client_ip_key_with_header, AppError, CursorPage, CursorQuery, RateLimiter};
use tki_iam::presentation::{request_id_from, require_permission};
use tki_iam::IamService;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::application::InquiriesService;
use crate::domain::{InquiryReceipt, InquiryRecord};

#[derive(Clone)]
pub struct InquiriesState {
    pub service: InquiriesService,
    pub iam: IamService,
    pub submit_limiter: RateLimiter,
    pub trust_proxy: bool,
    pub trust_proxy_header: Arc<str>,
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct InquiryListQuery {
    pub status: Option<String>,
    pub q: Option<String>,
    pub limit: Option<i64>,
    pub cursor: Option<String>,
}

/// Typed request schema published to OpenAPI (#95).
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CreateInquiryRequest {
    pub name: String,
    pub phone: String,
    pub email: Option<String>,
    pub interest: Option<String>,
    pub request: String,
    pub message: String,
    pub consent: bool,
    pub website: Option<String>,
}

/// Deserialize `Option<Option<Uuid>>` so JSON `{"assigned_to": null}` becomes `Some(None)` (#81).
fn deserialize_double_option<'de, D>(deserializer: D) -> Result<Option<Option<Uuid>>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    use serde::Deserialize;
    Ok(Some(Option::<Uuid>::deserialize(deserializer)?))
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpdateInquiryRequest {
    pub status: Option<String>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub assigned_to: Option<Option<Uuid>>,
    pub notes: Option<String>,
}

pub fn public_router(state: InquiriesState) -> Router {
    let limiter_state = state.clone();
    Router::new()
        .route("/inquiries", post(create_inquiry_handler))
        .with_state(state)
        .layer(axum::middleware::from_fn_with_state(
            limiter_state,
            inquiry_rate_limit_mw,
        ))
        .layer(axum::extract::DefaultBodyLimit::max(16 * 1024))
}

async fn inquiry_rate_limit_mw(
    State(state): State<InquiriesState>,
    req: axum::extract::Request,
    next: axum::middleware::Next,
) -> axum::response::Response {
    use axum::response::IntoResponse;
    let key = client_ip_key_with_header(
        req.headers(),
        req.extensions().get::<ConnectInfo<SocketAddr>>(),
        state.trust_proxy,
        &state.trust_proxy_header,
    );
    if !state.submit_limiter.check(&key) {
        return AppError::TooManyRequests(
            "Terlalu banyak permintaan. Coba lagi sebentar.".to_owned(),
        )
        .into_response();
    }
    next.run(req).await
}

pub fn admin_router(state: InquiriesState) -> Router {
    Router::new()
        .route("/inquiries", get(list_inquiries_handler))
        .route("/inquiries/{id}", patch(update_inquiry_handler))
        .with_state(state)
}

#[utoipa::path(
    post,
    path = "/api/inquiries",
    request_body = CreateInquiryRequest,
    responses(
        (status = 201, body = InquiryReceipt),
        (status = 400, description = "Validasi gagal"),
        (status = 429, description = "Rate limit 5 req / menit")
    ),
    tag = "inquiries"
)]
pub async fn create_inquiry_handler(
    State(state): State<InquiriesState>,
    Json(payload): Json<Value>,
) -> Result<(StatusCode, HeaderMap, Json<InquiryReceipt>), AppError> {
    let receipt = state.service.create(&payload).await?;
    let mut response_headers = HeaderMap::new();
    response_headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok((StatusCode::CREATED, response_headers, Json(receipt)))
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/inquiries",
    params(InquiryListQuery),
    responses((status = 200, body = CursorPage<InquiryRecord>)),
    security(("bearer_auth" = [])),
    tag = "admin-inquiries"
)]
pub async fn list_inquiries_handler(
    State(state): State<InquiriesState>,
    headers: HeaderMap,
    Query(query): Query<InquiryListQuery>,
) -> Result<Json<CursorPage<InquiryRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "inquiries:read").await?;
    let page_query = CursorQuery {
        limit: query.limit,
        cursor: query.cursor,
    };
    let page = state
        .service
        .list_admin_filtered(
            query.status.as_deref(),
            query.q.as_deref(),
            page_query.resolved_limit(25, 100),
            page_query.cursor.as_deref(),
        )
        .await?;
    Ok(Json(page))
}

#[utoipa::path(
    patch,
    path = "/api/v1/admin/inquiries/{id}",
    params(("id" = Uuid, Path, description = "Inquiry ID")),
    request_body = UpdateInquiryRequest,
    responses(
        (status = 200, body = InquiryRecord),
        (status = 404, description = "Tidak ditemukan")
    ),
    security(("bearer_auth" = [])),
    tag = "admin-inquiries"
)]
pub async fn update_inquiry_handler(
    State(state): State<InquiriesState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateInquiryRequest>,
) -> Result<Json<InquiryRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "inquiries:write").await?;
    let updated = state
        .service
        .update_workflow(
            id,
            payload.status.as_deref(),
            payload.assigned_to,
            payload.notes.as_deref(),
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(updated))
}
