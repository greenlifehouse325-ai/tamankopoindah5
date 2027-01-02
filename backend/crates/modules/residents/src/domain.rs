//! Domain entities, strict DTO validation, and repository/provider traits for `tki-residents`.

use async_trait::async_trait;
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tki_http_common::{has_null_byte, is_valid_email, is_valid_slug, AppError};
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ProfileStatus {
    Invited,
    Active,
    Suspended,
    Deleted,
}

impl ProfileStatus {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Invited => "invited",
            Self::Active => "active",
            Self::Suspended => "suspended",
            Self::Deleted => "deleted",
        }
    }

    #[must_use]
    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "invited" => Some(Self::Invited),
            "active" => Some(Self::Active),
            "suspended" => Some(Self::Suspended),
            "deleted" => Some(Self::Deleted),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ResidentTier {
    AccountVerified,
    UnitVerified,
}

impl ResidentTier {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::AccountVerified => "account_verified",
            Self::UnitVerified => "unit_verified",
        }
    }

    #[must_use]
    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "account_verified" => Some(Self::AccountVerified),
            "unit_verified" => Some(Self::UnitVerified),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum UnitRelation {
    Owner,
    Tenant,
    Family,
}

impl UnitRelation {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Owner => "owner",
            Self::Tenant => "tenant",
            Self::Family => "family",
        }
    }

    #[must_use]
    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "owner" => Some(Self::Owner),
            "tenant" => Some(Self::Tenant),
            "family" => Some(Self::Family),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum DevicePlatform {
    Android,
    Ios,
    Web,
}

impl DevicePlatform {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Android => "android",
            Self::Ios => "ios",
            Self::Web => "web",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ThemeMode {
    Light,
    Dark,
    System,
}

impl ThemeMode {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Light => "light",
            Self::Dark => "dark",
            Self::System => "system",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum IdentityField {
    FullName,
    PhoneE164,
    Email,
    OccupancyTransfer,
}

impl IdentityField {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::FullName => "full_name",
            Self::PhoneE164 => "phone_e164",
            Self::Email => "email",
            Self::OccupancyTransfer => "occupancy_transfer",
        }
    }
}

#[derive(Debug, Clone)]
pub struct VerifiedIdentityClaims {
    pub user_id: Uuid,
    pub email: Option<String>,
    pub issued_at: i64,
    pub expires_at: i64,
    pub aal: Option<String>,
    pub session_id: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ResidentPrincipal {
    pub profile_id: Uuid,
    pub email: String,
    pub full_name: String,
    pub tier: ResidentTier,
    pub device_id: Option<Uuid>,
    pub aal: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeviceSessionStatus {
    Active,
    Missing,
    Revoked,
    SessionMismatch,
}

#[derive(Debug, Clone)]
pub struct AuthSessionTokens {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_in: u64,
    pub user_id: Uuid,
    pub email: String,
    pub full_name: Option<String>,
    pub email_confirmed: bool,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ResidentProfileRecord {
    pub id: Uuid,
    pub official_resident_code: Option<String>,
    pub full_name: String,
    pub email: String,
    pub phone_e164: Option<String>,
    pub email_verified_at: Option<DateTime<Utc>>,
    pub status: String,
    pub tier: String,
    #[serde(skip_serializing)]
    pub token_revoked_before: Option<DateTime<Utc>>,
    #[serde(skip_serializing)]
    pub deleted_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ResidentUnitView {
    pub occupancy_id: Uuid,
    pub unit_id: Uuid,
    pub official_unit_code: String,
    pub cluster_slug: String,
    pub cluster_name: String,
    pub block: String,
    pub house_number: String,
    pub unit_label: String,
    pub relation: String,
    pub valid_from: NaiveDate,
    pub valid_to: Option<NaiveDate>,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct AdminOccupancyView {
    pub occupancy_id: Uuid,
    pub profile_id: Uuid,
    pub full_name: String,
    pub email: String,
    pub unit_id: Uuid,
    pub official_unit_code: String,
    pub cluster_slug: String,
    pub cluster_name: String,
    pub block: String,
    pub house_number: String,
    pub unit_label: String,
    pub relation: String,
    pub valid_from: NaiveDate,
    pub valid_to: Option<NaiveDate>,
    pub status: String,
}

#[derive(Debug, Clone)]
pub struct InvitationRecord {
    pub id: Uuid,
    pub email: String,
    pub full_name: String,
    pub phone_e164: Option<String>,
    pub unit_id: Uuid,
    pub relation: String,
    pub valid_from: NaiveDate,
    pub valid_to: Option<NaiveDate>,
    pub code_hash: String,
    pub attempts: i32,
    pub max_attempts: i32,
    pub expires_at: DateTime<Utc>,
    pub accepted_at: Option<DateTime<Utc>>,
    pub revoked_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct InvitationSummary {
    pub id: Uuid,
    pub email: String,
    pub full_name: String,
    pub unit_id: Uuid,
    pub relation: String,
    pub valid_from: NaiveDate,
    pub valid_to: Option<NaiveDate>,
    pub attempts: i32,
    pub max_attempts: i32,
    pub expires_at: DateTime<Utc>,
    pub accepted_at: Option<DateTime<Utc>>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub created_by: Uuid,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct UnitClaimRecord {
    pub id: Uuid,
    pub profile_id: Uuid,
    pub cluster_slug: String,
    pub block: String,
    pub house_number: String,
    pub relation: String,
    pub contact_phone_e164: String,
    pub note: Option<String>,
    pub proof_storage_key: Option<String>,
    pub status: String,
    pub reviewed_by: Option<Uuid>,
    pub reviewed_at: Option<DateTime<Utc>>,
    pub review_note: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct IdentityChangeRecord {
    pub id: Uuid,
    pub profile_id: Uuid,
    pub field_name: String,
    pub old_value_masked: Option<String>,
    pub requested_value: String,
    pub reason: Option<String>,
    pub status: String,
    pub reviewed_by: Option<Uuid>,
    pub reviewed_at: Option<DateTime<Utc>>,
    pub review_note: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct DeviceSessionView {
    pub id: Uuid,
    pub device_id: Uuid,
    pub device_name: String,
    pub platform: String,
    pub app_version: Option<String>,
    pub last_ip_masked: Option<String>,
    pub last_seen_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ResidentPreferences {
    pub billing_alerts: bool,
    pub cluster_announcements: bool,
    pub estate_updates: bool,
    pub theme_mode: String,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ConsentEvidence {
    pub id: Uuid,
    pub consent_type: String,
    pub version: String,
    pub accepted_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct DeletionRequestRecord {
    pub id: Uuid,
    pub profile_id: Uuid,
    pub reason: Option<String>,
    pub status: String,
    pub requested_at: DateTime<Utc>,
    pub processed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ResidentAuditEntry {
    pub id: Uuid,
    pub actor_id: Option<Uuid>,
    pub actor_kind: String,
    pub action: String,
    pub resource_type: String,
    pub resource_id: Option<String>,
    pub summary: Value,
    pub ip_masked: Option<String>,
    pub request_id: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct NewResidentAuditEvent {
    pub actor_id: Option<Uuid>,
    pub actor_kind: &'static str,
    pub action: &'static str,
    pub resource_type: &'static str,
    pub resource_id: Option<String>,
    pub summary: Value,
    pub ip_masked: Option<String>,
    pub request_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ResidentMeResponse {
    pub profile: ResidentProfileRecord,
    pub active_units_count: usize,
    pub unit_verified: bool,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ResidentAuthResponse {
    pub access_token: String,
    pub refresh_token: String,
    pub token_type: &'static str,
    pub expires_in: u64,
    pub resident: ResidentMeResponse,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ResidentExportResponse {
    pub exported_at: DateTime<Utc>,
    pub profile: ResidentProfileRecord,
    pub units: Vec<ResidentUnitView>,
    pub preferences: ResidentPreferences,
    pub sessions: Vec<DeviceSessionView>,
    pub unit_claims: Vec<UnitClaimRecord>,
    pub identity_requests: Vec<IdentityChangeRecord>,
    pub consents: Vec<ConsentEvidence>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct DeviceInput {
    pub device_id: Uuid,
    pub device_name: Option<String>,
    pub platform: DevicePlatform,
    pub app_version: Option<String>,
    pub fcm_token: Option<String>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ActivateAccountRequest {
    pub email: String,
    pub invite_code: String,
    pub password: String,
    pub unit_id: Option<Uuid>,
    pub full_name: Option<String>,
    pub phone_e164: Option<String>,
    pub device: DeviceInput,
    pub accept_privacy_version: String,
    pub accept_terms_version: String,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RegisterRequest {
    pub email: String,
    pub password: String,
    pub full_name: String,
    pub phone_e164: Option<String>,
    pub accept_privacy_version: String,
    pub accept_terms_version: String,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct VerifyOtpRequest {
    pub email: String,
    pub otp_code: String,
    pub device: Option<DeviceInput>,
    pub accept_privacy_version: Option<String>,
    pub accept_terms_version: Option<String>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ResendOtpRequest {
    pub email: String,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ResidentLoginRequest {
    pub email: String,
    pub password: String,
    pub device: DeviceInput,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ResidentRefreshRequest {
    pub refresh_token: String,
    pub device_id: Uuid,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ResidentLogoutRequest {
    pub device_id: Option<Uuid>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ForgotPasswordRequest {
    pub email: String,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CheckInvitationRequest {
    pub email: String,
    pub invite_code: String,
}

#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct VerifyRecoveryRequest {
    pub email: String,
    pub otp_code: String,
}

#[derive(Serialize, ToSchema)]
pub struct RecoveryApproval {
    pub recovery_ticket: String,
    pub expires_in: u64,
}

#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ResetPasswordRequest {
    pub email: String,
    pub recovery_ticket: String,
    pub new_password: String,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ChangePasswordRequest {
    pub current_password: String,
    pub new_password: String,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpdateDeviceTokenRequest {
    pub device_id: Uuid,
    pub app_version: Option<String>,
    pub fcm_token: Option<String>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpdatePreferencesRequest {
    pub billing_alerts: bool,
    pub cluster_announcements: bool,
    pub estate_updates: bool,
    pub theme_mode: ThemeMode,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CreateUnitClaimRequest {
    pub cluster_slug: String,
    pub block: String,
    pub house_number: String,
    pub relation: UnitRelation,
    pub contact_phone_e164: String,
    pub note: Option<String>,
    pub proof_storage_key: Option<String>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CreateIdentityChangeRequest {
    pub field_name: IdentityField,
    pub requested_value: String,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CreateDeletionRequest {
    pub current_password: String,
    pub confirm: String,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AdminCreateInvitationRequest {
    pub email: String,
    pub full_name: String,
    pub phone_e164: Option<String>,
    pub unit_id: Uuid,
    pub relation: UnitRelation,
    pub valid_from: NaiveDate,
    pub valid_to: Option<NaiveDate>,
    pub expires_in_hours: Option<i64>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct AdminCreateInvitationResponse {
    pub invitation: InvitationSummary,
    /// Returned exactly once at creation time so staff can deliver it via official channel.
    pub invite_code: String,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AdminReviewClaimRequest {
    pub status: String,
    pub unit_id: Option<Uuid>,
    pub valid_from: Option<NaiveDate>,
    pub valid_to: Option<NaiveDate>,
    pub review_note: Option<String>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AdminReviewIdentityRequest {
    pub status: String,
    pub review_note: Option<String>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AdminCreateOccupancyRequest {
    pub profile_id: Uuid,
    pub unit_id: Uuid,
    pub relation: UnitRelation,
    pub valid_from: NaiveDate,
    pub valid_to: Option<NaiveDate>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AdminUpdateOccupancyRequest {
    pub status: Option<String>,
    pub valid_to: Option<NaiveDate>,
    pub clear_valid_to: Option<bool>,
    pub revoke_reason: Option<String>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AdminSuspendRequest {
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct NeutralMessageResponse {
    pub message: String,
}

pub fn normalize_email(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim().to_ascii_lowercase();
    if !is_valid_email(&trimmed) {
        return Err(AppError::BadRequest("Format email tidak valid.".to_owned()));
    }
    Ok(trimmed)
}

pub fn normalize_id_phone(raw: &str) -> Result<String, AppError> {
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_ascii_digit() || *c == '+')
        .collect();
    let normalized = if let Some(rest) = cleaned.strip_prefix("08") {
        format!("+628{rest}")
    } else if let Some(rest) = cleaned.strip_prefix("628") {
        format!("+628{rest}")
    } else {
        cleaned
    };
    let rest_ok = normalized.strip_prefix("+628").is_some_and(|tail| {
        (8..=12).contains(&tail.len()) && tail.bytes().all(|b| b.is_ascii_digit())
    });
    if !rest_ok {
        return Err(AppError::BadRequest(
            "Nomor telepon wajib format seluler Indonesia (+628... atau 08...).".to_owned(),
        ));
    }
    Ok(normalized)
}

pub fn validate_password(
    password: &str,
    email: &str,
    full_name: Option<&str>,
) -> Result<(), AppError> {
    if has_null_byte(password) || password.chars().count() < 8 || password.len() > 256 {
        return Err(AppError::BadRequest(
            "Kata sandi harus terdiri dari 8 hingga 256 karakter.".to_owned(),
        ));
    }
    let lower = password.to_ascii_lowercase();
    const WEAK: &[&str] = &[
        "12345678",
        "123456789",
        "1234567890",
        "password",
        "password123",
        "qwerty123",
        "tamankopo",
        "tamankopoindah",
        "admin123",
        "bandung123",
    ];
    if WEAK.contains(&lower.as_str()) {
        return Err(AppError::BadRequest(
            "Kata sandi terlalu umum. Gunakan kombinasi yang lebih kuat.".to_owned(),
        ));
    }
    if let Some(local) = email.split('@').next() {
        if local.len() >= 4 && lower.contains(&local.to_ascii_lowercase()) {
            return Err(AppError::BadRequest(
                "Kata sandi tidak boleh mengandung alamat email Anda.".to_owned(),
            ));
        }
    }
    if let Some(name) = full_name {
        let trimmed = name.trim().to_ascii_lowercase();
        if trimmed.len() >= 4 && lower.contains(&trimmed) {
            return Err(AppError::BadRequest(
                "Kata sandi tidak boleh mengandung nama lengkap Anda.".to_owned(),
            ));
        }
    }
    Ok(())
}

pub fn validate_clean_text(
    field: &str,
    raw: &str,
    min_len: usize,
    max_len: usize,
) -> Result<String, AppError> {
    let trimmed = raw.trim();
    let count = trimmed.chars().count();
    if has_null_byte(trimmed) || count < min_len || count > max_len {
        return Err(AppError::BadRequest(format!(
            "{field} harus antara {min_len} dan {max_len} karakter."
        )));
    }
    Ok(trimmed.to_owned())
}

pub fn validate_cluster_slug(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim().to_ascii_lowercase();
    if !is_valid_slug(&trimmed) {
        return Err(AppError::BadRequest("Slug klaster tidak valid.".to_owned()));
    }
    Ok(trimmed)
}

pub fn validate_otp_code(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.len() != 6 || !trimmed.bytes().all(|b| b.is_ascii_digit()) {
        return Err(AppError::BadRequest(
            "Masukkan 6 digit kode verifikasi.".to_owned(),
        ));
    }
    Ok(trimmed.to_owned())
}

pub fn validate_device_input(device: &DeviceInput) -> Result<(), AppError> {
    if let Some(name) = device.device_name.as_deref() {
        let t = name.trim();
        if has_null_byte(t) || t.chars().count() > 120 {
            return Err(AppError::BadRequest(
                "Nama perangkat tidak valid (maksimal 120 karakter).".to_owned(),
            ));
        }
    }
    if let Some(ver) = device.app_version.as_deref() {
        let t = ver.trim();
        if has_null_byte(t) || t.chars().count() > 40 {
            return Err(AppError::BadRequest(
                "Versi aplikasi tidak valid (maksimal 40 karakter).".to_owned(),
            ));
        }
    }
    if let Some(tok) = device.fcm_token.as_deref() {
        if tok.is_empty() || !tok.bytes().all(|b| b.is_ascii_graphic()) || tok.len() > 4096 {
            return Err(AppError::BadRequest(
                "Token perangkat tidak valid.".to_owned(),
            ));
        }
    }
    Ok(())
}

/// Strictly restrict unit-claim proof keys to `resident-proofs/{profile_id}/{safe_file}`
/// to prevent path traversal, arbitrary URL injection, or cross-user object references.
pub fn validate_proof_storage_key(profile_id: Uuid, raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.len() > 300
        || has_null_byte(trimmed)
        || trimmed.contains('\\')
        || trimmed.contains("..")
        || trimmed.contains("://")
        || trimmed.bytes().any(|b| b <= 0x20 || b == 0x7f)
    {
        return Err(AppError::BadRequest(
            "Kunci berkas bukti tidak valid.".to_owned(),
        ));
    }
    let prefix = format!("resident-proofs/{profile_id}/");
    let Some(filename) = trimmed.strip_prefix(&prefix) else {
        return Err(AppError::BadRequest(
            "Kunci berkas bukti harus berada di folder akun Anda.".to_owned(),
        ));
    };
    if filename.is_empty()
        || filename.contains('/')
        || !filename
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
    {
        return Err(AppError::BadRequest(
            "Nama berkas bukti tidak valid.".to_owned(),
        ));
    }
    Ok(trimmed.to_owned())
}

#[must_use]
pub fn mask_ip(raw: &str) -> String {
    if let Ok(ip) = raw.parse::<std::net::IpAddr>() {
        match ip {
            std::net::IpAddr::V4(v4) => {
                let o = v4.octets();
                format!("{}.{}.{}.0/24", o[0], o[1], o[2])
            }
            std::net::IpAddr::V6(v6) => {
                let s = v6.segments();
                format!("{:x}:{:x}:{:x}::/48", s[0], s[1], s[2])
            }
        }
    } else {
        "masked".to_owned()
    }
}

#[must_use]
pub fn mask_value(field: &str, value: &str) -> String {
    if field == "email" {
        if let Some((local, dom)) = value.split_once('@') {
            let prefix: String = local.chars().take(2).collect();
            return format!("{prefix}***@{dom}");
        }
    }
    let chars: Vec<char> = value.chars().collect();
    if chars.len() <= 4 {
        "****".to_owned()
    } else {
        let head: String = chars.iter().take(2).collect();
        let tail: String = chars
            .iter()
            .rev()
            .take(2)
            .copied()
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect();
        format!("{head}***{tail}")
    }
}

#[async_trait]
pub trait TokenVerifier: Send + Sync {
    async fn verify_access_token(&self, token: &str) -> Result<VerifiedIdentityClaims, AppError>;
}

#[async_trait]
pub trait IdentityProvider: Send + Sync {
    fn require_admin(&self) -> Result<(), AppError>;
    async fn admin_create_confirmed_user(
        &self,
        email: &str,
        password: &str,
        full_name: &str,
    ) -> Result<Uuid, AppError>;
    async fn admin_delete_user(&self, user_id: Uuid) -> Result<(), AppError>;
    async fn admin_ban_user(&self, user_id: Uuid, duration: &str) -> Result<(), AppError>;
    async fn admin_update_email(&self, user_id: Uuid, new_email: &str) -> Result<(), AppError>;
    async fn update_own_password(
        &self,
        access_token: &str,
        new_password: &str,
    ) -> Result<(), AppError>;
    async fn sign_out_global(&self, access_token: &str) -> Result<(), AppError>;

    async fn sign_up(&self, email: &str, password: &str, full_name: &str) -> Result<(), AppError>;
    async fn verify_email_otp(
        &self,
        email: &str,
        otp_code: &str,
        otp_type: &str,
    ) -> Result<AuthSessionTokens, AppError>;
    async fn resend_signup_otp(&self, email: &str) -> Result<(), AppError>;
    async fn sign_in_with_password(
        &self,
        email: &str,
        password: &str,
    ) -> Result<AuthSessionTokens, AppError>;
    async fn refresh_session(&self, refresh_token: &str) -> Result<AuthSessionTokens, AppError>;
    async fn send_password_recovery(&self, email: &str) -> Result<(), AppError>;
    async fn sign_out_local(&self, access_token: &str) -> Result<(), AppError>;
}

#[async_trait]
#[allow(clippy::too_many_arguments)]
pub trait ResidentsRepository: Send + Sync {
    async fn list_accounts(
        &self,
        status: &str,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<AccountReview>, String>;
    async fn review_account(
        &self,
        profile_id: Uuid,
        admin_id: Uuid,
        next: &str,
        request_id: Option<&str>,
    ) -> Result<bool, String>;
    fn assistant_usage(&self) -> Option<&dyn crate::AssistantUsage> {
        None
    }
    async fn get_profile(&self, profile_id: Uuid) -> Result<Option<ResidentProfileRecord>, String>;
    async fn get_profile_by_email(
        &self,
        email: &str,
    ) -> Result<Option<ResidentProfileRecord>, String>;
    async fn list_active_units(
        &self,
        profile_id: Uuid,
        today: NaiveDate,
    ) -> Result<Vec<ResidentUnitView>, String>;
    async fn get_active_unit(
        &self,
        profile_id: Uuid,
        unit_id: Uuid,
        today: NaiveDate,
    ) -> Result<Option<ResidentUnitView>, String>;
    async fn cluster_exists(&self, slug: &str) -> Result<bool, String>;
    async fn unit_has_active_owner(&self, unit_id: Uuid, today: NaiveDate) -> Result<bool, String>;
    async fn upsert_device(
        &self,
        profile_id: Uuid,
        input: &DeviceInput,
        ip_masked: &str,
        session_id: Option<&str>,
    ) -> Result<(), String>;
    async fn check_device_session(
        &self,
        profile_id: Uuid,
        device_id: Uuid,
        jwt_session_id: Option<&str>,
    ) -> Result<DeviceSessionStatus, String>;
    async fn list_active_devices(&self, profile_id: Uuid)
        -> Result<Vec<DeviceSessionView>, String>;
    async fn revoke_device(&self, profile_id: Uuid, device_id: Uuid) -> Result<bool, String>;
    async fn revoke_all_devices_and_bump(
        &self,
        profile_id: Uuid,
        new_status: Option<&str>,
    ) -> Result<(), String>;
    async fn update_device_token(
        &self,
        profile_id: Uuid,
        req: &UpdateDeviceTokenRequest,
    ) -> Result<bool, String>;

    async fn claim_requested_push_test(
        &self,
        _profile: Uuid,
        _device: Uuid,
    ) -> Result<bool, String> {
        Ok(false)
    }

    async fn push_tokens(
        &self,
        profile_id: Uuid,
        device_id: Option<Uuid>,
        category: &str,
    ) -> Result<Vec<String>, String>;
    async fn remove_push_token(&self, profile_id: Uuid, stale_token: &str) -> Result<(), String>;
    async fn get_preferences(&self, profile_id: Uuid) -> Result<ResidentPreferences, String>;
    async fn upsert_preferences(
        &self,
        profile_id: Uuid,
        req: &UpdatePreferencesRequest,
    ) -> Result<ResidentPreferences, String>;
    async fn list_consents(&self, profile_id: Uuid) -> Result<Vec<ConsentEvidence>, String>;
    async fn insert_consent(
        &self,
        profile_id: Uuid,
        consent_type: &str,
        version: &str,
        ip_masked: &str,
    ) -> Result<(), String>;

    async fn create_unit_claim(
        &self,
        profile_id: Uuid,
        req: &CreateUnitClaimRequest,
    ) -> Result<UnitClaimRecord, String>;
    async fn list_my_unit_claims(&self, profile_id: Uuid) -> Result<Vec<UnitClaimRecord>, String>;
    async fn list_all_unit_claims(
        &self,
        status: Option<&str>,
        limit: i64,
    ) -> Result<Vec<UnitClaimRecord>, String>;
    async fn review_unit_claim(
        &self,
        claim_id: Uuid,
        reviewer_id: Uuid,
        status: &str,
        unit_id: Option<Uuid>,
        valid_from: Option<NaiveDate>,
        valid_to: Option<NaiveDate>,
        review_note: Option<&str>,
    ) -> Result<UnitClaimRecord, String>;

    async fn create_identity_request(
        &self,
        profile_id: Uuid,
        field: &str,
        old_masked: Option<&str>,
        requested: &str,
        reason: Option<&str>,
    ) -> Result<IdentityChangeRecord, String>;
    async fn list_my_identity_requests(
        &self,
        profile_id: Uuid,
    ) -> Result<Vec<IdentityChangeRecord>, String>;
    async fn list_all_identity_requests(
        &self,
        status: Option<&str>,
        limit: i64,
    ) -> Result<Vec<IdentityChangeRecord>, String>;
    async fn review_identity_request(
        &self,
        request_id: Uuid,
        reviewer_id: Uuid,
        status: &str,
        review_note: Option<&str>,
    ) -> Result<IdentityChangeRecord, String>;
    async fn apply_profile_identity_change(
        &self,
        profile_id: Uuid,
        field_name: &str,
        new_value: &str,
    ) -> Result<(), String>;

    async fn create_deletion_request(
        &self,
        profile_id: Uuid,
        reason: Option<&str>,
    ) -> Result<DeletionRequestRecord, String>;

    async fn find_pending_invitations(
        &self,
        email: &str,
        unit_id: Option<Uuid>,
    ) -> Result<Vec<InvitationRecord>, String>;
    async fn increment_invitation_attempts(&self, invitation_id: Uuid) -> Result<i32, String>;
    async fn complete_activation_tx(
        &self,
        invitation: &InvitationRecord,
        profile_id: Uuid,
        email: &str,
        full_name: &str,
        phone_e164: Option<&str>,
        device: &DeviceInput,
        ip_masked: &str,
        privacy_ver: &str,
        terms_ver: &str,
    ) -> Result<(), String>;
    async fn ensure_profile_for_verified_user(
        &self,
        user_id: Uuid,
        email: &str,
        full_name: &str,
        phone_e164: Option<&str>,
    ) -> Result<ResidentProfileRecord, String>;

    async fn admin_create_invitation(
        &self,
        id: Uuid,
        admin_id: Uuid,
        email: &str,
        full_name: &str,
        phone_e164: Option<&str>,
        unit_id: Uuid,
        relation: &str,
        valid_from: NaiveDate,
        valid_to: Option<NaiveDate>,
        code_hash: &str,
        expires_at: DateTime<Utc>,
    ) -> Result<InvitationSummary, String>;
    async fn admin_list_invitations(&self, limit: i64) -> Result<Vec<InvitationSummary>, String>;
    async fn admin_revoke_invitation(&self, id: Uuid) -> Result<bool, String>;
    async fn admin_list_occupancies(
        &self,
        profile_id: Option<Uuid>,
        limit: i64,
    ) -> Result<Vec<AdminOccupancyView>, String>;
    async fn admin_create_occupancy(
        &self,
        admin_id: Uuid,
        req: &AdminCreateOccupancyRequest,
    ) -> Result<Uuid, String>;
    async fn admin_update_occupancy(
        &self,
        admin_id: Uuid,
        occupancy_id: Uuid,
        req: &AdminUpdateOccupancyRequest,
    ) -> Result<Option<Uuid>, String>;
    async fn admin_refresh_tier(
        &self,
        profile_id: Uuid,
        today: NaiveDate,
    ) -> Result<ResidentTier, String>;

    async fn append_audit(&self, event: &NewResidentAuditEvent) -> Result<(), String>;
    async fn list_audit_logs(
        &self,
        limit: i64,
        before_created_at: Option<DateTime<Utc>>,
        before_id: Option<Uuid>,
    ) -> Result<Vec<ResidentAuditEntry>, String>;
}

#[derive(Debug, Serialize, ToSchema)]
pub struct AccountReview {
    pub id: Uuid,
    pub full_name: String,
    pub email: String,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ReviewAccountRequest {
    pub decision: String,
}
