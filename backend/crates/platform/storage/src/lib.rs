//! Unified object storage abstraction supporting both local disk (HMAC signed URLs)
//! and S3-compatible stores (MinIO on-premise / Cloudflare R2 cloud).

mod local;
mod s3;

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use bytes::Bytes;
use chrono::{DateTime, Utc};
use thiserror::Error;
use tki_config::{StorageBackend, StorageConfig};

pub use local::LocalStorage;
pub use s3::S3Storage;

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("kunci objek tidak valid: {0}")]
    InvalidKey(String),
    #[error("objek tidak ditemukan")]
    NotFound,
    #[error("akses storage ditolak atau tanda tangan tidak valid")]
    Unauthorized,
    #[error("kesalahan konfigurasi storage: {0}")]
    Config(String),
    #[error("kesalahan I/O storage: {0}")]
    Io(String),
}

#[derive(Debug, Clone)]
pub struct PresignedUrl {
    pub url: String,
    pub method: String,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct ObjectHead {
    pub size_bytes: u64,
    pub content_type: Option<String>,
    pub etag: Option<String>,
}

#[async_trait]
pub trait ObjectStorage: Send + Sync {
    fn backend_name(&self) -> &'static str;
    fn bucket(&self) -> &str;
    fn public_url(&self, key: &str) -> Option<String>;

    async fn presign_put(
        &self,
        key: &str,
        content_type: &str,
        ttl: Duration,
    ) -> Result<PresignedUrl, StorageError>;

    /// Presign a PUT URL bound to an exact expected byte size when supported by the backend.
    async fn presign_put_with_size(
        &self,
        key: &str,
        content_type: &str,
        _expected_size_bytes: u64,
        ttl: Duration,
    ) -> Result<PresignedUrl, StorageError> {
        self.presign_put(key, content_type, ttl).await
    }

    async fn presign_get(&self, key: &str, ttl: Duration) -> Result<PresignedUrl, StorageError>;

    async fn head(&self, key: &str) -> Result<ObjectHead, StorageError>;

    async fn put_bytes(
        &self,
        key: &str,
        content_type: &str,
        data: Bytes,
    ) -> Result<(), StorageError>;

    async fn get_bytes(&self, key: &str, max_bytes: u64) -> Result<Bytes, StorageError>;

    /// Read at most the first `max_prefix_bytes` of an object for low-memory magic-byte checks.
    async fn get_prefix_bytes(
        &self,
        key: &str,
        max_prefix_bytes: usize,
    ) -> Result<Bytes, StorageError> {
        let data = self.get_bytes(key, max_prefix_bytes as u64).await?;
        let end = data.len().min(max_prefix_bytes);
        Ok(data.slice(..end))
    }

    async fn delete(&self, key: &str) -> Result<(), StorageError>;

    async fn health_check(&self) -> Result<(), StorageError>;

    /// Resolve a validated key to a local filesystem path when backed by `LocalStorage`.
    /// Returns `None` for remote S3-compatible backends.
    fn local_path(&self, _key: &str) -> Option<PathBuf> {
        None
    }

    /// Verify an HMAC signature for local-disk signed endpoints.
    /// Returns `Err(StorageError::Unauthorized)` on S3 backends or invalid signatures.
    fn verify_local_signature(
        &self,
        _method: &str,
        _key: &str,
        _content_type: &str,
        _expires: i64,
        _signature: &str,
    ) -> Result<(), StorageError> {
        Err(StorageError::Unauthorized)
    }

    /// Verify an HMAC signature for a size-bound local-disk PUT upload URL.
    fn verify_local_put_signature(
        &self,
        _key: &str,
        _content_type: &str,
        _expires: i64,
        _expected_size_bytes: u64,
        _signature: &str,
    ) -> Result<(), StorageError> {
        Err(StorageError::Unauthorized)
    }
}

/// Validate object keys strictly against path traversal, URL metacharacters, control bytes,
/// and Windows reserved device names.
pub fn validate_object_key(key: &str) -> Result<(), StorageError> {
    if key.is_empty() || key.len() > 512 {
        return Err(StorageError::InvalidKey(
            "panjang kunci tidak valid".to_owned(),
        ));
    }
    if key.starts_with('/') || key.ends_with('/') || key.contains('\\') || key.contains('\0') {
        return Err(StorageError::InvalidKey("karakter terlarang".to_owned()));
    }
    if !key
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_' | b'/'))
    {
        return Err(StorageError::InvalidKey(
            "kunci objek hanya boleh berisi huruf, angka, titik, -, _, dan /".to_owned(),
        ));
    }
    for seg in key.split('/') {
        if seg.is_empty() || seg == "." || seg == ".." || seg.ends_with('.') || seg.contains("..") {
            return Err(StorageError::InvalidKey(
                "segmen path tidak valid".to_owned(),
            ));
        }
        let stem = seg.split('.').next().unwrap_or("").to_ascii_uppercase();
        if is_windows_reserved_name(&stem) {
            return Err(StorageError::InvalidKey(
                "nama file tercadang sistem tidak diizinkan".to_owned(),
            ));
        }
    }
    Ok(())
}

fn is_windows_reserved_name(upper_stem: &str) -> bool {
    matches!(
        upper_stem,
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

/// Build the configured storage adapter (`local` or `s3`).
pub async fn build_storage(cfg: &StorageConfig) -> Result<Arc<dyn ObjectStorage>, StorageError> {
    match cfg.backend {
        StorageBackend::Local => {
            let store = LocalStorage::new(
                cfg.local_dir.clone(),
                cfg.local_signing_secret.clone(),
                cfg.public_base_url.clone(),
                cfg.s3_bucket.clone(),
            )
            .await?;
            Ok(Arc::new(store))
        }
        StorageBackend::S3 => {
            let store = S3Storage::new(cfg).await?;
            Ok(Arc::new(store))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_traversal_keys() {
        assert!(validate_object_key("models3d/flora/flora.bin").is_ok());
        assert!(validate_object_key("../etc/passwd").is_err());
        assert!(validate_object_key("/absolute/key").is_err());
        assert!(validate_object_key("a\\b").is_err());
        assert!(validate_object_key("a//b").is_err());
        assert!(validate_object_key("images/foo?bar=1.webp").is_err());
        assert!(validate_object_key("images/CON.webp").is_err());
        assert!(validate_object_key("images/trailing.").is_err());
        assert!(validate_object_key("images/has space.webp").is_err());
    }
}
