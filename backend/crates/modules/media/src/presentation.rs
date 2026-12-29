use axum::body::Body;
use axum::extract::{DefaultBodyLimit, Path, Query, Request, State};
use axum::http::header::{
    ACCEPT_RANGES, CACHE_CONTROL, CONTENT_DISPOSITION, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE,
    RANGE, X_CONTENT_TYPE_OPTIONS,
};
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use chrono::{DateTime, Utc};
use http_body_util::BodyExt;
use serde::{Deserialize, Serialize};
use tki_http_common::{AppError, CursorPage, CursorQuery};
use tki_iam::presentation::{request_id_from, require_permission};
use tki_iam::IamService;
use tki_storage::ObjectStorage;
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio_util::io::ReaderStream;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::application::MediaService;
use crate::domain::{AssetKind, AssetRecord};

#[derive(Clone)]
pub struct MediaState {
    pub service: MediaService,
    pub iam: IamService,
    pub max_upload_bytes: usize,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct PresignUploadRequest {
    pub kind: AssetKind,
    pub filename: String,
    pub mime_type: String,
    pub size_bytes: u64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct PresignUploadResponse {
    pub asset: AssetRecord,
    pub upload_url: String,
    pub method: String,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct CompleteUploadResponse {
    pub asset: AssetRecord,
    pub public_url: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct DownloadUrlResponse {
    pub download_url: String,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct AssetListQuery {
    pub kind: Option<String>,
    pub status: Option<String>,
    pub q: Option<String>,
    pub limit: Option<i64>,
    pub cursor: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct PublicDownloadQuery {
    pub download: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SignedLocalQuery {
    pub expires: i64,
    pub ct: Option<String>,
    pub sz: Option<u64>,
    pub sig: String,
}

pub fn admin_router(state: MediaState) -> Router {
    Router::new()
        .route("/media", get(list_assets_handler))
        .route("/media/presign-upload", post(presign_upload_handler))
        .route("/media/{id}", get(get_asset_handler))
        .route("/media/{id}", delete(delete_asset_handler))
        .route("/media/{id}/complete", post(complete_upload_handler))
        .route("/media/{id}/download-url", get(download_url_handler))
        .with_state(state)
}

/// Local-disk upload/download endpoints signed with HMAC-SHA256 (active when `STORAGE_BACKEND=local`).
pub fn local_storage_router(state: MediaState) -> Router {
    let limit = state.max_upload_bytes;
    Router::new()
        .route(
            "/object/{*key}",
            put(local_put_handler)
                .get(local_get_handler)
                .layer(DefaultBodyLimit::max(limit)),
        )
        .route("/public/{*key}", get(local_public_get_handler))
        .with_state(state)
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/media/presign-upload",
    request_body = PresignUploadRequest,
    responses((status = 201, body = PresignUploadResponse)),
    security(("bearer_auth" = [])),
    tag = "admin-media"
)]
pub async fn presign_upload_handler(
    State(state): State<MediaState>,
    headers: HeaderMap,
    Json(payload): Json<PresignUploadRequest>,
) -> Result<(StatusCode, Json<PresignUploadResponse>), AppError> {
    let principal = require_permission(&state.iam, &headers, "media:write").await?;
    // Restrict CCTV ingest keys strictly to `cctv_clip` uploads (#75).
    let is_cctv_only = principal.has_permission("cctv:ingest")
        && !principal.has_permission("*")
        && !principal.has_permission("content:write");
    if is_cctv_only && payload.kind != AssetKind::CctvClip {
        return Err(AppError::Forbidden(
            "Kunci perangkat CCTV hanya diizinkan mengunggah cctv_clip.".to_owned(),
        ));
    }
    let (asset, upload) = state
        .service
        .presign_upload(
            payload.kind,
            &payload.filename,
            &payload.mime_type,
            payload.size_bytes,
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok((
        StatusCode::CREATED,
        Json(PresignUploadResponse {
            asset,
            upload_url: upload.url,
            method: upload.method,
            expires_at: upload.expires_at,
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/media/{id}/complete",
    params(("id" = Uuid, Path, description = "Asset ID")),
    responses((status = 200, body = CompleteUploadResponse)),
    security(("bearer_auth" = [])),
    tag = "admin-media"
)]
pub async fn complete_upload_handler(
    State(state): State<MediaState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<Json<CompleteUploadResponse>, AppError> {
    let principal = require_permission(&state.iam, &headers, "media:write").await?;
    let is_cctv_only = principal.has_permission("cctv:ingest")
        && !principal.has_permission("*")
        && !principal.has_permission("media:read")
        && !principal.has_permission("content:write");
    let (asset, public_url) = state
        .service
        .complete_upload_scoped(id, principal.id, is_cctv_only, request_id_from(&headers))
        .await?;
    Ok(Json(CompleteUploadResponse { asset, public_url }))
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/media",
    params(AssetListQuery),
    responses((status = 200, body = CursorPage<AssetRecord>)),
    security(("bearer_auth" = [])),
    tag = "admin-media"
)]
pub async fn list_assets_handler(
    State(state): State<MediaState>,
    headers: HeaderMap,
    Query(query): Query<AssetListQuery>,
) -> Result<Json<CursorPage<AssetRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "media:read").await?;
    let page_q = CursorQuery {
        limit: query.limit,
        cursor: query.cursor,
    };
    let page = state
        .service
        .list_filtered(
            query.kind.as_deref(),
            query.status.as_deref(),
            query.q.as_deref(),
            page_q.resolved_limit(25, 100),
            page_q.cursor.as_deref(),
        )
        .await?;
    Ok(Json(page))
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/media/{id}",
    params(("id" = Uuid, Path, description = "Asset ID")),
    responses((status = 200, body = AssetRecord), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-media"
)]
pub async fn get_asset_handler(
    State(state): State<MediaState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<Json<AssetRecord>, AppError> {
    let _ = require_permission(&state.iam, &headers, "media:read").await?;
    Ok(Json(state.service.get_by_id(id).await?))
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/media/{id}/download-url",
    params(("id" = Uuid, Path, description = "Asset ID")),
    responses((status = 200, body = DownloadUrlResponse)),
    security(("bearer_auth" = [])),
    tag = "admin-media"
)]
pub async fn download_url_handler(
    State(state): State<MediaState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<Json<DownloadUrlResponse>, AppError> {
    let _ = require_permission(&state.iam, &headers, "media:read").await?;
    let presigned = state.service.presign_download(id).await?;
    Ok(Json(DownloadUrlResponse {
        download_url: presigned.url,
        expires_at: presigned.expires_at,
    }))
}

#[utoipa::path(
    delete,
    path = "/api/v1/admin/media/{id}",
    params(("id" = Uuid, Path, description = "Asset ID")),
    responses((status = 204), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-media"
)]
pub async fn delete_asset_handler(
    State(state): State<MediaState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "media:write").await?;
    let is_cctv_only = principal.has_permission("cctv:ingest")
        && !principal.has_permission("*")
        && !principal.has_permission("content:write");
    if is_cctv_only {
        return Err(AppError::Forbidden(
            "Kunci perangkat CCTV tidak diizinkan menghapus aset.".to_owned(),
        ));
    }
    state
        .service
        .soft_delete(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn local_put_handler(
    State(state): State<MediaState>,
    Path(key): Path<String>,
    Query(query): Query<SignedLocalQuery>,
    req: Request,
) -> Result<StatusCode, AppError> {
    let store: &dyn ObjectStorage = state.service.storage().as_ref();
    if store.backend_name() != "local" {
        return Err(AppError::NotFound(
            "Endpoint hanya aktif untuk mode penyimpanan lokal.".to_owned(),
        ));
    }
    let content_type = query.ct.as_deref().unwrap_or("application/octet-stream");
    // Enforce signature and declared byte size BEFORE reading any bytes from the request body
    // so unauthenticated or tampered uploads cannot allocate memory (prevents OOM DoS).
    let Some(expected_size) = query.sz else {
        return Err(AppError::Unauthorized(
            "Tanda tangan upload tidak valid atau kedaluwarsa.".to_owned(),
        ));
    };
    let max_upload = u64::try_from(state.max_upload_bytes).unwrap_or(250 * 1024 * 1024);
    if expected_size == 0 {
        return Err(AppError::BadRequest(
            "Ukuran file upload tidak boleh 0 byte.".to_owned(),
        ));
    }
    if expected_size > max_upload {
        return Err(AppError::PayloadTooLarge(
            "Ukuran file upload melebihi batas.".to_owned(),
        ));
    }
    store
        .verify_local_put_signature(&key, content_type, query.expires, expected_size, &query.sig)
        .map_err(|_| {
            AppError::Unauthorized("Tanda tangan upload tidak valid atau kedaluwarsa.".to_owned())
        })?;

    if let Some(cl_header) = req
        .headers()
        .get(CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
    {
        let Ok(cl) = cl_header.trim().parse::<u64>() else {
            return Err(AppError::BadRequest(
                "Header Content-Length tidak valid.".to_owned(),
            ));
        };
        if cl != expected_size {
            return Err(AppError::PayloadTooLarge(
                "Ukuran body tidak sesuai dengan ukuran yang ditandatangani.".to_owned(),
            ));
        }
    }

    // Block replay/overwrite once asset is no longer `pending` (#71).
    if !state.service.is_object_pending(&key).await? {
        return Err(AppError::Conflict(
            "Tautan upload sudah digunakan atau aset tidak lagi dalam status pending.".to_owned(),
        ));
    }

    // Stream upload directly to a unique temp file when backed by local disk to avoid 250 MiB RAM spikes (#80).
    if let Some(target_path) = store.local_path(&key) {
        if let Some(parent) = target_path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| AppError::Internal(e.to_string()))?;
        }
        let fname = target_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("obj");
        let temp_path = target_path.with_file_name(format!("{fname}.{}.tki_put", Uuid::new_v4()));
        let mut file = tokio::fs::File::create(&temp_path)
            .await
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let mut body = req.into_body();
        let mut written = 0_u64;
        while let Some(frame_res) = body.frame().await {
            let Ok(frame) = frame_res else {
                drop(tokio::fs::remove_file(&temp_path).await);
                return Err(AppError::BadRequest("Aliran upload terputus.".to_owned()));
            };
            if let Ok(chunk) = frame.into_data() {
                written = written.saturating_add(chunk.len() as u64);
                if written > expected_size {
                    drop(file.flush().await);
                    drop(file);
                    drop(tokio::fs::remove_file(&temp_path).await);
                    return Err(AppError::PayloadTooLarge(
                        "Ukuran body melebihi ukuran yang ditandatangani.".to_owned(),
                    ));
                }
                if let Err(err) = file.write_all(&chunk).await {
                    drop(tokio::fs::remove_file(&temp_path).await);
                    return Err(AppError::Internal(err.to_string()));
                }
            }
        }
        if let Err(err) = file.flush().await {
            drop(tokio::fs::remove_file(&temp_path).await);
            return Err(AppError::Internal(err.to_string()));
        }
        drop(file);
        if written != expected_size {
            drop(tokio::fs::remove_file(&temp_path).await);
            return Err(AppError::BadRequest(
                "Ukuran body tidak lengkap atau tidak sesuai deklarasi.".to_owned(),
            ));
        }
        if let Err(err) = tokio::fs::rename(&temp_path, &target_path).await {
            drop(tokio::fs::remove_file(&temp_path).await);
            return Err(AppError::Internal(err.to_string()));
        }
        return Ok(StatusCode::OK);
    }

    let limit = usize::try_from(expected_size)
        .map_err(|_| AppError::PayloadTooLarge("Ukuran file melebihi batas memori.".to_owned()))?;
    let body = req
        .into_body()
        .collect()
        .await
        .map_err(|_| AppError::BadRequest("Gagal membaca body upload.".to_owned()))?
        .to_bytes();
    if body.len() > limit || body.len() as u64 != expected_size {
        return Err(AppError::BadRequest(
            "Ukuran body tidak lengkap atau tidak sesuai deklarasi.".to_owned(),
        ));
    }

    store
        .put_bytes(&key, content_type, body)
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?;
    Ok(StatusCode::OK)
}

async fn local_get_handler(
    State(state): State<MediaState>,
    Path(key): Path<String>,
    Query(query): Query<SignedLocalQuery>,
) -> Result<Response, AppError> {
    let store: &dyn ObjectStorage = state.service.storage().as_ref();
    if store.backend_name() != "local" {
        return Err(AppError::NotFound(
            "Endpoint hanya aktif untuk mode penyimpanan lokal.".to_owned(),
        ));
    }
    store
        .verify_local_signature("GET", &key, "", query.expires, &query.sig)
        .map_err(|_| {
            AppError::Unauthorized("Tanda tangan unduh tidak valid atau kedaluwarsa.".to_owned())
        })?;
    let Some(path) = store.local_path(&key) else {
        return Err(AppError::NotFound("Objek tidak ditemukan.".to_owned()));
    };
    let meta = tokio::fs::metadata(&path).await.map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            AppError::NotFound("Objek tidak ditemukan.".to_owned())
        } else {
            AppError::Internal(e.to_string())
        }
    })?;
    let mime = state
        .service
        .active_mime_type(&key)
        .await
        .ok()
        .flatten()
        .unwrap_or_else(|| guess_mime(&key).to_owned());
    let file = tokio::fs::File::open(&path)
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?;
    let stream = ReaderStream::new(file);
    let mut builder = Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, mime.as_str())
        .header(CONTENT_LENGTH, meta.len().to_string())
        .header(CACHE_CONTROL, "private, no-store")
        .header(X_CONTENT_TYPE_OPTIONS, "nosniff");
    if !mime.starts_with("image/") && !mime.starts_with("video/") {
        builder = builder.header(CONTENT_DISPOSITION, "attachment");
    }
    builder
        .body(Body::from_stream(stream))
        .map_err(|e| AppError::Internal(e.to_string()))
}

fn is_public_storage_prefix(key: &str) -> bool {
    const ALLOWED: &[&str] = &[
        "images/",
        "heroes/",
        "floorplans/",
        "brochures/",
        "videos/",
        "models3d/",
    ];
    ALLOWED.iter().any(|prefix| key.starts_with(prefix))
}

fn parse_byte_range(header: &str, total: u64) -> Option<(u64, u64)> {
    let spec = header.trim().strip_prefix("bytes=")?;
    let first = spec.split(',').next()?.trim();
    let (start_s, end_s) = first.split_once('-')?;
    if total == 0 {
        return None;
    }
    if start_s.is_empty() {
        let suffix: u64 = end_s.parse().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = total.saturating_sub(suffix);
        return Some((start, total - 1));
    }
    let start: u64 = start_s.parse().ok()?;
    if start >= total {
        return None;
    }
    let end = if end_s.is_empty() {
        total - 1
    } else {
        end_s.parse::<u64>().ok()?.min(total - 1)
    };
    if end < start {
        return None;
    }
    Some((start, end))
}

async fn local_public_get_handler(
    State(state): State<MediaState>,
    Path(key): Path<String>,
    Query(query): Query<PublicDownloadQuery>,
    req_headers: HeaderMap,
) -> Result<Response, AppError> {
    let store: &dyn ObjectStorage = state.service.storage().as_ref();
    if store.backend_name() != "local" {
        return Err(AppError::NotFound(
            "Endpoint hanya aktif untuk mode penyimpanan lokal.".to_owned(),
        ));
    }
    // Strictly block unauthenticated reads of private prefixes (`cctv/`, `other/`, etc.).
    if !is_public_storage_prefix(&key) {
        return Err(AppError::NotFound("Objek tidak ditemukan.".to_owned()));
    }
    // Reject soft-deleted or unvalidated pending objects and serve the magic-byte verified MIME type (#72).
    let Some(mime) = state.service.active_mime_type(&key).await? else {
        return Err(AppError::NotFound("Objek tidak ditemukan.".to_owned()));
    };
    let force_download = query.download.as_deref() == Some("1");
    let disposition = if force_download {
        Some("attachment")
    } else if mime == "application/pdf" {
        Some("inline")
    } else if !mime.starts_with("image/") && !mime.starts_with("video/") {
        Some("attachment")
    } else {
        None
    };

    // Stream directly from local disk with HTTP Range/206 support (#32, #80).
    let Some(path) = store.local_path(&key) else {
        return Err(AppError::NotFound("Objek tidak ditemukan.".to_owned()));
    };
    let meta = tokio::fs::metadata(&path).await.map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            AppError::NotFound("Objek tidak ditemukan.".to_owned())
        } else {
            AppError::Internal(e.to_string())
        }
    })?;
    let total = meta.len();

    let mut builder = Response::builder()
        .header(CONTENT_TYPE, mime)
        .header(CACHE_CONTROL, "public, max-age=31536000, immutable")
        .header(X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(ACCEPT_RANGES, "bytes");
    if let Some(disp) = disposition {
        builder = builder.header(CONTENT_DISPOSITION, disp);
    }

    let range_header = req_headers.get(RANGE).and_then(|v| v.to_str().ok());
    if let Some(raw_range) = range_header {
        let Some((start, end)) = parse_byte_range(raw_range, total) else {
            return Response::builder()
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(CONTENT_RANGE, format!("bytes */{total}"))
                .body(Body::empty())
                .map_err(|e| AppError::Internal(e.to_string()));
        };
        let chunk_len = end - start + 1;
        let mut file = tokio::fs::File::open(&path)
            .await
            .map_err(|e| AppError::Internal(e.to_string()))?;
        file.seek(std::io::SeekFrom::Start(start))
            .await
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let stream = ReaderStream::new(file.take(chunk_len));
        return builder
            .status(StatusCode::PARTIAL_CONTENT)
            .header(CONTENT_RANGE, format!("bytes {start}-{end}/{total}"))
            .header(CONTENT_LENGTH, chunk_len.to_string())
            .body(Body::from_stream(stream))
            .map_err(|e| AppError::Internal(e.to_string()));
    }

    let file = tokio::fs::File::open(&path)
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?;
    let stream = ReaderStream::new(file);
    builder
        .status(StatusCode::OK)
        .header(CONTENT_LENGTH, total.to_string())
        .body(Body::from_stream(stream))
        .map_err(|e| AppError::Internal(e.to_string()))
}

fn guess_mime(key: &str) -> &'static str {
    let lower = key.to_ascii_lowercase();
    if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".avif") {
        "image/avif"
    } else if lower.ends_with(".pdf") {
        "application/pdf"
    } else if lower.ends_with(".mp4") {
        "video/mp4"
    } else if lower.ends_with(".webm") {
        "video/webm"
    } else if lower.ends_with(".packed.bin") {
        "application/gzip"
    } else if lower.ends_with(".bin") {
        "application/octet-stream"
    } else if lower.ends_with(".glb") {
        "model/gltf-binary"
    } else if lower.ends_with(".gltf") {
        "model/gltf+json"
    } else {
        "application/octet-stream"
    }
}
