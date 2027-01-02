//! Hardened Axum HTTP router for `/api/v1/resident/*`:
//! - JSON Bearer only, zero cookies, `Cache-Control: no-store`
//! - Mandatory registered `X-Device-Id` on all protected routes (blocks revocation bypass)
//! - Case-insensitive `Bearer ` scheme parsing
//! - `Retry-After` header on `429 Too Many Requests`
//! - Optional empty body tolerated on `/auth/logout`

use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::{ConnectInfo, Extension, Path, Request, State};
use axum::http::header::{AUTHORIZATION, CACHE_CONTROL, PRAGMA, RETRY_AFTER};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use tki_http_common::{client_ip_key_with_header, is_valid_request_id, AppError, RateLimiter};
use uuid::Uuid;

use crate::application::ResidentsService;
use crate::domain::{
    mask_ip, ActivateAccountRequest, ChangePasswordRequest, CheckInvitationRequest,
    CreateDeletionRequest, CreateIdentityChangeRequest, CreateUnitClaimRequest,
    ForgotPasswordRequest, RegisterRequest, ResendOtpRequest, ResetPasswordRequest,
    ResidentLoginRequest, ResidentLogoutRequest, ResidentPrincipal, ResidentRefreshRequest,
    UpdateDeviceTokenRequest, UpdatePreferencesRequest, VerifyOtpRequest, VerifyRecoveryRequest,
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
    pub fn new(service: ResidentsService, trust_proxy: bool, trust_proxy_header: Arc<str>) -> Self {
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

pub fn router(state: ResidentsState) -> Router {
    let public_auth = Router::new()
        .route("/auth/check-invitation", post(check_invitation_handler))
        .route("/auth/verify-recovery", post(verify_recovery_handler))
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
            "/me/notifications/test",
            post(test_device_notification_handler),
        )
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
        .merge(crate::assistant::router())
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
    let raw = headers.get(AUTHORIZATION)?.to_str().ok()?.trim();
    let (scheme, token) = raw.split_once(' ')?;
    if !scheme.eq_ignore_ascii_case("bearer") {
        return None;
    }
    let tok = token.trim();
    if tok.is_empty() {
        None
    } else {
        Some(tok)
    }
}

fn extract_required_device_id(headers: &HeaderMap) -> Option<Uuid> {
    headers
        .get("x-device-id")
        .and_then(|v| v.to_str().ok())
        .and_then(|raw| Uuid::parse_str(raw.trim()).ok())
}

fn rate_limited_response(retry_after_secs: u64) -> Response {
    let mut res = AppError::TooManyRequests(format!(
        "Terlalu banyak permintaan. Coba lagi dalam {retry_after_secs} detik."
    ))
    .into_response();
    if let Ok(hv) = HeaderValue::from_str(&retry_after_secs.to_string()) {
        res.headers_mut().insert(RETRY_AFTER, hv);
    }
    res
}

fn enforce_limit(limiter: &RateLimiter, key: &str) -> Result<(), Response> {
    match limiter.check_retry_after(key) {
        Ok(()) => Ok(()),
        Err(wait) => Err(rate_limited_response(wait.as_secs().max(1))),
    }
}

fn map_err_with_retry(err: AppError) -> Response {
    if let AppError::TooManyRequests(ref msg) = err {
        let secs = msg
            .split_whitespace()
            .filter_map(|w| w.parse::<u64>().ok())
            .next()
            .unwrap_or(60);
        let mut res = err.into_response();
        if let Ok(hv) = HeaderValue::from_str(&secs.to_string()) {
            res.headers_mut().insert(RETRY_AFTER, hv);
        }
        return res;
    }
    err.into_response()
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
    let Some(device_id) = extract_required_device_id(req.headers()) else {
        return AppError::Unauthorized("Header X-Device-Id valid diperlukan.".to_owned())
            .into_response();
    };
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

async fn check_invitation_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<CheckInvitationRequest>,
) -> Response {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    if let Err(r) = enforce_limit(
        &state.auth_strict_limiter,
        &format!("check_invite:{ip_key}"),
    ) {
        return r;
    }
    match state
        .service
        .check_invitation(req, &ip_key, &ip_masked, extract_request_id(&headers))
        .await
    {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn verify_recovery_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<VerifyRecoveryRequest>,
) -> Response {
    let (ip_key, _) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    if let Err(r) = enforce_limit(
        &state.auth_strict_limiter,
        &format!("verify_recovery:{ip_key}"),
    ) {
        return r;
    }
    let Some(device) = extract_required_device_id(&headers) else {
        return AppError::BadRequest("Perangkat tidak valid.".into()).into_response();
    };
    match state.service.verify_recovery(req, &ip_key, device).await {
        Ok(res) => Json(res).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn activate_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ActivateAccountRequest>,
) -> Response {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    if let Err(r) = enforce_limit(&state.auth_strict_limiter, &format!("activate:{ip_key}")) {
        return r;
    }
    match state
        .service
        .activate(req, &ip_key, &ip_masked, extract_request_id(&headers))
        .await
    {
        Ok(res) => (StatusCode::CREATED, Json(res)).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn register_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<RegisterRequest>,
) -> Response {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    if let Err(r) = enforce_limit(&state.auth_strict_limiter, &format!("register:{ip_key}")) {
        return r;
    }
    match state
        .service
        .register(req, &ip_masked, extract_request_id(&headers))
        .await
    {
        Ok(res) => (StatusCode::ACCEPTED, Json(res)).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn verify_otp_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<VerifyOtpRequest>,
) -> Response {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    if let Err(r) = enforce_limit(&state.auth_login_limiter, &format!("verify:{ip_key}")) {
        return r;
    }
    match state
        .service
        .verify_otp(req, &ip_key, &ip_masked, extract_request_id(&headers))
        .await
    {
        Ok(res) => (StatusCode::OK, Json(res)).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn resend_otp_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ResendOtpRequest>,
) -> Response {
    let (ip_key, _) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    if let Err(r) = enforce_limit(&state.auth_strict_limiter, &format!("resend:{ip_key}")) {
        return r;
    }
    match state.service.resend_otp(req).await {
        Ok(res) => (StatusCode::ACCEPTED, Json(res)).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn login_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ResidentLoginRequest>,
) -> Response {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    if let Err(r) = enforce_limit(&state.auth_login_limiter, &format!("login:{ip_key}")) {
        return r;
    }
    match state
        .service
        .login(req, &ip_key, &ip_masked, extract_request_id(&headers))
        .await
    {
        Ok(res) => (StatusCode::OK, Json(res)).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn refresh_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ResidentRefreshRequest>,
) -> Response {
    let (ip_key, _) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    if let Err(r) = enforce_limit(&state.api_limiter, &format!("refresh:{ip_key}")) {
        return r;
    }
    match state.service.refresh(req).await {
        Ok(res) => (StatusCode::OK, Json(res)).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn forgot_password_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ForgotPasswordRequest>,
) -> Response {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    if let Err(r) = enforce_limit(&state.auth_strict_limiter, &format!("forgot:{ip_key}")) {
        return r;
    }
    match state
        .service
        .forgot_password(req, &ip_masked, extract_request_id(&headers))
        .await
    {
        Ok(res) => (StatusCode::OK, Json(res)).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn reset_password_handler(
    State(state): State<ResidentsState>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ResetPasswordRequest>,
) -> Response {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    if let Err(r) = enforce_limit(&state.auth_strict_limiter, &format!("reset:{ip_key}")) {
        return r;
    }
    let Some(device) = extract_required_device_id(&headers) else {
        return AppError::BadRequest("Perangkat tidak valid.".into()).into_response();
    };
    match state
        .service
        .reset_password(req, device, &ip_masked, extract_request_id(&headers))
        .await
    {
        Ok(res) => (StatusCode::OK, Json(res)).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn logout_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    Extension(token): Extension<BearerTokenExt>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    req: Option<Json<ResidentLogoutRequest>>,
) -> Result<impl IntoResponse, AppError> {
    let (_, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    let payload = req
        .map(|Json(p)| p)
        .unwrap_or(ResidentLogoutRequest { device_id: None });
    state
        .service
        .logout(
            &principal,
            &token.0,
            payload,
            &ip_masked,
            extract_request_id(&headers),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn logout_all_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    Extension(token): Extension<BearerTokenExt>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
) -> Response {
    if let Err(r) = enforce_limit(
        &state.auth_strict_limiter,
        &format!("logout_all:{}", principal.profile_id),
    ) {
        return r;
    }
    let (_, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    match state
        .service
        .logout_all(
            &principal,
            &token.0,
            &ip_masked,
            extract_request_id(&headers),
        )
        .await
    {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => map_err_with_retry(err),
    }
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
        state
            .service
            .require_unit_access(&principal, unit_id)
            .await?,
    ))
}

async fn change_password_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<ChangePasswordRequest>,
) -> Response {
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    if let Err(r) = enforce_limit(
        &state.auth_strict_limiter,
        &format!("pw:{}", principal.profile_id),
    ) {
        return r;
    }
    match state
        .service
        .change_password(
            &principal,
            req,
            &ip_key,
            &ip_masked,
            extract_request_id(&headers),
        )
        .await
    {
        Ok(res) => Json(res).into_response(),
        Err(err) => map_err_with_retry(err),
    }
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
        .revoke_session(
            &principal,
            device_id,
            &ip_masked,
            extract_request_id(&headers),
        )
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn test_device_notification_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, AppError> {
    Ok(Json(
        state
            .service
            .test_device_notification(&principal, extract_request_id(&headers))
            .await?,
    ))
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
) -> Response {
    if let Err(r) = enforce_limit(
        &state.auth_strict_limiter,
        &format!("claim:{}", principal.profile_id),
    ) {
        return r;
    }
    let (_, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    match state
        .service
        .create_unit_claim(&principal, req, &ip_masked, extract_request_id(&headers))
        .await
    {
        Ok(claim) => (StatusCode::CREATED, Json(claim)).into_response(),
        Err(err) => map_err_with_retry(err),
    }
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
) -> Response {
    if let Err(r) = enforce_limit(
        &state.auth_strict_limiter,
        &format!("idreq:{}", principal.profile_id),
    ) {
        return r;
    }
    let (_, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    match state
        .service
        .create_identity_request(&principal, req, &ip_masked, extract_request_id(&headers))
        .await
    {
        Ok(created) => (StatusCode::CREATED, Json(created)).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn export_data_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
) -> Response {
    if let Err(r) = enforce_limit(
        &state.auth_strict_limiter,
        &format!("export:{}", principal.profile_id),
    ) {
        return r;
    }
    let (_, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    match state
        .service
        .export_my_data(&principal, &ip_masked, extract_request_id(&headers))
        .await
    {
        Ok(data) => Json(data).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}

async fn deletion_request_handler(
    State(state): State<ResidentsState>,
    Extension(principal): Extension<ResidentPrincipal>,
    headers: HeaderMap,
    addr: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(req): Json<CreateDeletionRequest>,
) -> Response {
    if let Err(r) = enforce_limit(
        &state.auth_strict_limiter,
        &format!("del:{}", principal.profile_id),
    ) {
        return r;
    }
    let (ip_key, ip_masked) = extract_ip_and_mask(&state, &headers, addr.map(|Extension(a)| a.0));
    match state
        .service
        .request_deletion(
            &principal,
            req,
            &ip_key,
            &ip_masked,
            extract_request_id(&headers),
        )
        .await
    {
        Ok(record) => (StatusCode::ACCEPTED, Json(record)).into_response(),
        Err(err) => map_err_with_retry(err),
    }
}
