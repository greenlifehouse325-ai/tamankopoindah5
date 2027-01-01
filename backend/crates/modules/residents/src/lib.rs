//! Isolated MyTKI mobile resident identity module backed by Supabase Auth (ES256/RS256 JWKS)
//! and dedicated PostgreSQL schemas (`residents` and `residents_audit`).

pub mod application;
mod assistant;
pub use assistant::AssistantUsage;
pub mod config;
pub mod domain;
pub mod infrastructure;
pub mod jwks;
pub mod presentation;
mod push;
pub use push::{AdminNotificationRequest, NotificationKind, PushReport};
pub mod supabase_auth;

pub use application::ResidentsService;
pub use config::{ResidentConfig, ResidentConfigError};
pub use domain::{
    ActivateAccountRequest, AdminCreateInvitationRequest, AdminCreateInvitationResponse,
    AdminCreateOccupancyRequest, AdminOccupancyView, AdminReviewClaimRequest,
    AdminReviewIdentityRequest, AdminSuspendRequest, AdminUpdateOccupancyRequest,
    AuthSessionTokens, ChangePasswordRequest, ConsentEvidence, CreateDeletionRequest,
    CreateIdentityChangeRequest, CreateUnitClaimRequest, DeletionRequestRecord, DeviceInput,
    DevicePlatform, DeviceSessionStatus, DeviceSessionView, ForgotPasswordRequest,
    IdentityChangeRecord, IdentityField, IdentityProvider, InvitationRecord, InvitationSummary,
    NeutralMessageResponse, NewResidentAuditEvent, ProfileStatus, RegisterRequest,
    ResendOtpRequest, ResetPasswordRequest, ResidentAuditEntry, ResidentAuthResponse,
    ResidentExportResponse, ResidentLoginRequest, ResidentLogoutRequest, ResidentMeResponse,
    ResidentPreferences, ResidentPrincipal, ResidentProfileRecord, ResidentRefreshRequest,
    ResidentTier, ResidentUnitView, ResidentsRepository, ThemeMode, TokenVerifier, UnitClaimRecord,
    UnitRelation, UpdateDeviceTokenRequest, UpdatePreferencesRequest, VerifiedIdentityClaims,
    VerifyOtpRequest,
};
pub use infrastructure::PgResidentsRepository;
pub use jwks::JwksTokenVerifier;
pub use presentation::{router, ResidentsState};
pub use supabase_auth::SupabaseAuthClient;
