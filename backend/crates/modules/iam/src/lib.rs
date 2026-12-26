//! Identity & Access Management: Argon2id password hashing, JWT access tokens,
//! opaque rotating refresh tokens, RBAC permission checks, and device API key support.

pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod presentation;

pub use application::{hash_password, hash_secret_token, verify_password, IamService};
pub use domain::{ApiKeyRecord, AuthPrincipal, IamRepository, TokenClaims, UserRecord};
pub use infrastructure::PgIamRepository;
pub use presentation::{
    AuthState, LoginRequest, LoginResponse, LogoutRequest, RefreshRequest, UserProfileDto,
};
