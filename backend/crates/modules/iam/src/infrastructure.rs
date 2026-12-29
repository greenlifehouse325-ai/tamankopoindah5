use async_trait::async_trait;
use chrono::{DateTime, Utc};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::domain::{ApiKeyRecord, IamRepository, RefreshTokenRecord, UserBrief, UserRecord};

#[derive(Clone)]
pub struct PgIamRepository {
    pool: PgPool,
}

impl PgIamRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[derive(FromRow)]
struct UserBriefRow {
    id: Uuid,
    email: String,
    full_name: String,
}

#[derive(FromRow)]
struct RefreshRow {
    id: Uuid,
    family_id: Uuid,
    user_id: Uuid,
    expires_at: DateTime<Utc>,
    revoked_at: Option<DateTime<Utc>>,
}

#[derive(FromRow)]
struct ApiKeyRow {
    id: Uuid,
    name: String,
    scopes: Vec<String>,
    is_active: bool,
    expires_at: Option<DateTime<Utc>>,
}

#[async_trait]
impl IamRepository for PgIamRepository {
    async fn find_user_by_email(&self, email: &str) -> Result<Option<UserRecord>, String> {
        #[derive(sqlx::FromRow)]
        struct JoinedUserRow {
            id: Uuid,
            email: String,
            full_name: String,
            password_hash: String,
            is_active: bool,
            token_version: i32,
            failed_login_count: i32,
            locked_until: Option<DateTime<Utc>>,
            roles: Vec<String>,
            permissions: Vec<String>,
        }
        let row: Option<JoinedUserRow> = sqlx::query_as(
            "SELECT u.id, u.email, u.full_name, u.password_hash, u.is_active, u.token_version, \
                    u.failed_login_count, u.locked_until, \
                    COALESCE(ARRAY_AGG(DISTINCT r.slug ORDER BY r.slug) FILTER (WHERE r.slug IS NOT NULL), '{}') AS roles, \
                    COALESCE(ARRAY_AGG(DISTINCT p ORDER BY p) FILTER (WHERE p IS NOT NULL), '{}') AS permissions \
             FROM iam.users u \
             LEFT JOIN iam.user_roles ur ON ur.user_id = u.id \
             LEFT JOIN iam.roles r ON r.id = ur.role_id \
             LEFT JOIN LATERAL UNNEST(r.permissions) AS p ON TRUE \
             WHERE LOWER(u.email) = LOWER($1) \
             GROUP BY u.id",
        )
        .bind(email)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;

        Ok(row.map(|u| UserRecord {
            id: u.id,
            email: u.email,
            full_name: u.full_name,
            password_hash: u.password_hash,
            is_active: u.is_active,
            token_version: u.token_version,
            failed_login_count: u.failed_login_count,
            locked_until: u.locked_until,
            roles: u.roles,
            permissions: u.permissions,
        }))
    }

    async fn find_user_by_id(&self, id: Uuid) -> Result<Option<UserRecord>, String> {
        #[derive(sqlx::FromRow)]
        struct JoinedUserRow {
            id: Uuid,
            email: String,
            full_name: String,
            password_hash: String,
            is_active: bool,
            token_version: i32,
            failed_login_count: i32,
            locked_until: Option<DateTime<Utc>>,
            roles: Vec<String>,
            permissions: Vec<String>,
        }
        let row: Option<JoinedUserRow> = sqlx::query_as(
            "SELECT u.id, u.email, u.full_name, u.password_hash, u.is_active, u.token_version, \
                    u.failed_login_count, u.locked_until, \
                    COALESCE(ARRAY_AGG(DISTINCT r.slug ORDER BY r.slug) FILTER (WHERE r.slug IS NOT NULL), '{}') AS roles, \
                    COALESCE(ARRAY_AGG(DISTINCT p ORDER BY p) FILTER (WHERE p IS NOT NULL), '{}') AS permissions \
             FROM iam.users u \
             LEFT JOIN iam.user_roles ur ON ur.user_id = u.id \
             LEFT JOIN iam.roles r ON r.id = ur.role_id \
             LEFT JOIN LATERAL UNNEST(r.permissions) AS p ON TRUE \
             WHERE u.id = $1 \
             GROUP BY u.id",
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;

        Ok(row.map(|u| UserRecord {
            id: u.id,
            email: u.email,
            full_name: u.full_name,
            password_hash: u.password_hash,
            is_active: u.is_active,
            token_version: u.token_version,
            failed_login_count: u.failed_login_count,
            locked_until: u.locked_until,
            roles: u.roles,
            permissions: u.permissions,
        }))
    }

    async fn list_users_brief(&self) -> Result<Vec<UserBrief>, String> {
        let rows: Vec<UserBriefRow> = sqlx::query_as(
            "SELECT id, email, full_name FROM iam.users WHERE is_active = TRUE ORDER BY full_name ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| UserBrief {
                id: r.id,
                email: r.email,
                full_name: r.full_name,
            })
            .collect())
    }

    async fn bump_token_version(&self, user_id: Uuid) -> Result<(), String> {
        sqlx::query("UPDATE iam.users SET token_version = token_version + 1 WHERE id = $1")
            .bind(user_id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn insert_refresh_token(
        &self,
        id: Uuid,
        family_id: Uuid,
        user_id: Uuid,
        token_hash: &str,
        expires_at: DateTime<Utc>,
    ) -> Result<(), String> {
        sqlx::query(
            "INSERT INTO iam.refresh_tokens (id, family_id, user_id, token_hash, expires_at) \
             VALUES ($1, $2, $3, $4, $5)",
        )
        .bind(id)
        .bind(family_id)
        .bind(user_id)
        .bind(token_hash)
        .bind(expires_at)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn find_refresh_token(
        &self,
        token_hash: &str,
    ) -> Result<Option<RefreshTokenRecord>, String> {
        let row: Option<RefreshRow> = sqlx::query_as(
            "SELECT id, family_id, user_id, expires_at, revoked_at \
             FROM iam.refresh_tokens \
             WHERE token_hash = $1",
        )
        .bind(token_hash)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;

        Ok(row.map(|r| RefreshTokenRecord {
            id: r.id,
            family_id: r.family_id,
            user_id: r.user_id,
            expires_at: r.expires_at,
            revoked_at: r.revoked_at,
        }))
    }

    async fn revoke_refresh_token(&self, id: Uuid) -> Result<bool, String> {
        let res = sqlx::query(
            "UPDATE iam.refresh_tokens SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL",
        )
        .bind(id)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(res.rows_affected() == 1)
    }

    async fn rotate_refresh_token(
        &self,
        old_id: Uuid,
        new_id: Uuid,
        family_id: Uuid,
        user_id: Uuid,
        new_token_hash: &str,
        new_expires_at: DateTime<Utc>,
    ) -> Result<bool, String> {
        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        let res = sqlx::query(
            "UPDATE iam.refresh_tokens SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL",
        )
        .bind(old_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
        if res.rows_affected() != 1 {
            drop(tx.rollback().await);
            return Ok(false);
        }
        sqlx::query(
            "INSERT INTO iam.refresh_tokens (id, family_id, user_id, token_hash, expires_at) \
             VALUES ($1, $2, $3, $4, $5)",
        )
        .bind(new_id)
        .bind(family_id)
        .bind(user_id)
        .bind(new_token_hash)
        .bind(new_expires_at)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
        tx.commit().await.map_err(|e| e.to_string())?;
        Ok(true)
    }

    async fn purge_expired_refresh_tokens(&self) -> Result<u64, String> {
        let res = sqlx::query(
            "DELETE FROM iam.refresh_tokens WHERE expires_at < NOW() - INTERVAL '7 days'",
        )
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(res.rows_affected())
    }

    async fn revoke_refresh_family(&self, family_id: Uuid) -> Result<(), String> {
        sqlx::query(
            "UPDATE iam.refresh_tokens \
             SET revoked_at = LEAST(COALESCE(revoked_at, NOW()), NOW() - INTERVAL '60 seconds') \
             WHERE family_id = $1",
        )
        .bind(family_id)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn record_failed_login(
        &self,
        user_id: Uuid,
        max_attempts: i32,
        lock_minutes: i64,
    ) -> Result<(), String> {
        sqlx::query(
            "UPDATE iam.users \
             SET failed_login_count = CASE \
                     WHEN locked_until IS NOT NULL AND locked_until <= NOW() THEN 1 \
                     ELSE failed_login_count + 1 \
                 END, \
                 locked_until = CASE \
                     WHEN locked_until IS NOT NULL AND locked_until <= NOW() THEN NULL \
                     WHEN failed_login_count + 1 >= $2 \
                     THEN NOW() + ($3 * INTERVAL '1 minute') \
                     ELSE locked_until \
                 END \
             WHERE id = $1",
        )
        .bind(user_id)
        .bind(max_attempts)
        .bind(lock_minutes)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn reset_failed_logins(&self, user_id: Uuid) -> Result<(), String> {
        sqlx::query(
            "UPDATE iam.users SET failed_login_count = 0, locked_until = NULL WHERE id = $1",
        )
        .bind(user_id)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn find_api_key_by_hash(&self, key_hash: &str) -> Result<Option<ApiKeyRecord>, String> {
        let row: Option<ApiKeyRow> = sqlx::query_as(
            "SELECT id, name, scopes, is_active, expires_at \
             FROM iam.api_keys \
             WHERE key_hash = $1",
        )
        .bind(key_hash)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;

        Ok(row.map(|r| ApiKeyRecord {
            id: r.id,
            name: r.name,
            scopes: r.scopes,
            is_active: r.is_active,
            expires_at: r.expires_at,
        }))
    }

    async fn touch_api_key(&self, id: Uuid) -> Result<(), String> {
        sqlx::query("UPDATE iam.api_keys SET last_used_at = NOW() WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}
