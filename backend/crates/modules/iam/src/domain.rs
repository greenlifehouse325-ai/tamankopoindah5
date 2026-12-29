use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct UserRecord {
    pub id: Uuid,
    pub email: String,
    pub full_name: String,
    pub password_hash: String,
    pub is_active: bool,
    pub token_version: i32,
    pub failed_login_count: i32,
    pub locked_until: Option<DateTime<Utc>>,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct RefreshTokenRecord {
    pub id: Uuid,
    pub family_id: Uuid,
    pub user_id: Uuid,
    pub expires_at: DateTime<Utc>,
    pub revoked_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone)]
pub struct ApiKeyRecord {
    pub id: Uuid,
    pub name: String,
    pub scopes: Vec<String>,
    pub is_active: bool,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct UserBrief {
    pub id: Uuid,
    pub email: String,
    pub full_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TokenClaims {
    pub sub: Uuid,
    pub email: String,
    pub name: String,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
    pub iss: String,
    #[serde(default)]
    pub aud: Option<String>,
    #[serde(default)]
    pub jti: Option<Uuid>,
    pub ver: i32,
    pub iat: usize,
    pub exp: usize,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct AuthPrincipal {
    pub id: Uuid,
    pub email: Option<String>,
    pub name: String,
    pub is_api_key: bool,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
}

impl AuthPrincipal {
    #[must_use]
    pub fn has_permission(&self, required: &str) -> bool {
        self.permissions
            .iter()
            .any(|perm| perm == "*" || perm == required)
    }
}

#[async_trait]
pub trait IamRepository: Send + Sync {
    async fn find_user_by_email(&self, email: &str) -> Result<Option<UserRecord>, String>;
    async fn find_user_by_id(&self, id: Uuid) -> Result<Option<UserRecord>, String>;
    async fn list_users_brief(&self) -> Result<Vec<UserBrief>, String> {
        Ok(Vec::new())
    }
    async fn bump_token_version(&self, _user_id: Uuid) -> Result<(), String> {
        Ok(())
    }
    async fn insert_refresh_token(
        &self,
        id: Uuid,
        family_id: Uuid,
        user_id: Uuid,
        token_hash: &str,
        expires_at: DateTime<Utc>,
    ) -> Result<(), String>;
    async fn find_refresh_token(
        &self,
        token_hash: &str,
    ) -> Result<Option<RefreshTokenRecord>, String>;
    async fn revoke_refresh_token(&self, id: Uuid) -> Result<bool, String>;
    async fn rotate_refresh_token(
        &self,
        old_id: Uuid,
        new_id: Uuid,
        family_id: Uuid,
        user_id: Uuid,
        new_token_hash: &str,
        new_expires_at: DateTime<Utc>,
    ) -> Result<bool, String> {
        if !self.revoke_refresh_token(old_id).await? {
            return Ok(false);
        }
        self.insert_refresh_token(new_id, family_id, user_id, new_token_hash, new_expires_at)
            .await?;
        Ok(true)
    }
    async fn purge_expired_refresh_tokens(&self) -> Result<u64, String> {
        Ok(0)
    }
    async fn revoke_refresh_family(&self, family_id: Uuid) -> Result<(), String>;
    async fn record_failed_login(
        &self,
        user_id: Uuid,
        max_attempts: i32,
        lock_minutes: i64,
    ) -> Result<(), String>;
    async fn reset_failed_logins(&self, user_id: Uuid) -> Result<(), String>;
    async fn find_api_key_by_hash(&self, key_hash: &str) -> Result<Option<ApiKeyRecord>, String>;
    async fn touch_api_key(&self, id: Uuid) -> Result<(), String>;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rbac_wildcard_and_exact_scope() {
        let admin = AuthPrincipal {
            id: Uuid::new_v4(),
            email: Some("a@b.c".to_owned()),
            name: "Admin".to_owned(),
            is_api_key: false,
            roles: vec!["super_admin".to_owned()],
            permissions: vec!["*".to_owned()],
        };
        assert!(admin.has_permission("models3d:write"));

        let editor = AuthPrincipal {
            permissions: vec!["content:write".to_owned()],
            roles: vec!["editor".to_owned()],
            ..admin
        };
        assert!(editor.has_permission("content:write"));
        assert!(!editor.has_permission("models3d:write"));
    }
}
