use std::sync::Arc;

use chrono::{DateTime, Utc};
use tki_http_common::{AppError, CursorPage};
use uuid::Uuid;

use crate::domain::{AuditLogEntry, AuditRepository, NewAuditEvent};

fn parse_cursor(raw: &str) -> Result<(DateTime<Utc>, Option<Uuid>), AppError> {
    if let Some((ts_part, id_part)) = raw.split_once('|') {
        let ts = DateTime::parse_from_rfc3339(ts_part)
            .map(|dt| dt.with_timezone(&Utc))
            .map_err(|_| AppError::BadRequest("Cursor audit log tidak valid.".to_owned()))?;
        let id = Uuid::parse_str(id_part)
            .map_err(|_| AppError::BadRequest("Cursor audit log tidak valid.".to_owned()))?;
        Ok((ts, Some(id)))
    } else {
        let ts = DateTime::parse_from_rfc3339(raw)
            .map(|dt| dt.with_timezone(&Utc))
            .map_err(|_| AppError::BadRequest("Cursor audit log tidak valid.".to_owned()))?;
        Ok((ts, None))
    }
}

#[derive(Clone)]
pub struct AuditService {
    repo: Arc<dyn AuditRepository>,
}

impl AuditService {
    #[must_use]
    pub fn new(repo: Arc<dyn AuditRepository>) -> Self {
        Self { repo }
    }

    pub async fn record(&self, event: NewAuditEvent) {
        if let Err(err) = self.repo.append(&event).await {
            tracing::warn!(
                action = %event.action,
                resource = %event.resource_type,
                error = %err,
                "gagal mencatat audit log"
            );
        }
    }

    pub async fn list_recent(
        &self,
        limit: i64,
        cursor: Option<&str>,
    ) -> Result<CursorPage<AuditLogEntry>, AppError> {
        self.list_recent_filtered(None, limit, cursor).await
    }

    pub async fn list_recent_filtered(
        &self,
        q: Option<&str>,
        limit: i64,
        cursor: Option<&str>,
    ) -> Result<CursorPage<AuditLogEntry>, AppError> {
        let (before_ts, before_id) = match cursor {
            Some(raw) if !raw.is_empty() => {
                let (ts, id) = parse_cursor(raw)?;
                (Some(ts), id)
            }
            _ => (None, None),
        };
        let fetch_limit = limit.saturating_add(1);
        let rows = self
            .repo
            .list_recent_search(q, fetch_limit, before_ts, before_id)
            .await
            .map_err(AppError::Internal)?;

        Ok(CursorPage::from_rows(rows, limit, |row| {
            format!("{}|{}", row.created_at.to_rfc3339(), row.id)
        }))
    }
}
