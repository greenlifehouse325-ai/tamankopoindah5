//! Hardened application service layer for MyTKI resident auth, invitations,
//! session-bound device verification, occupancy authorization (BOLA), M-17 review, and UU PDP.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use chrono::{DateTime, Utc};
use hmac::{Hmac, Mac};
use rand::rngs::OsRng;
use rand::RngCore;
use serde_json::json;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use tki_http_common::{AppError, RateLimiter};
use tokio::sync::Mutex;
use uuid::Uuid;

use crate::domain::{
    mask_value, normalize_email, normalize_id_phone, validate_clean_text, validate_cluster_slug,
    validate_device_input, validate_otp_code, validate_password, validate_proof_storage_key,
    ActivateAccountRequest, AdminCreateInvitationRequest, AdminCreateInvitationResponse,
    AdminCreateOccupancyRequest, AdminOccupancyView, AdminReviewClaimRequest,
    AdminReviewIdentityRequest, AdminSuspendRequest, AdminUpdateOccupancyRequest,
    ChangePasswordRequest, CheckInvitationRequest, CreateDeletionRequest,
    CreateIdentityChangeRequest, CreateUnitClaimRequest, DeletionRequestRecord,
    DeviceSessionStatus, DeviceSessionView, ForgotPasswordRequest, IdentityChangeRecord,
    IdentityProvider, InvitationRecord, InvitationSummary, NeutralMessageResponse,
    NewResidentAuditEvent, RecoveryApproval, RegisterRequest, ResendOtpRequest,
    ResetPasswordRequest, ResidentAuditEntry, ResidentAuthResponse, ResidentExportResponse,
    ResidentLoginRequest, ResidentLogoutRequest, ResidentMeResponse, ResidentPreferences,
    ResidentPrincipal, ResidentRefreshRequest, ResidentTier, ResidentUnitView, ResidentsRepository,
    TokenVerifier, UnitClaimRecord, UpdateDeviceTokenRequest, UpdatePreferencesRequest,
    VerifyOtpRequest, VerifyRecoveryRequest,
};

type HmacSha256 = Hmac<Sha256>;

const INVITE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITE_CODE_LEN: usize = 10;
const MAX_LOCKOUT_ENTRIES: usize = 10_000;
const IP_EMAIL_FAIL_LIMIT: u32 = 5;
const GLOBAL_EMAIL_FAIL_LIMIT_1: u32 = 15;
const GLOBAL_EMAIL_FAIL_LIMIT_2: u32 = 25;

#[derive(Default)]
struct FailState {
    count: u32,
    locked_until: Option<Instant>,
    last_seen: Option<Instant>,
}

const RECOVERY_TTL: Duration = Duration::from_secs(300);

// A single live challenge per email. Never return a GoTrue session to the
// recovery UI or persist a password, OTP, refresh token, or raw ticket.
struct RecoveryGrant {
    ticket_hash: [u8; 32],
    device: Uuid,
    user: Uuid,
    expires: Instant,
    access_token: String,
}

struct LockoutTracker {
    per_ip_email: HashMap<(String, String), FailState>,
    per_email: HashMap<String, FailState>,
}

impl LockoutTracker {
    fn new() -> Self {
        Self {
            per_ip_email: HashMap::new(),
            per_email: HashMap::new(),
        }
    }

    fn prune_map<K: Eq + std::hash::Hash>(map: &mut HashMap<K, FailState>, now: Instant) {
        if map.len() < MAX_LOCKOUT_ENTRIES {
            return;
        }
        map.retain(|_, v| {
            let active_lock = v.locked_until.is_some_and(|u| u > now);
            let recent = v
                .last_seen
                .is_some_and(|ts| now.duration_since(ts) < Duration::from_secs(3600));
            active_lock || recent
        });
        if map.len() >= MAX_LOCKOUT_ENTRIES {
            // Hard cap defense against memory exhaustion floods (>10k unique keys/hour).
            map.retain(|_, v| v.locked_until.is_some_and(|u| u > now));
        }
        if map.len() >= MAX_LOCKOUT_ENTRIES {
            map.clear();
        }
    }

    fn check_locked(&self, bucket: &str, ip_key: &str, email: &str, now: Instant) -> Option<u64> {
        let pair_key = (format!("{bucket}:{ip_key}"), email.to_owned());
        let pair_wait = self
            .per_ip_email
            .get(&pair_key)
            .and_then(|s| s.locked_until)
            .filter(|until| *until > now)
            .map(|until| until.duration_since(now).as_secs().max(1));
        let global_key = format!("{bucket}:{email}");
        let global_wait = self
            .per_email
            .get(&global_key)
            .and_then(|s| s.locked_until)
            .filter(|until| *until > now)
            .map(|until| until.duration_since(now).as_secs().max(1));
        match (pair_wait, global_wait) {
            (Some(a), Some(b)) => Some(a.max(b)),
            (Some(a), None) | (None, Some(a)) => Some(a),
            (None, None) => None,
        }
    }

    fn record_failure(&mut self, bucket: &str, ip_key: &str, email: &str, now: Instant) {
        Self::prune_map(&mut self.per_ip_email, now);
        Self::prune_map(&mut self.per_email, now);

        let pair_key = (format!("{bucket}:{ip_key}"), email.to_owned());
        let pair = self.per_ip_email.entry(pair_key).or_default();
        if pair.locked_until.is_some_and(|u| u <= now) {
            // Reset count once lockout window expires so 1 typo doesn't re-lock permanently.
            pair.count = 0;
            pair.locked_until = None;
        }
        pair.count = pair.count.saturating_add(1);
        pair.last_seen = Some(now);
        if pair.count >= IP_EMAIL_FAIL_LIMIT {
            pair.locked_until = Some(now + Duration::from_secs(15 * 60));
        }

        let global_key = format!("{bucket}:{email}");
        let global = self.per_email.entry(global_key).or_default();
        if global.locked_until.is_some_and(|u| u <= now) {
            global.count = 0;
            global.locked_until = None;
        }
        global.count = global.count.saturating_add(1);
        global.last_seen = Some(now);
        if global.count >= GLOBAL_EMAIL_FAIL_LIMIT_2 {
            global.locked_until = Some(now + Duration::from_secs(60 * 60));
        } else if global.count >= GLOBAL_EMAIL_FAIL_LIMIT_1 {
            global.locked_until = Some(now + Duration::from_secs(15 * 60));
        }
    }

    fn clear_pair_success(&mut self, bucket: &str, ip_key: &str, email: &str) {
        let pair_key = (format!("{bucket}:{ip_key}"), email.to_owned());
        self.per_ip_email.remove(&pair_key);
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
    recoveries: Arc<Mutex<HashMap<String, RecoveryGrant>>>,
    mail_cooldown: RateLimiter,
    mail_window: RateLimiter,
}

impl ResidentsService {
    pub(crate) fn assistant_usage(&self) -> Result<&dyn crate::AssistantUsage, AppError> {
        self.repo.assistant_usage().ok_or_else(|| {
            AppError::ServiceUnavailable("Layanan kuota asisten belum tersedia.".into())
        })
    }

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
            recoveries: Arc::new(Mutex::new(HashMap::new())),
            mail_cooldown: RateLimiter::new(1, Duration::from_secs(60)),
            mail_window: RateLimiter::new(4, Duration::from_secs(900)),
        }
    }

    pub fn compute_invite_hash(
        &self,
        invitation_id: Uuid,
        email_lower: &str,
        code: &str,
    ) -> Result<String, AppError> {
        let normalized_code = code.trim().to_ascii_uppercase();
        let mut mac = HmacSha256::new_from_slice(self.invite_pepper.as_bytes())
            .map_err(|e| AppError::Internal(format!("HMAC init gagal: {e}")))?;
        let msg = format!("{invitation_id}:{email_lower}:{normalized_code}");
        mac.update(msg.as_bytes());
        Ok(hex::encode(mac.finalize().into_bytes()))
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

    async fn ensure_not_locked(
        &self,
        bucket: &str,
        ip_key: &str,
        email: &str,
    ) -> Result<(), AppError> {
        if let Some(wait_secs) =
            self.lockouts
                .lock()
                .await
                .check_locked(bucket, ip_key, email, Instant::now())
        {
            return Err(AppError::TooManyRequests(format!(
                "Terlalu banyak percobaan. Coba lagi dalam {wait_secs} detik."
            )));
        }
        Ok(())
    }

    /// Authenticate a Supabase JWT and strictly enforce live account status, revocation time,
    /// registered non-revoked `X-Device-Id`, and bound JWT `session_id`.
    pub async fn authenticate(
        &self,
        bearer_token: &str,
        device_id: Uuid,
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

        let dev_status = self
            .repo
            .check_device_session(profile.id, device_id, claims.session_id.as_deref())
            .await
            .map_err(AppError::Internal)?;
        match dev_status {
            DeviceSessionStatus::Active => {}
            DeviceSessionStatus::Missing
            | DeviceSessionStatus::Revoked
            | DeviceSessionStatus::SessionMismatch => {
                return Err(AppError::Unauthorized(
                    "Perangkat atau sesi tidak valid. Silakan masuk kembali.".to_owned(),
                ));
            }
        }

        let tier = ResidentTier::parse(&profile.tier).unwrap_or(ResidentTier::AccountVerified);
        Ok(ResidentPrincipal {
            profile_id: profile.id,
            email: profile.email,
            full_name: profile.full_name,
            tier,
            device_id: Some(device_id),
            aal: claims.aal,
        })
    }

    async fn match_invitation(
        &self,
        email: &str,
        invite_code: &str,
        unit_id: Option<Uuid>,
        ip_key: &str,
        ip_masked: &str,
        request_id: Option<&str>,
    ) -> Result<InvitationRecord, AppError> {
        // Check existing profile / invitations without burning attempts first.
        if self
            .repo
            .get_profile_by_email(email)
            .await
            .map_err(AppError::Internal)?
            .is_some()
        {
            return Err(AppError::Unauthorized(
                "Undangan tidak valid atau sudah kedaluwarsa.".to_owned(),
            ));
        }

        let candidates = self
            .repo
            .find_pending_invitations(email, unit_id)
            .await
            .map_err(AppError::Internal)?;
        if candidates.is_empty() {
            self.lockouts
                .lock()
                .await
                .record_failure("activate", ip_key, email, Instant::now());
            return Err(AppError::Unauthorized(
                "Undangan tidak valid atau sudah kedaluwarsa.".to_owned(),
            ));
        }

        let now = Utc::now();
        let mut matched_invitation = None;
        for inv in &candidates {
            if inv.accepted_at.is_some()
                || inv.revoked_at.is_some()
                || inv.expires_at <= now
                || inv.attempts >= inv.max_attempts
            {
                continue;
            }
            let expected = self.compute_invite_hash(inv.id, email, invite_code)?;
            if expected
                .as_bytes()
                .ct_eq(inv.code_hash.as_bytes())
                .unwrap_u8()
                == 1
            {
                matched_invitation = Some(inv.clone());
                break;
            }
        }

        let Some(invitation) = matched_invitation else {
            for inv in &candidates {
                if inv.expires_at > now && inv.attempts < inv.max_attempts {
                    if let Err(err) = self.repo.increment_invitation_attempts(inv.id).await {
                        tracing::warn!(error = %err, "gagal increment invitation attempts");
                    }
                }
            }
            self.lockouts
                .lock()
                .await
                .record_failure("activate", ip_key, email, Instant::now());
            self.audit(
                None,
                "resident",
                "resident.activate.failed",
                "invitation",
                None,
                json!({ "reason": "invalid_code" }),
                Some(ip_masked.to_owned()),
                request_id.map(str::to_owned),
            )
            .await;
            return Err(AppError::Unauthorized(
                "Undangan tidak valid atau sudah kedaluwarsa.".to_owned(),
            ));
        };

        Ok(invitation)
    }

    /// A successful preflight consumes no attempt and discloses no resident
    /// information. Activation still repeats all checks and redeems atomically.
    pub async fn check_invitation(
        &self,
        req: CheckInvitationRequest,
        ip_key: &str,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        let email = normalize_email(&req.email)?;
        self.idp.require_admin()?;
        self.ensure_not_locked("activate", ip_key, &email).await?;
        let code = validate_clean_text("Kode undangan", &req.invite_code, 6, 32)?;
        self.match_invitation(
            &email,
            &code,
            None,
            ip_key,
            ip_masked,
            request_id.as_deref(),
        )
        .await?;
        Ok(())
    }

    /// Staff-invited resident activation flow (`M-01`).
    /// Validates all inputs BEFORE incrementing invitation attempts so typos never burn quota.
    pub async fn activate(
        &self,
        req: ActivateAccountRequest,
        ip_key: &str,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<ResidentAuthResponse, AppError> {
        let email = normalize_email(&req.email)?;
        self.idp.require_admin()?;
        self.ensure_not_locked("activate", ip_key, &email).await?;

        let invite_code =
            validate_clean_text("Kode undangan", &req.invite_code, 6, 32)?.to_ascii_uppercase();
        let privacy_ver = validate_clean_text("Versi privasi", &req.accept_privacy_version, 1, 32)?;
        let terms_ver = validate_clean_text("Versi syarat", &req.accept_terms_version, 1, 32)?;
        validate_device_input(&req.device)?;

        let explicit_name = match req.full_name.as_deref() {
            Some(v) if !v.trim().is_empty() => {
                Some(validate_clean_text("Nama lengkap", v, 2, 120)?)
            }
            _ => None,
        };
        let explicit_phone = match req.phone_e164.as_deref() {
            Some(raw) if !raw.trim().is_empty() => Some(normalize_id_phone(raw)?),
            _ => None,
        };
        validate_password(&req.password, &email, explicit_name.as_deref())?;

        let invitation = self
            .match_invitation(
                &email,
                &invite_code,
                req.unit_id,
                ip_key,
                ip_masked,
                request_id.as_deref(),
            )
            .await?;
        let now = Utc::now();
        let full_name = explicit_name.unwrap_or_else(|| invitation.full_name.clone());
        validate_password(&req.password, &email, Some(&full_name))?;
        let phone = explicit_phone.or_else(|| invitation.phone_e164.clone());

        if invitation.relation == "owner"
            && self
                .repo
                .unit_has_active_owner(invitation.unit_id, now.date_naive())
                .await
                .map_err(AppError::Internal)?
        {
            return Err(AppError::Conflict(
                "Unit ini sudah memiliki pemilik aktif. Hubungi pengelola.".to_owned(),
            ));
        }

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
            if let Err(del_err) = self.idp.admin_delete_user(user_id).await {
                tracing::warn!(error = %del_err, %user_id, "rollback admin_delete_user gagal");
            }
            return Err(map_db_conflict(err));
        }

        self.lockouts
            .lock()
            .await
            .clear_pair_success("activate", ip_key, &email);

        let tokens = self
            .idp
            .sign_in_with_password(&email, &req.password)
            .await
            .map_err(|_| {
                AppError::ServiceUnavailable(
                    "Akun sudah aktif. Silakan masuk melalui halaman Login.".to_owned(),
                )
            })?;
        let session_id = self.verified_session(&tokens).await?;
        self.repo
            .upsert_device(user_id, &req.device, ip_masked, Some(&session_id))
            .await
            .map_err(AppError::Internal)?;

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

    fn limit_mail(&self, kind: &str, email: &str) -> Result<(), AppError> {
        let bucket = format!("{kind}:{email}");
        self.mail_cooldown
            .check_retry_after(&bucket)
            .and_then(|()| self.mail_window.check_retry_after(&bucket))
            .map_err(|wait| {
                AppError::TooManyRequests(format!(
                    "Kirim ulang dalam {} detik.",
                    wait.as_secs().saturating_add(1)
                ))
            })
    }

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

        self.limit_mail("signup", &email)?;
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
            message:
                "Jika email memenuhi syarat, kode verifikasi telah dikirim ke kotak masuk Anda."
                    .to_owned(),
        })
    }

    pub async fn verify_otp(
        &self,
        req: VerifyOtpRequest,
        ip_key: &str,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<ResidentAuthResponse, AppError> {
        if !self.allow_self_signup {
            return Err(AppError::Forbidden(
                "Verifikasi pendaftaran mandiri sedang dinonaktifkan.".to_owned(),
            ));
        }
        let email = normalize_email(&req.email)?;
        self.ensure_not_locked("verify_otp", ip_key, &email).await?;
        let otp = validate_otp_code(&req.otp_code)?;
        if let Some(device) = req.device.as_ref() {
            validate_device_input(device)?;
        }

        let tokens = match self.idp.verify_email_otp(&email, &otp, "signup").await {
            Ok(t) => t,
            Err(AppError::Unauthorized(msg)) => {
                self.lockouts.lock().await.record_failure(
                    "verify_otp",
                    ip_key,
                    &email,
                    Instant::now(),
                );
                return Err(AppError::Unauthorized(msg));
            }
            Err(other) => return Err(other),
        };
        self.lockouts
            .lock()
            .await
            .clear_pair_success("verify_otp", ip_key, &email);

        let session_id = self.verified_session(&tokens).await?;
        if !tokens.email.eq_ignore_ascii_case(&email) {
            return Err(AppError::Unauthorized(
                "Email sesi tidak sesuai.".to_owned(),
            ));
        }
        let display_name = tokens
            .full_name
            .clone()
            .unwrap_or_else(|| email.split('@').next().unwrap_or("Penghuni TKI").to_owned());
        let profile = self
            .repo
            .ensure_profile_for_verified_user(tokens.user_id, &email, &display_name, None)
            .await
            .map_err(AppError::Internal)?;

        if let (Some(pv), Some(tv)) = (
            req.accept_privacy_version.as_deref(),
            req.accept_terms_version.as_deref(),
        ) {
            let pv = validate_clean_text("Versi privasi", pv, 1, 32)?;
            let tv = validate_clean_text("Versi syarat", tv, 1, 32)?;
            if let Err(err) = self
                .repo
                .insert_consent(profile.id, "privacy", &pv, ip_masked)
                .await
            {
                tracing::warn!(error = %err, "gagal simpan consent privacy");
            }
            if let Err(err) = self
                .repo
                .insert_consent(profile.id, "terms", &tv, ip_masked)
                .await
            {
                tracing::warn!(error = %err, "gagal simpan consent terms");
            }
        }

        self.check_login_status(&profile, &tokens.access_token)
            .await?;

        if let Some(device) = req.device.as_ref() {
            self.repo
                .upsert_device(tokens.user_id, device, ip_masked, Some(&session_id))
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

    pub async fn resend_otp(
        &self,
        req: ResendOtpRequest,
    ) -> Result<NeutralMessageResponse, AppError> {
        if !self.allow_self_signup {
            return Err(AppError::Forbidden(
                "Pendaftaran mandiri sedang dinonaktifkan.".to_owned(),
            ));
        }
        let email = normalize_email(&req.email)?;
        self.limit_mail("signup", &email)?;
        self.idp.resend_signup_otp(&email).await?;
        Ok(NeutralMessageResponse {
            message: "Jika email belum terverifikasi, kode baru telah dikirim.".to_owned(),
        })
    }

    async fn check_login_status(
        &self,
        profile: &crate::domain::ResidentProfileRecord,
        access_token: &str,
    ) -> Result<(), AppError> {
        if profile.deleted_at.is_none() && profile.status == "active" {
            return Ok(());
        }
        if self.idp.sign_out_local(access_token).await.is_err() {
            tracing::warn!("Gagal mengakhiri sesi akun yang belum aktif");
        }
        let message = match profile.status.as_str() {
            "pending" => "Menunggu persetujuan admin.",
            "rejected" => "Pendaftaran ditolak admin. Hubungi pengelola.",
            _ => "Akun penghuni tidak aktif. Hubungi pengelola.",
        };
        Err(AppError::Forbidden(message.to_owned()))
    }

    async fn verified_session(
        &self,
        tokens: &crate::domain::AuthSessionTokens,
    ) -> Result<String, AppError> {
        let claims = self
            .verifier
            .verify_access_token(&tokens.access_token)
            .await?;
        if claims.user_id != tokens.user_id || !tokens.email_confirmed {
            return Err(AppError::Unauthorized(
                "Identitas sesi tidak sesuai.".to_owned(),
            ));
        }
        claims
            .session_id
            .filter(|id| !id.is_empty())
            .ok_or_else(|| AppError::Unauthorized("Sesi perangkat tidak valid.".to_owned()))
    }

    pub async fn login(
        &self,
        req: ResidentLoginRequest,
        ip_key: &str,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<ResidentAuthResponse, AppError> {
        let email = normalize_email(&req.email)?;
        validate_device_input(&req.device)?;
        if req.password.is_empty() || req.password.len() > 256 {
            return Err(AppError::Unauthorized(
                "Email atau kata sandi tidak sesuai.".to_owned(),
            ));
        }

        self.ensure_not_locked("login", ip_key, &email).await?;

        let tokens = match self.idp.sign_in_with_password(&email, &req.password).await {
            Ok(tok) => tok,
            Err(AppError::Unauthorized(msg)) => {
                self.lockouts
                    .lock()
                    .await
                    .record_failure("login", ip_key, &email, Instant::now());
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

        if !tokens.email_confirmed {
            if self.idp.sign_out_local(&tokens.access_token).await.is_err() {
                tracing::warn!("Sign out gagal pada sesi yang ditolak");
            }
            return Err(AppError::Forbidden(
                "Verifikasi email terlebih dahulu.".to_owned(),
            ));
        }
        let session_id = self.verified_session(&tokens).await?;
        let profile = match self
            .repo
            .get_profile(tokens.user_id)
            .await
            .map_err(AppError::Internal)?
        {
            Some(profile) => profile,
            None if self.allow_self_signup && tokens.email.eq_ignore_ascii_case(&email) => {
                // A confirmation link can be opened outside the app. The only
                // possible first state is pending, even for a valid Supabase JWT.
                let name = tokens
                    .full_name
                    .as_deref()
                    .filter(|name| {
                        (1..=120).contains(&name.chars().count()) && !name.contains('\0')
                    })
                    .unwrap_or("Penghuni MyTKI");
                self.repo
                    .ensure_profile_for_verified_user(tokens.user_id, &email, name, None)
                    .await
                    .map_err(AppError::Internal)?
            }
            None => {
                if self.idp.sign_out_local(&tokens.access_token).await.is_err() {
                    tracing::warn!("Sign out gagal pada sesi yang ditolak");
                }
                return Err(AppError::Unauthorized(
                    "Profil penghuni belum tersedia.".to_owned(),
                ));
            }
        };
        self.check_login_status(&profile, &tokens.access_token)
            .await?;

        self.lockouts
            .lock()
            .await
            .clear_pair_success("login", ip_key, &email);
        self.repo
            .upsert_device(profile.id, &req.device, ip_masked, Some(&session_id))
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

        let verified_claims = self
            .verifier
            .verify_access_token(&tokens.access_token)
            .await?;
        let dev_status = self
            .repo
            .check_device_session(
                profile.id,
                req.device_id,
                verified_claims.session_id.as_deref(),
            )
            .await
            .map_err(AppError::Internal)?;
        if dev_status != DeviceSessionStatus::Active {
            if let Err(out_err) = self.idp.sign_out_local(&tokens.access_token).await {
                tracing::warn!(error = %out_err, "sign_out_local saat refresh perangkat tidak sah gagal");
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
        self.limit_mail("recovery", &email)?;
        self.idp.send_password_recovery(&email).await?;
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
            message: "Jika email terdaftar, kode pemulihan telah dikirim.".to_owned(),
        })
    }

    pub async fn verify_recovery(
        &self,
        req: VerifyRecoveryRequest,
        ip_key: &str,
        device: Uuid,
    ) -> Result<RecoveryApproval, AppError> {
        let email = normalize_email(&req.email)?;
        self.ensure_not_locked("reset_pw", ip_key, &email).await?;
        let otp = validate_otp_code(&req.otp_code)?;

        let tokens = match self.idp.verify_email_otp(&email, &otp, "recovery").await {
            Ok(t) => t,
            Err(AppError::Unauthorized(msg)) => {
                self.lockouts.lock().await.record_failure(
                    "reset_pw",
                    ip_key,
                    &email,
                    Instant::now(),
                );
                return Err(AppError::Unauthorized(msg));
            }
            Err(other) => return Err(other),
        };
        self.lockouts
            .lock()
            .await
            .clear_pair_success("reset_pw", ip_key, &email);

        if !tokens.email.eq_ignore_ascii_case(&email)
            || self.verified_session(&tokens).await.is_err()
        {
            if self.idp.sign_out_local(&tokens.access_token).await.is_err() {
                tracing::warn!("Pencabutan sesi pemulihan yang ditolak gagal");
            }
            return Err(AppError::Unauthorized(
                "Verifikasi pemulihan gagal.".to_owned(),
            ));
        }
        let mut nonce = [0u8; 32];
        OsRng.fill_bytes(&mut nonce);
        let ticket = hex::encode(nonce);
        let ticket_hash: [u8; 32] = Sha256::digest(ticket.as_bytes()).into();
        let expires = Instant::now() + RECOVERY_TTL;
        let grant = RecoveryGrant {
            ticket_hash,
            device,
            user: tokens.user_id,
            expires,
            access_token: tokens.access_token,
        };
        let previous = {
            let mut grants = self.recoveries.lock().await;
            if grants.len() >= MAX_LOCKOUT_ENTRIES {
                return Err(AppError::ServiceUnavailable(
                    "Pemulihan sedang sibuk. Coba lagi nanti.".to_owned(),
                ));
            }
            grants.insert(email.clone(), grant)
        };
        let grants = Arc::clone(&self.recoveries);
        let idp = Arc::clone(&self.idp);
        tokio::spawn(async move {
            if let Some(old) = previous {
                if idp.sign_out_local(&old.access_token).await.is_err() {
                    tracing::warn!("Pencabutan sesi pemulihan lama gagal");
                }
            }
            tokio::time::sleep_until(expires.into()).await;
            let stale = {
                let mut active = grants.lock().await;
                if active
                    .get(&email)
                    .is_some_and(|g| g.ticket_hash == ticket_hash)
                {
                    active.remove(&email)
                } else {
                    None
                }
            };
            if let Some(expired) = stale {
                if idp.sign_out_local(&expired.access_token).await.is_err() {
                    tracing::warn!("Pencabutan sesi pemulihan kedaluwarsa gagal");
                }
            }
        });
        Ok(RecoveryApproval {
            recovery_ticket: ticket,
            expires_in: RECOVERY_TTL.as_secs(),
        })
    }

    pub async fn reset_password(
        &self,
        req: ResetPasswordRequest,
        device: Uuid,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<NeutralMessageResponse, AppError> {
        let email = normalize_email(&req.email)?;
        validate_password(&req.new_password, &email, None)?;
        let denied =
            || AppError::Unauthorized("Sesi pemulihan berakhir. Minta kode baru.".to_owned());
        let ticket_hash: [u8; 32] = Sha256::digest(req.recovery_ticket.as_bytes()).into();
        // Validate and take while holding one lock. Concurrent resets cannot
        // consume the same ticket even during a slow upstream password update.
        let grant = {
            let mut active = self.recoveries.lock().await;
            let grant = active.get(&email).ok_or_else(denied)?;
            if grant.device != device
                || grant.expires <= Instant::now()
                || grant.ticket_hash.ct_eq(&ticket_hash).unwrap_u8() != 1
            {
                return Err(denied());
            }
            active.remove(&email).ok_or_else(denied)?
        };

        if let Err(err) = self
            .idp
            .update_own_password(&grant.access_token, &req.new_password)
            .await
        {
            if let Err(out_err) = self.idp.sign_out_local(&grant.access_token).await {
                tracing::warn!(error = %out_err, "sign_out_local gagal pasca gagal reset_password");
            }
            return Err(err);
        }
        self.repo
            .revoke_all_devices_and_bump(grant.user, None)
            .await
            .map_err(AppError::Internal)?;
        if let Err(out_err) = self.idp.sign_out_global(&grant.access_token).await {
            tracing::warn!(error = %out_err, user_id = %grant.user, "sign_out_global gagal pasca reset_password");
        }
        self.audit(
            Some(grant.user),
            "resident",
            "resident.reset_password.success",
            "profile",
            Some(grant.user.to_string()),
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
            if let Err(err) = self.repo.revoke_device(principal.profile_id, dev_id).await {
                tracing::warn!(error = %err, "revoke_device gagal saat logout");
            }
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
        access_token: &str,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        self.repo
            .revoke_all_devices_and_bump(principal.profile_id, None)
            .await
            .map_err(AppError::Internal)?;
        self.idp.sign_out_global(access_token).await?;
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

    pub async fn my_units(
        &self,
        principal: &ResidentPrincipal,
    ) -> Result<Vec<ResidentUnitView>, AppError> {
        let today = Utc::now().date_naive();
        self.repo
            .list_active_units(principal.profile_id, today)
            .await
            .map_err(AppError::Internal)
    }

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
        ip_key: &str,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<NeutralMessageResponse, AppError> {
        self.ensure_not_locked("change_pw", ip_key, &principal.email)
            .await?;
        if req.new_password == req.current_password {
            return Err(AppError::BadRequest(
                "Kata sandi baru tidak boleh sama dengan kata sandi saat ini.".to_owned(),
            ));
        }
        validate_password(
            &req.new_password,
            &principal.email,
            Some(&principal.full_name),
        )?;

        let step_tokens = match self
            .idp
            .sign_in_with_password(&principal.email, &req.current_password)
            .await
        {
            Ok(t) => t,
            Err(AppError::Unauthorized(_)) => {
                self.lockouts.lock().await.record_failure(
                    "change_pw",
                    ip_key,
                    &principal.email,
                    Instant::now(),
                );
                return Err(AppError::Unauthorized(
                    "Kata sandi saat ini tidak sesuai.".to_owned(),
                ));
            }
            Err(other) => return Err(other),
        };
        self.lockouts
            .lock()
            .await
            .clear_pair_success("change_pw", ip_key, &principal.email);

        if let Err(err) = self
            .idp
            .update_own_password(&step_tokens.access_token, &req.new_password)
            .await
        {
            if let Err(out_err) = self.idp.sign_out_local(&step_tokens.access_token).await {
                tracing::warn!(error = %out_err, "sign_out_local gagal pasca gagal change_password");
            }
            return Err(err);
        }
        self.repo
            .revoke_all_devices_and_bump(principal.profile_id, None)
            .await
            .map_err(AppError::Internal)?;
        if let Err(out_err) = self.idp.sign_out_global(&step_tokens.access_token).await {
            tracing::warn!(error = %out_err, user_id = %principal.profile_id, "sign_out_global gagal pasca change_password");
        }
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
        if principal.device_id != Some(req.device_id) {
            return Err(AppError::Forbidden(
                "Gunakan sesi perangkat ini.".to_owned(),
            ));
        }
        if let Some(ver) = req.app_version.as_deref() {
            if ver.as_bytes().contains(&0) || ver.chars().count() > 40 {
                return Err(AppError::BadRequest(
                    "Versi aplikasi tidak valid.".to_owned(),
                ));
            }
        }
        if let Some(tok) = req.fcm_token.as_deref() {
            if tok.is_empty() || tok.len() > 4096 || !tok.bytes().all(|b| b.is_ascii_graphic()) {
                return Err(AppError::BadRequest(
                    "Token perangkat tidak valid.".to_owned(),
                ));
            }
        }
        let updated = self
            .repo
            .update_device_token(principal.profile_id, &req)
            .await
            .map_err(AppError::Internal)?;
        if !updated {
            return Err(AppError::NotFound(
                "Perangkat tidak ditemukan atau sudah dicabut.".to_owned(),
            ));
        }
        if req.fcm_token.is_some() {
            let service = self.clone();
            let profile = principal.profile_id;
            let device = req.device_id;
            // An optional single test must not delay or fail normal registration.
            // Only a separately provisioned request may trigger a delivery.
            tokio::spawn(async move {
                match service
                    .repo
                    .claim_requested_push_test(profile, device)
                    .await
                {
                    Ok(true) => {
                        if service
                            .deliver_notification(
                                profile,
                                profile,
                                Some(device),
                                crate::NotificationKind::Test,
                                Some("requested-image-test".to_owned()),
                            )
                            .await
                            .is_err()
                        {
                            tracing::warn!("requested image test failed");
                        }
                    }
                    Ok(false) => {}
                    Err(_) => tracing::warn!("requested image test lookup unavailable"),
                }
            });
        }
        Ok(())
    }

    pub async fn test_device_notification(
        &self,
        principal: &ResidentPrincipal,
        request_id: Option<String>,
    ) -> Result<crate::PushReport, AppError> {
        let device_id = principal
            .device_id
            .ok_or_else(|| AppError::Forbidden("Perangkat belum terdaftar.".to_owned()))?;
        self.deliver_notification(
            principal.profile_id,
            principal.profile_id,
            Some(device_id),
            crate::NotificationKind::Test,
            request_id,
        )
        .await
    }

    pub async fn admin_notify_resident(
        &self,
        admin_id: Uuid,
        profile_id: Uuid,
        request: crate::AdminNotificationRequest,
        request_id: Option<String>,
    ) -> Result<crate::PushReport, AppError> {
        self.deliver_notification(admin_id, profile_id, None, request.kind, request_id)
            .await
    }

    async fn deliver_notification(
        &self,
        actor: Uuid,
        profile: Uuid,
        device: Option<Uuid>,
        kind: crate::NotificationKind,
        request_id: Option<String>,
    ) -> Result<crate::PushReport, AppError> {
        use crate::push::Delivery;
        use tki_http_common::RateLimiter;
        static LIMIT: std::sync::OnceLock<RateLimiter> = std::sync::OnceLock::new();
        let actor_kind = if device.is_some() {
            "resident"
        } else {
            "admin"
        };
        LIMIT
            .get_or_init(|| RateLimiter::new(3, Duration::from_secs(60)))
            .check_retry_after(&format!("push:{actor_kind}:{profile}"))
            .map_err(|_| {
                AppError::TooManyRequests(
                    "Tunggu sebentar sebelum mengirim notifikasi lagi.".to_owned(),
                )
            })?;
        let tokens = self
            .repo
            .push_tokens(profile, device, kind.label())
            .await
            .map_err(AppError::Internal)?;
        let mut report = crate::PushReport::default();
        if tokens.is_empty() {
            return Ok(report);
        }
        let sender = crate::push::sender()?;
        let access: Arc<str> = Arc::from(sender.access_token().await?);
        let mut tasks = tokio::task::JoinSet::new();
        for token in tokens {
            let access = Arc::clone(&access);
            tasks.spawn(async move {
                let result = sender.send(&access, kind, &token).await;
                (result, token)
            });
        }
        let mut auth_error = false;
        while let Some(result) = tasks.join_next().await {
            match result {
                Ok((Delivery::Accepted, _)) => report.accepted += 1,
                Ok((Delivery::Expired, token)) => {
                    report.expired += 1;
                    self.repo
                        .remove_push_token(profile, &token)
                        .await
                        .map_err(AppError::Internal)?;
                }
                Ok((Delivery::Unauthorized, _)) => {
                    auth_error = true;
                    report.failed += 1;
                }
                _ => report.failed += 1,
            }
        }
        self.audit(
            Some(actor),
            actor_kind,
            "notification.send",
            "profile",
            Some(profile.to_string()),
            json!({"kind": kind.label(), "result": &report}),
            None,
            request_id,
        )
        .await;
        if auth_error && report.accepted == 0 {
            return Err(AppError::ServiceUnavailable(
                "Akses pengiriman notifikasi belum tersedia.".to_owned(),
            ));
        }
        Ok(report)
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
        if !self
            .repo
            .cluster_exists(&req.cluster_slug)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::BadRequest("Klaster tidak ditemukan.".to_owned()));
        }
        req.block = validate_clean_text("Blok", &req.block, 1, 32)?;
        req.house_number = validate_clean_text("Nomor rumah", &req.house_number, 1, 32)?;
        req.contact_phone_e164 = normalize_id_phone(&req.contact_phone_e164)?;
        req.note = match req.note.as_deref() {
            Some(note) if !note.trim().is_empty() => {
                Some(validate_clean_text("Catatan", note, 1, 500)?)
            }
            _ => None,
        };
        req.proof_storage_key = match req.proof_storage_key.as_deref() {
            Some(key) if !key.trim().is_empty() => {
                Some(validate_proof_storage_key(principal.profile_id, key)?)
            }
            _ => None,
        };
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
        let is_noop = match field {
            "email" => profile.email.eq_ignore_ascii_case(&requested_value),
            "full_name" => profile.full_name.trim() == requested_value,
            "phone_e164" => profile.phone_e164.as_deref() == Some(requested_value.as_str()),
            _ => false,
        };
        if is_noop {
            return Err(AppError::BadRequest(
                "Nilai yang diajukan sama dengan data saat ini.".to_owned(),
            ));
        }

        let old_masked = match field {
            "email" => Some(mask_value("email", &profile.email)),
            "full_name" => Some(mask_value("full_name", &profile.full_name)),
            "phone_e164" => profile
                .phone_e164
                .as_deref()
                .map(|p| mask_value("phone", p)),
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
        ip_key: &str,
        ip_masked: &str,
        request_id: Option<String>,
    ) -> Result<DeletionRequestRecord, AppError> {
        self.ensure_not_locked("delete_acct", ip_key, &principal.email)
            .await?;
        if req.confirm.trim() != "HAPUS-AKUN" {
            return Err(AppError::BadRequest(
                "Ketik HAPUS-AKUN untuk mengonfirmasi penghapusan akun.".to_owned(),
            ));
        }
        let reason = match req.reason.as_deref() {
            Some(r) if !r.trim().is_empty() => Some(validate_clean_text("Alasan", r, 1, 500)?),
            _ => None,
        };
        let step_tokens = match self
            .idp
            .sign_in_with_password(&principal.email, &req.current_password)
            .await
        {
            Ok(t) => t,
            Err(AppError::Unauthorized(_)) => {
                self.lockouts.lock().await.record_failure(
                    "delete_acct",
                    ip_key,
                    &principal.email,
                    Instant::now(),
                );
                return Err(AppError::Unauthorized(
                    "Kata sandi saat ini tidak sesuai.".to_owned(),
                ));
            }
            Err(other) => return Err(other),
        };
        self.lockouts
            .lock()
            .await
            .clear_pair_success("delete_acct", ip_key, &principal.email);

        let record = self
            .repo
            .create_deletion_request(principal.profile_id, reason.as_deref())
            .await
            .map_err(map_db_conflict)?;
        self.repo
            .revoke_all_devices_and_bump(principal.profile_id, Some("suspended"))
            .await
            .map_err(AppError::Internal)?;
        if let Err(ban_err) = self
            .idp
            .admin_ban_user(principal.profile_id, "876000h")
            .await
        {
            tracing::warn!(error = %ban_err, user_id = %principal.profile_id, "admin_ban_user gagal saat deletion request");
        }
        if let Err(out_err) = self.idp.sign_out_global(&step_tokens.access_token).await {
            tracing::warn!(error = %out_err, user_id = %principal.profile_id, "sign_out_global gagal saat deletion request");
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

    // ---------- Admin staff operations (mounted behind `residents:read` / `residents:write`) ----------

    pub async fn admin_list_accounts(
        &self,
        status: &str,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<crate::domain::AccountReview>, AppError> {
        if !matches!(status, "pending" | "active" | "rejected") {
            return Err(AppError::BadRequest("Status akun tidak valid.".to_owned()));
        }
        self.repo
            .list_accounts(status, limit.clamp(1, 100), offset.max(0))
            .await
            .map_err(AppError::Internal)
    }

    pub async fn admin_review_account(
        &self,
        id: Uuid,
        actor: Uuid,
        decision: &str,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        let next = match decision {
            "approve" => "active",
            "reject" => "rejected",
            _ => {
                return Err(AppError::BadRequest(
                    "Keputusan admin tidak valid.".to_owned(),
                ))
            }
        };
        if !self
            .repo
            .review_account(id, actor, next, request_id.as_deref())
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::Conflict(
                "Pendaftaran ini tidak lagi menunggu persetujuan.".to_owned(),
            ));
        }
        Ok(())
    }

    pub async fn admin_create_invitation(
        &self,
        admin_id: Uuid,
        req: AdminCreateInvitationRequest,
        ip_masked: Option<String>,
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
        let hours = match req.expires_in_hours {
            Some(h) if !(1..=336).contains(&h) => {
                return Err(AppError::BadRequest(
                    "expires_in_hours harus antara 1 dan 336 jam.".to_owned(),
                ));
            }
            Some(h) => h,
            None => 72,
        };
        if req.relation.as_str() == "owner"
            && self
                .repo
                .unit_has_active_owner(req.unit_id, Utc::now().date_naive())
                .await
                .map_err(AppError::Internal)?
        {
            return Err(AppError::Conflict(
                "Unit ini sudah memiliki pemilik aktif.".to_owned(),
            ));
        }

        let expires_at = Utc::now() + chrono::Duration::hours(hours);
        let invitation_id = Uuid::new_v4();
        let invite_code = Self::generate_invite_code();
        let code_hash = self.compute_invite_hash(invitation_id, &email, &invite_code)?;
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
            ip_masked,
            request_id,
        )
        .await;
        Ok(AdminCreateInvitationResponse {
            invitation,
            invite_code,
        })
    }

    pub async fn admin_list_invitations(
        &self,
        limit: i64,
    ) -> Result<Vec<InvitationSummary>, AppError> {
        self.repo
            .admin_list_invitations(limit.clamp(1, 100))
            .await
            .map_err(AppError::Internal)
    }

    pub async fn admin_revoke_invitation(
        &self,
        admin_id: Uuid,
        id: Uuid,
        ip_masked: Option<String>,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        let ok = self
            .repo
            .admin_revoke_invitation(id)
            .await
            .map_err(AppError::Internal)?;
        if !ok {
            return Err(AppError::NotFound(
                "Undangan aktif tidak ditemukan.".to_owned(),
            ));
        }
        self.audit(
            Some(admin_id),
            "admin",
            "admin.invitation.revoked",
            "invitation",
            Some(id.to_string()),
            json!({}),
            ip_masked,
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
        if let Some(st) = status {
            if !matches!(st, "pending" | "approved" | "rejected" | "cancelled") {
                return Err(AppError::BadRequest(
                    "Filter status klaim tidak valid.".to_owned(),
                ));
            }
        }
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
        ip_masked: Option<String>,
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
        let note = match req.review_note.as_deref() {
            Some(n) if !n.trim().is_empty() => {
                Some(validate_clean_text("Catatan review", n, 1, 500)?)
            }
            _ => None,
        };
        let updated = self
            .repo
            .review_unit_claim(
                claim_id,
                admin_id,
                &req.status,
                req.unit_id,
                req.valid_from,
                req.valid_to,
                note.as_deref(),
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
            ip_masked,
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
        if let Some(st) = status {
            if !matches!(st, "pending" | "approved" | "rejected" | "cancelled") {
                return Err(AppError::BadRequest(
                    "Filter status pengajuan identitas tidak valid.".to_owned(),
                ));
            }
        }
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
        ip_masked: Option<String>,
        request_id: Option<String>,
    ) -> Result<IdentityChangeRecord, AppError> {
        if !matches!(req.status.as_str(), "approved" | "rejected") {
            return Err(AppError::BadRequest(
                "Status review harus 'approved' atau 'rejected'.".to_owned(),
            ));
        }
        let note = match req.review_note.as_deref() {
            Some(n) if !n.trim().is_empty() => {
                Some(validate_clean_text("Catatan review", n, 1, 500)?)
            }
            _ => None,
        };

        // Load pending row BEFORE mutating GoTrue or DB status so failures remain retryable.
        let pending = self
            .repo
            .list_all_identity_requests(Some("pending"), 100)
            .await
            .map_err(AppError::Internal)?
            .into_iter()
            .find(|r| r.id == req_id)
            .ok_or_else(|| {
                AppError::NotFound("Pengajuan identitas pending tidak ditemukan.".to_owned())
            })?;

        if req.status == "approved" && pending.field_name == "occupancy_transfer" {
            return Err(AppError::BadRequest(
                "Transfer okupansi harus diproses manual melalui endpoint okupansi.".to_owned(),
            ));
        }

        if req.status == "approved" && pending.field_name == "email" {
            self.idp
                .admin_update_email(pending.profile_id, &pending.requested_value)
                .await?;
        }

        let updated = self
            .repo
            .review_identity_request(req_id, admin_id, &req.status, note.as_deref())
            .await
            .map_err(map_db_conflict)?;

        if req.status == "approved"
            && matches!(
                updated.field_name.as_str(),
                "full_name" | "phone_e164" | "email"
            )
        {
            self.repo
                .apply_profile_identity_change(
                    updated.profile_id,
                    &updated.field_name,
                    &updated.requested_value,
                )
                .await
                .map_err(map_db_conflict)?;
            if updated.field_name == "email" {
                self.repo
                    .revoke_all_devices_and_bump(updated.profile_id, None)
                    .await
                    .map_err(AppError::Internal)?;
            }
        }
        self.audit(
            Some(admin_id),
            "admin",
            "admin.identity_request.reviewed",
            "identity_change_request",
            Some(req_id.to_string()),
            json!({ "status": req.status, "field": updated.field_name }),
            ip_masked,
            request_id,
        )
        .await;
        Ok(updated)
    }

    pub async fn admin_list_occupancies(
        &self,
        profile_id: Option<Uuid>,
        limit: i64,
    ) -> Result<Vec<AdminOccupancyView>, AppError> {
        self.repo
            .admin_list_occupancies(profile_id, limit.clamp(1, 200))
            .await
            .map_err(AppError::Internal)
    }

    pub async fn admin_create_occupancy(
        &self,
        admin_id: Uuid,
        req: AdminCreateOccupancyRequest,
        ip_masked: Option<String>,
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
            ip_masked,
            request_id,
        )
        .await;
        Ok(occ_id)
    }

    pub async fn admin_update_occupancy(
        &self,
        admin_id: Uuid,
        occupancy_id: Uuid,
        mut req: AdminUpdateOccupancyRequest,
        ip_masked: Option<String>,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if let Some(st) = req.status.as_deref() {
            if !matches!(st, "active" | "revoked" | "expired") {
                return Err(AppError::BadRequest(
                    "Status okupansi tidak valid.".to_owned(),
                ));
            }
        }
        req.revoke_reason = match req.revoke_reason.as_deref() {
            Some(r) if !r.trim().is_empty() => {
                Some(validate_clean_text("Alasan pencabutan", r, 1, 300)?)
            }
            _ => None,
        };
        let profile_id = self
            .repo
            .admin_update_occupancy(admin_id, occupancy_id, &req)
            .await
            .map_err(map_db_conflict)?
            .ok_or_else(|| AppError::NotFound("Okupansi tidak ditemukan.".to_owned()))?;
        if let Err(tier_err) = self
            .repo
            .admin_refresh_tier(profile_id, Utc::now().date_naive())
            .await
        {
            tracing::warn!(error = %tier_err, %profile_id, "admin_refresh_tier gagal setelah update okupansi");
        }
        self.audit(
            Some(admin_id),
            "admin",
            "admin.occupancy.updated",
            "occupancy",
            Some(occupancy_id.to_string()),
            json!({ "status": req.status }),
            ip_masked,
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
        ip_masked: Option<String>,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        let reason = match req.reason.as_deref() {
            Some(r) if !r.trim().is_empty() => {
                Some(validate_clean_text("Alasan suspend", r, 1, 300)?)
            }
            _ => None,
        };
        if self
            .repo
            .get_profile(profile_id)
            .await
            .map_err(AppError::Internal)?
            .is_none()
        {
            return Err(AppError::NotFound(
                "Profil penghuni tidak ditemukan.".to_owned(),
            ));
        }
        self.idp.require_admin()?;
        self.repo
            .revoke_all_devices_and_bump(profile_id, Some("suspended"))
            .await
            .map_err(AppError::Internal)?;
        // Surface GoTrue ban failures loudly so admin knows if external ban needs retry.
        self.idp.admin_ban_user(profile_id, "876000h").await?;
        self.audit(
            Some(admin_id),
            "admin",
            "admin.resident.suspended",
            "profile",
            Some(profile_id.to_string()),
            json!({ "reason": reason }),
            ip_masked,
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn admin_list_audit_logs(
        &self,
        limit: i64,
        before_created_at: Option<DateTime<Utc>>,
        before_id: Option<Uuid>,
    ) -> Result<Vec<ResidentAuditEntry>, AppError> {
        self.repo
            .list_audit_logs(limit.clamp(1, 100), before_created_at, before_id)
            .await
            .map_err(AppError::Internal)
    }
}

fn map_db_conflict(err: String) -> AppError {
    if err.contains("duplicate key")
        || err.contains("unique constraint")
        || err.contains("CONFLICT:")
    {
        AppError::Conflict("Data bentrok dengan catatan yang sudah ada.".to_owned())
    } else if err.contains("NOT_FOUND:") {
        AppError::NotFound("Data tidak ditemukan.".to_owned())
    } else if err.contains("foreign key") {
        AppError::BadRequest("Referensi unit atau profil tidak valid.".to_owned())
    } else if err.contains("check constraint") || err.contains("violates check") {
        AppError::BadRequest("Format data tidak memenuhi aturan validasi.".to_owned())
    } else {
        AppError::Internal(err)
    }
}
