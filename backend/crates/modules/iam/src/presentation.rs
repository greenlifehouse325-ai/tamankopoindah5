use std::net::SocketAddr;
use std::sync::Arc;

use axum::extract::{ConnectInfo, Extension, State};
use axum::http::header::{CACHE_CONTROL, SET_COOKIE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use tki_http_common::{client_ip_key_with_header, is_valid_request_id, AppError, RateLimiter};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::application::IamService;
use crate::domain::AuthPrincipal;

pub const ACCESS_COOKIE: &str = "tki_access";
pub const REFRESH_COOKIE: &str = "tki_refresh";

#[derive(Clone)]
pub struct AuthState {
    pub iam: IamService,
    pub login_limiter: RateLimiter,
    pub session_limiter: RateLimiter,
    pub trust_proxy: bool,
    pub trust_proxy_header: Arc<str>,
    pub secure_cookies: bool,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RefreshRequest {
    pub refresh_token: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct LogoutRequest {
    pub refresh_token: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct UserProfileDto {
    pub id: Uuid,
    pub email: String,
    pub full_name: String,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct LoginResponse {
    pub access_token: String,
    pub refresh_token: String,
    pub token_type: &'static str,
    pub expires_in_secs: u64,
    pub user: UserProfileDto,
}

/// Extract a named cookie value across all `Cookie` headers (HTTP/1.1 & HTTP/2).
#[must_use]
pub fn extract_cookie<'a>(headers: &'a HeaderMap, name: &str) -> Option<&'a str> {
    for val in headers.get_all(http::header::COOKIE) {
        let Ok(raw) = val.to_str() else {
            continue;
        };
        for part in raw.split(';') {
            let trimmed = part.trim();
            if let Some((k, v)) = trimmed.split_once('=') {
                if k.trim() == name && !v.trim().is_empty() {
                    return Some(v.trim());
                }
            }
        }
    }
    None
}

/// Extract & authenticate a Bearer JWT, `X-API-Key` header, or `tki_access` HttpOnly cookie.
/// Never silently falls back to browser cookies when an explicit header is present (CSRF guard parity).
pub async fn authenticate_request(
    iam: &IamService,
    headers: &HeaderMap,
) -> Result<AuthPrincipal, AppError> {
    if let Some(raw) = headers.get(http::header::AUTHORIZATION) {
        let token = raw
            .to_str()
            .ok()
            .and_then(|v| v.strip_prefix("Bearer "))
            .map(str::trim)
            .filter(|t| !t.is_empty())
            .ok_or_else(|| {
                AppError::Unauthorized(
                    "Format header Authorization harus Bearer <token>.".to_owned(),
                )
            })?;
        return iam.verify_access_token_live(token).await;
    }

    if let Some(raw) = headers.get("x-api-key") {
        let api_key = raw
            .to_str()
            .ok()
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .ok_or_else(|| AppError::Unauthorized("Header X-API-Key tidak valid.".to_owned()))?;
        return iam.verify_api_key(api_key).await;
    }

    if let Some(cookie_token) = extract_cookie(headers, ACCESS_COOKIE) {
        return iam.verify_access_token_live(cookie_token).await;
    }

    Err(AppError::Unauthorized(
        "Autentikasi diperlukan (Bearer token, X-API-Key, atau sesi cookie).".to_owned(),
    ))
}

/// Authenticate request and enforce a single RBAC permission scope.
pub async fn require_permission(
    iam: &IamService,
    headers: &HeaderMap,
    permission: &str,
) -> Result<AuthPrincipal, AppError> {
    let principal = authenticate_request(iam, headers).await?;
    if !principal.has_permission(permission) {
        return Err(AppError::Forbidden(
            "Anda tidak memiliki izin untuk aksi ini.".to_owned(),
        ));
    }
    Ok(principal)
}

pub fn request_id_from(headers: &HeaderMap) -> Option<String> {
    headers
        .get("x-request-id")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|id| is_valid_request_id(id))
        .map(ToOwned::to_owned)
}

fn build_auth_cookies(
    access_token: &str,
    access_max_age: u64,
    refresh_token: &str,
    refresh_max_age_days: i64,
    secure: bool,
) -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    let secure_attr = if secure { "; Secure" } else { "" };
    let refresh_max_age = refresh_max_age_days.max(1) * 86_400;

    if let Ok(val) = HeaderValue::from_str(&format!(
        "{ACCESS_COOKIE}={access_token}; HttpOnly; SameSite=Lax; Path=/; Max-Age={access_max_age}{secure_attr}"
    )) {
        headers.append(SET_COOKIE, val);
    }
    if let Ok(val) = HeaderValue::from_str(&format!(
        "{REFRESH_COOKIE}={refresh_token}; HttpOnly; SameSite=Lax; Path=/api/v1/auth; Max-Age={refresh_max_age}{secure_attr}"
    )) {
        headers.append(SET_COOKIE, val);
    }
    headers
}

fn build_clear_cookies(secure: bool) -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    let secure_attr = if secure { "; Secure" } else { "" };
    if let Ok(val) = HeaderValue::from_str(&format!(
        "{ACCESS_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0{secure_attr}"
    )) {
        headers.append(SET_COOKIE, val);
    }
    if let Ok(val) = HeaderValue::from_str(&format!(
        "{REFRESH_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/v1/auth; Max-Age=0{secure_attr}"
    )) {
        headers.append(SET_COOKIE, val);
    }
    headers
}

pub fn router(state: AuthState) -> Router {
    Router::new()
        .route("/login", post(login_handler))
        .route("/refresh", post(refresh_handler))
        .route("/logout", post(logout_handler))
        .route("/me", get(me_handler))
        .with_state(state)
}

#[utoipa::path(
    post,
    path = "/api/v1/auth/login",
    request_body = LoginRequest,
    responses(
        (status = 200, body = LoginResponse),
        (status = 401, description = "Kredensial salah"),
        (status = 429, description = "Rate limit atau akun terkunci sementara")
    ),
    tag = "auth"
)]
pub async fn login_handler(
    State(state): State<AuthState>,
    headers: HeaderMap,
    connect_info: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(payload): Json<LoginRequest>,
) -> Result<(HeaderMap, Json<LoginResponse>), AppError> {
    let key = client_ip_key_with_header(
        &headers,
        connect_info.as_ref().map(|Extension(ci)| ci),
        state.trust_proxy,
        &state.trust_proxy_header,
    );
    if !state.login_limiter.check(&key) {
        return Err(AppError::TooManyRequests(
            "Terlalu banyak percobaan login. Coba lagi nanti.".to_owned(),
        ));
    }
    let issued = state
        .iam
        .login_from_ip(
            &payload.email,
            &payload.password,
            &key,
            request_id_from(&headers),
        )
        .await?;
    let res_headers = build_auth_cookies(
        &issued.access_token,
        issued.expires_in_secs,
        &issued.refresh_token,
        state.iam.refresh_token_ttl_days(),
        state.secure_cookies,
    );
    Ok((
        res_headers,
        Json(LoginResponse {
            // Note: token fields remain for non-browser Bearer API clients (#69 note); browser dashboard uses HttpOnly cookies.
            access_token: issued.access_token,
            refresh_token: issued.refresh_token,
            token_type: "Bearer",
            expires_in_secs: issued.expires_in_secs,
            user: UserProfileDto {
                id: issued.user.id,
                email: issued.user.email,
                full_name: issued.user.full_name,
                roles: issued.user.roles,
                permissions: issued.user.permissions,
            },
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/v1/auth/refresh",
    request_body = RefreshRequest,
    responses(
        (status = 200, body = LoginResponse),
        (status = 401, description = "Refresh token tidak valid atau terdeteksi dipakai ulang")
    ),
    tag = "auth"
)]
pub async fn refresh_handler(
    State(state): State<AuthState>,
    headers: HeaderMap,
    connect_info: Option<Extension<ConnectInfo<SocketAddr>>>,
    payload: Option<Json<RefreshRequest>>,
) -> Result<(HeaderMap, Json<LoginResponse>), AppError> {
    let key = client_ip_key_with_header(
        &headers,
        connect_info.as_ref().map(|Extension(ci)| ci),
        state.trust_proxy,
        &state.trust_proxy_header,
    );
    if !state.session_limiter.check(&key) {
        return Err(AppError::TooManyRequests(
            "Terlalu banyak permintaan sesi. Coba lagi sebentar.".to_owned(),
        ));
    }
    let raw_token = payload
        .and_then(|Json(p)| p.refresh_token)
        .or_else(|| extract_cookie(&headers, REFRESH_COOKIE).map(ToOwned::to_owned))
        .ok_or_else(|| AppError::Unauthorized("Refresh token tidak ditemukan.".to_owned()))?;

    let issued = state
        .iam
        .refresh(&raw_token, request_id_from(&headers))
        .await?;
    let res_headers = build_auth_cookies(
        &issued.access_token,
        issued.expires_in_secs,
        &issued.refresh_token,
        state.iam.refresh_token_ttl_days(),
        state.secure_cookies,
    );
    Ok((
        res_headers,
        Json(LoginResponse {
            access_token: issued.access_token,
            refresh_token: issued.refresh_token,
            token_type: "Bearer",
            expires_in_secs: issued.expires_in_secs,
            user: UserProfileDto {
                id: issued.user.id,
                email: issued.user.email,
                full_name: issued.user.full_name,
                roles: issued.user.roles,
                permissions: issued.user.permissions,
            },
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/v1/auth/logout",
    request_body = LogoutRequest,
    responses((status = 204)),
    tag = "auth"
)]
pub async fn logout_handler(
    State(state): State<AuthState>,
    headers: HeaderMap,
    connect_info: Option<Extension<ConnectInfo<SocketAddr>>>,
    payload: Option<Json<LogoutRequest>>,
) -> Result<(StatusCode, HeaderMap), AppError> {
    let key = client_ip_key_with_header(
        &headers,
        connect_info.as_ref().map(|Extension(ci)| ci),
        state.trust_proxy,
        &state.trust_proxy_header,
    );
    if !state.session_limiter.check(&key) {
        return Err(AppError::TooManyRequests(
            "Terlalu banyak permintaan sesi. Coba lagi sebentar.".to_owned(),
        ));
    }
    let maybe_token = payload
        .and_then(|Json(p)| p.refresh_token)
        .or_else(|| extract_cookie(&headers, REFRESH_COOKIE).map(ToOwned::to_owned));
    if let Some(token) = maybe_token {
        if !token.trim().is_empty() {
            state.iam.logout(&token).await?;
        }
    }
    Ok((
        StatusCode::NO_CONTENT,
        build_clear_cookies(state.secure_cookies),
    ))
}

#[utoipa::path(
    get,
    path = "/api/v1/auth/me",
    responses(
        (status = 200, body = AuthPrincipal),
        (status = 401, description = "Belum login")
    ),
    security(("bearer_auth" = [])),
    tag = "auth"
)]
pub async fn me_handler(
    State(state): State<AuthState>,
    headers: HeaderMap,
) -> Result<(HeaderMap, Json<AuthPrincipal>), AppError> {
    let principal = authenticate_request(&state.iam, &headers).await?;
    let mut res_headers = HeaderMap::new();
    res_headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok((res_headers, Json(principal)))
}
