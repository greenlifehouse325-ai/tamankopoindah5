use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::domain::{AssetRecord, AssetRepository, NewPendingAsset};

#[derive(Clone)]
pub struct PgAssetRepository {
    pool: PgPool,
}

impl PgAssetRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[derive(FromRow)]
struct AssetRow {
    id: Uuid,
    kind: String,
    original_filename: String,
    bucket: String,
    object_key: String,
    mime_type: String,
    expected_size_bytes: i64,
    actual_size_bytes: Option<i64>,
    sha256: Option<String>,
    width: Option<i32>,
    height: Option<i32>,
    status: String,
    metadata: Value,
    uploaded_by: Option<Uuid>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

impl From<AssetRow> for AssetRecord {
    fn from(r: AssetRow) -> Self {
        Self {
            id: r.id,
            kind: r.kind,
            original_filename: r.original_filename,
            bucket: r.bucket,
            object_key: r.object_key,
            mime_type: r.mime_type,
            expected_size_bytes: r.expected_size_bytes,
            actual_size_bytes: r.actual_size_bytes,
            sha256: r.sha256,
            width: r.width,
            height: r.height,
            status: r.status,
            metadata: r.metadata,
            uploaded_by: r.uploaded_by,
            created_at: r.created_at,
            updated_at: r.updated_at,
        }
    }
}

#[async_trait]
impl AssetRepository for PgAssetRepository {
    async fn insert_pending(&self, asset: &NewPendingAsset) -> Result<AssetRecord, String> {
        let row: AssetRow = sqlx::query_as(
            "INSERT INTO media.assets \
             (id, kind, original_filename, bucket, object_key, mime_type, expected_size_bytes, uploaded_by) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) \
             RETURNING id, kind, original_filename, bucket, object_key, mime_type, expected_size_bytes, \
                       actual_size_bytes, sha256, width, height, status, metadata, uploaded_by, created_at, updated_at",
        )
        .bind(asset.id)
        .bind(asset.kind.as_str())
        .bind(&asset.original_filename)
        .bind(&asset.bucket)
        .bind(&asset.object_key)
        .bind(&asset.mime_type)
        .bind(asset.expected_size_bytes)
        .bind(asset.uploaded_by)
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(row.into())
    }

    async fn find_by_id(&self, id: Uuid) -> Result<Option<AssetRecord>, String> {
        let row: Option<AssetRow> = sqlx::query_as(
            "SELECT id, kind, original_filename, bucket, object_key, mime_type, expected_size_bytes, \
                    actual_size_bytes, sha256, width, height, status, metadata, uploaded_by, created_at, updated_at \
             FROM media.assets \
             WHERE id = $1 AND deleted_at IS NULL",
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(row.map(Into::into))
    }

    async fn mark_active(
        &self,
        id: Uuid,
        actual_size_bytes: i64,
        sha256: &str,
        metadata: &Value,
    ) -> Result<Option<AssetRecord>, String> {
        let row: Option<AssetRow> = sqlx::query_as(
            "UPDATE media.assets \
             SET status = 'active', actual_size_bytes = $2, sha256 = $3, metadata = $4 \
             WHERE id = $1 AND deleted_at IS NULL AND status = 'pending' \
             RETURNING id, kind, original_filename, bucket, object_key, mime_type, expected_size_bytes, \
                       actual_size_bytes, sha256, width, height, status, metadata, uploaded_by, created_at, updated_at",
        )
        .bind(id)
        .bind(actual_size_bytes)
        .bind(sha256)
        .bind(metadata)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(row.map(Into::into))
    }

    async fn list(
        &self,
        kind: Option<&str>,
        status: Option<&str>,
        limit: i64,
        before: Option<DateTime<Utc>>,
    ) -> Result<Vec<AssetRecord>, String> {
        self.list_cursor(kind, status, limit, before, None).await
    }

    async fn list_cursor(
        &self,
        kind: Option<&str>,
        status: Option<&str>,
        limit: i64,
        before: Option<DateTime<Utc>>,
        before_id: Option<Uuid>,
    ) -> Result<Vec<AssetRecord>, String> {
        let rows: Vec<AssetRow> = sqlx::query_as(
            "SELECT id, kind, original_filename, bucket, object_key, mime_type, expected_size_bytes, \
                    actual_size_bytes, sha256, width, height, status, metadata, uploaded_by, created_at, updated_at \
             FROM media.assets \
             WHERE deleted_at IS NULL \
               AND ($1::text IS NULL OR kind = $1) \
               AND ($2::text IS NULL OR status = $2) \
               AND ($3::timestamptz IS NULL OR created_at < $3 \
                    OR ($4::uuid IS NOT NULL AND created_at = $3 AND id < $4)) \
             ORDER BY created_at DESC, id DESC \
             LIMIT $5",
        )
        .bind(kind)
        .bind(status)
        .bind(before)
        .bind(before_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows.into_iter().map(Into::into).collect())
    }

    async fn find_by_object_key(&self, key: &str) -> Result<Option<AssetRecord>, String> {
        let row: Option<AssetRow> = sqlx::query_as(
            "SELECT id, kind, original_filename, bucket, object_key, mime_type, expected_size_bytes, \
                    actual_size_bytes, sha256, width, height, status, metadata, uploaded_by, created_at, updated_at \
             FROM media.assets \
             WHERE object_key = $1 AND deleted_at IS NULL",
        )
        .bind(key)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(row.map(Into::into))
    }

    async fn list_cursor_search(
        &self,
        kind: Option<&str>,
        status: Option<&str>,
        q: Option<&str>,
        limit: i64,
        before: Option<DateTime<Utc>>,
        before_id: Option<Uuid>,
    ) -> Result<Vec<AssetRecord>, String> {
        let pattern = q
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| format!("%{}%", s.replace('%', "\\%").replace('_', "\\_")));
        let rows: Vec<AssetRow> = sqlx::query_as(
            "SELECT id, kind, original_filename, bucket, object_key, mime_type, expected_size_bytes, \
                    actual_size_bytes, sha256, width, height, status, metadata, uploaded_by, created_at, updated_at \
             FROM media.assets \
             WHERE deleted_at IS NULL \
               AND ($1::text IS NULL OR kind = $1) \
               AND ($2::text IS NULL OR status = $2) \
               AND ($3::text IS NULL OR (original_filename ILIKE $3 OR object_key ILIKE $3)) \
               AND ($4::timestamptz IS NULL OR created_at < $4 \
                    OR ($5::uuid IS NOT NULL AND created_at = $4 AND id < $5)) \
             ORDER BY created_at DESC, id DESC \
             LIMIT $6",
        )
        .bind(kind)
        .bind(status)
        .bind(pattern)
        .bind(before)
        .bind(before_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows.into_iter().map(Into::into).collect())
    }

    async fn count_active(&self) -> Result<usize, String> {
        let count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM media.assets WHERE deleted_at IS NULL AND status = 'active'",
        )
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(usize::try_from(count.max(0)).unwrap_or(0))
    }

    async fn soft_delete(&self, id: Uuid) -> Result<bool, String> {
        let res = sqlx::query(
            "UPDATE media.assets SET deleted_at = NOW(), status = 'archived' \
             WHERE id = $1 AND deleted_at IS NULL",
        )
        .bind(id)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(res.rows_affected() > 0)
    }
}
