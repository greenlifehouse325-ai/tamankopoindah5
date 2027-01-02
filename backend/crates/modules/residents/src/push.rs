//! FCM HTTP v1 adapter. Credentials and registration tokens never cross the admin API.
//! We issue notification + data messages so Android/iOS display them when suspended.
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use chrono::Utc;
use jsonwebtoken::{Algorithm, EncodingKey, Header};
use reqwest::{Client, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tki_http_common::AppError;
use tokio::sync::Mutex;
use utoipa::ToSchema;

const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const FCM_SCOPE: &str = "https://www.googleapis.com/auth/firebase.messaging";
static CLIENT: OnceLock<Option<Sender>> = OnceLock::new();

#[derive(Clone, Copy, Deserialize, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum NotificationKind {
    Billing,
    Community,
    Estate,
    #[serde(skip_deserializing)]
    Test,
}

impl NotificationKind {
    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Billing => "billing",
            Self::Community => "community",
            Self::Estate => "estate",
            Self::Test => "test",
        }
    }

    fn payload(self, token: &str) -> Value {
        // No arbitrary text, personal identifier, address, balance or URL on the lock screen.
        let (title, body) = match self {
            Self::Billing => (
                "Tagihan IPL",
                "Buka MyTKI untuk melihat rincian tagihan Anda.",
            ),
            Self::Community => (
                "Pengumuman kawasan",
                "Lihat pengumuman dari pengelola di MyTKI.",
            ),
            Self::Estate => ("Informasi hunian", "Lihat pilihan hunian di MyTKI."),
            Self::Test => (
                "Notifikasi MyTKI aktif",
                "Perangkat Anda sudah dapat menerima notifikasi.",
            ),
        };
        let mut payload = json!({
            "message": {
                "token": token,
                "notification": {"title": title, "body": body},
                "data": {"kind": self.label()},
                "android": {
                    "priority": "HIGH", "ttl": "3600s",
                    "notification": {
                        "channel_id": "mytki_resident", "icon": "ic_notification",
                        "sound": "default", "tag": self.label()
                    }
                },
                "apns": {
                    "headers": {"apns-push-type": "alert", "apns-priority": "10",
                        "apns-expiration": (Utc::now().timestamp() + 3600).to_string()},
                    "payload": {"aps": {"sound": "default"}}
                }
            }
        });
        if matches!(self, Self::Test | Self::Estate) {
            // Only a public, known-size image. Never send IDs or private links.
            let banner = "https://website-tki-production.up.railway.app/images/calista.960.webp";
            payload["message"]["notification"]["image"] = json!(banner);
            payload["message"]["android"]["notification"]["image"] = json!(banner);
        }
        payload
    }
}

#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AdminNotificationRequest {
    pub kind: NotificationKind,
}

#[derive(Default, Serialize, ToSchema)]
pub struct PushReport {
    pub accepted: usize,
    pub failed: usize,
    pub expired: usize,
}

#[derive(Deserialize)]
struct ServiceAccount {
    project_id: String,
    client_email: String,
    private_key: String,
}

#[derive(Deserialize)]
struct OAuthResponse {
    access_token: String,
    expires_in: u64,
}

pub(crate) struct Sender {
    client: Client,
    endpoint: String,
    client_email: String,
    signing_key: EncodingKey,
    bearer: Mutex<Option<(Instant, String)>>,
}

fn unavailable() -> AppError {
    AppError::ServiceUnavailable("Layanan pengiriman notifikasi belum tersedia.".to_owned())
}

pub(crate) fn sender() -> Result<&'static Sender, AppError> {
    CLIENT
        .get_or_init(Sender::from_env)
        .as_ref()
        .ok_or_else(unavailable)
}

impl Sender {
    fn from_env() -> Option<Self> {
        let json = std::env::var("FCM_SERVICE_ACCOUNT_JSON").ok().or_else(|| {
            let path = std::env::var_os("GOOGLE_APPLICATION_CREDENTIALS")?;
            std::fs::read_to_string(path).ok()
        })?;
        let account: ServiceAccount = serde_json::from_str(&json).ok()?;
        let project = account.project_id;
        if project.is_empty()
            || !project
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-')
        {
            return None;
        }
        let signing_key = EncodingKey::from_rsa_pem(account.private_key.as_bytes()).ok()?;
        let client = Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(4))
            .timeout(Duration::from_secs(8))
            .https_only(true)
            .build()
            .ok()?;
        Some(Self {
            client,
            endpoint: format!("https://fcm.googleapis.com/v1/projects/{project}/messages:send"),
            client_email: account.client_email,
            signing_key,
            bearer: Mutex::new(None),
        })
    }

    pub(crate) async fn access_token(&self) -> Result<String, AppError> {
        let mut cached = self.bearer.lock().await;
        if let Some((deadline, token)) = &*cached {
            if Instant::now() < *deadline {
                return Ok(token.clone());
            }
        }
        let now = Utc::now().timestamp();
        let assertion = jsonwebtoken::encode(
            &Header::new(Algorithm::RS256),
            &json!({"iss": self.client_email, "scope": FCM_SCOPE, "aud": TOKEN_URL, "iat": now, "exp": now + 1800}),
            &self.signing_key,
        ).map_err(|_| unavailable())?;
        let auth = self
            .client
            .post(TOKEN_URL)
            .form(&[
                ("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer"),
                ("assertion", assertion.as_str()),
            ])
            .send()
            .await
            .map_err(|_| unavailable())?
            .error_for_status()
            .map_err(|_| unavailable())?
            .json::<OAuthResponse>()
            .await
            .map_err(|_| unavailable())?;
        let ttl = Duration::from_secs(auth.expires_in.min(3600).saturating_sub(90));
        *cached = Some((Instant::now() + ttl, auth.access_token.clone()));
        Ok(auth.access_token)
    }

    pub(crate) async fn send(&self, access: &str, kind: NotificationKind, token: &str) -> Delivery {
        let delivery =
            send_request(&self.client, &self.endpoint, access, kind.payload(token)).await;
        if delivery == Delivery::Unauthorized {
            let mut cached = self.bearer.lock().await;
            if cached
                .as_ref()
                .is_some_and(|(_, current)| current == access)
            {
                *cached = None;
            }
        }
        delivery
    }
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Delivery {
    Accepted,
    Expired,
    Unauthorized,
    Failed,
}

async fn send_request(client: &Client, endpoint: &str, bearer: &str, body: Value) -> Delivery {
    let Ok(response) = client
        .post(endpoint)
        .bearer_auth(bearer)
        .json(&body)
        .send()
        .await
    else {
        return Delivery::Failed;
    };
    let status = response.status();
    if status == StatusCode::UNAUTHORIZED || status == StatusCode::FORBIDDEN {
        return Delivery::Unauthorized;
    }
    let Ok(envelope) = response.json::<Value>().await else {
        return Delivery::Failed;
    };
    if status.is_success() && envelope["name"].as_str().is_some_and(|id| !id.is_empty()) {
        return Delivery::Accepted;
    }
    if status == StatusCode::NOT_FOUND
        && envelope["error"]["details"]
            .as_array()
            .is_some_and(|rows| rows.iter().any(|row| row["errorCode"] == "UNREGISTERED"))
    {
        return Delivery::Expired;
    }
    Delivery::Failed
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{http::HeaderMap, routing::post, Json, Router};

    #[test]
    fn notification_requests_never_accept_raw_text_or_test_messages() {
        for value in [
            json!({"kind": "test"}),
            json!({"kind": "billing", "body": "private"}),
            json!({"kind": "custom"}),
        ] {
            assert!(serde_json::from_value::<AdminNotificationRequest>(value).is_err());
        }
        let message = NotificationKind::Billing.payload("example");
        assert_eq!(message["message"]["data"], json!({"kind":"billing"}));
        assert!(message["message"]["notification"].get("image").is_none());
        for kind in [NotificationKind::Estate, NotificationKind::Test] {
            let payload = kind.payload("example");
            assert_eq!(
                payload["message"]["android"]["notification"]["image"],
                "https://website-tki-production.up.railway.app/images/calista.960.webp"
            );
        }
        assert_eq!(
            message["message"]["android"]["notification"]["channel_id"],
            "mytki_resident"
        );
    }

    #[tokio::test]
    async fn fcm_http_contract_and_invalid_token_filter() -> Result<(), Box<dyn std::error::Error>>
    {
        let app = Router::new().route(
            "/messages:send",
            post(|headers: HeaderMap, Json(body): Json<Value>| async move {
                assert_eq!(headers["authorization"], "Bearer mock");
                let (status, response) = match body["message"]["token"].as_str() {
                    Some("ok") => (
                        StatusCode::OK,
                        json!({"name": "projects/example/messages/1"}),
                    ),
                    Some("gone") => (
                        StatusCode::NOT_FOUND,
                        json!({"error":{"details":[{"errorCode":"UNREGISTERED"}]}}),
                    ),
                    Some("auth") => (StatusCode::FORBIDDEN, json!({})),
                    _ => (
                        StatusCode::NOT_FOUND,
                        json!({"error": {"message":"unknown project"}}),
                    ),
                };
                (status, Json(response))
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
        let url = format!("http://{}/messages:send", listener.local_addr()?);
        let server = tokio::spawn(async move { axum::serve(listener, app).await });
        let client = Client::builder().no_proxy().build()?;
        for (token, expected) in [
            ("ok", Delivery::Accepted),
            ("gone", Delivery::Expired),
            ("auth", Delivery::Unauthorized),
            ("project", Delivery::Failed),
        ] {
            let result =
                send_request(&client, &url, "mock", NotificationKind::Test.payload(token)).await;
            assert_eq!(result, expected);
        }
        server.abort();
        Ok(())
    }
}
