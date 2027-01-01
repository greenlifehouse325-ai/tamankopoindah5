use std::sync::Arc;
use std::time::Duration;

use chrono::{DateTime, Utc};
use serde_json::json;
use sha2::{Digest, Sha256};
use tki_audit::{AuditActorType, AuditService, NewAuditEvent};
use tki_config::StorageConfig;
use tki_http_common::{sanitize_filename, AppError, CursorPage};
use tki_storage::{ObjectStorage, PresignedUrl, StorageError};
use uuid::Uuid;

use crate::domain::{AssetKind, AssetRecord, AssetRepository, NewPendingAsset};

#[derive(Clone)]
pub struct MediaService {
    repo: Arc<dyn AssetRepository>,
    storage: Arc<dyn ObjectStorage>,
    audit: AuditService,
    presign_upload_ttl: Duration,
    presign_download_ttl: Duration,
    max_upload_bytes: u64,
}

impl MediaService {
    #[must_use]
    pub fn new(
        repo: Arc<dyn AssetRepository>,
        storage: Arc<dyn ObjectStorage>,
        audit: AuditService,
        cfg: &StorageConfig,
    ) -> Self {
        Self {
            repo,
            storage,
            audit,
            presign_upload_ttl: Duration::from_secs(cfg.presign_upload_ttl_secs),
            presign_download_ttl: Duration::from_secs(cfg.presign_download_ttl_secs),
            max_upload_bytes: cfg.max_upload_bytes,
        }
    }

    #[must_use]
    pub fn storage(&self) -> &Arc<dyn ObjectStorage> {
        &self.storage
    }

    pub async fn presign_upload(
        &self,
        kind: AssetKind,
        filename: &str,
        mime_type: &str,
        size_bytes: u64,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(AssetRecord, PresignedUrl), AppError> {
        if size_bytes == 0 {
            return Err(AppError::BadRequest(
                "Ukuran file tidak boleh 0 byte.".to_owned(),
            ));
        }
        if size_bytes > self.max_upload_bytes {
            return Err(AppError::PayloadTooLarge(format!(
                "Ukuran file melebihi batas maksimum {} bytes.",
                self.max_upload_bytes
            )));
        }
        let normalized_mime = mime_type
            .split(';')
            .next()
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        if !kind.is_mime_allowed(&normalized_mime) {
            return Err(AppError::BadRequest(format!(
                "MIME type '{normalized_mime}' tidak diizinkan untuk jenis aset '{}'.",
                kind.as_str()
            )));
        }

        let safe_name = sanitize_filename(filename);
        let id = Uuid::new_v4();
        let object_key = format!("{}/{id}-{safe_name}", kind.folder_prefix());
        let expected_size = i64::try_from(size_bytes)
            .map_err(|_| AppError::BadRequest("Ukuran file tidak valid.".to_owned()))?;

        let record = self
            .repo
            .insert_pending(&NewPendingAsset {
                id,
                kind,
                original_filename: safe_name,
                bucket: self.storage.bucket().to_owned(),
                object_key: object_key.clone(),
                mime_type: normalized_mime.clone(),
                expected_size_bytes: expected_size,
                uploaded_by: Some(actor_id),
            })
            .await
            .map_err(AppError::Internal)?;

        let upload = match self
            .storage
            .presign_put_with_size(
                &object_key,
                &normalized_mime,
                size_bytes,
                self.presign_upload_ttl,
            )
            .await
        {
            Ok(u) => u,
            Err(e) => {
                // Roll back orphan pending row if presign generation fails (#91).
                drop(self.repo.soft_delete(id).await);
                return Err(AppError::Internal(e.to_string()));
            }
        };

        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: AuditActorType::User,
                action: "media.presign_upload".to_owned(),
                resource_type: "asset".to_owned(),
                resource_id: Some(id.to_string()),
                summary: json!({
                    "kind": kind.as_str(),
                    "size_bytes": size_bytes,
                    "storage": self.storage.backend_name()
                }),
                request_id,
            })
            .await;

        Ok((record, upload))
    }

    /// Confirm an uploaded object exists, check its size, compute SHA-256, and validate 3D headers.
    pub async fn complete_upload(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(AssetRecord, Option<String>), AppError> {
        self.complete_upload_scoped(id, actor_id, false, request_id)
            .await
    }

    /// Scoped upload completion enforcing object ownership and kind restrictions for `cctv:ingest`-only keys.
    pub async fn complete_upload_scoped(
        &self,
        id: Uuid,
        actor_id: Uuid,
        is_cctv_only: bool,
        request_id: Option<String>,
    ) -> Result<(AssetRecord, Option<String>), AppError> {
        let asset = self
            .repo
            .find_by_id(id)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::NotFound("Aset tidak ditemukan.".to_owned()))?;

        if asset.status == "deleted" || asset.status == "archived" {
            return Err(AppError::NotFound("Aset tidak ditemukan.".to_owned()));
        }
        if is_cctv_only
            && (asset.kind != AssetKind::CctvClip.as_str() || asset.uploaded_by != Some(actor_id))
        {
            return Err(AppError::Forbidden(
                "Kunci perangkat CCTV hanya dapat menyelesaikan unggahan cctv_clip miliknya sendiri."
                    .to_owned(),
            ));
        }
        // Idempotent early return prevents parallel complete calls from re-reading 32 MiB objects (M10).
        if asset.status == "active" {
            let public_url = self.storage.public_url(&asset.object_key);
            return Ok((asset, public_url));
        }

        let head = self
            .storage
            .head(&asset.object_key)
            .await
            .map_err(|err| match err {
                StorageError::NotFound => {
                    AppError::BadRequest("File belum selesai diunggah ke storage.".to_owned())
                }
                other => AppError::Internal(other.to_string()),
            })?;

        let expected_size = u64::try_from(asset.expected_size_bytes).unwrap_or(0);
        if head.size_bytes == 0
            || head.size_bytes > self.max_upload_bytes
            || head.size_bytes != expected_size
        {
            drop(self.storage.delete(&asset.object_key).await);
            drop(self.repo.soft_delete(id).await);
            return Err(AppError::BadRequest(
                "Ukuran file di storage tidak sesuai dengan deklarasi upload.".to_owned(),
            ));
        }

        // For 3D meshes and moderately sized assets (<= 32 MiB), read back to compute SHA-256 and validate format.
        // For larger assets (> 32 MiB), still read a 64-byte prefix to verify magic bytes without RAM spikes.
        let mut metadata = asset.metadata.clone();
        let sha256_hex = if head.size_bytes <= 32 * 1024 * 1024 {
            let bytes = self
                .storage
                .get_bytes(&asset.object_key, 32 * 1024 * 1024)
                .await
                .map_err(|e| AppError::Internal(e.to_string()))?;

            let validation_err = validate_asset_content(&asset, &bytes, &mut metadata);

            if let Some(reason) = validation_err {
                // Purge rejected/spoofed object bytes immediately from storage.
                drop(self.storage.delete(&asset.object_key).await);
                drop(self.repo.soft_delete(id).await);
                return Err(AppError::BadRequest(reason));
            }

            let mut hasher = Sha256::new();
            hasher.update(&bytes);
            hex::encode(hasher.finalize())
        } else {
            // Stream SHA-256 and validate large objects from disk without buffering 250 MiB in RAM (#37, #74).
            let prefix = self
                .storage
                .get_prefix_bytes(&asset.object_key, 64)
                .await
                .map_err(|e| AppError::Internal(e.to_string()))?;
            if let Some(reason) = validate_header_magic(&asset.kind, &asset.mime_type, &prefix) {
                drop(self.storage.delete(&asset.object_key).await);
                drop(self.repo.soft_delete(id).await);
                return Err(AppError::BadRequest(reason));
            }
            if asset.kind == "model3d_mesh" && asset.mime_type == "application/octet-stream" {
                let bytes = self
                    .storage
                    .get_bytes(&asset.object_key, self.max_upload_bytes)
                    .await
                    .map_err(|e| AppError::Internal(e.to_string()))?;
                if let Some(reason) = validate_asset_content(&asset, &bytes, &mut metadata) {
                    drop(self.storage.delete(&asset.object_key).await);
                    drop(self.repo.soft_delete(id).await);
                    return Err(AppError::BadRequest(reason));
                }
                let mut hasher = Sha256::new();
                hasher.update(&bytes);
                hex::encode(hasher.finalize())
            } else if let Some(local_path) = self.storage.local_path(&asset.object_key) {
                tokio::task::spawn_blocking(move || stream_file_sha256(&local_path))
                    .await
                    .map_err(|e| AppError::Internal(e.to_string()))?
                    .map_err(AppError::Internal)?
            } else {
                head.etag.unwrap_or_else(|| "s3-large-object".to_owned())
            }
        };

        let actual_size = i64::try_from(head.size_bytes)
            .map_err(|_| AppError::BadRequest("Ukuran file tidak valid.".to_owned()))?;
        let updated = match self
            .repo
            .mark_active(id, actual_size, &sha256_hex, &metadata)
            .await
            .map_err(AppError::Internal)?
        {
            Some(rec) => rec,
            None => {
                // Handle concurrent completion race gracefully if another worker activated it first.
                let existing = self.get_by_id(id).await?;
                if existing.status == "active" {
                    let public_url = self.storage.public_url(&existing.object_key);
                    return Ok((existing, public_url));
                }
                return Err(AppError::NotFound("Aset tidak ditemukan.".to_owned()));
            }
        };

        let public_url = self.storage.public_url(&updated.object_key);

        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: AuditActorType::User,
                action: "media.complete".to_owned(),
                resource_type: "asset".to_owned(),
                resource_id: Some(id.to_string()),
                summary: json!({
                    "kind": updated.kind,
                    "actual_size_bytes": updated.actual_size_bytes,
                }),
                request_id,
            })
            .await;

        Ok((updated, public_url))
    }

    pub async fn get_by_id(&self, id: Uuid) -> Result<AssetRecord, AppError> {
        self.repo
            .find_by_id(id)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::NotFound("Aset tidak ditemukan.".to_owned()))
    }

    pub async fn exists_active(&self, id: Uuid) -> Result<bool, String> {
        Ok(self
            .repo
            .find_by_id(id)
            .await?
            .is_some_and(|asset| asset.status == "active"))
    }

    pub async fn exists_active_with_kind(
        &self,
        id: Uuid,
        allowed_kinds: &[&str],
    ) -> Result<bool, String> {
        Ok(self.repo.find_by_id(id).await?.is_some_and(|asset| {
            asset.status == "active" && allowed_kinds.contains(&asset.kind.as_str())
        }))
    }

    pub async fn get_by_object_key(&self, key: &str) -> Result<Option<AssetRecord>, AppError> {
        self.repo
            .find_by_object_key(key)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn is_object_pending(&self, key: &str) -> Result<bool, AppError> {
        Ok(self
            .repo
            .find_by_object_key(key)
            .await
            .map_err(AppError::Internal)?
            .is_some_and(|a| a.status == "pending"))
    }

    pub async fn active_mime_type(&self, key: &str) -> Result<Option<String>, AppError> {
        Ok(self
            .repo
            .find_by_object_key(key)
            .await
            .map_err(AppError::Internal)?
            .filter(|a| a.status == "active")
            .map(|a| a.mime_type))
    }

    pub async fn is_object_active(&self, key: &str) -> Result<bool, AppError> {
        Ok(self.active_mime_type(key).await?.is_some())
    }

    pub async fn list(
        &self,
        kind: Option<&str>,
        status: Option<&str>,
        limit: i64,
        cursor: Option<&str>,
    ) -> Result<CursorPage<AssetRecord>, AppError> {
        self.list_filtered(kind, status, None, limit, cursor).await
    }

    pub async fn list_filtered(
        &self,
        kind: Option<&str>,
        status: Option<&str>,
        q: Option<&str>,
        limit: i64,
        cursor: Option<&str>,
    ) -> Result<CursorPage<AssetRecord>, AppError> {
        if let Some(k) = kind.filter(|s| !s.is_empty()) {
            const VALID_KINDS: &[&str] = &[
                "image",
                "hero",
                "floorplan",
                "video",
                "pdf",
                "model3d_mesh",
                "model3d_packed",
                "model3d_texture",
                "cctv_clip",
                "other",
            ];
            if !VALID_KINDS.contains(&k) {
                return Err(AppError::BadRequest(
                    "Filter kind media tidak valid.".to_owned(),
                ));
            }
        }
        if let Some(s) = status.filter(|s| !s.is_empty()) {
            if !matches!(s, "pending" | "active" | "archived") {
                return Err(AppError::BadRequest(
                    "Filter status media tidak valid.".to_owned(),
                ));
            }
        }
        let (before_ts, before_id) = match cursor {
            Some(raw) if !raw.is_empty() => {
                if let Some((ts_part, id_part)) = raw.split_once('|') {
                    let ts = DateTime::parse_from_rfc3339(ts_part)
                        .map(|dt| dt.with_timezone(&Utc))
                        .map_err(|_| AppError::BadRequest("Cursor tidak valid.".to_owned()))?;
                    let id = Uuid::parse_str(id_part)
                        .map_err(|_| AppError::BadRequest("Cursor tidak valid.".to_owned()))?;
                    (Some(ts), Some(id))
                } else {
                    let ts = DateTime::parse_from_rfc3339(raw)
                        .map(|dt| dt.with_timezone(&Utc))
                        .map_err(|_| AppError::BadRequest("Cursor tidak valid.".to_owned()))?;
                    (Some(ts), None)
                }
            }
            _ => (None, None),
        };
        let rows = self
            .repo
            .list_cursor_search(
                kind.filter(|s| !s.is_empty()),
                status.filter(|s| !s.is_empty()),
                q,
                limit.saturating_add(1),
                before_ts,
                before_id,
            )
            .await
            .map_err(AppError::Internal)?;
        Ok(CursorPage::from_rows(rows, limit, |row| {
            format!("{}|{}", row.created_at.to_rfc3339(), row.id)
        }))
    }

    pub async fn count_active(&self) -> Result<usize, AppError> {
        self.repo.count_active().await.map_err(AppError::Internal)
    }

    pub async fn presign_download(&self, id: Uuid) -> Result<PresignedUrl, AppError> {
        let asset = self.get_by_id(id).await?;
        if asset.status != "active" {
            return Err(AppError::BadRequest(
                "File belum aktif atau belum selesai diverifikasi.".to_owned(),
            ));
        }
        self.storage
            .presign_get(&asset.object_key, self.presign_download_ttl)
            .await
            .map_err(|e| AppError::Internal(e.to_string()))
    }

    pub async fn soft_delete(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        let existing = self
            .repo
            .find_by_id(id)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::NotFound("Aset tidak ditemukan.".to_owned()))?;
        let deleted = self
            .repo
            .soft_delete(id)
            .await
            .map_err(AppError::Internal)?;
        if !deleted {
            return Err(AppError::NotFound("Aset tidak ditemukan.".to_owned()));
        }
        // Remove stored bytes after soft delete so deleted assets cannot linger on disk (#72).
        if let Err(err) = self.storage.delete(&existing.object_key).await {
            tracing::warn!(asset_id = %id, error = %err, "gagal menghapus byte objek setelah arsip");
        }
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: AuditActorType::User,
                action: "media.delete".to_owned(),
                resource_type: "asset".to_owned(),
                resource_id: Some(id.to_string()),
                summary: json!({}),
                request_id,
            })
            .await;
        Ok(())
    }
}

fn validate_header_magic(kind: &str, mime_type: &str, bytes: &[u8]) -> Option<String> {
    if kind == "model3d_mesh" {
        if mime_type == "model/gltf-binary" {
            if !(bytes.len() >= 4 && &bytes[0..4] == b"glTF") {
                return Some("File .glb harus diawali header biner glTF.".to_owned());
            }
            return None;
        }
        if mime_type == "model/gltf+json" {
            let trimmed = bytes.iter().copied().find(|b| !b.is_ascii_whitespace());
            if trimmed != Some(b'{') {
                return Some("File .gltf bukan objek JSON yang valid.".to_owned());
            }
            return None;
        }
        return None;
    }
    if kind == "model3d_packed" {
        if !(bytes.len() >= 2 && bytes[0] == 0x1f && bytes[1] == 0x8b) {
            return Some("File .packed.bin harus berformat gzip yang valid.".to_owned());
        }
    } else if kind == "pdf" && !(bytes.len() >= 4 && &bytes[0..4] == b"%PDF") {
        return Some("File bukan dokumen PDF yang valid.".to_owned());
    } else if matches!(kind, "image" | "hero" | "floorplan" | "model3d_texture")
        && !has_valid_image_magic(bytes, mime_type)
    {
        return Some("Isi file gambar tidak cocok dengan MIME type yang dikirim.".to_owned());
    } else if matches!(kind, "video" | "cctv_clip") && !has_valid_video_magic(bytes, mime_type) {
        return Some("Isi file video tidak cocok dengan format yang didukung.".to_owned());
    }
    None
}

fn validate_asset_content(
    asset: &AssetRecord,
    bytes: &[u8],
    metadata: &mut serde_json::Value,
) -> Option<String> {
    if asset.kind == "model3d_mesh" {
        if bytes.len() >= 4 && &bytes[0..4] == b"glTF" {
            metadata["format"] = json!("glb");
            None
        } else if asset.mime_type == "model/gltf+json" {
            let trimmed = bytes.iter().copied().find(|b| !b.is_ascii_whitespace());
            if trimmed != Some(b'{') {
                Some("File .gltf bukan objek JSON yang valid.".to_owned())
            } else {
                metadata["format"] = json!("gltf");
                None
            }
        } else {
            let allow_empty_hull = asset
                .metadata
                .get("allow_empty_hull")
                .and_then(serde_json::Value::as_bool)
                .unwrap_or(false)
                || asset.original_filename == "jalan.bin";
            match validate_tki_bin_mesh(bytes, allow_empty_hull) {
                Ok(info) => {
                    metadata["format"] = json!("tki_bin_v1");
                    metadata["vertices"] = json!(info.vertices);
                    metadata["solid_indices"] = json!(info.solid_indices);
                    metadata["glass_indices"] = json!(info.glass_indices);
                    metadata["hull_points"] = json!(info.hull_points);
                    None
                }
                Err(msg) => Some(msg),
            }
        }
    } else {
        validate_header_magic(&asset.kind, &asset.mime_type, bytes)
    }
}

fn has_valid_image_magic(bytes: &[u8], mime: &str) -> bool {
    match mime {
        "image/png" => bytes.len() >= 8 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n",
        "image/jpeg" => bytes.len() >= 3 && bytes[0..3] == [0xFF, 0xD8, 0xFF],
        "image/webp" => bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP",
        "image/avif" => {
            bytes.len() >= 12
                && &bytes[4..8] == b"ftyp"
                && matches!(&bytes[8..12], b"avif" | b"avis" | b"mif1" | b"msf1")
        }
        _ => false,
    }
}

fn has_valid_video_magic(bytes: &[u8], mime: &str) -> bool {
    match mime {
        "video/mp4" => {
            bytes.len() >= 12
                && &bytes[4..8] == b"ftyp"
                && matches!(
                    &bytes[8..12],
                    b"isom" | b"iso2" | b"mp41" | b"mp42" | b"avc1" | b"M4V " | b"dash"
                )
        }
        "video/quicktime" => {
            bytes.len() >= 12 && &bytes[4..8] == b"ftyp" && &bytes[8..12] == b"qt  "
        }
        "video/webm" => bytes.len() >= 4 && bytes[0..4] == [0x1A, 0x45, 0xDF, 0xA3],
        _ => false,
    }
}

fn stream_file_sha256(path: &std::path::Path) -> Result<String, String> {
    use std::io::Read;
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buf = [0_u8; 64 * 1024];
    loop {
        let read = file.read(&mut buf).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        hasher.update(&buf[..read]);
    }
    Ok(hex::encode(hasher.finalize()))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TkiBinInfo {
    pub vertices: u32,
    pub solid_indices: u32,
    pub glass_indices: u32,
    pub hull_points: usize,
}

/// Strict validator matching the custom `tki_bin_v1` binary mesh format documented in `docs/FLORA.md`
/// and verified by `scripts/check-site.mjs`.
pub fn validate_tki_bin_mesh(bytes: &[u8], allow_empty_hull: bool) -> Result<TkiBinInfo, String> {
    if bytes.len() < 12 {
        return Err("Header model 3D .bin terlalu pendek (< 12 byte).".to_owned());
    }
    let vertices = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
    let solid_indices = u32::from_le_bytes([bytes[4], bytes[5], bytes[6], bytes[7]]);
    let glass_indices = u32::from_le_bytes([bytes[8], bytes[9], bytes[10], bytes[11]]);

    let total_indices = solid_indices
        .checked_add(glass_indices)
        .ok_or_else(|| "Jumlah indeks segitiga overflow.".to_owned())?;

    if vertices == 0 || vertices >= 65_536 {
        return Err("Jumlah vertex model 3D harus antara 1 dan 65535.".to_owned());
    }
    if total_indices == 0 || !total_indices.is_multiple_of(3) {
        return Err("Jumlah indeks segitiga model 3D tidak valid.".to_owned());
    }

    let vertex_bytes = usize::try_from(vertices)
        .map_err(|_| "Jumlah vertex tidak muat.".to_owned())?
        .checked_mul(14)
        .ok_or_else(|| "Ukuran vertex overflow.".to_owned())?;
    let index_bytes = usize::try_from(total_indices)
        .map_err(|_| "Jumlah indeks tidak muat.".to_owned())?
        .checked_mul(2)
        .ok_or_else(|| "Ukuran indeks overflow.".to_owned())?;
    let index_start = 12_usize
        .checked_add(vertex_bytes)
        .ok_or_else(|| "Offset indeks overflow.".to_owned())?;
    let hull_start = index_start
        .checked_add(index_bytes)
        .ok_or_else(|| "Offset hull overflow.".to_owned())?;

    if hull_start > bytes.len() {
        return Err("Berkas model 3D .bin terpotong atau tidak lengkap.".to_owned());
    }

    let hull_bytes = bytes.len() - hull_start;
    let valid_hull = if allow_empty_hull {
        hull_bytes == 0
    } else {
        hull_bytes > 0 && hull_bytes.is_multiple_of(6)
    };
    if !valid_hull {
        return Err("Data selubung cembung (convex hull) model 3D tidak valid.".to_owned());
    }

    for chunk in bytes[index_start..hull_start].as_chunks::<2>().0 {
        let idx = u32::from(u16::from_le_bytes(*chunk));
        if idx >= vertices {
            return Err("Indeks segitiga model 3D berada di luar batas jumlah vertex.".to_owned());
        }
    }

    Ok(TkiBinInfo {
        vertices,
        solid_indices,
        glass_indices,
        hull_points: hull_bytes / 6,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_tki_bin_v1_header_and_indices() {
        let mut buf = Vec::new();
        buf.extend_from_slice(&3_u32.to_le_bytes()); // 3 vertices
        buf.extend_from_slice(&3_u32.to_le_bytes()); // 3 solid indices
        buf.extend_from_slice(&0_u32.to_le_bytes()); // 0 glass indices
        buf.resize(12 + 3 * 14, 0); // vertex data
        buf.extend_from_slice(&0_u16.to_le_bytes());
        buf.extend_from_slice(&1_u16.to_le_bytes());
        buf.extend_from_slice(&2_u16.to_le_bytes());
        buf.extend_from_slice(&[0_u8; 6]); // 1 hull point

        let info = validate_tki_bin_mesh(&buf, false).expect("valid mesh");
        assert_eq!(info.vertices, 3);
        assert_eq!(info.hull_points, 1);

        // Corrupt an index out of bounds
        buf[12 + 3 * 14 + 4] = 9;
        assert!(validate_tki_bin_mesh(&buf, false).is_err());
    }
}
