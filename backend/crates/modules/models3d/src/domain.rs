use async_trait::async_trait;
use chrono::{DateTime, Utc};
use rust_decimal::Decimal;
use serde::Serialize;
use serde_json::Value;
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct Model3dRecord {
    pub id: Uuid,
    pub slug: String,
    pub title: String,
    pub cluster_slug: Option<String>,
    pub unit_slug: Option<String>,
    pub kind: String,
    pub floor_level: i16,
    pub format: String,
    pub version: i32,
    #[schema(value_type = Option<f64>)]
    #[serde(with = "rust_decimal::serde::float_option")]
    pub width_m: Option<Decimal>,
    #[schema(value_type = Option<f64>)]
    #[serde(with = "rust_decimal::serde::float_option")]
    pub depth_m: Option<Decimal>,
    pub mesh_asset_id: Option<Uuid>,
    pub packed_mesh_asset_id: Option<Uuid>,
    pub light_asset_id: Option<Uuid>,
    pub mobile_asset_id: Option<Uuid>,
    pub mood_asset_id: Option<Uuid>,
    pub is_published: bool,
    pub metadata: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ModelRoomRecord {
    pub id: Uuid,
    pub model_id: Uuid,
    pub label: String,
    pub pose_x: f64,
    pub pose_y: f64,
    pub target_x: f64,
    pub target_y: f64,
    pub pitch: f64,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct WalkableGridRecord {
    pub model_id: Uuid,
    pub grid_width: i32,
    pub grid_height: i32,
    pub depth_m: f64,
    pub cells_per_metre: f64,
    pub rle_rows: Value,
    pub walls: Value,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct UpsertModel3d {
    pub id: Uuid,
    pub slug: String,
    pub title: String,
    pub cluster_slug: Option<String>,
    pub unit_slug: Option<String>,
    pub kind: String,
    pub floor_level: i16,
    pub format: String,
    pub version: i32,
    pub width_m: Option<Decimal>,
    pub depth_m: Option<Decimal>,
    pub mesh_asset_id: Option<Uuid>,
    pub packed_mesh_asset_id: Option<Uuid>,
    pub light_asset_id: Option<Uuid>,
    pub mobile_asset_id: Option<Uuid>,
    pub mood_asset_id: Option<Uuid>,
    pub is_published: bool,
    pub metadata: Value,
}

#[derive(Debug, Clone)]
pub struct UpsertRoom {
    pub id: Uuid,
    pub label: String,
    pub pose_x: f64,
    pub pose_y: f64,
    pub target_x: f64,
    pub target_y: f64,
    pub pitch: f64,
    pub sort_order: i32,
}

#[derive(Debug, Clone)]
pub struct UpsertWalkableGrid {
    pub model_id: Uuid,
    pub grid_width: i32,
    pub grid_height: i32,
    pub depth_m: f64,
    pub cells_per_metre: f64,
    pub rle_rows: Value,
    pub walls: Value,
}

#[async_trait]
pub trait Model3dRepository: Send + Sync {
    async fn list(&self, only_published: bool) -> Result<Vec<Model3dRecord>, String>;
    async fn count_all(&self) -> Result<usize, String> {
        Ok(self.list(false).await?.len())
    }
    async fn find_by_id(&self, id: Uuid) -> Result<Option<Model3dRecord>, String>;
    async fn find_by_slug(&self, slug: &str) -> Result<Option<Model3dRecord>, String>;
    async fn create(&self, input: &UpsertModel3d) -> Result<Model3dRecord, String>;
    async fn update(&self, input: &UpsertModel3d) -> Result<Option<Model3dRecord>, String>;
    async fn set_published(
        &self,
        id: Uuid,
        published: bool,
    ) -> Result<Option<Model3dRecord>, String>;
    async fn delete(&self, id: Uuid) -> Result<bool, String>;
    async fn list_rooms(&self, model_id: Uuid) -> Result<Vec<ModelRoomRecord>, String>;
    async fn replace_rooms(
        &self,
        model_id: Uuid,
        rooms: &[UpsertRoom],
    ) -> Result<Vec<ModelRoomRecord>, String>;
    async fn get_walkable(&self, model_id: Uuid) -> Result<Option<WalkableGridRecord>, String>;
    async fn upsert_walkable(
        &self,
        input: &UpsertWalkableGrid,
    ) -> Result<WalkableGridRecord, String>;
}
