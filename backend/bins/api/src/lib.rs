//! Composition root for the Taman Kopo Indah unified Rust backend.

pub mod openapi;

use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use axum::extract::{ConnectInfo, Query, Request, State};
use axum::http::header::{
    AUTHORIZATION, CACHE_CONTROL, CONTENT_TYPE, COOKIE, IF_NONE_MATCH, ORIGIN, RANGE,
};
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tki_audit::{AuditLogEntry, AuditService};
use tki_config::AppConfig;
use tki_content::{ContentService, ContentState, SyncStateRecord};
use tki_http_common::{
    client_ip_key_with_header, is_valid_request_id, AppError, CursorPage, CursorQuery, RateLimiter,
};
use tki_iam::domain::UserBrief;
use tki_iam::presentation::{authenticate_request, require_permission};
use tki_iam::{AuthState, IamService};
use tki_inquiries::{
    ClusterLookup, InquiriesService, InquiriesState, InquiryAnalytics, InquiryRecord,
    UserExistsLookup,
};
use tki_media::{MediaService, MediaState};
use tki_models3d::{AssetExistsLookup, Models3dService, Models3dState};
use tki_residents::{
    AdminCreateInvitationRequest, AdminCreateInvitationResponse, AdminCreateOccupancyRequest,
    AdminOccupancyView, AdminReviewClaimRequest, AdminReviewIdentityRequest, AdminSuspendRequest,
    AdminUpdateOccupancyRequest, IdentityChangeRecord, InvitationSummary, ResidentAuditEntry,
    ResidentsService, ResidentsState, UnitClaimRecord,
};
use tki_storage::ObjectStorage;
use tower::ServiceBuilder;
use tower_http::compression::CompressionLayer;
use tower_http::cors::CorsLayer;
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer};
use tower_http::set_header::SetResponseHeaderLayer;
use tower_http::timeout::TimeoutLayer;
use tower_http::trace::TraceLayer;
use utoipa::{OpenApi, ToSchema};
use utoipa_scalar::{Scalar, Servable};

use crate::openapi::ApiDoc;

#[async_trait]
pub trait ReadinessProbe: Send + Sync {
    async fn check_db(&self) -> Result<(), String>;
}

pub struct ContentClusterLookup(pub ContentService);

#[async_trait]
impl ClusterLookup for ContentClusterLookup {
    async fn has_cluster(&self, slug: &str) -> Result<bool, String> {
        Ok(self.0.has_cluster_slug(slug))
    }
}

pub struct IamUserLookup(pub IamService);

#[async_trait]
impl UserExistsLookup for IamUserLookup {
    async fn is_active_user(&self, id: uuid::Uuid) -> Result<bool, String> {
        self.0.user_exists_active(id).await
    }
}

pub struct MediaAssetLookup(pub MediaService);

#[async_trait]
impl AssetExistsLookup for MediaAssetLookup {
    async fn is_active_asset(&self, id: uuid::Uuid) -> Result<bool, String> {
        self.0.exists_active(id).await
    }
    async fn is_active_asset_with_kind(
        &self,
        id: uuid::Uuid,
        allowed_kinds: &[&str],
    ) -> Result<bool, String> {
        self.0.exists_active_with_kind(id, allowed_kinds).await
    }
}

#[derive(Clone)]
pub struct AppDeps {
    pub config: AppConfig,
    pub probe: Arc<dyn ReadinessProbe>,
    pub storage: Arc<dyn ObjectStorage>,
    pub audit: AuditService,
    pub iam: IamService,
    pub content: ContentService,
    pub inquiries: InquiriesService,
    pub media: MediaService,
    pub models3d: Models3dService,
    pub residents: Option<ResidentsService>,
}

#[derive(Clone)]
struct RailwayDeployConfig {
    token: String,
    service_id: String,
    env_id: String,
}

#[derive(Clone)]
struct ReadinessCache {
    checked_at: std::time::Instant,
    status: StatusCode,
    body: serde_json::Value,
}

#[derive(Clone)]
struct CoreState {
    probe: Arc<dyn ReadinessProbe>,
    storage: Arc<dyn ObjectStorage>,
    audit: AuditService,
    iam: IamService,
    content: ContentService,
    inquiries: InquiriesService,
    media: MediaService,
    models3d: Models3dService,
    deploy_webhook_url: Option<String>,
    local_build_command: Option<String>,
    railway_deploy: Option<RailwayDeployConfig>,
    publish_lock: Arc<tokio::sync::Mutex<Option<std::time::Instant>>>,
    readiness_cache: Arc<tokio::sync::Mutex<Option<ReadinessCache>>>,
}

#[derive(Clone)]
struct RateLimitState {
    limiter: RateLimiter,
    trust_proxy: bool,
    trust_proxy_header: Arc<str>,
}

#[derive(Debug, Deserialize, utoipa::IntoParams)]
struct AuditListQuery {
    q: Option<String>,
    limit: Option<i64>,
    cursor: Option<String>,
}

#[derive(Clone)]
struct CsrfState {
    allowed_origins: Arc<Vec<String>>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct InfoResponse {
    pub service: &'static str,
    pub version: &'static str,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct HealthResponse {
    pub status: &'static str,
    pub service: &'static str,
    pub check: &'static str,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DashboardStatsResponse {
    pub clusters_count: usize,
    pub units_count: usize,
    pub sold_units_count: usize,
    pub facilities_count: usize,
    pub articles_count: usize,
    pub brochures_count: usize,
    pub videos_count: usize,
    pub models3d_count: usize,
    pub assets_count: usize,
    pub inquiries_new_count: usize,
    pub inquiries_total_count: usize,
    pub inquiry_analytics: InquiryAnalytics,
    pub sync_state: SyncStateRecord,
    pub storage_backend: String,
    pub recent_inquiries: Vec<InquiryRecord>,
    pub recent_audit_logs: Vec<AuditLogEntry>,
}

/// Assemble the complete Axum router with OWASP API security headers, strict CORS,
/// CSRF origin guard for cookie sessions, per-route body limits, and OpenAPI Scalar docs.
pub fn build_app(deps: AppDeps) -> Router {
    let is_prod = deps.config.env.is_production();
    let railway_deploy = match (
        deps.config.railway_deploy_token.clone(),
        deps.config.railway_website_service_id.clone(),
        deps.config.railway_website_env_id.clone(),
    ) {
        (Some(token), Some(service_id), Some(env_id)) => Some(RailwayDeployConfig {
            token,
            service_id,
            env_id,
        }),
        _ => None,
    };

    let core_state = CoreState {
        probe: Arc::clone(&deps.probe),
        storage: Arc::clone(&deps.storage),
        audit: deps.audit.clone(),
        iam: deps.iam.clone(),
        content: deps.content.clone(),
        inquiries: deps.inquiries.clone(),
        media: deps.media.clone(),
        models3d: deps.models3d.clone(),
        deploy_webhook_url: deps.config.deploy_webhook_url.clone(),
        local_build_command: deps.config.local_build_command.clone(),
        railway_deploy,
        publish_lock: Arc::new(tokio::sync::Mutex::new(None)),
        readiness_cache: Arc::new(tokio::sync::Mutex::new(None)),
    };

    spawn_refresh_token_reaper(deps.iam.clone());

    if deps.config.auto_publish_debounce_secs > 0
        && (core_state.deploy_webhook_url.is_some() || core_state.railway_deploy.is_some())
    {
        spawn_auto_publish_watcher(core_state.clone(), deps.config.auto_publish_debounce_secs);
    }

    let content_state = ContentState {
        service: deps.content.clone(),
        iam: deps.iam.clone(),
    };
    let inquiries_state = InquiriesState {
        service: deps.inquiries.clone(),
        iam: deps.iam.clone(),
        submit_limiter: RateLimiter::new(5, Duration::from_secs(60)),
        trust_proxy: deps.config.trust_proxy,
        trust_proxy_header: Arc::from(deps.config.trust_proxy_header.as_str()),
    };
    let auth_state = AuthState {
        iam: deps.iam.clone(),
        login_limiter: RateLimiter::new(10, Duration::from_secs(60)),
        session_limiter: RateLimiter::new(30, Duration::from_secs(60)),
        trust_proxy: deps.config.trust_proxy,
        trust_proxy_header: Arc::from(deps.config.trust_proxy_header.as_str()),
        secure_cookies: is_prod,
    };
    let max_upload_bytes =
        usize::try_from(deps.config.storage.max_upload_bytes).unwrap_or(250 * 1024 * 1024);
    let media_state = MediaState {
        service: deps.media.clone(),
        iam: deps.iam.clone(),
        max_upload_bytes,
    };
    let models3d_state = Models3dState {
        service: deps.models3d.clone(),
        iam: deps.iam.clone(),
    };

    let admin_extra = Router::new()
        .route("/audit-logs", get(list_audit_logs_handler))
        .route("/dashboard/stats", get(dashboard_stats_handler))
        .route("/users", get(list_users_brief_handler))
        .route("/sync/publish", post(trigger_sync_publish_handler))
        .route("/sync/snapshots/latest", get(get_latest_snapshot_handler))
        .route("/sync/rollback", post(trigger_sync_rollback_handler))
        .route("/trash", get(list_trash_handler))
        .route("/trash/{id}/restore", post(restore_trash_handler))
        .route("/trash/{id}", axum::routing::delete(purge_trash_handler))
        .with_state(core_state.clone());

    // Seed an initial baseline snapshot in the background if none exists yet so ROLL-BACK works immediately.
    {
        let seed_content = deps.content.clone();
        tokio::spawn(async move {
            if let Ok(None) = seed_content.get_latest_publish_snapshot().await {
                match seed_content.create_publish_snapshot(None, "baseline").await {
                    Ok(snap) => {
                        tracing::info!(snapshot_id = %snap.id, "baseline publish snapshot dibuat")
                    }
                    Err(err) => {
                        tracing::warn!(error = %err, "gagal membuat baseline publish snapshot")
                    }
                }
            }
        });
    }

    let mut admin_v1 = Router::new()
        .merge(tki_content::admin_router(content_state.clone()))
        .merge(tki_inquiries::admin_router(inquiries_state.clone()))
        .merge(tki_media::admin_router(media_state.clone()))
        .merge(tki_models3d::admin_router(models3d_state.clone()))
        .merge(admin_extra);

    let mut v1_json = Router::new()
        .nest("/auth", tki_iam::presentation::router(auth_state))
        .merge(tki_models3d::public_router(models3d_state));

    if let Some(residents_svc) = deps.residents.clone() {
        let residents_state = ResidentsState::new(
            residents_svc.clone(),
            deps.config.trust_proxy,
            Arc::from(deps.config.trust_proxy_header.as_str()),
        );
        v1_json = v1_json.nest("/resident", tki_residents::router(residents_state));
        let res_admin_state = ResidentAdminState {
            iam: deps.iam.clone(),
            residents: residents_svc,
        };
        admin_v1 = admin_v1.nest("/residents", resident_admin_router(res_admin_state));
    } else {
        let offline = || async {
            AppError::ServiceUnavailable("Layanan penghuni belum diaktifkan.".to_owned())
        };
        v1_json = v1_json.nest("/resident", Router::new().fallback(offline));
        admin_v1 = admin_v1.nest("/residents", Router::new().fallback(offline));
    }

    let admin_v1 = admin_v1.layer(SetResponseHeaderLayer::overriding(
        CACHE_CONTROL,
        HeaderValue::from_static("no-store"),
    ));

    let v1_json = v1_json.nest("/admin", admin_v1);

    let proxy_header: Arc<str> = Arc::from(deps.config.trust_proxy_header.as_str());
    let global_limiter = RateLimitState {
        limiter: RateLimiter::new(120, Duration::from_secs(60)),
        trust_proxy: deps.config.trust_proxy,
        trust_proxy_header: Arc::clone(&proxy_header),
    };
    let asset_limiter = RateLimitState {
        limiter: RateLimiter::new(600, Duration::from_secs(60)),
        trust_proxy: deps.config.trust_proxy,
        trust_proxy_header: proxy_header,
    };
    let csrf_state = CsrfState {
        allowed_origins: Arc::new(deps.config.frontend_origins.clone()),
    };

    // Strict JSON payload limit (default 2 MiB), 30s timeout, and gzip/br compression (#58, #94).
    let api_json_router = Router::new()
        .route("/", get(get_info_handler))
        .route("/health", get(get_health_handler))
        .route("/ready", get(get_ready_handler))
        .with_state(core_state)
        .merge(tki_content::public_router(content_state))
        .merge(tki_inquiries::public_router(inquiries_state))
        .nest("/v1", v1_json)
        .fallback(json_not_found_handler)
        .method_not_allowed_fallback(json_not_found_handler)
        .layer(
            ServiceBuilder::new()
                .layer(CompressionLayer::new())
                .layer(middleware::from_fn_with_state(
                    csrf_state,
                    cookie_csrf_origin_mw,
                ))
                .layer(middleware::from_fn_with_state(
                    global_limiter.clone(),
                    global_rate_limit_mw,
                ))
                .layer(SetResponseHeaderLayer::if_not_present(
                    http::header::CONTENT_SECURITY_POLICY,
                    HeaderValue::from_static("default-src 'none'; frame-ancestors 'none'"),
                ))
                .layer(middleware::from_fn(normalize_timeout_mw))
                .layer(TimeoutLayer::with_status_code(
                    StatusCode::REQUEST_TIMEOUT,
                    Duration::from_secs(30),
                ))
                .layer(middleware::from_fn(normalize_json_error_mw))
                .layer(RequestBodyLimitLayer::new(deps.config.max_json_body_bytes)),
        );

    // Local disk storage router keeps generous asset rate limit, 10-minute upload timeout, and CSP sandbox (#32, #58, #80).
    let local_storage_api = tki_media::local_storage_router(media_state).layer(
        ServiceBuilder::new()
            .layer(middleware::from_fn_with_state(
                asset_limiter,
                global_rate_limit_mw,
            ))
            .layer(SetResponseHeaderLayer::if_not_present(
                http::header::CONTENT_SECURITY_POLICY,
                HeaderValue::from_static("default-src 'none'; frame-ancestors 'none'; sandbox"),
            ))
            .layer(middleware::from_fn(normalize_timeout_mw))
            .layer(TimeoutLayer::with_status_code(
                StatusCode::REQUEST_TIMEOUT,
                Duration::from_secs(600),
            )),
    );

    let cors = build_cors(&deps.config.frontend_origins);
    let x_request_id = HeaderName::from_static("x-request-id");

    let mut router = Router::new()
        .nest("/api/v1/storage/local", local_storage_api)
        .nest("/api", api_json_router);

    // Expose interactive API docs and OpenAPI schema only when explicitly enabled
    // (on by default in development, disabled by default in production).
    if deps.config.enable_api_docs {
        let docs_router = Router::new()
            .merge(Scalar::with_url("/api/docs", ApiDoc::openapi()))
            .route("/api-docs/openapi.json", get(openapi_json_handler))
            .layer(middleware::from_fn_with_state(
                global_limiter,
                global_rate_limit_mw,
            ));
        router = router.merge(docs_router);
    }

    router = router.fallback(json_not_found_handler).layer(
        ServiceBuilder::new()
            .layer(middleware::from_fn(sanitize_request_id_mw))
            .layer(SetRequestIdLayer::new(
                x_request_id.clone(),
                MakeRequestUuid,
            ))
            .layer(PropagateRequestIdLayer::new(x_request_id))
            .layer(TraceLayer::new_for_http().make_span_with(|req: &Request| {
                tracing::info_span!(
                    "http_request",
                    method = %req.method(),
                    path = %req.uri().path()
                )
            }))
            .layer(cors)
            .layer(SetResponseHeaderLayer::overriding(
                http::header::X_CONTENT_TYPE_OPTIONS,
                HeaderValue::from_static("nosniff"),
            ))
            .layer(SetResponseHeaderLayer::overriding(
                http::header::X_FRAME_OPTIONS,
                HeaderValue::from_static("DENY"),
            ))
            .layer(SetResponseHeaderLayer::overriding(
                HeaderName::from_static("x-xss-protection"),
                HeaderValue::from_static("0"),
            ))
            .layer(SetResponseHeaderLayer::overriding(
                HeaderName::from_static("permissions-policy"),
                HeaderValue::from_static("camera=(), microphone=(), geolocation=()"),
            ))
            .layer(SetResponseHeaderLayer::overriding(
                http::header::REFERRER_POLICY,
                HeaderValue::from_static("strict-origin-when-cross-origin"),
            )),
    );

    if is_prod {
        // Omit `includeSubDomains; preload` until every internal subdomain is guaranteed HTTPS-only.
        router = router.layer(SetResponseHeaderLayer::overriding(
            http::header::STRICT_TRANSPORT_SECURITY,
            HeaderValue::from_static("max-age=31536000"),
        ));
    }

    router
}

fn build_cors(origins: &[String]) -> CorsLayer {
    let allowed: Vec<HeaderValue> = origins
        .iter()
        .filter_map(|origin| origin.parse::<HeaderValue>().ok())
        .collect();
    CorsLayer::new()
        .allow_origin(allowed)
        .allow_credentials(true)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([
            AUTHORIZATION,
            CONTENT_TYPE,
            RANGE,
            IF_NONE_MATCH,
            HeaderName::from_static("x-api-key"),
            HeaderName::from_static("x-device-id"),
            HeaderName::from_static("x-request-id"),
        ])
        .expose_headers([
            http::header::ACCEPT_RANGES,
            http::header::CONTENT_RANGE,
            http::header::ETAG,
            http::header::RETRY_AFTER,
            HeaderName::from_static("x-request-id"),
        ])
}

async fn cookie_csrf_origin_mw(
    State(state): State<CsrfState>,
    req: Request,
    next: Next,
) -> Response {
    let is_mutating = matches!(
        *req.method(),
        Method::POST | Method::PUT | Method::PATCH | Method::DELETE
    );
    let path = req.uri().path();
    // Resident mobile endpoints are strictly Bearer-only (zero browser cookies),
    // so never block them via cookie CSRF checks if an admin cookie shares the host.
    if path.starts_with("/v1/resident/") || path.starts_with("/api/v1/resident/") {
        return next.run(req).await;
    }
    let is_cookie_session_endpoint = matches!(
        path,
        "/v1/auth/refresh" | "/v1/auth/logout" | "/api/v1/auth/refresh" | "/api/v1/auth/logout"
    );
    let has_explicit_auth = !is_cookie_session_endpoint
        && (req.headers().contains_key(AUTHORIZATION) || req.headers().contains_key("x-api-key"));
    let has_auth_cookie = req
        .headers()
        .get_all(COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .any(|raw| raw.contains("tki_access=") || raw.contains("tki_refresh="));

    // Defense-in-depth CSRF check for browser cookie sessions on state-changing requests.
    if is_mutating && !has_explicit_auth && has_auth_cookie {
        let origin_ok = req
            .headers()
            .get(ORIGIN)
            .and_then(|v| v.to_str().ok())
            .map(str::trim)
            .is_some_and(|origin| {
                state
                    .allowed_origins
                    .iter()
                    .any(|allowed| allowed.eq_ignore_ascii_case(origin))
            });
        if !origin_ok {
            return AppError::Forbidden(
                "Origin permintaan tidak diizinkan (CSRF check).".to_owned(),
            )
            .into_response();
        }
    }

    next.run(req).await
}

async fn sanitize_request_id_mw(mut req: Request, next: Next) -> Response {
    let header_name = HeaderName::from_static("x-request-id");
    let invalid = req.headers().get(&header_name).is_some_and(|val| {
        val.to_str()
            .ok()
            .is_none_or(|raw| !is_valid_request_id(raw.trim()))
    });
    if invalid {
        req.headers_mut().remove(&header_name);
    }
    next.run(req).await
}

async fn global_rate_limit_mw(
    State(state): State<RateLimitState>,
    req: Request,
    next: Next,
) -> Response {
    let key = client_ip_key_with_header(
        req.headers(),
        req.extensions().get::<ConnectInfo<SocketAddr>>(),
        state.trust_proxy,
        &state.trust_proxy_header,
    );
    if let Err(wait) = state.limiter.check_retry_after(&key) {
        let secs = wait.as_secs().max(1);
        let mut res = AppError::TooManyRequests(format!(
            "Terlalu banyak permintaan. Coba lagi dalam {secs} detik."
        ))
        .into_response();
        if let Ok(hv) = HeaderValue::from_str(&secs.to_string()) {
            res.headers_mut().insert(http::header::RETRY_AFTER, hv);
        }
        return res;
    }
    next.run(req).await
}

async fn normalize_timeout_mw(req: Request, next: Next) -> Response {
    let res = next.run(req).await;
    if res.status() != StatusCode::REQUEST_TIMEOUT {
        return res;
    }
    let is_json = res
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|ct| ct.to_ascii_lowercase().starts_with("application/json"));
    if is_json {
        return res;
    }
    Response::builder()
        .status(StatusCode::REQUEST_TIMEOUT)
        .header(
            CONTENT_TYPE,
            HeaderValue::from_static("application/json; charset=utf-8"),
        )
        .body(axum::body::Body::from(
            serde_json::json!({
                "statusCode": 408,
                "error": "Request Timeout",
                "message": "Waktu permintaan habis. Silakan coba lagi."
            })
            .to_string(),
        ))
        .unwrap_or(res)
}

async fn normalize_json_error_mw(req: Request, next: Next) -> Response {
    let res = next.run(req).await;
    let is_json = res
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|ct| ct.to_ascii_lowercase().starts_with("application/json"));
    if is_json {
        return res;
    }

    match res.status() {
        StatusCode::BAD_REQUEST => {
            AppError::BadRequest("Format JSON tidak valid.".to_owned()).into_response()
        }
        StatusCode::PAYLOAD_TOO_LARGE => {
            AppError::PayloadTooLarge("Ukuran permintaan melebihi batas maksimum.".to_owned())
                .into_response()
        }
        StatusCode::UNSUPPORTED_MEDIA_TYPE => Response::builder()
            .status(StatusCode::UNSUPPORTED_MEDIA_TYPE)
            .header(
                CONTENT_TYPE,
                HeaderValue::from_static("application/json; charset=utf-8"),
            )
            .body(axum::body::Body::from(
                serde_json::json!({
                    "statusCode": 415,
                    "error": "Unsupported Media Type",
                    "message": "Content-Type harus application/json."
                })
                .to_string(),
            ))
            .unwrap_or(res),
        StatusCode::UNPROCESSABLE_ENTITY => Response::builder()
            .status(StatusCode::UNPROCESSABLE_ENTITY)
            .header(
                CONTENT_TYPE,
                HeaderValue::from_static("application/json; charset=utf-8"),
            )
            .body(axum::body::Body::from(
                serde_json::json!({
                    "statusCode": 422,
                    "error": "Unprocessable Entity",
                    "message": "Data permintaan tidak sesuai format yang diharapkan."
                })
                .to_string(),
            ))
            .unwrap_or(res),
        _ => res,
    }
}

#[utoipa::path(get, path = "/api", responses((status = 200, body = InfoResponse)), tag = "system")]
async fn get_info_handler() -> Json<InfoResponse> {
    Json(InfoResponse {
        service: "taman-kopo-indah-api",
        version: "0.1.0",
    })
}

#[utoipa::path(get, path = "/api/health", responses((status = 200, body = HealthResponse)), tag = "system")]
async fn get_health_handler() -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok",
        service: "taman-kopo-indah-api",
        check: "liveness",
    })
}

#[utoipa::path(get, path = "/api/ready", responses((status = 200), (status = 503)), tag = "system")]
async fn get_ready_handler(State(state): State<CoreState>) -> impl IntoResponse {
    if let Ok(guard) = state.readiness_cache.try_lock() {
        if let Some(cached) = guard.as_ref() {
            if cached.checked_at.elapsed() < Duration::from_secs(2) {
                return (cached.status, Json(cached.body.clone()));
            }
        }
    }
    let db_ok = state.probe.check_db().await;
    let storage_ok = state.storage.health_check().await;
    let cache_ok = state.content.is_cache_ready();
    let ready = db_ok.is_ok() && storage_ok.is_ok() && cache_ok;
    let status = if ready {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    let body = json!({
        "status": if ready { "ready" } else { "degraded" },
        "database": if db_ok.is_ok() { "ok" } else { "error" },
        "storage": if storage_ok.is_ok() { "ok" } else { "error" },
        "cache": if cache_ok { "ok" } else { "warming" },
        "storageBackend": state.storage.backend_name(),
    });
    if let Ok(mut guard) = state.readiness_cache.try_lock() {
        *guard = Some(ReadinessCache {
            checked_at: std::time::Instant::now(),
            status,
            body: body.clone(),
        });
    }
    (status, Json(body))
}

fn spawn_refresh_token_reaper(iam: IamService) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(6 * 3600));
        ticker.tick().await;
        loop {
            ticker.tick().await;
            match iam.purge_expired_refresh_tokens().await {
                Ok(deleted) if deleted > 0 => {
                    tracing::info!(deleted, "membersihkan refresh token kadaluwarsa");
                }
                Ok(_) => {}
                Err(err) => {
                    tracing::warn!(error = %err, "gagal membersihkan refresh token kadaluwarsa");
                }
            }
        }
    });
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/dashboard/stats",
    responses((status = 200, body = DashboardStatsResponse)),
    security(("bearer_auth" = [])),
    tag = "admin-dashboard"
)]
async fn dashboard_stats_handler(
    State(state): State<CoreState>,
    headers: HeaderMap,
) -> Result<Json<DashboardStatsResponse>, AppError> {
    // Allow any authenticated dashboard operator; return fields scoped to permissions (#84).
    let principal = authenticate_request(&state.iam, &headers).await?;
    let can_content = principal.has_permission("content:read");
    let can_models = principal.has_permission("models3d:read");
    let can_media = principal.has_permission("media:read");
    let can_inquiries = principal.has_permission("inquiries:read");
    let can_audit = principal.has_permission("audit:read");

    let counts = if can_content {
        state.content.count_all().await?
    } else {
        tki_content::ContentCounts::default()
    };
    let sync_state = if can_content {
        state.content.get_sync_state().await?
    } else {
        SyncStateRecord {
            dirty: false,
            pending_changes: 0,
            last_change_at: None,
            last_publish_at: None,
            last_publish_status: "idle".to_owned(),
            last_publish_error: None,
        }
    };
    let models3d_count = if can_models {
        state.models3d.count_all().await?
    } else {
        0
    };
    let assets_count = if can_media {
        state.media.count_active().await?
    } else {
        0
    };
    let (recent_inquiries, inquiry_analytics) = if can_inquiries {
        let analytics = state.inquiries.analytics().await?;
        let recent = state.inquiries.list_admin(None, 6, None).await?.items;
        (recent, analytics)
    } else {
        (Vec::new(), InquiryAnalytics::default())
    };
    let recent_audit_logs = if can_audit {
        state.audit.list_recent(8, None).await?.items
    } else {
        Vec::new()
    };

    Ok(Json(DashboardStatsResponse {
        clusters_count: counts.clusters_count,
        units_count: counts.units_count,
        sold_units_count: counts.sold_units_count,
        facilities_count: counts.facilities_count,
        articles_count: counts.articles_count,
        brochures_count: counts.brochures_count,
        videos_count: counts.videos_count,
        models3d_count,
        assets_count,
        inquiries_new_count: inquiry_analytics.new_count,
        inquiries_total_count: inquiry_analytics.total,
        inquiry_analytics,
        sync_state,
        storage_backend: state.storage.backend_name().to_owned(),
        recent_inquiries,
        recent_audit_logs,
    }))
}

async fn list_users_brief_handler(
    State(state): State<CoreState>,
    headers: HeaderMap,
) -> Result<Json<Vec<UserBrief>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "inquiries:read").await?;
    Ok(Json(state.iam.list_active_users().await?))
}

async fn execute_sync_publish(state: &CoreState) -> Result<SyncStateRecord, AppError> {
    state.content.refresh_cache().await?;

    if let Some(webhook) = state.deploy_webhook_url.clone() {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let res = client
            .post(&webhook)
            .header(CONTENT_TYPE, "application/json")
            .body(r#"{"source":"tki-dashboard"}"#)
            .send()
            .await;
        return match res {
            Ok(resp) if resp.status().is_success() => {
                state.content.mark_sync_published("ok", None).await
            }
            Ok(resp) => {
                state
                    .content
                    .mark_sync_published("error", Some(&format!("HTTP {}", resp.status())))
                    .await
            }
            Err(err) => {
                state
                    .content
                    .mark_sync_published("error", Some(&err.to_string()))
                    .await
            }
        };
    }

    if let Some(rw) = state.railway_deploy.clone() {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let payload = json!({
            "query": "mutation($environmentId: String!, $serviceId: String!) { serviceInstanceRedeploy(environmentId: $environmentId, serviceId: $serviceId) }",
            "variables": {
                "environmentId": rw.env_id,
                "serviceId": rw.service_id,
            }
        })
        .to_string();
        let res = client
            .post("https://backboard.railway.com/graphql/v2")
            .header(AUTHORIZATION, format!("Bearer {}", rw.token))
            .header(CONTENT_TYPE, "application/json")
            .body(payload)
            .send()
            .await;
        return match res {
            Ok(resp) if resp.status().is_success() => {
                let body = resp.text().await.unwrap_or_default();
                if body.contains("\"errors\"") {
                    tracing::warn!(body = %body, "railway redeploy graphql mengembalikan error");
                    state
                        .content
                        .mark_sync_published("error", Some("Railway GraphQL menolak permintaan."))
                        .await
                } else {
                    tracing::info!("railway redeploy website-tki dipicu");
                    state.content.mark_sync_published("ok", None).await
                }
            }
            Ok(resp) => {
                state
                    .content
                    .mark_sync_published("error", Some(&format!("Railway HTTP {}", resp.status())))
                    .await
            }
            Err(err) => {
                state
                    .content
                    .mark_sync_published("error", Some(&err.to_string()))
                    .await
            }
        };
    }

    if let Some(cmd_line) = state.local_build_command.clone() {
        tracing::info!(cmd = %cmd_line, "menjalankan perintah rebuild lokal");
        #[cfg(target_os = "windows")]
        let mut cmd = {
            let mut c = tokio::process::Command::new("powershell");
            c.args(["-NoProfile", "-Command", &cmd_line]);
            c
        };
        #[cfg(not(target_os = "windows"))]
        let mut cmd = {
            let mut c = tokio::process::Command::new("sh");
            c.args(["-c", &cmd_line]);
            c
        };
        cmd.kill_on_drop(true);
        let timed = tokio::time::timeout(Duration::from_secs(180), cmd.output()).await;
        return match timed {
            Ok(Ok(out)) if out.status.success() => {
                state.content.mark_sync_published("ok", None).await
            }
            Ok(Ok(out)) => {
                state
                    .content
                    .mark_sync_published("error", Some(&format!("Exit {}", out.status)))
                    .await
            }
            Ok(Err(err)) => {
                state
                    .content
                    .mark_sync_published("error", Some(&err.to_string()))
                    .await
            }
            Err(_) => {
                state
                    .content
                    .mark_sync_published("error", Some("Batas waktu rebuild 180 detik terlampaui."))
                    .await
            }
        };
    }

    // 100% local mode without configured rebuild hook: cache refreshed and snapshot ready.
    state.content.mark_sync_published("ok", None).await
}

fn spawn_auto_publish_watcher(state: CoreState, debounce_secs: u64) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(10));
        let debounce = chrono::Duration::seconds(i64::try_from(debounce_secs.max(5)).unwrap_or(45));
        let min_cooldown = chrono::Duration::seconds(60);
        loop {
            ticker.tick().await;
            let Ok(sync) = state.content.get_sync_state().await else {
                continue;
            };
            if !sync.dirty {
                continue;
            }
            let Some(last_change) = sync.last_change_at else {
                continue;
            };
            let now = chrono::Utc::now();
            if now - last_change < debounce {
                continue;
            }
            if let Some(last_pub) = sync.last_publish_at {
                if now - last_pub < min_cooldown {
                    continue;
                }
            }
            tracing::info!(
                pending_changes = sync.pending_changes,
                "auto-publish memicu rebuild website statis"
            );
            if let Err(err) = execute_sync_publish(&state).await {
                tracing::warn!(error = %err, "auto-publish gagal");
            }
        }
    });
}

async fn trigger_sync_publish_handler(
    State(state): State<CoreState>,
    headers: HeaderMap,
) -> Result<Json<SyncStateRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let mut guard = state
        .publish_lock
        .try_lock()
        .map_err(|_| AppError::Conflict("Proses sinkronisasi lain sedang berjalan.".to_owned()))?;
    let has_external_hook = state.deploy_webhook_url.is_some()
        || state.railway_deploy.is_some()
        || state.local_build_command.is_some();
    if has_external_hook {
        if let Some(prev) = *guard {
            if prev.elapsed() < Duration::from_secs(15) {
                return Err(AppError::TooManyRequests(
                    "Sinkronisasi baru saja dijalankan. Tunggu 15 detik sebelum memicu ulang."
                        .to_owned(),
                ));
            }
        }
    }
    *guard = Some(std::time::Instant::now());
    let result = execute_sync_publish(&state).await?;
    if result.last_publish_status == "ok" {
        if let Err(err) = state
            .content
            .create_publish_snapshot(Some(principal.id), "publish")
            .await
        {
            tracing::warn!(error = %err, "gagal menyimpan snapshot sesudah publish");
        }
    }
    state
        .audit
        .record(tki_audit::NewAuditEvent {
            actor_id: Some(principal.id),
            actor_type: if principal.is_api_key {
                tki_audit::AuditActorType::ApiKey
            } else {
                tki_audit::AuditActorType::User
            },
            action: "content.sync.publish".to_owned(),
            resource_type: "sync_state".to_owned(),
            resource_id: Some("1".to_owned()),
            summary: json!({ "status": result.last_publish_status }),
            request_id: tki_iam::presentation::request_id_from(&headers),
        })
        .await;
    Ok(Json(result))
}

#[derive(Debug, Deserialize)]
struct RollbackRequest {
    confirm: String,
}

#[derive(Debug, Serialize)]
struct LatestSnapshotResponse {
    has_snapshot: bool,
    snapshot: Option<tki_content::PublishSnapshotMeta>,
}

async fn get_latest_snapshot_handler(
    State(state): State<CoreState>,
    headers: HeaderMap,
) -> Result<Json<LatestSnapshotResponse>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    let snapshot = state.content.get_latest_publish_snapshot().await?;
    Ok(Json(LatestSnapshotResponse {
        has_snapshot: snapshot.is_some(),
        snapshot,
    }))
}

async fn trigger_sync_rollback_handler(
    State(state): State<CoreState>,
    headers: HeaderMap,
    Json(body): Json<RollbackRequest>,
) -> Result<Json<tki_content::PublishSnapshotMeta>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    if body.confirm.trim() != "ROLL-BACK" {
        return Err(AppError::BadRequest(
            "Konfirmasi tidak cocok. Ketik persis 'ROLL-BACK' untuk membatalkan semua perubahan."
                .to_owned(),
        ));
    }
    let _guard = state
        .publish_lock
        .try_lock()
        .map_err(|_| AppError::Conflict("Proses sinkronisasi lain sedang berjalan.".to_owned()))?;
    let snap = state
        .content
        .rollback_to_latest_snapshot(
            principal.id,
            principal.is_api_key,
            tki_iam::presentation::request_id_from(&headers),
        )
        .await?;
    Ok(Json(snap))
}

async fn list_trash_handler(
    State(state): State<CoreState>,
    headers: HeaderMap,
) -> Result<Json<Vec<tki_content::TrashItemRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    let items = state.content.list_trash_items().await?;
    Ok(Json(items))
}

async fn restore_trash_handler(
    State(state): State<CoreState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<uuid::Uuid>,
) -> Result<Json<tki_content::TrashItemRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let item = state
        .content
        .restore_trash_item(
            id,
            principal.id,
            principal.is_api_key,
            tki_iam::presentation::request_id_from(&headers),
        )
        .await?;
    Ok(Json(item))
}

async fn purge_trash_handler(
    State(state): State<CoreState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<uuid::Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .content
        .purge_trash_item(
            id,
            principal.id,
            principal.is_api_key,
            tki_iam::presentation::request_id_from(&headers),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/audit-logs",
    params(AuditListQuery),
    responses((status = 200, body = CursorPage<AuditLogEntry>)),
    security(("bearer_auth" = [])),
    tag = "admin-audit"
)]
async fn list_audit_logs_handler(
    State(state): State<CoreState>,
    headers: HeaderMap,
    Query(query): Query<AuditListQuery>,
) -> Result<Json<CursorPage<AuditLogEntry>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "audit:read").await?;
    let page_q = CursorQuery {
        limit: query.limit,
        cursor: query.cursor,
    };
    let page = state
        .audit
        .list_recent_filtered(
            query.q.as_deref(),
            page_q.resolved_limit(25, 100),
            page_q.cursor.as_deref(),
        )
        .await?;
    Ok(Json(page))
}

async fn openapi_json_handler() -> Json<utoipa::openapi::OpenApi> {
    Json(ApiDoc::openapi())
}

async fn json_not_found_handler() -> impl IntoResponse {
    AppError::NotFound("Rute tidak ditemukan.".to_owned())
}

// ---------- Isolated MyTKI Resident Admin Bridge (uses `tki-iam` RBAC, 0 changes to `iam`) ----------

#[derive(Clone)]
struct ResidentAdminState {
    iam: IamService,
    residents: ResidentsService,
}

#[derive(Debug, Deserialize)]
struct ResidentAdminListQuery {
    offset: Option<i64>,
    status: Option<String>,
    limit: Option<i64>,
    profile_id: Option<uuid::Uuid>,
    before: Option<chrono::DateTime<chrono::Utc>>,
    before_id: Option<uuid::Uuid>,
}

async fn admin_accounts(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    Query(q): Query<ResidentAdminListQuery>,
) -> Result<Json<Vec<tki_residents::domain::AccountReview>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "residents:read").await?;
    Ok(Json(
        state
            .residents
            .admin_list_accounts(
                q.status.as_deref().unwrap_or("pending"),
                q.limit.unwrap_or(50),
                q.offset.unwrap_or(0),
            )
            .await?,
    ))
}

async fn admin_review_account(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<uuid::Uuid>,
    Json(req): Json<tki_residents::domain::ReviewAccountRequest>,
) -> Result<StatusCode, AppError> {
    let actor = require_permission(&state.iam, &headers, "residents:write").await?;
    state
        .residents
        .admin_review_account(
            id,
            actor.id,
            &req.decision,
            tki_iam::presentation::request_id_from(&headers),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

fn resident_admin_router(state: ResidentAdminState) -> Router {
    Router::new()
        .route("/accounts", get(admin_accounts))
        .route("/accounts/{id}/review", post(admin_review_account))
        .route(
            "/invitations",
            get(admin_list_invitations_handler).post(admin_create_invitation_handler),
        )
        .route(
            "/invitations/{id}",
            axum::routing::delete(admin_revoke_invitation_handler),
        )
        .route("/unit-claims", get(admin_list_unit_claims_handler))
        .route(
            "/unit-claims/{id}",
            axum::routing::patch(admin_review_unit_claim_handler),
        )
        .route(
            "/identity-requests",
            get(admin_list_identity_requests_handler),
        )
        .route(
            "/identity-requests/{id}",
            axum::routing::patch(admin_review_identity_request_handler),
        )
        .route(
            "/occupancies",
            get(admin_list_occupancies_handler).post(admin_create_occupancy_handler),
        )
        .route(
            "/occupancies/{id}",
            axum::routing::patch(admin_update_occupancy_handler),
        )
        .route("/{id}/notifications", post(admin_resident_notify_handler))
        .route("/{id}/suspend", post(admin_suspend_resident_handler))
        .route("/audit-logs", get(admin_list_resident_audit_handler))
        .with_state(state)
}

async fn admin_create_invitation_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    Json(req): Json<AdminCreateInvitationRequest>,
) -> Result<impl IntoResponse, AppError> {
    let principal = require_permission(&state.iam, &headers, "residents:write").await?;
    let res: AdminCreateInvitationResponse = state
        .residents
        .admin_create_invitation(
            principal.id,
            req,
            None,
            tki_iam::presentation::request_id_from(&headers),
        )
        .await?;
    Ok((StatusCode::CREATED, Json(res)))
}

async fn admin_list_invitations_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    Query(q): Query<ResidentAdminListQuery>,
) -> Result<Json<Vec<InvitationSummary>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "residents:read").await?;
    Ok(Json(
        state
            .residents
            .admin_list_invitations(q.limit.unwrap_or(50))
            .await?,
    ))
}

async fn admin_revoke_invitation_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<uuid::Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "residents:write").await?;
    state
        .residents
        .admin_revoke_invitation(
            principal.id,
            id,
            None,
            tki_iam::presentation::request_id_from(&headers),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn admin_list_unit_claims_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    Query(q): Query<ResidentAdminListQuery>,
) -> Result<Json<Vec<UnitClaimRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "residents:read").await?;
    Ok(Json(
        state
            .residents
            .admin_list_unit_claims(q.status.as_deref(), q.limit.unwrap_or(50))
            .await?,
    ))
}

async fn admin_review_unit_claim_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<uuid::Uuid>,
    Json(req): Json<AdminReviewClaimRequest>,
) -> Result<Json<UnitClaimRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "residents:write").await?;
    Ok(Json(
        state
            .residents
            .admin_review_unit_claim(
                principal.id,
                id,
                req,
                None,
                tki_iam::presentation::request_id_from(&headers),
            )
            .await?,
    ))
}

async fn admin_list_identity_requests_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    Query(q): Query<ResidentAdminListQuery>,
) -> Result<Json<Vec<IdentityChangeRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "residents:read").await?;
    Ok(Json(
        state
            .residents
            .admin_list_identity_requests(q.status.as_deref(), q.limit.unwrap_or(50))
            .await?,
    ))
}

async fn admin_review_identity_request_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<uuid::Uuid>,
    Json(req): Json<AdminReviewIdentityRequest>,
) -> Result<Json<IdentityChangeRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "residents:write").await?;
    Ok(Json(
        state
            .residents
            .admin_review_identity_request(
                principal.id,
                id,
                req,
                None,
                tki_iam::presentation::request_id_from(&headers),
            )
            .await?,
    ))
}

async fn admin_list_occupancies_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    Query(q): Query<ResidentAdminListQuery>,
) -> Result<Json<Vec<AdminOccupancyView>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "residents:read").await?;
    Ok(Json(
        state
            .residents
            .admin_list_occupancies(q.profile_id, q.limit.unwrap_or(50))
            .await?,
    ))
}

async fn admin_create_occupancy_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    Json(req): Json<AdminCreateOccupancyRequest>,
) -> Result<impl IntoResponse, AppError> {
    let principal = require_permission(&state.iam, &headers, "residents:write").await?;
    let id = state
        .residents
        .admin_create_occupancy(
            principal.id,
            req,
            None,
            tki_iam::presentation::request_id_from(&headers),
        )
        .await?;
    Ok((StatusCode::CREATED, Json(json!({ "id": id }))))
}

async fn admin_update_occupancy_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<uuid::Uuid>,
    Json(req): Json<AdminUpdateOccupancyRequest>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "residents:write").await?;
    state
        .residents
        .admin_update_occupancy(
            principal.id,
            id,
            req,
            None,
            tki_iam::presentation::request_id_from(&headers),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn admin_resident_notify_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<uuid::Uuid>,
    Json(req): Json<tki_residents::AdminNotificationRequest>,
) -> Result<Json<tki_residents::PushReport>, AppError> {
    let principal = require_permission(&state.iam, &headers, "residents:write").await?;
    Ok(Json(
        state
            .residents
            .admin_notify_resident(
                principal.id,
                id,
                req,
                tki_iam::presentation::request_id_from(&headers),
            )
            .await?,
    ))
}

async fn admin_suspend_resident_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<uuid::Uuid>,
    Json(req): Json<AdminSuspendRequest>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "residents:write").await?;
    state
        .residents
        .admin_suspend_resident(
            principal.id,
            id,
            req,
            None,
            tki_iam::presentation::request_id_from(&headers),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn admin_list_resident_audit_handler(
    State(state): State<ResidentAdminState>,
    headers: HeaderMap,
    Query(q): Query<ResidentAdminListQuery>,
) -> Result<Json<Vec<ResidentAuditEntry>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "audit:read").await?;
    Ok(Json(
        state
            .residents
            .admin_list_audit_logs(q.limit.unwrap_or(50), q.before, q.before_id)
            .await?,
    ))
}
