use std::sync::Arc;

use async_trait::async_trait;
use rust_decimal::Decimal;
use serde_json::json;
use tki_audit::{AuditActorType, AuditService, NewAuditEvent};
use tki_http_common::{has_null_byte, is_valid_slug, AppError};
use uuid::Uuid;

const MAX_ROOMS_PER_MODEL: usize = 64;
const MAX_GRID_DIMENSION: i32 = 4_096;
const MAX_JSONB_BYTES: usize = 512 * 1024;
const MAX_COORD_ABS: f64 = 10_000.0;

use crate::domain::{
    Model3dRecord, Model3dRepository, ModelRoomRecord, UpsertModel3d, UpsertRoom,
    UpsertWalkableGrid, WalkableGridRecord,
};

/// Decoupled trait checking `media.assets` without cross-schema SQL JOIN.
#[async_trait]
pub trait AssetExistsLookup: Send + Sync {
    async fn is_active_asset(&self, id: Uuid) -> Result<bool, String>;
    async fn is_active_asset_with_kind(
        &self,
        id: Uuid,
        _allowed_kinds: &[&str],
    ) -> Result<bool, String> {
        self.is_active_asset(id).await
    }
}

#[derive(Clone)]
pub struct Models3dService {
    repo: Arc<dyn Model3dRepository>,
    assets: Arc<dyn AssetExistsLookup>,
    audit: AuditService,
}

impl Models3dService {
    #[must_use]
    pub fn new(
        repo: Arc<dyn Model3dRepository>,
        assets: Arc<dyn AssetExistsLookup>,
        audit: AuditService,
    ) -> Self {
        Self {
            repo,
            assets,
            audit,
        }
    }

    pub async fn list_public(&self) -> Result<Vec<Model3dRecord>, AppError> {
        self.repo.list(true).await.map_err(AppError::Internal)
    }

    pub async fn list_admin(&self) -> Result<Vec<Model3dRecord>, AppError> {
        self.repo.list(false).await.map_err(AppError::Internal)
    }

    pub async fn count_all(&self) -> Result<usize, AppError> {
        self.repo.count_all().await.map_err(AppError::Internal)
    }

    pub async fn get_by_id_admin(
        &self,
        id: Uuid,
    ) -> Result<
        (
            Model3dRecord,
            Vec<ModelRoomRecord>,
            Option<WalkableGridRecord>,
        ),
        AppError,
    > {
        let model = self
            .repo
            .find_by_id(id)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::NotFound("Model 3D tidak ditemukan.".to_owned()))?;
        let rooms = self
            .repo
            .list_rooms(model.id)
            .await
            .map_err(AppError::Internal)?;
        let walkable = self
            .repo
            .get_walkable(model.id)
            .await
            .map_err(AppError::Internal)?;
        Ok((model, rooms, walkable))
    }

    pub async fn get_by_slug_public(
        &self,
        slug: &str,
    ) -> Result<
        (
            Model3dRecord,
            Vec<ModelRoomRecord>,
            Option<WalkableGridRecord>,
        ),
        AppError,
    > {
        let model = self
            .repo
            .find_by_slug(slug)
            .await
            .map_err(AppError::Internal)?
            .filter(|m| m.is_published)
            .ok_or_else(|| AppError::NotFound("Model 3D tidak ditemukan.".to_owned()))?;
        let rooms = self
            .repo
            .list_rooms(model.id)
            .await
            .map_err(AppError::Internal)?;
        let walkable = self
            .repo
            .get_walkable(model.id)
            .await
            .map_err(AppError::Internal)?;
        Ok((model, rooms, walkable))
    }

    pub async fn create(
        &self,
        mut input: UpsertModel3d,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<Model3dRecord, AppError> {
        validate_model_fields(&input)?;
        self.verify_asset_refs(&input).await?;
        input.id = Uuid::new_v4();
        let created = self.repo.create(&input).await.map_err(map_db_err)?;
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: AuditActorType::User,
                action: "models3d.create".to_owned(),
                resource_type: "model3d".to_owned(),
                resource_id: Some(created.id.to_string()),
                summary: json!({ "slug": created.slug, "kind": created.kind, "format": created.format }),
                request_id,
            })
            .await;
        Ok(created)
    }

    pub async fn update(
        &self,
        id: Uuid,
        mut input: UpsertModel3d,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<Model3dRecord, AppError> {
        validate_model_fields(&input)?;
        self.verify_asset_refs(&input).await?;
        input.id = id;
        let updated = self
            .repo
            .update(&input)
            .await
            .map_err(map_db_err)?
            .ok_or_else(|| AppError::NotFound("Model 3D tidak ditemukan.".to_owned()))?;
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: AuditActorType::User,
                action: "models3d.update".to_owned(),
                resource_type: "model3d".to_owned(),
                resource_id: Some(id.to_string()),
                summary: json!({ "slug": updated.slug, "version": updated.version }),
                request_id,
            })
            .await;
        Ok(updated)
    }

    pub async fn set_published(
        &self,
        id: Uuid,
        published: bool,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<Model3dRecord, AppError> {
        if published {
            let existing = self
                .repo
                .find_by_id(id)
                .await
                .map_err(AppError::Internal)?
                .ok_or_else(|| AppError::NotFound("Model 3D tidak ditemukan.".to_owned()))?;
            let allow_empty = existing
                .metadata
                .get("allow_empty")
                .and_then(serde_json::Value::as_bool)
                .unwrap_or(false);
            if existing.mesh_asset_id.is_none() && !allow_empty {
                return Err(AppError::BadRequest(
                    "Model 3D belum memiliki file mesh aktif sehingga belum dapat dipublikasikan."
                        .to_owned(),
                ));
            }
            // Re-verify referenced assets are still active before publishing (#37).
            let refs = UpsertModel3d {
                id: existing.id,
                slug: existing.slug.clone(),
                title: existing.title.clone(),
                cluster_slug: existing.cluster_slug.clone(),
                unit_slug: existing.unit_slug.clone(),
                kind: existing.kind.clone(),
                floor_level: existing.floor_level,
                format: existing.format.clone(),
                version: existing.version,
                width_m: existing.width_m,
                depth_m: existing.depth_m,
                mesh_asset_id: existing.mesh_asset_id,
                packed_mesh_asset_id: existing.packed_mesh_asset_id,
                light_asset_id: existing.light_asset_id,
                mobile_asset_id: existing.mobile_asset_id,
                mood_asset_id: existing.mood_asset_id,
                is_published: true,
                metadata: existing.metadata.clone(),
            };
            self.verify_asset_refs(&refs).await?;
        }
        let updated = self
            .repo
            .set_published(id, published)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::NotFound("Model 3D tidak ditemukan.".to_owned()))?;
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: AuditActorType::User,
                action: if published {
                    "models3d.publish".to_owned()
                } else {
                    "models3d.unpublish".to_owned()
                },
                resource_type: "model3d".to_owned(),
                resource_id: Some(id.to_string()),
                summary: json!({ "slug": updated.slug, "is_published": published }),
                request_id,
            })
            .await;
        Ok(updated)
    }

    pub async fn delete(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        let removed = self.repo.delete(id).await.map_err(AppError::Internal)?;
        if !removed {
            return Err(AppError::NotFound("Model 3D tidak ditemukan.".to_owned()));
        }
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: AuditActorType::User,
                action: "models3d.delete".to_owned(),
                resource_type: "model3d".to_owned(),
                resource_id: Some(id.to_string()),
                summary: json!({}),
                request_id,
            })
            .await;
        Ok(())
    }

    pub async fn replace_rooms(
        &self,
        model_id: Uuid,
        rooms: Vec<UpsertRoom>,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<Vec<ModelRoomRecord>, AppError> {
        if rooms.len() > MAX_ROOMS_PER_MODEL {
            return Err(AppError::BadRequest(format!(
                "Maksimal {MAX_ROOMS_PER_MODEL} ruangan per model 3D."
            )));
        }
        for room in &rooms {
            if room.label.trim().is_empty()
                || room.label.chars().count() > 80
                || has_null_byte(&room.label)
            {
                return Err(AppError::BadRequest(
                    "Label ruangan tidak valid.".to_owned(),
                ));
            }
            for coord in [
                room.pose_x,
                room.pose_y,
                room.target_x,
                room.target_y,
                room.pitch,
            ] {
                if !coord.is_finite() || coord.abs() > MAX_COORD_ABS {
                    return Err(AppError::BadRequest(
                        "Koordinat pose kamera tidak valid.".to_owned(),
                    ));
                }
            }
        }
        if self
            .repo
            .find_by_id(model_id)
            .await
            .map_err(AppError::Internal)?
            .is_none()
        {
            return Err(AppError::NotFound("Model 3D tidak ditemukan.".to_owned()));
        }
        let saved = self
            .repo
            .replace_rooms(model_id, &rooms)
            .await
            .map_err(AppError::Internal)?;
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: AuditActorType::User,
                action: "models3d.rooms.replace".to_owned(),
                resource_type: "model3d".to_owned(),
                resource_id: Some(model_id.to_string()),
                summary: json!({ "count": saved.len() }),
                request_id,
            })
            .await;
        Ok(saved)
    }

    pub async fn upsert_walkable(
        &self,
        input: UpsertWalkableGrid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<WalkableGridRecord, AppError> {
        if input.grid_width <= 0
            || input.grid_width > MAX_GRID_DIMENSION
            || input.grid_height <= 0
            || input.grid_height > MAX_GRID_DIMENSION
            || !input.depth_m.is_finite()
            || input.depth_m <= 0.0
            || input.depth_m > MAX_COORD_ABS
            || !input.cells_per_metre.is_finite()
            || input.cells_per_metre <= 0.0
            || input.cells_per_metre > 1_000.0
        {
            return Err(AppError::BadRequest(
                "Dimensi grid walkable harus bernilai positif dan dalam batas wajar.".to_owned(),
            ));
        }
        if !input.rle_rows.is_array() || !input.walls.is_array() {
            return Err(AppError::BadRequest(
                "rle_rows dan walls harus berupa array JSON.".to_owned(),
            ));
        }
        validate_walkable_arrays(&input.rle_rows, &input.walls)?;
        if self
            .repo
            .find_by_id(input.model_id)
            .await
            .map_err(AppError::Internal)?
            .is_none()
        {
            return Err(AppError::NotFound("Model 3D tidak ditemukan.".to_owned()));
        }
        let rle_len = serde_json::to_vec(&input.rle_rows)
            .map(|v| v.len())
            .unwrap_or(MAX_JSONB_BYTES + 1);
        let walls_len = serde_json::to_vec(&input.walls)
            .map(|v| v.len())
            .unwrap_or(MAX_JSONB_BYTES + 1);
        if rle_len > MAX_JSONB_BYTES || walls_len > MAX_JSONB_BYTES {
            return Err(AppError::PayloadTooLarge(
                "Ukuran data grid walkable melebihi batas.".to_owned(),
            ));
        }
        let record = self
            .repo
            .upsert_walkable(&input)
            .await
            .map_err(AppError::Internal)?;
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: AuditActorType::User,
                action: "models3d.walkable.upsert".to_owned(),
                resource_type: "model3d".to_owned(),
                resource_id: Some(input.model_id.to_string()),
                summary: json!({ "width": input.grid_width, "height": input.grid_height }),
                request_id,
            })
            .await;
        Ok(record)
    }

    async fn verify_asset_refs(&self, input: &UpsertModel3d) -> Result<(), AppError> {
        let checks: [(Option<Uuid>, &[&str]); 5] = [
            (input.mesh_asset_id, &["model3d_mesh"]),
            (input.packed_mesh_asset_id, &["model3d_packed"]),
            (input.light_asset_id, &["model3d_texture", "image"]),
            (input.mobile_asset_id, &["model3d_texture", "image"]),
            (input.mood_asset_id, &["model3d_texture", "image"]),
        ];
        for (maybe_id, allowed_kinds) in checks {
            let Some(id) = maybe_id else { continue };
            if !self
                .assets
                .is_active_asset_with_kind(id, allowed_kinds)
                .await
                .map_err(AppError::Internal)?
            {
                return Err(AppError::BadRequest(format!(
                    "Asset ID {id} tidak ditemukan, belum aktif, atau jenis aset tidak sesuai."
                )));
            }
        }
        Ok(())
    }
}

fn validate_model_fields(input: &UpsertModel3d) -> Result<(), AppError> {
    if !is_valid_slug(&input.slug) {
        return Err(AppError::BadRequest(
            "Slug model 3D tidak valid.".to_owned(),
        ));
    }
    if input.title.trim().is_empty()
        || input.title.chars().count() > 160
        || has_null_byte(&input.title)
    {
        return Err(AppError::BadRequest(
            "Judul model 3D tidak valid.".to_owned(),
        ));
    }
    if let Some(cs) = input.cluster_slug.as_deref().filter(|s| !s.is_empty()) {
        if !is_valid_slug(cs) {
            return Err(AppError::BadRequest("cluster_slug tidak valid.".to_owned()));
        }
    }
    if let Some(us) = input.unit_slug.as_deref().filter(|s| !s.is_empty()) {
        if input
            .cluster_slug
            .as_deref()
            .filter(|s| !s.is_empty())
            .is_none()
        {
            return Err(AppError::BadRequest(
                "unit_slug wajib disertai cluster_slug.".to_owned(),
            ));
        }
        if !is_valid_slug(us) {
            return Err(AppError::BadRequest("unit_slug tidak valid.".to_owned()));
        }
    }
    if !input.metadata.is_object() {
        return Err(AppError::BadRequest(
            "metadata model 3D harus berupa objek JSON.".to_owned(),
        ));
    }
    let meta_len = serde_json::to_vec(&input.metadata)
        .map(|v| v.len())
        .unwrap_or(MAX_JSONB_BYTES + 1);
    if meta_len > 64 * 1024 {
        return Err(AppError::PayloadTooLarge(
            "Ukuran metadata model 3D melebihi batas.".to_owned(),
        ));
    }
    let allow_empty = input
        .metadata
        .get("allow_empty")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(false);
    if input.is_published && input.mesh_asset_id.is_none() && !allow_empty {
        return Err(AppError::BadRequest(
            "Model 3D belum memiliki file mesh aktif sehingga belum dapat dipublikasikan."
                .to_owned(),
        ));
    }
    if !matches!(
        input.kind.as_str(),
        "house" | "floor" | "open_house" | "street"
    ) {
        return Err(AppError::BadRequest(
            "Jenis model 3D tidak valid.".to_owned(),
        ));
    }
    if !matches!(input.format.as_str(), "tki_bin_v1" | "glb" | "gltf") {
        return Err(AppError::BadRequest(
            "Format model 3D tidak valid.".to_owned(),
        ));
    }
    if input.version < 1 || !(0..=10).contains(&input.floor_level) {
        return Err(AppError::BadRequest(
            "Version atau floor_level tidak valid.".to_owned(),
        ));
    }
    let max_dim = Decimal::from(99_999);
    if let Some(w) = input.width_m {
        if w <= Decimal::ZERO || w > max_dim {
            return Err(AppError::BadRequest(
                "Lebar model harus antara 0 dan 99999 meter.".to_owned(),
            ));
        }
    }
    if let Some(d) = input.depth_m {
        if d <= Decimal::ZERO || d > max_dim {
            return Err(AppError::BadRequest(
                "Panjang model harus antara 0 dan 99999 meter.".to_owned(),
            ));
        }
    }
    Ok(())
}

fn validate_walkable_arrays(
    rle_rows: &serde_json::Value,
    walls: &serde_json::Value,
) -> Result<(), AppError> {
    if let Some(rows) = rle_rows.as_array() {
        for row in rows {
            let Some(nums) = row.as_array() else {
                return Err(AppError::BadRequest(
                    "Setiap entri rle_rows harus berupa array angka.".to_owned(),
                ));
            };
            if nums.is_empty() || !nums.iter().all(|v| v.as_i64().is_some_and(|n| n >= 0)) {
                return Err(AppError::BadRequest(
                    "Isi rle_rows harus berupa bilangan bulat non-negatif.".to_owned(),
                ));
            }
        }
    }
    if let Some(rects) = walls.as_array() {
        for rect in rects {
            let Some(coords) = rect.as_array() else {
                return Err(AppError::BadRequest(
                    "Setiap entri walls harus berupa array 4 angka.".to_owned(),
                ));
            };
            if coords.len() != 4
                || !coords
                    .iter()
                    .all(|v| v.as_f64().is_some_and(f64::is_finite))
            {
                return Err(AppError::BadRequest(
                    "Setiap dinding harus berisi tepat 4 angka terbatas.".to_owned(),
                ));
            }
        }
    }
    Ok(())
}

fn map_db_err(err: String) -> AppError {
    if err.contains("23505") || err.contains("duplicate key") {
        AppError::Conflict("Slug model 3D sudah digunakan.".to_owned())
    } else if err.contains("23514") || err.contains("22003") {
        AppError::BadRequest("Nilai angka model 3D di luar batas yang diizinkan.".to_owned())
    } else {
        AppError::Internal(err)
    }
}
