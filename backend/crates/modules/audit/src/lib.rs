//! Append-only audit trail module recording CMS mutations, uploads, and authentication events.

pub mod application;
pub mod domain;
pub mod infrastructure;

pub use application::AuditService;
pub use domain::{AuditActorType, AuditLogEntry, AuditRepository, NewAuditEvent};
pub use infrastructure::PgAuditRepository;
