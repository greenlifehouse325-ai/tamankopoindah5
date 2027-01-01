//! Axum HTTP router for `/api/v1/resident/*` (JSON Bearer only, zero cookies, `no-store`).

use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::{ConnectInfo, Extension, Path, Request, State};
use axum::http::header::{AUTHORIZATION, CACHE_CONTROL, PRAGMA};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use tki_http_common::{client_ip_key_with_header, is_valid_request_id, AppError, RateLimiter};
use uuid::Uuid;

use crate::application::ResidentsService;
use crate::domain::{
    mask_ip, ActivateAccountRequest, ChangePasswordRequest, CreateDeletionRequest,
    CreateIdentityChangeRequest, CreateUnitClaimRequest, ForgotPasswordRequest,
    RegisterRequest, ResendOtpRequest, ResidentLoginRequest, ResidentLogoutRequest,
    ResidentPrincipal, ResidentRefreshRequest, ResetPasswordRequest, UpdateDeviceTokenRequest,
    UpdatePreferencesRequest, VerifyOtpRequest,
};

#[derive(Clone)]
pub struct ResidentsState {
    pub service: ResidentsService,
    pub auth_strict_limiter: RateLimiter,
    pub auth_login_limiter: RateLimiter,
    pub api_limiter: RateLimiter,
    pub trust_proxy: bool,
    pub trust_proxy_header: Arc<str>,
}

impl ResidentsState {
    #[must_use]
    pub fn new(
        service: ResidentsService,
        trust_proxy: bool,
        trust_proxy_header: Arc<str>,
    ) -> Self {
        Self {
            service,
            auth_strict_limiter: RateLimiter::new(5, Duration::from_secs(60)),
            auth_login_limiter: RateLimiter::new(10, Duration::from_secs(60)),
            api_limiter: RateLimiter::new(60, Duration::from_secs(60)),
            trust_proxy,
            trust_proxy_header,
        }
    }
}

/// Build the isolated `/resident` router (nested inside `/api/v1`).
pub fn router(state: ResidentsState) -> Router {
    let public_auth = Router::new()
        .route("/auth/activate", post(activate_handler))
        .route("/auth/register", post(register_handler))
        .route("/auth/verify-otp", post(verify_otp_handler))
        .route("/auth/resend-otp", post(resend_otp_handler))
        .route("/auth/login", post(login_handler))
        .route("/auth/refresh", post(refresh_handler))
        .route("/auth/forgot-password", post(forgot_password_handler))
        .route("/auth/reset-password", post(reset_password_handler))
        .with_state(state.clone());

    let protected = Router::new()
        .route("/auth/logout", post(logout_handler))
        .route("/auth/logout-all", post(logout_all_handler))
        .route("/me", get(me_handler))
        .route("/me/units", get(my_units_handler))
        .route("/units/{unit_id}", get(get_unit_handler))
        .route("/me/password", post(change_password_handler))
        .route("/me/sessions", get(list_sessions_handler))
        .route("/me/sessions/{device_id}", delete(revoke_session_handler))
        .route("/me/device-token", put(update_device_token_handler))
        .route(
            "/me/preferences",
            get(get_preferences_handler).put(update_preferences_handler),
        )
        .route(
            "/me/unit-claims",
            get(list_unit_claims_handler).post(create_unit_claim_handler),
        )
        .route(
            "/me/identity-requests",
            get(list_identity_requests_handler).post(create_identity_request_handler),
        )
        .route("/me/export", get(export_data_handler))
        .route("/me/deletion-request", post(deletion_request_handler))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            require_resident_mw,
        ))
        .with_state(state);

    Router::new()
        .merge(public_auth)
        .merge(protected)
        .layer(middleware::from_fn(no_store_headers_mw))
}

async fn no_store_headers_mw(req: Request, next: Next) -> Response {
    let mut res = next.run(req).await;
    res.headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    res.headers_mut()
        .insert(PRAGMA, HeaderValue::from_static("no-cache"));
    res
}

fn extract_ip_and_mask(
    state: &ResidentsState,
    headers: &HeaderMap,
    addr: Option<SocketAddr>,
) -> (String, String) {
    let ci = addr.map(ConnectInfo);
    let ip_key = client_ip_key_with_header(
        headers,
        ci.as_ref(),
        state.trust_proxy,
        &state.trust_proxy_header,
    );
    let masked = mask_ip(&ip_key);
    (ip_key, masked)
}

fn extract_request_id(headers: &HeaderMap) -> Option<String> {
    headers
        .get("x-request-id")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| is_valid_request_id(s))
        .map(str::to_owned)
}

fn extract_bearer(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|raw| raw.strip_prefix("Bearer "))
        .map(str::trim)
        .filter(|tok| !tok.is_empty())
}

fn extract_device_id(headers: &HeaderMap) -> Option<Uuid> {
    headers
        .get("x-device-id")
        .and_then(|v| v.to_str().ok())
        .and_then(|raw| Uuid::parse_str(raw.trim()).ok())
}

fn enforce_limit(limiter: &RateLimiter, key: &str) -> Result<(), AppError> {
    if limiter.check(key) {
        Ok(())
    } else {
        Err(AppError::TooManyRequests(
            "Terlalu banyak permintaan. Silakan coba lagi sebentar lagi.".to_owned(),
        ))
    }
}

async fn require_resident_mw(
    State(state): State<ResidentsState>,
    mut req: Request,
    next: Next,
) -> Response {
    let Some(token) = extract_bearer(req.headers()).map(str::to_owned) else {
        return AppError::Unauthorized("Token autentikasi penghuni diperlukan.".to_owned())
            .into_response();
    };
    let device_id = extract_device_id(req.headers());
    let principal = match state.service.authenticate(&token, device_id).await {
        Ok(p) => p,
        Err(err) => return err.into_response(),
    };
    req.extensions_mut().insert(principal);
    req.extensions_mut().insert(BearerTokenExt(token));
    next.run(req).await
}

#[derive(Clone)]
struct BearerTokenExt(String);

async fn activate_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ActivateAccountRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    enforce_limit(&state.auth_strict_limiter, &format!("activate:{ip_key}"))?;
    let res = state
        .service
        .activate(req, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok((StatusCode::CREATED, Json(res)))
}

async fn register_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<RegisterRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    enforce_limit(&state.auth_strict_limiter, &format!("register:{ip_key}"))?;
    let res = state
        .service
        .register(req, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok((StatusCode::ACCEPTED, Json(res)))
}

async fn verify_otp_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<VerifyOtpRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    enforce_limit(&state.auth_login_limiter, &format!("verify:{ip_key}"))?;
    let res = state
        .service
        .verify_otp(req, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok((StatusCode::OK, Json(res)))
}

async fn resend_otp_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ResendOtpRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (ip_key, _) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    enforce_limit(&state.auth_strict_limiter, &format!("resend:{ip_key}"))?;
    let res = state.service.resend_otp(req).await?;
    Ok((StatusCode::ACCEPTED, Json(res)))
}

async fn login_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ResidentLoginRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    enforce_limit(&state.auth_login_limiter, &format!("login:{ip_key}"))?;
    let res = state
        .service
        .login(req, &ip_key, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok((StatusCode::OK, Json(res)))
}

async fn refresh_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ResidentRefreshRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (ip_key, _) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    enforce_limit(&state.api_limiter, &format!("refresh:{ip_key}"))?;
    let res = state.service.refresh(req).await?;
    Ok((StatusCode::OK, Json(res)))
}

async fn forgot_password_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ForgotPasswordRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    enforce_limit(&state.auth_strict_limiter, &format!("forgot:{ip_key}"))?;
    let res = state
        .service
        .forgot_password(req, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok((StatusCode::OK, Json(res)))
}

async fn reset_password_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ResetPasswordRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    enforce_limit(&state.auth_strict_limiter, &format!("reset:{ip_key}"))?;
    let res = state
        .service
        .reset_password(req, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok((StatusCode::OK, Json(res)))
}

async fn logout_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    Extension(token): Extension<BearerTokenExt>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ResidentLogoutRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (_, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    state
        .service
        .logout(&principal, &token.0, req, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn logout_all_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
) -> Result<impl IntoResponse, AppError> {
    let (_, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    state
        .service
        .logout_all(&principal, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn me_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
) -> Result<impl IntoResponse, AppError> {
    Ok(Json(state.service.me(&principal).await?))
}

async fn my_units_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
) -> Result<impl IntoResponse, AppError> {
    Ok(Json(state.service.my_units(&principal).await?))
}

async fn get_unit_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    Path(unit_id): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    Ok(Json(
        state.service.require_unit_access(&principal, unit_id).await?,
    ))
}

async fn change_password_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ChangePasswordRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    enforce_limit(&state.auth_strict_limiter, &format!("pw:{ip_key}"))?;
    Ok(Json(
        state
            .service
            .change_password(&principal, req, &ip_masked, extract_request_id(&headers))
            .await?,
    ))
}

async fn list_sessions_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
) -> Result<impl IntoResponse, AppError> {
    Ok(Json(state.service.list_sessions(&principal).await?))
}

async fn revoke_session_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Path(device_id): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    let (_, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    state
        .service
        .revoke_session(&principal, device_id, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn update_device_token_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    Json(req): Json<UpdateDeviceTokenRequest>,
) -> Result<impl IntoResponse, AppError> {
    state.service.update_device_token(&principal, req).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn get_preferences_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
) -> Result<impl IntoResponse, AppError> {
    Ok(Json(state.service.get_preferences(&principal).await?))
}

async fn update_preferences_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    Json(req): Json<UpdatePreferencesRequest>,
) -> Result<impl IntoResponse, AppError> {
    Ok(Json(
        state.service.update_preferences(&principal, req).await?,
    ))
}

async fn list_unit_claims_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
) -> Result<impl IntoResponse, AppError> {
    Ok(Json(state.service.list_my_unit_claims(&principal).await?))
}

async fn create_unit_claim_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<CreateUnitClaimRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (_, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    let claim = state
        .service
        .create_unit_claim(&principal, req, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok((StatusCode::CREATED, Json(claim)))
}

async fn list_identity_requests_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
) -> Result<impl IntoResponse, AppError> {
    Ok(Json(
        state.service.list_my_identity_requests(&principal).await?,
    ))
}

async fn create_identity_request_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<CreateIdentityChangeRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    enforce_limit(&state.auth_strict_limiter, &format!("idreq:{ip_key}"))?;
    let created = state
        .service
        .create_identity_request(&principal, req, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok((StatusCode::CREATED, Json(created)))
}

async fn export_data_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
) -> Result<impl IntoResponse, AppError> {
    let (_, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    Ok(Json(
        state
            .service
            .export_my_data(&principal, &ip_masked, extract_request_id(&headers))
            .await?,
    ))
}

async fn deletion_request_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<CreateDeletionRequest>,
) -> Result<impl IntoResponse, AppError> {
    let (_, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    let record = state
        .service
        .request_deletion(&principal, req, &ip_masked, extract_request_id(&headers))
        .await?;
    Ok((StatusCode::ACCEPTED, Json(record)))
}
