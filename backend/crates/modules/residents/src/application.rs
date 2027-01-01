//! Application service layer for MyTKI resident auth, invitations, occupancy authorization,
//! device session tracking, staff-reviewed identity changes (`M-17`), and UU PDP rights.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use chrono::{DateTime, Utc};
use hmac::{Hmac, Mac};
use rand::rngs::OsRng;
use rand::RngCore;
use serde_json::json;
use sha2::Sha256;
use subtle::ConstantTimeEq;
use tki_http_common::AppError;
use tokio::sync::Mutex;
use uuid::Uuid;

use crate::domain::{
    mask_value, normalize_email, normalize_id_phone, validate_clean_text, validate_cluster_slug,
    validate_password, ActivateAccountRequest, AdminCreateInvitationRequest,
    AdminCreateInvitationResponse, AdminCreateOccupancyRequest, AdminReviewClaimRequest,
    AdminReviewIdentityRequest, AdminSuspendRequest, AdminUpdateOccupancyRequest,
    ChangePasswordRequest, CreateDeletionRequest, CreateIdentityChangeRequest,
    CreateUnitClaimRequest, DeletionRequestRecord, DeviceSessionView, ForgotPasswordRequest,
    IdentityChangeRecord, IdentityProvider, InvitationSummary, NeutralMessageResponse,
    NewResidentAuditEvent, RegisterRequest, ResendOtpRequest, ResidentAuditEntry,
    ResidentAuthResponse, ResidentExportResponse, ResidentLoginRequest, ResidentLogoutRequest,
    ResidentMeResponse, ResidentPreferences, ResidentPrincipal, ResidentRefreshRequest,
    ResidentTier, ResidentUnitView, ResidentsRepository, ResetPasswordRequest, TokenVerifier,
    UnitClaimRecord, UpdateDeviceTokenRequest, UpdatePreferencesRequest, VerifyOtpRequest,
};

type HmacSha256 = Hmac<Sha256>;

const INVITE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITE_CODE_LEN: usize = 10;
const MAX_LOCKOUT_ENTRIES: usize = 10_000;
const IP_EMAIL_FAIL_LIMIT: u32 = 5;
const GLOBAL_EMAIL_FAIL_LIMIT_1: u32 = 15;
const GLOBAL_EMAIL_FAIL_LIMIT_2: u32 = 25;

#[derive(Default)]
struct LoginFailState {
    count: u32,
    locked_until: Option<Instant>,
    last_seen: Option<Instant>,
}

struct LockoutTracker {
    per_ip_email: HashMap<String, LoginFailState>,
    per_email: HashMap<String, LoginFailState>,
}

impl LockoutTracker {
    fn new() -> Self {
        Self {
            per_ip_email: HashMap::new(),
            per_email: HashMap::new(),
        }
    }

    fn prune(&mut self, now: Instant) {
        if self.per_ip_email.len() > MAX_LOCKOUT_ENTRIES {
            self.per_ip_email.retain(|_, v| {
                v.last_seen
                    .is_some_and(|ts| now.duration_since(ts) < Duration::from_secs(3600))
            });
        }
        if self.per_email.len() > MAX_LOCKOUT_ENTRIES {
            self.per_email.retain(|_, v| {
                v.last_seen
                    .is_some_and(|ts| now.duration_since(ts) < Duration::from_secs(3600))
            });
        }
    }

    fn check_locked(&self, ip_key: &str, email: &str, now: Instant) -> Option<u64> {
        let pair_key = format!("{ip_key}:{email}");
        let pair_wait = self
            .per_ip_email
            .get(&pair_key)
            .and_then(|s| s.locked_until)
            .filter(|until| *until > now)
            .map(|until| until.duration_since(now).as_secs().max(1));
        let global_wait = self
            .per_email
            .get(email)
            .and_then(|s| s.locked_until)
            .filter(|until| *until > now)
            .map(|until| until.duration_since(now).as_secs().max(1));
        match (pair_wait, global_wait) {
            (Some(a), Some(b)) => Some(a.max(b)),
            (Some(a), None) | (None, Some(a)) => Some(a),
            (None, None) => None,
        }
    }

    fn record_failure(&mut self, ip_key: &str, email: &str, now: Instant) {
        self.prune(now);
        let pair_key = format!("{ip_key}:{email}");
        let pair = self.per_ip_email.entry(pair_key).or_default();
        pair.count = pair.count.saturating_add(1);
        pair.last_seen = Some(now);
        if pair.count >= IP_EMAIL_FAIL_LIMIT {
            pair.locked_until = Some(now + Duration::from_secs(15 * 60));
        }

        let global = self.per_email.entry(email.to_owned()).or_default();
        global.count = global.count.saturating_add(1);
        global.last_seen = Some(now);
        if global.count >= GLOBAL_EMAIL_FAIL_LIMIT_2 {
            global.locked_until = Some(now + Duration::from_secs(60 * 60));
        } else if global.count >= GLOBAL_EMAIL_FAIL_LIMIT_1 {
            global.locked_until = Some(now + Duration::from_secs(15 * 60));
        }
    }

    fn clear_success(&mut self, ip_key: &str, email: &str) {
        let pair_key = format!("{ip_key}:{email}");
        self.per_ip_email.remove(&pair_key);
        self.per_email.remove(email);
    }
}

#[derive(Clone)]
pub struct ResidentsService {
    repo: Arc<dyn ResidentsRepository>,
    verifier: Arc<dyn TokenVerifier>,
    idp: Arc<dyn IdentityProvider>,
    invite_pepper: Arc<str>,
    allow_self_signup: bool,
    lockouts: Arc<Mutex<LockoutTracker>>,
}

impl ResidentsService {
    #[must_use]
    pub fn new(
        repo: Arc<dyn ResidentsRepository>,
        verifier: Arc<dyn TokenVerifier>,
        idp: Arc<dyn IdentityProvider>,
        invite_pepper: String,
        allow_self_signup: bool,
    ) -> Self {
        Self {
            repo,
            verifier,
            idp,
            invite_pepper: Arc::from(invite_pepper.as_str()),
            allow_self_signup,
            lockouts: Arc::new(Mutex::new(LockoutTracker::new())),
        }
    }

    #[must_use]
    pub fn compute_invite_hash(&self, invitation_id: Uuid, email_lower: &str, code: &str) -> String {
        let normalized_code = code.trim().to_ascii_uppercase();
        let Ok(mut mac) = HmacSha256::new_from_slice(self.invite_pepper.as_bytes()) else {
            return String::new();
        };
        let msg = format!("{invitation_id}:{email_lower}:{normalized_code}");
        mac.update(msg.as_bytes());
        hex::encode(mac.finalize().into_bytes())
    }

    #[must_use]
    pub fn generate_invite_code() -> String {
        let mut bytes = [0u8; INVITE_CODE_LEN];
        OsRng.fill_bytes(&mut bytes);
        let mut out = String::with_capacity(INVITE_CODE_LEN);
        for b in bytes {
            let idx = (b as usize) % INVITE_ALPHABET.len();
            if let Some(&ch) = INVITE_ALPHABET.get(idx) {
                out.push(ch as char);
            }
        }
        out
    }

    #[allow(clippy::too_many_arguments)]
    async fn audit(
        &self,
        actor_id: Option<Uuid>,
        actor_kind: &'static str,
        action: &'static str,
        resource_type: &'static str,
        resource_id: Option<String>,
        summary: serde_json::Value,
        ip_masked: Option<String>,
        request_id: Option<String>,
    ) {
        let ev = NewResidentAuditEvent {
            actor_id,
            actor_kind,
            action,
            resource_type,
            resource_id,
            summary,
            ip_masked,
            request_id,
        };
        if let Err(err) = self.repo.append_audit(&ev).await {
            tracing::warn!(error = %err, action, "gagal mencatat residents_audit.logs");
        }
    }

    async fn build_me_response(&self, profile_id: Uuid) -> Result<ResidentMeResponse, AppError> {
        let profile = self
            .repo
            .get_profile(profile_id)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::Unauthorized("Profil penghuni tidak ditemukan.".to_owned()))?;
        let today = Utc::now().date_naive();
        let units = self
            .repo
            .list_active_units(profile_id, today)
            .await
            .map_err(AppError::Internal)?;
        let active_units_count = units.len();
        Ok(ResidentMeResponse {
            unit_verified: active_units_count > 0,
            active_units_count,
            profile,
        })
    }

    /// Authenticate a Supabase JWT and enforce live account status, revocation timestamp,
    /// and optional device-binding revocation (`M-02` + Supabase citation `[3]`).
    pub async fn authenticate(
        &self,
        bearer_token: &str,
        device_id: Option<Uuid>,
    ) -> Result<ResidentPrincipal, AppError> {
        let claims = self.verifier.verify_access_token(bearer_token).await?;
        let profile = self
            .repo
            .get_profile(claims.user_id)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::Unauthorized("Sesi penghuni tidak valid.".to_owned()))?;

        if profile.deleted_at.is_some() || profile.status != "active" {
            return Err(AppError::Forbidden(
                "Akun penghuni tidak aktif. Hubungi pengelola.".to_owned(),
            ));
        }

        if let Some(revoked_before) = profile.token_revoked_before {
            let issued_at = DateTime::from_timestamp(claims.issued_at, 0);
            if issued_at.is_some_and(|iat| iat < revoked_before) {
                return Err(AppError::Unauthorized(
                    "Sesi telah dicabut. Silakan masuk kembali.".to_owned(),
                ));
            }
        }

        if let Some(dev_id) = device_id {
            let revoked = self
                .repo
                .is_device_revoked(profile.id, dev_id)
                .await
                .map_err(AppError::Internal)?;
            if revoked {
                return Err(AppError::Unauthorized(
                    "Perangkat ini telah dikeluarkan. Silakan masuk kembali.".to_owned(),
                ));
            }
        }

        let tier = ResidentTier::parse(&profile.tier).unwrap_or(ResidentTier::AccountVerified);
        Ok(ResidentPrincipal {
            profile_id: profile.id,
            email: profile.email,
            full_name: profile.full_name,
            tier,
            device_id,
            aal: claims.aal,
        })
    }

    /// Staff-invited resident activation flow (`M-01`).
    pub async fn activate(
        &self,
        req: ActivateAccountRequest,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<ResidentAuthResponse, AppError> {
        let email = normalize_email(&req.email)?;
        let invite_code = validate_clean_text("Kode undangan", &req.invite_code, 6, 32)?
            .to_ascii_uppercase();
        let privacy_ver = validate_clean_text("Versi privasi", &req.accept_privacy_version, 1, 32)?;
        let terms_ver = validate_clean_text("Versi syarat", &req.accept_terms_version, 1, 32)?;

        let invitation = self
            .repo
            .find_pending_invitation_for_update(&email)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| {
                AppError::Unauthorized("Undangan tidak valid atau sudah kedaluwarsa.".to_owned())
            })?;

        if invitation.accepted_at.is_some()
            || invitation.revoked_at.is_some()
            || invitation.expires_at <= Utc::now()
            || invitation.attempts >= invitation.max_attempts
        {
            return Err(AppError::Unauthorized(
                "Undangan tidak valid atau sudah kedaluwarsa.".to_owned(),
            ));
        }

        // Atomic increment BEFORE constant-time MAC compare eliminates parallel brute-force races.
        let attempts_after = self
            .repo
            .increment_invitation_attempts(invitation.id)
            .await
            .map_err(AppError::Internal)?;
        if attempts_after > invitation.max_attempts {
            return Err(AppError::Unauthorized(
                "Undangan tidak valid atau sudah kedaluwarsa.".to_owned(),
            ));
        }

        let expected = self.compute_invite_hash(invitation.id, &email, &invite_code);
        let matches = expected
            .as_bytes()
            .ct_eq(invitation.code_hash.as_bytes())
            .unwrap_u8()
            == 1;
        if !matches {
            self.audit(
                None,
                "resident",
                "resident.activate.failed",
                "invitation",
                Some(invitation.id.to_string()),
                json!({ "reason": "invalid_code", "attempts": attempts_after }),
                Some(ip_masked.to_owned()),
                request_id,
            )
            .await;
            return Err(AppError::Unauthorized(
                "Undangan tidak valid atau sudah kedaluwarsa.".to_owned(),
            ));
        }

        let full_name = match req.full_name.as_deref() {
            Some(v) if !v.trim().is_empty() => validate_clean_text("Nama lengkap", v, 2, 120)?,
            _ => invitation.full_name.clone(),
        };
        validate_password(&req.password, &email, Some(&full_name))?;
        let phone = match req.phone_e164.as_deref() {
            Some(raw) if !raw.trim().is_empty() => Some(normalize_id_phone(raw)?),
            _ => invitation.phone_e164.clone(),
        };

        let user_id = self
            .idp
            .admin_create_confirmed_user(&email, &req.password, &full_name)
            .await?;

        if let Err(err) = self
            .repo
            .complete_activation_tx(
                &invitation,
                user_id,
                &email,
                &full_name,
                phone.as_deref(),
                &req.device,
                ip_masked,
                &privacy_ver,
                &terms_ver,
            )
            .await
        {
            // Compensating rollback avoids orphaned Supabase Auth users.
            if let Err(del_err) = self.idp.admin_delete_user(user_id).await {
                tracing::warn!(error = %del_err, %user_id, "rollback admin_delete_user gagal");
            }
            return Err(AppError::Internal(err));
        }

        let tokens = self.idp.sign_in_with_password(&email, &req.password).await?;
        let resident = self.build_me_response(user_id).await?;
        self.audit(
            Some(user_id),
            "resident",
            "resident.activate.success",
            "profile",
            Some(user_id.to_string()),
            json!({ "unit_id": invitation.unit_id, "relation": invitation.relation }),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;

        Ok(ResidentAuthResponse {
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            token_type: "Bearer",
            expires_in: tokens.expires_in,
            resident,
        })
    }

    /// Optional controlled self-signup (`RESIDENT_ALLOW_SELF_SIGNUP=true` only).
    pub async fn register(
        &self,
        req: RegisterRequest,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<NeutralMessageResponse, AppError> {
        if !self.allow_self_signup {
            return Err(AppError::Forbidden(
                "Pendaftaran mandiri sedang dinonaktifkan. Gunakan undangan aktivasi dari pengelola."
                    .to_owned(),
            ));
        }
        let email = normalize_email(&req.email)?;
        let full_name = validate_clean_text("Nama lengkap", &req.full_name, 2, 120)?;
        let _ = validate_clean_text("Versi privasi", &req.accept_privacy_version, 1, 32)?;
        let _ = validate_clean_text("Versi syarat", &req.accept_terms_version, 1, 32)?;
        validate_password(&req.password, &email, Some(&full_name))?;
        if let Some(phone) = req.phone_e164.as_deref() {
            if !phone.trim().is_empty() {
                let _ = normalize_id_phone(phone)?;
            }
        }

        self.idp.sign_up(&email, &req.password, &full_name).await?;
        self.audit(
            None,
            "resident",
            "resident.register.requested",
            "profile",
            None,
            json!({ "email_masked": mask_value("email", &email) }),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;

        Ok(NeutralMessageResponse {
            message: "Jika email memenuhi syarat, kode verifikasi telah dikirim ke kotak masuk Anda."
                .to_owned(),
        })
    }

    pub async fn verify_otp(
        &self,
        req: VerifyOtpRequest,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<ResidentAuthResponse, AppError> {
        if !self.allow_self_signup {
            return Err(AppError::Forbidden(
                "Verifikasi pendaftaran mandiri sedang dinonaktifkan.".to_owned(),
            ));
        }
        let email = normalize_email(&req.email)?;
        let otp = validate_clean_text("Kode OTP", &req.otp_code, 6, 8)?;
        if !otp.bytes().all(|b| b.is_ascii_digit()) {
            return Err(AppError::BadRequest(
                "Kode OTP hanya boleh berisi angka.".to_owned(),
            ));
        }

        let tokens = self.idp.verify_email_otp(&email, &otp, "signup").await?;
        let display_name = email.split('@').next().unwrap_or("Penghuni TKI");
        let _ = self
            .repo
            .ensure_profile_for_verified_user(tokens.user_id, &email, display_name, None)
            .await
            .map_err(AppError::Internal)?;

        if let Some(device) = req.device.as_ref() {
            self.repo
                .upsert_device(tokens.user_id, device, ip_masked)
                .await
                .map_err(AppError::Internal)?;
        }

        let resident = self.build_me_response(tokens.user_id).await?;
        self.audit(
            Some(tokens.user_id),
            "resident",
            "resident.verify_otp.success",
            "profile",
            Some(tokens.user_id.to_string()),
            json!({}),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;

        Ok(ResidentAuthResponse {
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            token_type: "Bearer",
            expires_in: tokens.expires_in,
            resident,
        })
    }

    pub async fn resend_otp(&self, req: ResendOtpRequest) -> Result<NeutralMessageResponse, AppError> {
        if !self.allow_self_signup {
            return Err(AppError::Forbidden(
                "Pendaftaran mandiri sedang dinonaktifkan.".to_owned(),
            ));
        }
        let email = normalize_email(&req.email)?;
        self.idp.resend_signup_otp(&email).await?;
        Ok(NeutralMessageResponse {
            message: "Jika email belum terverifikasi, kode baru telah dikirim.".to_owned(),
        })
    }

    pub async fn login(
        &self,
        req: ResidentLoginRequest,
        ip_key: &str,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<ResidentAuthResponse, AppError> {
        let email = normalize_email(&req.email)?;
        if req.password.is_empty() || req.password.len() > 256 {
            return Err(AppError::Unauthorized(
                "Email atau kata sandi tidak sesuai.".to_owned(),
            ));
        }

        if let Some(wait_secs) = self.lockouts.lock().await.check_locked(ip_key, &email, Instant::now()) {
            return Err(AppError::TooManyRequests(format!(
                "Terlalu banyak percobaan masuk. Coba lagi dalam {wait_secs} detik."
            )));
        }

        let tokens = match self.idp.sign_in_with_password(&email, &req.password).await {
            Ok(tok) => tok,
            Err(AppError::Unauthorized(msg)) => {
                self.lockouts
                    .lock()
                    .await
                    .record_failure(ip_key, &email, Instant::now());
                self.audit(
                    None,
                    "resident",
                    "resident.login.failed",
                    "profile",
                    None,
                    json!({ "email_masked": mask_value("email", &email) }),
                    Some(ip_masked.to_owned()),
                    request_id,
                )
                .await;
                return Err(AppError::Unauthorized(msg));
            }
            Err(other) => return Err(other),
        };

        let profile = self
            .repo
            .get_profile(tokens.user_id)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| {
                AppError::Forbidden("Akun belum diaktifkan pada layanan penghuni.".to_owned())
            })?;

        if profile.deleted_at.is_some() || profile.status != "active" {
            if let Err(out_err) = self.idp.sign_out_local(&tokens.access_token).await {
                tracing::warn!(error = %out_err, "sign_out_local pada akun nonaktif gagal");
            }
            return Err(AppError::Forbidden(
                "Akun penghuni tidak aktif. Hubungi pengelola.".to_owned(),
            ));
        }

        self.lockouts.lock().await.clear_success(ip_key, &email);
        self.repo
            .upsert_device(profile.id, &req.device, ip_masked)
            .await
            .map_err(AppError::Internal)?;

        let resident = self.build_me_response(profile.id).await?;
        self.audit(
            Some(profile.id),
            "resident",
            "resident.login.success",
            "device",
            Some(req.device.device_id.to_string()),
            json!({ "platform": req.device.platform.as_str() }),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;

        Ok(ResidentAuthResponse {
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            token_type: "Bearer",
            expires_in: tokens.expires_in,
            resident,
        })
    }

    pub async fn refresh(
        &self,
        req: ResidentRefreshRequest,
    ) -> Result<ResidentAuthResponse, AppError> {
        let rt = req.refresh_token.trim();
        if rt.is_empty() || rt.len() > 2048 {
            return Err(AppError::Unauthorized(
                "Token penyegaran tidak valid.".to_owned(),
            ));
        }
        let tokens = self.idp.refresh_session(rt).await?;
        let profile = self
            .repo
            .get_profile(tokens.user_id)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::Unauthorized("Sesi penghuni tidak valid.".to_owned()))?;
        if profile.deleted_at.is_some() || profile.status != "active" {
            if let Err(out_err) = self.idp.sign_out_local(&tokens.access_token).await {
                tracing::warn!(error = %out_err, "sign_out_local saat refresh akun nonaktif gagal");
            }
            return Err(AppError::Forbidden("Akun penghuni tidak aktif.".to_owned()));
        }
        let revoked = self
            .repo
            .is_device_revoked(profile.id, req.device_id)
            .await
            .map_err(AppError::Internal)?;
        if revoked {
            if let Err(out_err) = self.idp.sign_out_local(&tokens.access_token).await {
                tracing::warn!(error = %out_err, "sign_out_local saat refresh perangkat dicabut gagal");
            }
            return Err(AppError::Unauthorized(
                "Perangkat ini telah dikeluarkan. Silakan masuk kembali.".to_owned(),
            ));
        }
        let resident = self.build_me_response(profile.id).await?;
        Ok(ResidentAuthResponse {
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            token_type: "Bearer",
            expires_in: tokens.expires_in,
            resident,
        })
    }

    pub async fn forgot_password(
        &self,
        req: ForgotPasswordRequest,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<NeutralMessageResponse, AppError> {
        let email = normalize_email(&req.email)?;
        if let Err(rec_err) = self.idp.send_password_recovery(&email).await {
            tracing::warn!(error = %rec_err, "send_password_recovery gagal (respons tetap netral)");
        }
        self.audit(
            None,
            "resident",
            "resident.forgot_password.requested",
            "profile",
            None,
            json!({ "email_masked": mask_value("email", &email) }),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;
        Ok(NeutralMessageResponse {
            message: "Jika email terdaftar, instruksi pemulihan telah dikirim.".to_owned(),
        })
    }

    pub async fn reset_password(
        &self,
        req: ResetPasswordRequest,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<NeutralMessageResponse, AppError> {
        let email = normalize_email(&req.email)?;
        let otp = validate_clean_text("Kode OTP", &req.otp_code, 6, 8)?;
        if !otp.bytes().all(|b| b.is_ascii_digit()) {
            return Err(AppError::BadRequest(
                "Kode pemulihan hanya boleh berisi angka.".to_owned(),
            ));
        }
        validate_password(&req.new_password, &email, None)?;

        let tokens = self.idp.verify_email_otp(&email, &otp, "recovery").await?;
        self.idp
            .admin_update_password(tokens.user_id, &req.new_password)
            .await?;
        self.repo
            .revoke_all_devices_and_bump(tokens.user_id, None)
            .await
            .map_err(AppError::Internal)?;
        self.idp.admin_logout_global(tokens.user_id).await?;
        self.audit(
            Some(tokens.user_id),
            "resident",
            "resident.reset_password.success",
            "profile",
            Some(tokens.user_id.to_string()),
            json!({}),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;
        Ok(NeutralMessageResponse {
            message: "Kata sandi diperbarui. Silakan masuk kembali di perangkat Anda.".to_owned(),
        })
    }

    pub async fn logout(
        &self,
        principal: &ResidentPrincipal,
        access_token: &str,
        req: ResidentLogoutRequest,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if let Some(dev_id) = req.device_id.or(principal.device_id) {
            let _ = self
                .repo
                .revoke_device(principal.profile_id, dev_id)
                .await
                .map_err(AppError::Internal)?;
        }
        self.idp.sign_out_local(access_token).await?;
        self.audit(
            Some(principal.profile_id),
            "resident",
            "resident.logout",
            "profile",
            Some(principal.profile_id.to_string()),
            json!({}),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn logout_all(
        &self,
        principal: &ResidentPrincipal,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        self.repo
            .revoke_all_devices_and_bump(principal.profile_id, None)
            .await
            .map_err(AppError::Internal)?;
        self.idp.admin_logout_global(principal.profile_id).await?;
        self.audit(
            Some(principal.profile_id),
            "resident",
            "resident.logout_all",
            "profile",
            Some(principal.profile_id.to_string()),
            json!({}),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn me(&self, principal: &ResidentPrincipal) -> Result<ResidentMeResponse, AppError> {
        self.build_me_response(principal.profile_id).await
    }

    pub async fn my_units(&self, principal: &ResidentPrincipal) -> Result<Vec<ResidentUnitView>, AppError> {
        let today = Utc::now().date_naive();
        self.repo
            .list_active_units(principal.profile_id, today)
            .await
            .map_err(AppError::Internal)
    }

    /// Reusable OWASP API1 BOLA guard enforcing active occupancy within validity window (`M-05`).
    pub async fn require_unit_access(
        &self,
        principal: &ResidentPrincipal,
        unit_id: Uuid,
    ) -> Result<ResidentUnitView, AppError> {
        let today = Utc::now().date_naive();
        self.repo
            .get_active_unit(principal.profile_id, unit_id, today)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::NotFound("Unit tidak ditemukan.".to_owned()))
    }

    pub async fn change_password(
        &self,
        principal: &ResidentPrincipal,
        req: ChangePasswordRequest,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<NeutralMessageResponse, AppError> {
        validate_password(&req.new_password, &principal.email, Some(&principal.full_name))?;
        // Step-up verification of current password via Supabase Auth.
        let _ = self
            .idp
            .sign_in_with_password(&principal.email, &req.current_password)
            .await
            .map_err(|_| AppError::Unauthorized("Kata sandi saat ini tidak sesuai.".to_owned()))?;
        self.idp
            .admin_update_password(principal.profile_id, &req.new_password)
            .await?;
        self.repo
            .revoke_all_devices_and_bump(principal.profile_id, None)
            .await
            .map_err(AppError::Internal)?;
        self.idp.admin_logout_global(principal.profile_id).await?;
        self.audit(
            Some(principal.profile_id),
            "resident",
            "resident.password.changed",
            "profile",
            Some(principal.profile_id.to_string()),
            json!({}),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;
        Ok(NeutralMessageResponse {
            message: "Kata sandi berhasil diubah. Silakan masuk kembali.".to_owned(),
        })
    }

    pub async fn list_sessions(
        &self,
        principal: &ResidentPrincipal,
    ) -> Result<Vec<DeviceSessionView>, AppError> {
        self.repo
            .list_active_devices(principal.profile_id)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn revoke_session(
        &self,
        principal: &ResidentPrincipal,
        device_id: Uuid,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        let removed = self
            .repo
            .revoke_device(principal.profile_id, device_id)
            .await
            .map_err(AppError::Internal)?;
        if !removed {
            return Err(AppError::NotFound("Perangkat tidak ditemukan.".to_owned()));
        }
        self.audit(
            Some(principal.profile_id),
            "resident",
            "resident.device.revoked",
            "device",
            Some(device_id.to_string()),
            json!({}),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn update_device_token(
        &self,
        principal: &ResidentPrincipal,
        req: UpdateDeviceTokenRequest,
    ) -> Result<(), AppError> {
        if let Some(tok) = req.fcm_token.as_deref() {
            if tok.len() > 4096 || tok.as_bytes().contains(&0) {
                return Err(AppError::BadRequest("Token perangkat tidak valid.".to_owned()));
            }
        }
        let updated = self
            .repo
            .update_device_token(principal.profile_id, &req)
            .await
            .map_err(AppError::Internal)?;
        if !updated {
            return Err(AppError::NotFound("Perangkat tidak ditemukan atau sudah dicabut.".to_owned()));
        }
        Ok(())
    }

    pub async fn get_preferences(
        &self,
        principal: &ResidentPrincipal,
    ) -> Result<ResidentPreferences, AppError> {
        self.repo
            .get_preferences(principal.profile_id)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn update_preferences(
        &self,
        principal: &ResidentPrincipal,
        req: UpdatePreferencesRequest,
    ) -> Result<ResidentPreferences, AppError> {
        self.repo
            .upsert_preferences(principal.profile_id, &req)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn list_my_unit_claims(
        &self,
        principal: &ResidentPrincipal,
    ) -> Result<Vec<UnitClaimRecord>, AppError> {
        self.repo
            .list_my_unit_claims(principal.profile_id)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn create_unit_claim(
        &self,
        principal: &ResidentPrincipal,
        mut req: CreateUnitClaimRequest,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<UnitClaimRecord, AppError> {
        req.cluster_slug = validate_cluster_slug(&req.cluster_slug)?;
        req.block = validate_clean_text("Blok", &req.block, 1, 32)?;
        req.house_number = validate_clean_text("Nomor rumah", &req.house_number, 1, 32)?;
        req.contact_phone_e164 = normalize_id_phone(&req.contact_phone_e164)?;
        if let Some(note) = req.note.as_deref() {
            req.note = Some(validate_clean_text("Catatan", note, 0, 500)?);
        }
        if let Some(key) = req.proof_storage_key.as_deref() {
            req.proof_storage_key = Some(validate_clean_text("Kunci bukti", key, 1, 300)?);
        }
        let claim = self
            .repo
            .create_unit_claim(principal.profile_id, &req)
            .await
            .map_err(map_db_conflict)?;
        self.audit(
            Some(principal.profile_id),
            "resident",
            "resident.unit_claim.created",
            "unit_claim",
            Some(claim.id.to_string()),
            json!({ "cluster_slug": claim.cluster_slug, "relation": claim.relation }),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;
        Ok(claim)
    }

    pub async fn list_my_identity_requests(
        &self,
        principal: &ResidentPrincipal,
    ) -> Result<Vec<IdentityChangeRecord>, AppError> {
        self.repo
            .list_my_identity_requests(principal.profile_id)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn create_identity_request(
        &self,
        principal: &ResidentPrincipal,
        req: CreateIdentityChangeRequest,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<IdentityChangeRecord, AppError> {
        let field = req.field_name.as_str();
        let requested_value = match field {
            "email" => normalize_email(&req.requested_value)?,
            "phone_e164" => normalize_id_phone(&req.requested_value)?,
            "full_name" => validate_clean_text("Nama lengkap", &req.requested_value, 2, 120)?,
            _ => validate_clean_text("Nilai baru", &req.requested_value, 2, 254)?,
        };
        let reason = match req.reason.as_deref() {
            Some(r) if !r.trim().is_empty() => Some(validate_clean_text("Alasan", r, 2, 500)?),
            _ => None,
        };
        let profile = self
            .repo
            .get_profile(principal.profile_id)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::NotFound("Profil tidak ditemukan.".to_owned()))?;
        let old_masked = match field {
            "email" => Some(mask_value("email", &profile.email)),
            "full_name" => Some(mask_value("full_name", &profile.full_name)),
            "phone_e164" => profile.phone_e164.as_deref().map(|p| mask_value("phone", p)),
            _ => None,
        };

        let created = self
            .repo
            .create_identity_request(
                principal.profile_id,
                field,
                old_masked.as_deref(),
                &requested_value,
                reason.as_deref(),
            )
            .await
            .map_err(AppError::Internal)?;
        self.audit(
            Some(principal.profile_id),
            "resident",
            "resident.identity_request.created",
            "identity_change_request",
            Some(created.id.to_string()),
            json!({ "field": field }),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;
        Ok(created)
    }

    pub async fn export_my_data(
        &self,
        principal: &ResidentPrincipal,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<ResidentExportResponse, AppError> {
        let profile = self
            .repo
            .get_profile(principal.profile_id)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::NotFound("Profil tidak ditemukan.".to_owned()))?;
        let today = Utc::now().date_naive();
        let units = self
            .repo
            .list_active_units(principal.profile_id, today)
            .await
            .map_err(AppError::Internal)?;
        let preferences = self
            .repo
            .get_preferences(principal.profile_id)
            .await
            .map_err(AppError::Internal)?;
        let sessions = self
            .repo
            .list_active_devices(principal.profile_id)
            .await
            .map_err(AppError::Internal)?;
        let unit_claims = self
            .repo
            .list_my_unit_claims(principal.profile_id)
            .await
            .map_err(AppError::Internal)?;
        let identity_requests = self
            .repo
            .list_my_identity_requests(principal.profile_id)
            .await
            .map_err(AppError::Internal)?;
        let consents = self
            .repo
            .list_consents(principal.profile_id)
            .await
            .map_err(AppError::Internal)?;

        self.audit(
            Some(principal.profile_id),
            "resident",
            "resident.pdp.export",
            "profile",
            Some(principal.profile_id.to_string()),
            json!({}),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;

        Ok(ResidentExportResponse {
            exported_at: Utc::now(),
            profile,
            units,
            preferences,
            sessions,
            unit_claims,
            identity_requests,
            consents,
        })
    }

    pub async fn request_deletion(
        &self,
        principal: &ResidentPrincipal,
        req: CreateDeletionRequest,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<DeletionRequestRecord, AppError> {
        if req.confirm.trim() != "HAPUS-AKUN" {
            return Err(AppError::BadRequest(
                "Ketik HAPUS-AKUN untuk mengonfirmasi penghapusan akun.".to_owned(),
            ));
        }
        let reason = match req.reason.as_deref() {
            Some(r) if !r.trim().is_empty() => Some(validate_clean_text("Alasan", r, 0, 500)?),
            _ => None,
        };
        let _ = self
            .idp
            .sign_in_with_password(&principal.email, &req.current_password)
            .await
            .map_err(|_| AppError::Unauthorized("Kata sandi saat ini tidak sesuai.".to_owned()))?;

        let record = self
            .repo
            .create_deletion_request(principal.profile_id, reason.as_deref())
            .await
            .map_err(AppError::Internal)?;
        self.repo
            .revoke_all_devices_and_bump(principal.profile_id, Some("suspended"))
            .await
            .map_err(AppError::Internal)?;
        if let Err(ban_err) = self.idp.admin_ban_user(principal.profile_id, "876000h").await {
            tracing::warn!(error = %ban_err, user_id = %principal.profile_id, "admin_ban_user gagal saat deletion request");
        }
        if let Err(out_err) = self.idp.admin_logout_global(principal.profile_id).await {
            tracing::warn!(error = %out_err, user_id = %principal.profile_id, "admin_logout_global gagal saat deletion request");
        }

        self.audit(
            Some(principal.profile_id),
            "resident",
            "resident.pdp.deletion_requested",
            "deletion_request",
            Some(record.id.to_string()),
            json!({}),
            Some(ip_masked.to_owned()),
            request_id,
        )
        .await;
        Ok(record)
    }

    // ---------- Admin staff operations (mounted behind `tki-iam` RBAC) ----------

    pub async fn admin_create_invitation(
        &self,
        admin_id: Uuid,
        req: AdminCreateInvitationRequest,
        request_id: Option<String>,
    ) -> Result<AdminCreateInvitationResponse, AppError> {
        let email = normalize_email(&req.email)?;
        let full_name = validate_clean_text("Nama lengkap", &req.full_name, 2, 120)?;
        let phone = match req.phone_e164.as_deref() {
            Some(p) if !p.trim().is_empty() => Some(normalize_id_phone(p)?),
            _ => None,
        };
        if let Some(vt) = req.valid_to {
            if vt < req.valid_from {
                return Err(AppError::BadRequest(
                    "Tanggal berakhir tidak boleh sebelum tanggal mulai.".to_owned(),
                ));
            }
        }
        let hours = req.expires_in_hours.unwrap_or(72).clamp(1, 336);
        let expires_at = Utc::now() + chrono::Duration::hours(hours);
        let invitation_id = Uuid::new_v4();
        let invite_code = Self::generate_invite_code();
        let code_hash = self.compute_invite_hash(invitation_id, &email, &invite_code);
        let invitation = self
            .repo
            .admin_create_invitation(
                invitation_id,
                admin_id,
                &email,
                &full_name,
                phone.as_deref(),
                req.unit_id,
                req.relation.as_str(),
                req.valid_from,
                req.valid_to,
                &code_hash,
                expires_at,
            )
            .await
            .map_err(map_db_conflict)?;

        self.audit(
            Some(admin_id),
            "admin",
            "admin.invitation.created",
            "invitation",
            Some(invitation.id.to_string()),
            json!({ "unit_id": req.unit_id, "relation": req.relation.as_str() }),
            None,
            request_id,
        )
        .await;
        Ok(AdminCreateInvitationResponse {
            invitation,
            invite_code,
        })
    }

    pub async fn admin_list_invitations(&self, limit: i64) -> Result<Vec<InvitationSummary>, AppError> {
        self.repo
            .admin_list_invitations(limit.clamp(1, 100))
            .await
            .map_err(AppError::Internal)
    }

    pub async fn admin_revoke_invitation(
        &self,
        admin_id: Uuid,
        id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        let ok = self
            .repo
            .admin_revoke_invitation(id)
            .await
            .map_err(AppError::Internal)?;
        if !ok {
            return Err(AppError::NotFound("Undangan aktif tidak ditemukan.".to_owned()));
        }
        self.audit(
            Some(admin_id),
            "admin",
            "admin.invitation.revoked",
            "invitation",
            Some(id.to_string()),
            json!({}),
            None,
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn admin_list_unit_claims(
        &self,
        status: Option<&str>,
        limit: i64,
    ) -> Result<Vec<UnitClaimRecord>, AppError> {
        self.repo
            .list_all_unit_claims(status, limit.clamp(1, 100))
            .await
            .map_err(AppError::Internal)
    }

    pub async fn admin_review_unit_claim(
        &self,
        admin_id: Uuid,
        claim_id: Uuid,
        req: AdminReviewClaimRequest,
        request_id: Option<String>,
    ) -> Result<UnitClaimRecord, AppError> {
        if !matches!(req.status.as_str(), "approved" | "rejected") {
            return Err(AppError::BadRequest(
                "Status review harus 'approved' atau 'rejected'.".to_owned(),
            ));
        }
        if req.status == "approved" && req.unit_id.is_none() {
            return Err(AppError::BadRequest(
                "unit_id wajib diisi saat menyetujui klaim unit.".to_owned(),
            ));
        }
        let updated = self
            .repo
            .review_unit_claim(
                claim_id,
                admin_id,
                &req.status,
                req.unit_id,
                req.valid_from,
                req.valid_to,
                req.review_note.as_deref(),
            )
            .await
            .map_err(map_db_conflict)?;
        if let Err(tier_err) = self
            .repo
            .admin_refresh_tier(updated.profile_id, Utc::now().date_naive())
            .await
        {
            tracing::warn!(error = %tier_err, user_id = %updated.profile_id, "admin_refresh_tier gagal setelah review klaim");
        }
        self.audit(
            Some(admin_id),
            "admin",
            "admin.unit_claim.reviewed",
            "unit_claim",
            Some(claim_id.to_string()),
            json!({ "status": req.status, "unit_id": req.unit_id }),
            None,
            request_id,
        )
        .await;
        Ok(updated)
    }

    pub async fn admin_list_identity_requests(
        &self,
        status: Option<&str>,
        limit: i64,
    ) -> Result<Vec<IdentityChangeRecord>, AppError> {
        self.repo
            .list_all_identity_requests(status, limit.clamp(1, 100))
            .await
            .map_err(AppError::Internal)
    }

    pub async fn admin_review_identity_request(
        &self,
        admin_id: Uuid,
        req_id: Uuid,
        req: AdminReviewIdentityRequest,
        request_id: Option<String>,
    ) -> Result<IdentityChangeRecord, AppError> {
        if !matches!(req.status.as_str(), "approved" | "rejected") {
            return Err(AppError::BadRequest(
                "Status review harus 'approved' atau 'rejected'.".to_owned(),
            ));
        }
        let updated = self
            .repo
            .review_identity_request(req_id, admin_id, &req.status, req.review_note.as_deref())
            .await
            .map_err(map_db_conflict)?;
        if req.status == "approved" {
            if updated.field_name == "email" {
                self.idp
                    .admin_update_email(updated.profile_id, &updated.requested_value)
                    .await?;
            }
            if matches!(updated.field_name.as_str(), "full_name" | "phone_e164" | "email") {
                self.repo
                    .apply_profile_identity_change(
                        updated.profile_id,
                        &updated.field_name,
                        &updated.requested_value,
                    )
                    .await
                    .map_err(map_db_conflict)?;
            }
        }
        self.audit(
            Some(admin_id),
            "admin",
            "admin.identity_request.reviewed",
            "identity_change_request",
            Some(req_id.to_string()),
            json!({ "status": req.status, "field": updated.field_name }),
            None,
            request_id,
        )
        .await;
        Ok(updated)
    }

    pub async fn admin_list_occupancies(
        &self,
        profile_id: Option<Uuid>,
        limit: i64,
    ) -> Result<Vec<ResidentUnitView>, AppError> {
        self.repo
            .admin_list_occupancies(profile_id, limit.clamp(1, 200))
            .await
            .map_err(AppError::Internal)
    }

    pub async fn admin_create_occupancy(
        &self,
        admin_id: Uuid,
        req: AdminCreateOccupancyRequest,
        request_id: Option<String>,
    ) -> Result<Uuid, AppError> {
        if let Some(vt) = req.valid_to {
            if vt < req.valid_from {
                return Err(AppError::BadRequest(
                    "Tanggal berakhir tidak boleh sebelum tanggal mulai.".to_owned(),
                ));
            }
        }
        let occ_id = self
            .repo
            .admin_create_occupancy(admin_id, &req)
            .await
            .map_err(map_db_conflict)?;
        if let Err(tier_err) = self
            .repo
            .admin_refresh_tier(req.profile_id, Utc::now().date_naive())
            .await
        {
            tracing::warn!(error = %tier_err, user_id = %req.profile_id, "admin_refresh_tier gagal setelah buat okupansi");
        }
        self.audit(
            Some(admin_id),
            "admin",
            "admin.occupancy.created",
            "occupancy",
            Some(occ_id.to_string()),
            json!({ "profile_id": req.profile_id, "unit_id": req.unit_id, "relation": req.relation.as_str() }),
            None,
            request_id,
        )
        .await;
        Ok(occ_id)
    }

    pub async fn admin_update_occupancy(
        &self,
        admin_id: Uuid,
        occupancy_id: Uuid,
        req: AdminUpdateOccupancyRequest,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if let Some(st) = req.status.as_deref() {
            if !matches!(st, "active" | "revoked" | "expired") {
                return Err(AppError::BadRequest("Status okupansi tidak valid.".to_owned()));
            }
        }
        let ok = self
            .repo
            .admin_update_occupancy(admin_id, occupancy_id, &req)
            .await
            .map_err(map_db_conflict)?;
        if !ok {
            return Err(AppError::NotFound("Okupansi tidak ditemukan.".to_owned()));
        }
        self.audit(
            Some(admin_id),
            "admin",
            "admin.occupancy.updated",
            "occupancy",
            Some(occupancy_id.to_string()),
            json!({ "status": req.status }),
            None,
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn admin_suspend_resident(
        &self,
        admin_id: Uuid,
        profile_id: Uuid,
        req: AdminSuspendRequest,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        self.repo
            .revoke_all_devices_and_bump(profile_id, Some("suspended"))
            .await
            .map_err(AppError::Internal)?;
        if let Err(ban_err) = self.idp.admin_ban_user(profile_id, "876000h").await {
            tracing::warn!(error = %ban_err, %profile_id, "admin_ban_user gagal saat suspend");
        }
        if let Err(out_err) = self.idp.admin_logout_global(profile_id).await {
            tracing::warn!(error = %out_err, %profile_id, "admin_logout_global gagal saat suspend");
        }
        self.audit(
            Some(admin_id),
            "admin",
            "admin.resident.suspended",
            "profile",
            Some(profile_id.to_string()),
            json!({ "reason": req.reason }),
            None,
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn admin_list_audit_logs(
        &self,
        limit: i64,
        before_created_at: Option<DateTime<Utc>>,
    ) -> Result<Vec<ResidentAuditEntry>, AppError> {
        self.repo
            .list_audit_logs(limit.clamp(1, 100), before_created_at)
            .await
            .map_err(AppError::Internal)
    }
}

fn map_db_conflict(err: String) -> AppError {
    if err.contains("duplicate key") || err.contains("unique constraint") || err.contains("CONFLICT:") {
        AppError::Conflict("Data bentrok dengan catatan yang sudah ada.".to_owned())
    } else if err.contains("NOT_FOUND:") {
        AppError::NotFound("Data tidak ditemukan.".to_owned())
    } else if err.contains("foreign key") {
        AppError::BadRequest("Referensi unit atau profil tidak valid.".to_owned())
    } else {
        AppError::Internal(err)
    }
}
