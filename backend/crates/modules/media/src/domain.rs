use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AssetKind {
    Image,
    Hero,
    Floorplan,
    Video,
    Pdf,
    #[serde(rename = "model3d_mesh")]
    Model3dMesh,
    #[serde(rename = "model3d_packed")]
    Model3dPacked,
    #[serde(rename = "model3d_texture")]
    Model3dTexture,
    CctvClip,
    Other,
}

impl AssetKind {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Image => "image",
            Self::Hero => "hero",
            Self::Floorplan => "floorplan",
            Self::Video => "video",
            Self::Pdf => "pdf",
            Self::Model3dMesh => "model3d_mesh",
            Self::Model3dPacked => "model3d_packed",
            Self::Model3dTexture => "model3d_texture",
            Self::CctvClip => "cctv_clip",
            Self::Other => "other",
        }
    }

    #[must_use]
    pub fn folder_prefix(self) -> &'static str {
        match self {
            Self::Image => "images",
            Self::Hero => "heroes",
            Self::Floorplan => "floorplans",
            Self::Video => "videos",
            Self::Pdf => "brochures",
            Self::Model3dMesh | Self::Model3dPacked => "models3d/meshes",
            Self::Model3dTexture => "models3d/textures",
            Self::CctvClip => "cctv/clips",
            Self::Other => "other",
        }
    }

    #[must_use]
    pub fn is_mime_allowed(self, mime: &str) -> bool {
        // Strip optional MIME parameters like `; charset=utf-8` before checking allow/block rules (M2).
        let base = mime
            .split(';')
            .next()
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        match self {
            Self::Image | Self::Hero | Self::Floorplan | Self::Model3dTexture => {
                matches!(
                    base.as_str(),
                    "image/webp" | "image/png" | "image/jpeg" | "image/avif"
                )
            }
            Self::Video | Self::CctvClip => {
                matches!(
                    base.as_str(),
                    "video/mp4" | "video/webm" | "video/quicktime"
                )
            }
            Self::Pdf => base == "application/pdf",
            Self::Model3dMesh => matches!(
                base.as_str(),
                "application/octet-stream" | "model/gltf-binary" | "model/gltf+json"
            ),
            Self::Model3dPacked => {
                matches!(
                    base.as_str(),
                    "application/octet-stream" | "application/gzip"
                )
            }
            Self::Other => {
                let blocked = matches!(
                    base.as_str(),
                    "text/html"
                        | "image/svg+xml"
                        | "image/svg"
                        | "application/javascript"
                        | "text/javascript"
                        | "application/xhtml+xml"
                        | "application/xhtml"
                        | "application/xml"
                        | "text/xml"
                        | "text/css"
                        | "application/x-shockwave-flash"
                );
                !blocked
                    && !base.is_empty()
                    && !base.contains('\0')
                    && base.len() <= 120
                    && base.split('/').count() == 2
                    && base.split('/').all(|s| !s.is_empty())
            }
        }
    }
}

#[derive(Debug, Clone)]
pub struct NewPendingAsset {
    pub id: Uuid,
    pub kind: AssetKind,
    pub original_filename: String,
    pub bucket: String,
    pub object_key: String,
    pub mime_type: String,
    pub expected_size_bytes: i64,
    pub uploaded_by: Option<Uuid>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct AssetRecord {
    pub id: Uuid,
    pub kind: String,
    pub original_filename: String,
    pub bucket: String,
    pub object_key: String,
    pub mime_type: String,
    pub expected_size_bytes: i64,
    pub actual_size_bytes: Option<i64>,
    pub sha256: Option<String>,
    pub width: Option<i32>,
    pub height: Option<i32>,
    pub status: String,
    pub metadata: Value,
    pub uploaded_by: Option<Uuid>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[async_trait]
pub trait AssetRepository: Send + Sync {
    async fn insert_pending(&self, asset: &NewPendingAsset) -> Result<AssetRecord, String>;
    async fn find_by_id(&self, id: Uuid) -> Result<Option<AssetRecord>, String>;
    async fn mark_active(
        &self,
        id: Uuid,
        actual_size_bytes: i64,
        sha256: &str,
        metadata: &Value,
    ) -> Result<Option<AssetRecord>, String>;
    async fn list(
        &self,
        kind: Option<&str>,
        status: Option<&str>,
        limit: i64,
        before: Option<DateTime<Utc>>,
    ) -> Result<Vec<AssetRecord>, String>;
    async fn list_cursor(
        &self,
        kind: Option<&str>,
        status: Option<&str>,
        limit: i64,
        before: Option<DateTime<Utc>>,
        _before_id: Option<Uuid>,
    ) -> Result<Vec<AssetRecord>, String> {
        self.list(kind, status, limit, before).await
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
        let _ = q;
        self.list_cursor(kind, status, limit, before, before_id)
            .await
    }
    async fn find_by_object_key(&self, _key: &str) -> Result<Option<AssetRecord>, String> {
        Ok(None)
    }
    async fn count_active(&self) -> Result<usize, String> {
        Ok(self.list(None, Some("active"), 1000, None).await?.len())
    }
    async fn soft_delete(&self, id: Uuid) -> Result<bool, String>;
}
