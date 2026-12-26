use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::domain::{AuditLogEntry, AuditRepository, NewAuditEvent};

#[derive(Clone)]
pub struct PgAuditRepository {
    pool: PgPool,
}

impl PgAuditRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[derive(FromRow)]
struct AuditRow {
    id: Uuid,
    actor_id: Option<Uuid>,
    actor_type: String,
    action: String,
    resource_type: String,
    resource_id: Option<String>,
    summary: Value,
    request_id: Option<String>,
    created_at: DateTime<Utc>,
}

impl From<AuditRow> for AuditLogEntry {
    fn from(row: AuditRow) -> Self {
        Self {
            id: row.id,
            actor_id: row.actor_id,
            actor_type: row.actor_type,
            action: row.action,
            resource_type: row.resource_type,
            resource_id: row.resource_id,
            summary: row.summary,
            request_id: row.request_id,
            created_at: row.created_at,
        }
    }
}

#[async_trait]
impl AuditRepository for PgAuditRepository {
    async fn append(&self, event: &NewAuditEvent) -> Result<(), String> {
        sqlx::query(
            "INSERT INTO audit.logs \
             (id, actor_id, actor_type, action, resource_type, resource_id, summary, request_id) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        )
        .bind(Uuid::new_v4())
        .bind(event.actor_id)
        .bind(event.actor_type.as_str())
        .bind(&event.action)
        .bind(&event.resource_type)
        .bind(&event.resource_id)
        .bind(&event.summary)
        .bind(&event.request_id)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn list_recent(
        &self,
        limit: i64,
        before_created_at: Option<DateTime<Utc>>,
    ) -> Result<Vec<AuditLogEntry>, String> {
        self.list_recent_cursor(limit, before_created_at, None)
            .await
    }

    async fn list_recent_cursor(
        &self,
        limit: i64,
        before_created_at: Option<DateTime<Utc>>,
        before_id: Option<Uuid>,
    ) -> Result<Vec<AuditLogEntry>, String> {
        self.list_recent_search(None, limit, before_created_at, before_id)
            .await
    }

    async fn list_recent_search(
        &self,
        q: Option<&str>,
        limit: i64,
        before_created_at: Option<DateTime<Utc>>,
        before_id: Option<Uuid>,
    ) -> Result<Vec<AuditLogEntry>, String> {
        let pattern = q
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| format!("%{}%", s.replace('%', "\\%").replace('_', "\\_")));
        let rows: Vec<AuditRow> = sqlx::query_as(
            "SELECT id, actor_id, actor_type, action, resource_type, resource_id, summary, request_id, created_at \
             FROM audit.logs \
             WHERE ($1::text IS NULL OR (action ILIKE $1 OR resource_type ILIKE $1 OR COALESCE(resource_id, '') ILIKE $1 OR COALESCE(request_id, '') ILIKE $1)) \
               AND ($2::timestamptz IS NULL OR created_at < $2 \
                    OR ($3::uuid IS NOT NULL AND created_at = $2 AND id < $3)) \
             ORDER BY created_at DESC, id DESC \
             LIMIT $4",
        )
        .bind(pattern)
        .bind(before_created_at)
        .bind(before_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows.into_iter().map(Into::into).collect())
    }
}
