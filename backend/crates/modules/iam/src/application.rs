use std::sync::{Arc, LazyLock};

use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use rand::RngCore;
use serde_json::json;
use sha2::{Digest, Sha256};
use tki_audit::{AuditActorType, AuditService, NewAuditEvent};
use tki_config::AuthConfig;
use tki_http_common::{has_null_byte, is_valid_email, AppError, RateLimiter};
use uuid::Uuid;

use crate::domain::{AuthPrincipal, IamRepository, TokenClaims, UserBrief, UserRecord};

const MAX_FAILED_LOGIN_ATTEMPTS: i32 = 20;
const MAX_IP_EMAIL_FAILURES: u32 = 5;
const ACCOUNT_LOCK_MINUTES: i64 = 15;
const MAX_CONCURRENT_ARGON2: usize = 8;
const REFRESH_RACE_GRACE_SECS: i64 = 5;
const JWT_AUDIENCE: &str = "tki-admin";
const MAX_EMAIL_LEN: usize = 254;
const MAX_PASSWORD_LEN: usize = 256;
const MAX_OPAQUE_TOKEN_LEN: usize = 256;
const API_KEY_TOUCH_INTERVAL_SECS: u64 = 60;

// Pre-computed dummy hash so missing-user login paths perform Argon2id work (prevents timing enumeration).
static DUMMY_PASSWORD_HASH: LazyLock<String> = LazyLock::new(|| {
    hash_password("dummy-timing-shield-never-matches-user-input").unwrap_or_default()
});

pub struct IssuedTokens {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_in_secs: u64,
    pub user: UserRecord,
}

#[derive(Clone)]
pub struct IamService {
    repo: Arc<dyn IamRepository>,
    audit: AuditService,
    jwt_secret: Arc<String>,
    jwt_issuer: Arc<String>,
    jwt_access_ttl_secs: u64,
    refresh_token_ttl_days: i64,
    api_key_touch_limiter: RateLimiter,
    ip_email_failure_limiter: RateLimiter,
    argon2_semaphore: Arc<tokio::sync::Semaphore>,
}

impl IamService {
    #[must_use]
    pub fn new(repo: Arc<dyn IamRepository>, audit: AuditService, cfg: &AuthConfig) -> Self {
        Self {
            repo,
            audit,
            jwt_secret: Arc::new(cfg.jwt_secret.clone()),
            jwt_issuer: Arc::new(cfg.jwt_issuer.clone()),
            jwt_access_ttl_secs: cfg.jwt_access_ttl_secs,
            refresh_token_ttl_days: cfg.refresh_token_ttl_days,
            api_key_touch_limiter: RateLimiter::new(
                1,
                std::time::Duration::from_secs(API_KEY_TOUCH_INTERVAL_SECS),
            ),
            ip_email_failure_limiter: RateLimiter::new(
                MAX_IP_EMAIL_FAILURES,
                std::time::Duration::from_secs(15 * 60),
            ),
            argon2_semaphore: Arc::new(tokio::sync::Semaphore::new(MAX_CONCURRENT_ARGON2)),
        }
    }

    #[must_use]
    pub fn refresh_token_ttl_days(&self) -> i64 {
        self.refresh_token_ttl_days
    }

    pub async fn login(
        &self,
        email: &str,
        password: &str,
        request_id: Option<String>,
    ) -> Result<IssuedTokens, AppError> {
        self.login_from_ip(email, password, "local", request_id)
            .await
    }

    pub async fn login_from_ip(
        &self,
        email: &str,
        password: &str,
        client_ip: &str,
        request_id: Option<String>,
    ) -> Result<IssuedTokens, AppError> {
        let normalized_email = email.trim().to_ascii_lowercase();
        if normalized_email.len() > MAX_EMAIL_LEN
            || !is_valid_email(&normalized_email)
            || password.is_empty()
            || password.len() > MAX_PASSWORD_LEN
            || has_null_byte(password)
        {
            return Err(AppError::Unauthorized(
                "Email atau kata sandi tidak valid.".to_owned(),
            ));
        }

        let _argon_permit = tokio::time::timeout(
            std::time::Duration::from_secs(2),
            self.argon2_semaphore.acquire(),
        )
        .await
        .map_err(|_| {
            AppError::TooManyRequests(
                "Server sibuk memproses login. Coba lagi sebentar.".to_owned(),
            )
        })?
        .map_err(|_| {
            AppError::ServiceUnavailable("Layanan autentikasi tidak tersedia.".to_owned())
        })?;

        let Some(user) = self
            .repo
            .find_user_by_email(&normalized_email)
            .await
            .map_err(AppError::Internal)?
        else {
            // Execute dummy Argon2id verify to normalize response timing.
            let candidate = password.to_owned();
            let dummy = DUMMY_PASSWORD_HASH.clone();
            drop(tokio::task::spawn_blocking(move || verify_password(&candidate, &dummy)).await);
            return Err(AppError::Unauthorized(
                "Email atau kata sandi tidak valid.".to_owned(),
            ));
        };

        let is_locked = user.locked_until.is_some_and(|until| Utc::now() < until);
        let stored_hash = user.password_hash.clone();
        let candidate = password.to_owned();
        let password_ok =
            tokio::task::spawn_blocking(move || verify_password(&candidate, &stored_hash))
                .await
                .map_err(|e| AppError::Internal(e.to_string()))?;

        if is_locked {
            // Return generic 401 on wrong password even when locked to prevent email enumeration (#53).
            if password_ok {
                return Err(AppError::TooManyRequests(
                    "Akun terkunci sementara karena terlalu banyak percobaan gagal. Coba lagi nanti."
                        .to_owned(),
                ));
            }
            return Err(AppError::Unauthorized(
                "Email atau kata sandi tidak valid.".to_owned(),
            ));
        }

        let ip_email_key = format!("{client_ip}|{normalized_email}");
        if !password_ok {
            let _within_quota = self.ip_email_failure_limiter.check(&ip_email_key);
            drop(
                self.repo
                    .record_failed_login(user.id, MAX_FAILED_LOGIN_ATTEMPTS, ACCOUNT_LOCK_MINUTES)
                    .await,
            );
            self.audit
                .record(NewAuditEvent {
                    actor_id: Some(user.id),
                    actor_type: AuditActorType::User,
                    action: "auth.login_failed".to_owned(),
                    resource_type: "user".to_owned(),
                    resource_id: Some(user.id.to_string()),
                    summary: json!({ "previous_failures": user.failed_login_count }),
                    request_id,
                })
                .await;
            return Err(AppError::Unauthorized(
                "Email atau kata sandi tidak valid.".to_owned(),
            ));
        }

        // Enforce per-(IP, email) brute-force cooldown without locking out legitimate admins on other IPs.
        if !self.ip_email_failure_limiter.check(&ip_email_key) {
            return Err(AppError::TooManyRequests(
                "Terlalu banyak percobaan gagal dari jaringan ini. Coba lagi nanti.".to_owned(),
            ));
        }

        // Check `is_active` only after verifying password to avoid user enumeration (L1).
        if !user.is_active {
            return Err(AppError::Forbidden("Akun dinonaktifkan.".to_owned()));
        }

        if user.failed_login_count > 0 || user.locked_until.is_some() {
            drop(self.repo.reset_failed_logins(user.id).await);
        }

        let issued = self.issue_token_pair(user, Uuid::new_v4()).await?;
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(issued.user.id),
                actor_type: AuditActorType::User,
                action: "auth.login".to_owned(),
                resource_type: "user".to_owned(),
                resource_id: Some(issued.user.id.to_string()),
                summary: json!({ "roles": issued.user.roles }),
                request_id,
            })
            .await;

        Ok(issued)
    }

    pub async fn refresh(
        &self,
        refresh_token: &str,
        request_id: Option<String>,
    ) -> Result<IssuedTokens, AppError> {
        let trimmed = refresh_token.trim();
        if trimmed.is_empty() || trimmed.len() > MAX_OPAQUE_TOKEN_LEN || has_null_byte(trimmed) {
            return Err(AppError::Unauthorized(
                "Refresh token tidak valid.".to_owned(),
            ));
        }
        let token_hash = hash_secret_token(trimmed);
        let record = self
            .repo
            .find_refresh_token(&token_hash)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::Unauthorized("Refresh token tidak valid.".to_owned()))?;

        // Reuse detection: presenting a previously revoked token signals potential theft.
        // Allow a short 5s grace window returning 409 for harmless multi-tab concurrent refresh races (#68).
        if let Some(revoked_at) = record.revoked_at {
            let elapsed = (Utc::now() - revoked_at).num_seconds();
            if elapsed < REFRESH_RACE_GRACE_SECS {
                return Err(AppError::Conflict(
                    "Sesi sedang diperbarui oleh tab lain. Silakan coba lagi sebentar.".to_owned(),
                ));
            }
            drop(self.repo.revoke_refresh_family(record.family_id).await);
            self.audit
                .record(NewAuditEvent {
                    actor_id: Some(record.user_id),
                    actor_type: AuditActorType::User,
                    action: "auth.refresh_reuse_detected".to_owned(),
                    resource_type: "refresh_token_family".to_owned(),
                    resource_id: Some(record.family_id.to_string()),
                    summary: json!({ "family_revoked": true }),
                    request_id,
                })
                .await;
            return Err(AppError::Unauthorized(
                "Sesi tidak aman terdeteksi dan seluruh sesi terkait telah dicabut. Silakan masuk ulang."
                    .to_owned(),
            ));
        }

        if Utc::now() > record.expires_at {
            return Err(AppError::Unauthorized(
                "Refresh token telah kedaluwarsa.".to_owned(),
            ));
        }

        let user = self
            .repo
            .find_user_by_id(record.user_id)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::Unauthorized("Pengguna tidak ditemukan.".to_owned()))?;

        if !user.is_active {
            return Err(AppError::Forbidden("Akun dinonaktifkan.".to_owned()));
        }

        let issued = self
            .rotate_token_pair(user, record.id, record.family_id)
            .await?;
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(issued.user.id),
                actor_type: AuditActorType::User,
                action: "auth.refresh".to_owned(),
                resource_type: "user".to_owned(),
                resource_id: Some(issued.user.id.to_string()),
                summary: json!({}),
                request_id,
            })
            .await;

        Ok(issued)
    }

    pub async fn logout(&self, refresh_token: &str) -> Result<(), AppError> {
        let trimmed = refresh_token.trim();
        if trimmed.is_empty() || trimmed.len() > MAX_OPAQUE_TOKEN_LEN || has_null_byte(trimmed) {
            return Ok(());
        }
        let token_hash = hash_secret_token(trimmed);
        if let Some(record) = self
            .repo
            .find_refresh_token(&token_hash)
            .await
            .map_err(AppError::Internal)?
        {
            self.repo
                .revoke_refresh_family(record.family_id)
                .await
                .map_err(AppError::Internal)?;
            drop(self.repo.bump_token_version(record.user_id).await);
        }
        Ok(())
    }

    pub async fn verify_access_token_live(&self, token: &str) -> Result<AuthPrincipal, AppError> {
        let mut validation = Validation::new(Algorithm::HS256);
        validation.set_issuer(&[self.jwt_issuer.as_str()]);
        validation.set_audience(&[JWT_AUDIENCE]);
        let data = decode::<TokenClaims>(
            token,
            &DecodingKey::from_secret(self.jwt_secret.as_bytes()),
            &validation,
        )
        .map_err(|_| {
            AppError::Unauthorized("Token akses tidak valid atau kedaluwarsa.".to_owned())
        })?;

        let user = self
            .repo
            .find_user_by_id(data.claims.sub)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::Unauthorized("Sesi pengguna tidak ditemukan.".to_owned()))?;
        if !user.is_active {
            return Err(AppError::Forbidden("Akun dinonaktifkan.".to_owned()));
        }
        if data.claims.ver != user.token_version {
            return Err(AppError::Unauthorized(
                "Sesi telah dicabut. Silakan masuk ulang.".to_owned(),
            ));
        }
        Ok(AuthPrincipal {
            id: user.id,
            email: Some(user.email),
            name: user.full_name,
            is_api_key: false,
            roles: user.roles,
            permissions: user.permissions,
        })
    }

    pub async fn list_active_users(&self) -> Result<Vec<UserBrief>, AppError> {
        self.repo
            .list_users_brief()
            .await
            .map_err(AppError::Internal)
    }

    pub async fn user_exists_active(&self, id: Uuid) -> Result<bool, String> {
        Ok(self
            .repo
            .find_user_by_id(id)
            .await?
            .is_some_and(|u| u.is_active))
    }

    pub async fn purge_expired_refresh_tokens(&self) -> Result<u64, String> {
        self.repo.purge_expired_refresh_tokens().await
    }

    pub async fn verify_api_key(&self, raw_key: &str) -> Result<AuthPrincipal, AppError> {
        let trimmed = raw_key.trim();
        if trimmed.is_empty() || trimmed.len() > MAX_OPAQUE_TOKEN_LEN || has_null_byte(trimmed) {
            return Err(AppError::Unauthorized("API key tidak valid.".to_owned()));
        }
        let key_hash = hash_secret_token(trimmed);
        let record = self
            .repo
            .find_api_key_by_hash(&key_hash)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::Unauthorized("API key tidak valid.".to_owned()))?;

        if !record.is_active {
            return Err(AppError::Forbidden("API key dinonaktifkan.".to_owned()));
        }
        if let Some(expires_at) = record.expires_at {
            if Utc::now() > expires_at {
                return Err(AppError::Unauthorized(
                    "API key telah kedaluwarsa.".to_owned(),
                ));
            }
        }
        if self.api_key_touch_limiter.check(&record.id.to_string()) {
            drop(self.repo.touch_api_key(record.id).await);
        }

        Ok(AuthPrincipal {
            id: record.id,
            email: None,
            name: record.name,
            is_api_key: true,
            roles: vec!["api_key".to_owned()],
            permissions: record.scopes,
        })
    }

    async fn issue_token_pair(
        &self,
        user: UserRecord,
        family_id: Uuid,
    ) -> Result<IssuedTokens, AppError> {
        let now = Utc::now();
        let iat = usize::try_from(now.timestamp().max(0)).unwrap_or(0);
        let ttl = i64::try_from(self.jwt_access_ttl_secs).unwrap_or(900);
        let exp = usize::try_from((now + Duration::seconds(ttl)).timestamp().max(0)).unwrap_or(0);

        let claims = TokenClaims {
            sub: user.id,
            email: user.email.clone(),
            name: user.full_name.clone(),
            roles: user.roles.clone(),
            permissions: user.permissions.clone(),
            iss: (*self.jwt_issuer).clone(),
            aud: Some(JWT_AUDIENCE.to_owned()),
            jti: Some(Uuid::new_v4()),
            ver: user.token_version,
            iat,
            exp,
        };

        let access_token = encode(
            &Header::new(Algorithm::HS256),
            &claims,
            &EncodingKey::from_secret(self.jwt_secret.as_bytes()),
        )
        .map_err(|e| AppError::Internal(e.to_string()))?;

        let refresh_token = generate_opaque_token();
        let token_hash = hash_secret_token(&refresh_token);
        let expires_at = now + Duration::days(self.refresh_token_ttl_days.max(1));

        self.repo
            .insert_refresh_token(Uuid::new_v4(), family_id, user.id, &token_hash, expires_at)
            .await
            .map_err(AppError::Internal)?;

        Ok(IssuedTokens {
            access_token,
            refresh_token,
            expires_in_secs: self.jwt_access_ttl_secs,
            user,
        })
    }

    async fn rotate_token_pair(
        &self,
        user: UserRecord,
        old_token_id: Uuid,
        family_id: Uuid,
    ) -> Result<IssuedTokens, AppError> {
        let now = Utc::now();
        let iat = usize::try_from(now.timestamp().max(0)).unwrap_or(0);
        let ttl = i64::try_from(self.jwt_access_ttl_secs).unwrap_or(900);
        let exp = usize::try_from((now + Duration::seconds(ttl)).timestamp().max(0)).unwrap_or(0);

        let claims = TokenClaims {
            sub: user.id,
            email: user.email.clone(),
            name: user.full_name.clone(),
            roles: user.roles.clone(),
            permissions: user.permissions.clone(),
            iss: (*self.jwt_issuer).clone(),
            aud: Some(JWT_AUDIENCE.to_owned()),
            jti: Some(Uuid::new_v4()),
            ver: user.token_version,
            iat,
            exp,
        };

        let access_token = encode(
            &Header::new(Algorithm::HS256),
            &claims,
            &EncodingKey::from_secret(self.jwt_secret.as_bytes()),
        )
        .map_err(|e| AppError::Internal(e.to_string()))?;

        let refresh_token = generate_opaque_token();
        let token_hash = hash_secret_token(&refresh_token);
        let expires_at = now + Duration::days(self.refresh_token_ttl_days.max(1));

        let rotated = self
            .repo
            .rotate_refresh_token(
                old_token_id,
                Uuid::new_v4(),
                family_id,
                user.id,
                &token_hash,
                expires_at,
            )
            .await
            .map_err(AppError::Internal)?;
        if !rotated {
            return Err(AppError::Conflict(
                "Sesi sedang diperbarui oleh tab lain. Silakan coba lagi sebentar.".to_owned(),
            ));
        }

        Ok(IssuedTokens {
            access_token,
            refresh_token,
            expires_in_secs: self.jwt_access_ttl_secs,
            user,
        })
    }
}

/// Hash a password using Argon2id with a CSPRNG salt.
pub fn hash_password(password: &str) -> Result<String, String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| e.to_string())
}

/// Verify a password against an Argon2id PHC string.
#[must_use]
pub fn verify_password(password: &str, hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

/// Compute SHA-256 hex digest for refresh tokens and API keys before storing in PostgreSQL.
#[must_use]
pub fn hash_secret_token(raw: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(raw.as_bytes());
    hex::encode(hasher.finalize())
}

fn generate_opaque_token() -> String {
    let mut bytes = [0_u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn argon2id_hash_and_verify() {
        let hash = hash_password("RahasiaKuat123!").expect("hash should succeed");
        assert!(verify_password("RahasiaKuat123!", &hash));
        assert!(!verify_password("SalahPassword", &hash));
    }

    #[test]
    fn opaque_token_hash_is_deterministic_hex() {
        let h1 = hash_secret_token("abc");
        let h2 = hash_secret_token("abc");
        assert_eq!(h1, h2);
        assert_eq!(h1.len(), 64);
    }
}
