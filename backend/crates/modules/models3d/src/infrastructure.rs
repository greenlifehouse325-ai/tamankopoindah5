use async_trait::async_trait;
use chrono::{DateTime, Utc};
use rust_decimal::Decimal;
use serde_json::Value;
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::domain::{
    Model3dRecord, Model3dRepository, ModelRoomRecord, UpsertModel3d, UpsertRoom,
    UpsertWalkableGrid, WalkableGridRecord,
};

#[derive(Clone)]
pub struct PgModel3dRepository {
    pool: PgPool,
}

impl PgModel3dRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[derive(FromRow)]
struct ModelRow {
    id: Uuid,
    slug: String,
    title: String,
    cluster_slug: Option<String>,
    unit_slug: Option<String>,
    kind: String,
    floor_level: i16,
    format: String,
    version: i32,
    width_m: Option<Decimal>,
    depth_m: Option<Decimal>,
    mesh_asset_id: Option<Uuid>,
    packed_mesh_asset_id: Option<Uuid>,
    light_asset_id: Option<Uuid>,
    mobile_asset_id: Option<Uuid>,
    mood_asset_id: Option<Uuid>,
    is_published: bool,
    metadata: Value,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

impl From<ModelRow> for Model3dRecord {
    fn from(r: ModelRow) -> Self {
        Self {
            id: r.id,
            slug: r.slug,
            title: r.title,
            cluster_slug: r.cluster_slug,
            unit_slug: r.unit_slug,
            kind: r.kind,
            floor_level: r.floor_level,
            format: r.format,
            version: r.version,
            width_m: r.width_m,
            depth_m: r.depth_m,
            mesh_asset_id: r.mesh_asset_id,
            packed_mesh_asset_id: r.packed_mesh_asset_id,
            light_asset_id: r.light_asset_id,
            mobile_asset_id: r.mobile_asset_id,
            mood_asset_id: r.mood_asset_id,
            is_published: r.is_published,
            metadata: r.metadata,
            created_at: r.created_at,
            updated_at: r.updated_at,
        }
    }
}

#[derive(FromRow)]
struct RoomRow {
    id: Uuid,
    model_id: Uuid,
    label: String,
    pose_x: f64,
    pose_y: f64,
    target_x: f64,
    target_y: f64,
    pitch: f64,
    sort_order: i32,
}

#[derive(FromRow)]
struct WalkableRow {
    model_id: Uuid,
    grid_width: i32,
    grid_height: i32,
    depth_m: f64,
    cells_per_metre: f64,
    rle_rows: Value,
    walls: Value,
    updated_at: DateTime<Utc>,
}

const MODEL_COLS: &str =
    "id, slug, title, cluster_slug, unit_slug, kind, floor_level, format, version, \
    width_m, depth_m, mesh_asset_id, packed_mesh_asset_id, light_asset_id, mobile_asset_id, \
    mood_asset_id, is_published, metadata, created_at, updated_at";

#[async_trait]
impl Model3dRepository for PgModel3dRepository {
    async fn list(&self, only_published: bool) -> Result<Vec<Model3dRecord>, String> {
        let sql = format!(
            "SELECT {MODEL_COLS} FROM models3d.models \
             WHERE ($1 = FALSE OR is_published = TRUE) \
             ORDER BY cluster_slug NULLS LAST, unit_slug NULLS LAST, floor_level ASC, slug ASC"
        );
        let rows: Vec<ModelRow> = sqlx::query_as(&sql)
            .bind(only_published)
            .fetch_all(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(rows.into_iter().map(Into::into).collect())
    }

    async fn count_all(&self) -> Result<usize, String> {
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM models3d.models")
            .fetch_one(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(usize::try_from(count.max(0)).unwrap_or(0))
    }

    async fn find_by_id(&self, id: Uuid) -> Result<Option<Model3dRecord>, String> {
        let sql = format!("SELECT {MODEL_COLS} FROM models3d.models WHERE id = $1");
        let row: Option<ModelRow> = sqlx::query_as(&sql)
            .bind(id)
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.map(Into::into))
    }

    async fn find_by_slug(&self, slug: &str) -> Result<Option<Model3dRecord>, String> {
        let sql = format!("SELECT {MODEL_COLS} FROM models3d.models WHERE slug = $1");
        let row: Option<ModelRow> = sqlx::query_as(&sql)
            .bind(slug)
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.map(Into::into))
    }

    async fn create(&self, input: &UpsertModel3d) -> Result<Model3dRecord, String> {
        let sql = format!(
            "INSERT INTO models3d.models \
             (id, slug, title, cluster_slug, unit_slug, kind, floor_level, format, version, \
              width_m, depth_m, mesh_asset_id, packed_mesh_asset_id, light_asset_id, \
              mobile_asset_id, mood_asset_id, is_published, metadata) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) \
             RETURNING {MODEL_COLS}"
        );
        let row: ModelRow = sqlx::query_as(&sql)
            .bind(input.id)
            .bind(&input.slug)
            .bind(&input.title)
            .bind(&input.cluster_slug)
            .bind(&input.unit_slug)
            .bind(&input.kind)
            .bind(input.floor_level)
            .bind(&input.format)
            .bind(input.version)
            .bind(input.width_m)
            .bind(input.depth_m)
            .bind(input.mesh_asset_id)
            .bind(input.packed_mesh_asset_id)
            .bind(input.light_asset_id)
            .bind(input.mobile_asset_id)
            .bind(input.mood_asset_id)
            .bind(input.is_published)
            .bind(&input.metadata)
            .fetch_one(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.into())
    }

    async fn update(&self, input: &UpsertModel3d) -> Result<Option<Model3dRecord>, String> {
        let sql = format!(
            "UPDATE models3d.models \
             SET slug=$2, title=$3, cluster_slug=$4, unit_slug=$5, kind=$6, floor_level=$7, \
                 format=$8, version=$9, width_m=$10, depth_m=$11, mesh_asset_id=$12, \
                 packed_mesh_asset_id=$13, light_asset_id=$14, mobile_asset_id=$15, \
                 mood_asset_id=$16, is_published=$17, metadata=$18 \
             WHERE id=$1 \
             RETURNING {MODEL_COLS}"
        );
        let row: Option<ModelRow> = sqlx::query_as(&sql)
            .bind(input.id)
            .bind(&input.slug)
            .bind(&input.title)
            .bind(&input.cluster_slug)
            .bind(&input.unit_slug)
            .bind(&input.kind)
            .bind(input.floor_level)
            .bind(&input.format)
            .bind(input.version)
            .bind(input.width_m)
            .bind(input.depth_m)
            .bind(input.mesh_asset_id)
            .bind(input.packed_mesh_asset_id)
            .bind(input.light_asset_id)
            .bind(input.mobile_asset_id)
            .bind(input.mood_asset_id)
            .bind(input.is_published)
            .bind(&input.metadata)
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.map(Into::into))
    }

    async fn set_published(
        &self,
        id: Uuid,
        published: bool,
    ) -> Result<Option<Model3dRecord>, String> {
        let sql = format!(
            "UPDATE models3d.models SET is_published = $2 WHERE id = $1 RETURNING {MODEL_COLS}"
        );
        let row: Option<ModelRow> = sqlx::query_as(&sql)
            .bind(id)
            .bind(published)
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.map(Into::into))
    }

    async fn delete(&self, id: Uuid) -> Result<bool, String> {
        let res = sqlx::query("DELETE FROM models3d.models WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(res.rows_affected() > 0)
    }

    async fn list_rooms(&self, model_id: Uuid) -> Result<Vec<ModelRoomRecord>, String> {
        let rows: Vec<RoomRow> = sqlx::query_as(
            "SELECT id, model_id, label, pose_x, pose_y, target_x, target_y, pitch, sort_order \
             FROM models3d.model_rooms WHERE model_id = $1 ORDER BY sort_order ASC",
        )
        .bind(model_id)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| ModelRoomRecord {
                id: r.id,
                model_id: r.model_id,
                label: r.label,
                pose_x: r.pose_x,
                pose_y: r.pose_y,
                target_x: r.target_x,
                target_y: r.target_y,
                pitch: r.pitch,
                sort_order: r.sort_order,
            })
            .collect())
    }

    async fn replace_rooms(
        &self,
        model_id: Uuid,
        rooms: &[UpsertRoom],
    ) -> Result<Vec<ModelRoomRecord>, String> {
        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        sqlx::query("DELETE FROM models3d.model_rooms WHERE model_id = $1")
            .bind(model_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;

        for room in rooms {
            sqlx::query(
                "INSERT INTO models3d.model_rooms \
                 (id, model_id, label, pose_x, pose_y, target_x, target_y, pitch, sort_order) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
            )
            .bind(room.id)
            .bind(model_id)
            .bind(&room.label)
            .bind(room.pose_x)
            .bind(room.pose_y)
            .bind(room.target_x)
            .bind(room.target_y)
            .bind(room.pitch)
            .bind(room.sort_order)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
        }
        tx.commit().await.map_err(|e| e.to_string())?;
        self.list_rooms(model_id).await
    }

    async fn get_walkable(&self, model_id: Uuid) -> Result<Option<WalkableGridRecord>, String> {
        let row: Option<WalkableRow> = sqlx::query_as(
            "SELECT model_id, grid_width, grid_height, depth_m, cells_per_metre, rle_rows, walls, updated_at \
             FROM models3d.model_walkable_grids WHERE model_id = $1",
        )
        .bind(model_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(row.map(|r| WalkableGridRecord {
            model_id: r.model_id,
            grid_width: r.grid_width,
            grid_height: r.grid_height,
            depth_m: r.depth_m,
            cells_per_metre: r.cells_per_metre,
            rle_rows: r.rle_rows,
            walls: r.walls,
            updated_at: r.updated_at,
        }))
    }

    async fn upsert_walkable(
        &self,
        input: &UpsertWalkableGrid,
    ) -> Result<WalkableGridRecord, String> {
        let row: WalkableRow = sqlx::query_as(
            "INSERT INTO models3d.model_walkable_grids \
             (model_id, grid_width, grid_height, depth_m, cells_per_metre, rle_rows, walls) \
             VALUES ($1, $2, $3, $4, $5, $6, $7) \
             ON CONFLICT (model_id) DO UPDATE SET \
                 grid_width = EXCLUDED.grid_width, \
                 grid_height = EXCLUDED.grid_height, \
                 depth_m = EXCLUDED.depth_m, \
                 cells_per_metre = EXCLUDED.cells_per_metre, \
                 rle_rows = EXCLUDED.rle_rows, \
                 walls = EXCLUDED.walls \
             RETURNING model_id, grid_width, grid_height, depth_m, cells_per_metre, rle_rows, walls, updated_at",
        )
        .bind(input.model_id)
        .bind(input.grid_width)
        .bind(input.grid_height)
        .bind(input.depth_m)
        .bind(input.cells_per_metre)
        .bind(&input.rle_rows)
        .bind(&input.walls)
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(WalkableGridRecord {
            model_id: row.model_id,
            grid_width: row.grid_width,
            grid_height: row.grid_height,
            depth_m: row.depth_m,
            cells_per_metre: row.cells_per_metre,
            rle_rows: row.rle_rows,
            walls: row.walls,
            updated_at: row.updated_at,
        })
    }
}
