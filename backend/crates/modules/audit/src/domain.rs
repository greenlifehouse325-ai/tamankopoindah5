use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::Value;
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AuditActorType {
    User,
    ApiKey,
    System,
}

impl AuditActorType {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::User => "user",
            Self::ApiKey => "api_key",
            Self::System => "system",
        }
    }
}

#[derive(Debug, Clone)]
pub struct NewAuditEvent {
    pub actor_id: Option<Uuid>,
    pub actor_type: AuditActorType,
    pub action: String,
    pub resource_type: String,
    pub resource_id: Option<String>,
    pub summary: Value,
    pub request_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct AuditLogEntry {
    pub id: Uuid,
    pub actor_id: Option<Uuid>,
    pub actor_type: String,
    pub action: String,
    pub resource_type: String,
    pub resource_id: Option<String>,
    pub summary: Value,
    pub request_id: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[async_trait]
pub trait AuditRepository: Send + Sync {
    async fn append(&self, event: &NewAuditEvent) -> Result<(), String>;
    async fn list_recent(
        &self,
        limit: i64,
        before_created_at: Option<DateTime<Utc>>,
    ) -> Result<Vec<AuditLogEntry>, String>;
    async fn list_recent_cursor(
        &self,
        limit: i64,
        before_created_at: Option<DateTime<Utc>>,
        _before_id: Option<Uuid>,
    ) -> Result<Vec<AuditLogEntry>, String> {
        self.list_recent(limit, before_created_at).await
    }
    async fn list_recent_search(
        &self,
        q: Option<&str>,
        limit: i64,
        before_created_at: Option<DateTime<Utc>>,
        before_id: Option<Uuid>,
    ) -> Result<Vec<AuditLogEntry>, String> {
        let _ = q;
        self.list_recent_cursor(limit, before_created_at, before_id)
            .await
    }
}
