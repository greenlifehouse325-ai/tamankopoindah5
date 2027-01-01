//! Supabase Auth (GoTrue) REST BFF client.
//! Supports BOTH modern `sb_publishable_*` / `sb_secret_*` API keys (sent strictly in `apikey`
//! header, never in `Authorization: Bearer`) and legacy JWT-based `anon` / `service_role` keys.

use std::time::Duration;

use async_trait::async_trait;
use http::header::{AUTHORIZATION, CONTENT_TYPE};
use serde::Deserialize;
use serde_json::json;
use tki_http_common::AppError;
use uuid::Uuid;

use crate::domain::{AuthSessionTokens, IdentityProvider};

const MAX_RESPONSE_BYTES: usize = 256 * 1024;

#[derive(Clone)]
pub struct SupabaseAuthClient {
    base_url: String,
    publishable_key: String,
    secret_key: String,
    client: reqwest::Client,
}

#[derive(Debug, Deserialize)]
struct GoTrueUserMetadata {
    full_name: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GoTrueUser {
    id: Uuid,
    email: Option<String>,
    email_confirmed_at: Option<String>,
    user_metadata: Option<GoTrueUserMetadata>,
}

#[derive(Debug, Deserialize)]
struct GoTrueTokenResponse {
    access_token: String,
    refresh_token: String,
    expires_in: u64,
    user: GoTrueUser,
}

impl SupabaseAuthClient {
    pub fn new(
        supabase_url: String,
        publishable_key: String,
        secret_key: String,
        http_timeout_secs: u64,
    ) -> Result<Self, String> {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(http_timeout_secs))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|e| format!("gagal membangun HTTP client Supabase Auth: {e}"))?;

        Ok(Self {
            base_url: supabase_url.trim_end_matches('/').to_owned(),
            publishable_key,
            secret_key,
            client,
        })
    }

    fn apply_secret_headers(&self, req: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        let req = req.header("apikey", &self.secret_key);
        // Legacy JWT `service_role` keys start with `eyJ`; modern `sb_secret_*` keys MUST NOT
        // be sent in `Authorization: Bearer`.
        if self.secret_key.starts_with("eyJ") {
            req.header(AUTHORIZATION, format!("Bearer {}", self.secret_key))
        } else {
            req
        }
    }

    fn apply_publishable_headers(&self, req: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        let req = req.header("apikey", &self.publishable_key);
        if self.publishable_key.starts_with("eyJ") {
            req.header(AUTHORIZATION, format!("Bearer {}", self.publishable_key))
        } else {
            req
        }
    }

    async fn read_bounded(mut resp: reqwest::Response) -> Result<Vec<u8>, AppError> {
        if resp
            .content_length()
            .is_some_and(|len| len as usize > MAX_RESPONSE_BYTES)
        {
            return Err(AppError::ServiceUnavailable(
                "Respons layanan autentikasi tidak valid.".to_owned(),
            ));
        }
        let mut body = Vec::new();
        while let Some(chunk) = resp.chunk().await.map_err(|e| {
            tracing::warn!(error = %e, "gagal membaca respons Supabase Auth");
            AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
        })? {
            if body.len().saturating_add(chunk.len()) > MAX_RESPONSE_BYTES {
                return Err(AppError::ServiceUnavailable(
                    "Respons layanan autentikasi tidak valid.".to_owned(),
                ));
            }
            body.extend_from_slice(&chunk);
        }
        Ok(body)
    }

    fn parse_tokens(body: &[u8]) -> Result<AuthSessionTokens, AppError> {
        let parsed: GoTrueTokenResponse = serde_json::from_slice(body).map_err(|_| {
            AppError::ServiceUnavailable("Respons sesi autentikasi tidak lengkap.".to_owned())
        })?;
        let email = parsed.user.email.unwrap_or_default().to_ascii_lowercase();
        let full_name = parsed
            .user
            .user_metadata
            .and_then(|m| m.full_name)
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty());
        Ok(AuthSessionTokens {
            access_token: parsed.access_token,
            refresh_token: parsed.refresh_token,
            expires_in: parsed.expires_in,
            user_id: parsed.user.id,
            email,
            full_name,
            email_confirmed: parsed.user.email_confirmed_at.is_some(),
        })
    }

    fn error_code(body: &[u8]) -> Option<String> {
        serde_json::from_slice::<serde_json::Value>(body)
            .ok()?
            .get("error_code")?
            .as_str()
            .map(str::to_owned)
    }

    // Distinguish deployment and transport failures from existing-account
    // responses without disclosing whether an address is registered.
    async fn email_result(resp: reqwest::Response) -> Result<(), AppError> {
        let status = resp.status();
        if status.is_success() {
            return Ok(());
        }
        let body = Self::read_bounded(resp).await?;
        let err = match Self::error_code(&body).as_deref() {
            Some("user_already_exists" | "email_exists" | "user_not_found") => return Ok(()),
            Some("signup_disabled" | "email_provider_disabled") => AppError::ServiceUnavailable(
                "Pendaftaran email belum diaktifkan oleh pengelola.".to_owned(),
            ),
            Some("email_address_not_authorized" | "email_address_invalid") => AppError::BadRequest(
                "Layanan email belum dapat mengirim ke alamat ini. Hubungi pengelola.".to_owned(),
            ),
            Some("weak_password") => {
                AppError::BadRequest("Kata sandi belum memenuhi syarat keamanan.".to_owned())
            }
            _ if status.as_u16() == 429 => AppError::TooManyRequests(
                "Batas pengiriman email tercapai. Coba lagi nanti.".to_owned(),
            ),
            _ => AppError::ServiceUnavailable(
                "Email verifikasi belum bisa dikirim. Coba lagi nanti.".to_owned(),
            ),
        };
        Err(err)
    }

    fn map_auth_error(status: reqwest::StatusCode, context: &str, fallback_401: &str) -> AppError {
        tracing::warn!(%status, context, "Supabase Auth menolak permintaan");
        if status.as_u16() == 429 {
            return AppError::TooManyRequests(
                "Terlalu banyak percobaan. Silakan tunggu sebentar.".to_owned(),
            );
        }
        if status.is_server_error() {
            return AppError::ServiceUnavailable(
                "Layanan autentikasi sedang gangguan sementara.".to_owned(),
            );
        }
        AppError::Unauthorized(fallback_401.to_owned())
    }
}

#[async_trait]
impl IdentityProvider for SupabaseAuthClient {
    fn require_admin(&self) -> Result<(), AppError> {
        if self.secret_key.is_empty() {
            return Err(AppError::ServiceUnavailable(
                "Administrasi akun Supabase belum diaktifkan.".to_owned(),
            ));
        }
        Ok(())
    }

    async fn admin_create_confirmed_user(
        &self,
        email: &str,
        password: &str,
        full_name: &str,
    ) -> Result<Uuid, AppError> {
        self.require_admin()?;
        let url = format!("{}/auth/v1/admin/users", self.base_url);
        let payload = json!({
            "email": email,
            "password": password,
            "email_confirm": true,
            "user_metadata": {
                "full_name": full_name
            },
            "app_metadata": {
                "account_type": "resident"
            }
        });
        let resp = self
            .apply_secret_headers(
                self.client
                    .post(url)
                    .header(CONTENT_TYPE, "application/json"),
            )
            .json(&payload)
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "admin_create_confirmed_user network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        let status = resp.status();
        let body = Self::read_bounded(resp).await?;
        if status.as_u16() == 422 {
            let body_lower = String::from_utf8_lossy(&body).to_ascii_lowercase();
            if body_lower.contains("already") || body_lower.contains("exists") {
                return Err(AppError::Conflict(
                    "Akun untuk email ini sudah terdaftar.".to_owned(),
                ));
            }
            return Err(AppError::BadRequest(
                "Data akun atau kata sandi tidak memenuhi kebijakan keamanan.".to_owned(),
            ));
        }
        if !status.is_success() {
            tracing::warn!(%status, "admin_create_confirmed_user failed");
            return Err(AppError::ServiceUnavailable(
                "Gagal membuat akun autentikasi.".to_owned(),
            ));
        }
        let user: GoTrueUser = serde_json::from_slice(&body).map_err(|_| {
            AppError::ServiceUnavailable("Respons pembuatan akun tidak valid.".to_owned())
        })?;
        Ok(user.id)
    }

    async fn admin_delete_user(&self, user_id: Uuid) -> Result<(), AppError> {
        self.require_admin()?;
        let url = format!("{}/auth/v1/admin/users/{user_id}", self.base_url);
        let resp = self
            .apply_secret_headers(self.client.delete(url))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "admin_delete_user network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        if !resp.status().is_success() && resp.status().as_u16() != 404 {
            tracing::warn!(status = %resp.status(), "admin_delete_user failed");
            return Err(AppError::ServiceUnavailable(
                "Gagal membersihkan akun autentikasi.".to_owned(),
            ));
        }
        Ok(())
    }

    async fn admin_ban_user(&self, user_id: Uuid, duration: &str) -> Result<(), AppError> {
        self.require_admin()?;
        let url = format!("{}/auth/v1/admin/users/{user_id}", self.base_url);
        let resp = self
            .apply_secret_headers(
                self.client
                    .put(url)
                    .header(CONTENT_TYPE, "application/json"),
            )
            .json(&json!({ "ban_duration": duration }))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "admin_ban_user network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        if !resp.status().is_success() {
            tracing::warn!(status = %resp.status(), "admin_ban_user failed");
            return Err(AppError::ServiceUnavailable(
                "Gagal menonaktifkan sesi autentikasi.".to_owned(),
            ));
        }
        Ok(())
    }

    async fn admin_update_email(&self, user_id: Uuid, new_email: &str) -> Result<(), AppError> {
        self.require_admin()?;
        let url = format!("{}/auth/v1/admin/users/{user_id}", self.base_url);
        let resp = self
            .apply_secret_headers(
                self.client
                    .put(url)
                    .header(CONTENT_TYPE, "application/json"),
            )
            .json(&json!({ "email": new_email, "email_confirm": true }))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "admin_update_email network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        let status = resp.status();
        if !status.is_success() {
            tracing::warn!(%status, "admin_update_email failed");
            return match status.as_u16() {
                422 | 409 => Err(AppError::Conflict(
                    "Email baru tidak dapat digunakan atau sudah terdaftar.".to_owned(),
                )),
                429 => Err(AppError::TooManyRequests(
                    "Terlalu banyak percobaan. Silakan tunggu sebentar.".to_owned(),
                )),
                _ => Err(AppError::ServiceUnavailable(
                    "Gagal memperbarui email di layanan autentikasi.".to_owned(),
                )),
            };
        }
        Ok(())
    }

    async fn update_own_password(
        &self,
        access_token: &str,
        new_password: &str,
    ) -> Result<(), AppError> {
        let url = format!("{}/auth/v1/user", self.base_url);
        let resp = self
            .client
            .put(url)
            .header("apikey", &self.publishable_key)
            .bearer_auth(access_token)
            .json(&json!({ "password": new_password }))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "update_own_password network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        let status = resp.status();
        if !status.is_success() {
            tracing::warn!(%status, "update_own_password failed");
            return match status.as_u16() {
                422 | 400 => Err(AppError::BadRequest(
                    "Kata sandi baru tidak memenuhi kebijakan keamanan.".to_owned(),
                )),
                429 => Err(AppError::TooManyRequests(
                    "Terlalu banyak percobaan. Silakan tunggu sebentar.".to_owned(),
                )),
                _ => Err(AppError::ServiceUnavailable(
                    "Gagal memperbarui kata sandi.".to_owned(),
                )),
            };
        }
        Ok(())
    }

    async fn sign_out_global(&self, access_token: &str) -> Result<(), AppError> {
        // Verified against Supabase GoTrue source: `POST /auth/v1/logout?scope=global`
        // authenticates via the user's JWT (there is no `/admin/users/{id}/logout` route).
        let url = format!("{}/auth/v1/logout?scope=global", self.base_url);
        let resp = self
            .client
            .post(url)
            .header("apikey", &self.publishable_key)
            .header(AUTHORIZATION, format!("Bearer {access_token}"))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "sign_out_global network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        let status = resp.status();
        if !status.is_success() && status.as_u16() != 401 {
            tracing::warn!(%status, "sign_out_global failed");
            return Err(AppError::ServiceUnavailable(
                "Gagal mencabut sesi autentikasi global.".to_owned(),
            ));
        }
        Ok(())
    }

    async fn sign_up(&self, email: &str, password: &str, full_name: &str) -> Result<(), AppError> {
        let url = format!("{}/auth/v1/signup", self.base_url);
        let resp = self
            .apply_publishable_headers(
                self.client
                    .post(url)
                    .header(CONTENT_TYPE, "application/json"),
            )
            .json(&json!({
                "email": email,
                "password": password,
                "data": { "full_name": full_name }
            }))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "sign_up network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        Self::email_result(resp).await
    }

    async fn verify_email_otp(
        &self,
        email: &str,
        otp_code: &str,
        otp_type: &str,
    ) -> Result<AuthSessionTokens, AppError> {
        let url = format!("{}/auth/v1/verify", self.base_url);
        let resp = self
            .apply_publishable_headers(
                self.client
                    .post(url)
                    .header(CONTENT_TYPE, "application/json"),
            )
            .json(&json!({
                "email": email,
                "token": otp_code,
                "type": otp_type
            }))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "verify_email_otp network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        let status = resp.status();
        let body = Self::read_bounded(resp).await?;
        if !status.is_success() {
            return Err(Self::map_auth_error(
                status,
                "verify_email_otp",
                "Kode verifikasi tidak valid atau sudah kedaluwarsa.",
            ));
        }
        Self::parse_tokens(&body)
    }

    async fn resend_signup_otp(&self, email: &str) -> Result<(), AppError> {
        let url = format!("{}/auth/v1/resend", self.base_url);
        let resp = self
            .apply_publishable_headers(
                self.client
                    .post(url)
                    .header(CONTENT_TYPE, "application/json"),
            )
            .json(&json!({
                "email": email,
                "type": "signup"
            }))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "resend_signup_otp network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        Self::email_result(resp).await
    }

    async fn sign_in_with_password(
        &self,
        email: &str,
        password: &str,
    ) -> Result<AuthSessionTokens, AppError> {
        let url = format!("{}/auth/v1/token?grant_type=password", self.base_url);
        let resp = self
            .apply_publishable_headers(
                self.client
                    .post(url)
                    .header(CONTENT_TYPE, "application/json"),
            )
            .json(&json!({ "email": email, "password": password }))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "sign_in_with_password network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        let status = resp.status();
        let body = Self::read_bounded(resp).await?;
        if !status.is_success() {
            if Self::error_code(&body).as_deref() == Some("email_not_confirmed") {
                return Err(AppError::Forbidden(
                    "Verifikasi email terlebih dahulu.".to_owned(),
                ));
            }
            return Err(Self::map_auth_error(
                status,
                "sign_in_with_password",
                "Email atau kata sandi tidak sesuai.",
            ));
        }
        Self::parse_tokens(&body)
    }

    async fn refresh_session(&self, refresh_token: &str) -> Result<AuthSessionTokens, AppError> {
        let url = format!("{}/auth/v1/token?grant_type=refresh_token", self.base_url);
        let resp = self
            .apply_publishable_headers(
                self.client
                    .post(url)
                    .header(CONTENT_TYPE, "application/json"),
            )
            .json(&json!({ "refresh_token": refresh_token }))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "refresh_session network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        let status = resp.status();
        let body = Self::read_bounded(resp).await?;
        if !status.is_success() {
            return Err(Self::map_auth_error(
                status,
                "refresh_session",
                "Sesi berakhir. Silakan masuk kembali.",
            ));
        }
        Self::parse_tokens(&body)
    }

    async fn send_password_recovery(&self, email: &str) -> Result<(), AppError> {
        let url = format!("{}/auth/v1/recover", self.base_url);
        let resp = self
            .apply_publishable_headers(
                self.client
                    .post(url)
                    .header(CONTENT_TYPE, "application/json"),
            )
            .json(&json!({ "email": email }))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "send_password_recovery network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        Self::email_result(resp).await
    }

    async fn sign_out_local(&self, access_token: &str) -> Result<(), AppError> {
        let url = format!("{}/auth/v1/logout?scope=local", self.base_url);
        let resp = self
            .client
            .post(url)
            .header("apikey", &self.publishable_key)
            .header(AUTHORIZATION, format!("Bearer {access_token}"))
            .send()
            .await
            .map_err(|e| {
                tracing::warn!(error = %e, "sign_out_local network error");
                AppError::ServiceUnavailable("Layanan autentikasi sedang sibuk.".to_owned())
            })?;
        let status = resp.status();
        if !status.is_success() && status.as_u16() != 401 {
            tracing::warn!(%status, "sign_out_local returned non-success");
        }
        Ok(())
    }
}
