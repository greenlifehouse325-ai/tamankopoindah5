use std::time::Duration;

use async_trait::async_trait;
use bytes::Bytes;
use chrono::Utc;
use reqwest::header::{CONTENT_LENGTH, CONTENT_TYPE, ETAG};
use reqwest::{Client, StatusCode};
use rusty_s3::actions::{DeleteObject, GetObject, HeadBucket, HeadObject, PutObject, S3Action};
use rusty_s3::{Bucket, Credentials, UrlStyle};
use tki_config::StorageConfig;

use crate::{validate_object_key, ObjectHead, ObjectStorage, PresignedUrl, StorageError};

/// Lightweight pure-Rust S3-compatible object storage adapter using `rusty-s3` (SigV4) + `reqwest` (`native-tls`).
/// Compatible with MinIO (local/on-premise), Cloudflare R2 (cloud), and AWS S3.
pub struct S3Storage {
    client: Client,
    bucket: Bucket,
    credentials: Credentials,
    bucket_name: String,
    public_url: Option<String>,
}

impl S3Storage {
    pub async fn new(cfg: &StorageConfig) -> Result<Self, StorageError> {
        let access_key = cfg
            .s3_access_key_id
            .clone()
            .ok_or_else(|| StorageError::Config("S3_ACCESS_KEY_ID belum diisi".to_owned()))?;
        let secret_key = cfg
            .s3_secret_access_key
            .clone()
            .ok_or_else(|| StorageError::Config("S3_SECRET_ACCESS_KEY belum diisi".to_owned()))?;

        let endpoint_raw = cfg
            .s3_endpoint
            .clone()
            .unwrap_or_else(|| format!("https://s3.{}.amazonaws.com", cfg.s3_region));
        let endpoint = endpoint_raw
            .parse()
            .map_err(|e| StorageError::Config(format!("S3_ENDPOINT tidak valid: {e}")))?;

        let url_style = if cfg.s3_force_path_style {
            UrlStyle::Path
        } else {
            UrlStyle::VirtualHost
        };

        let bucket = Bucket::new(
            endpoint,
            url_style,
            cfg.s3_bucket.clone(),
            cfg.s3_region.clone(),
        )
        .map_err(|e| StorageError::Config(format!("konfigurasi bucket S3 tidak valid: {e}")))?;

        let client = Client::builder()
            .timeout(Duration::from_secs(60))
            .build()
            .map_err(|e| StorageError::Config(e.to_string()))?;

        Ok(Self {
            client,
            bucket,
            credentials: Credentials::new(access_key, secret_key),
            bucket_name: cfg.s3_bucket.clone(),
            public_url: cfg.s3_public_url.clone(),
        })
    }
}

#[async_trait]
impl ObjectStorage for S3Storage {
    fn backend_name(&self) -> &'static str {
        "s3"
    }

    fn bucket(&self) -> &str {
        &self.bucket_name
    }

    fn public_url(&self, key: &str) -> Option<String> {
        validate_object_key(key).ok()?;
        self.public_url.as_ref().map(|base| format!("{base}/{key}"))
    }

    async fn presign_put(
        &self,
        key: &str,
        content_type: &str,
        ttl: Duration,
    ) -> Result<PresignedUrl, StorageError> {
        validate_object_key(key)?;
        let mut action = PutObject::new(&self.bucket, Some(&self.credentials), key);
        action.headers_mut().insert("content-type", content_type);
        let url = action.sign(ttl).to_string();
        let expires_at =
            Utc::now() + chrono::Duration::from_std(ttl).unwrap_or(chrono::Duration::seconds(900));
        Ok(PresignedUrl {
            url,
            method: "PUT".to_owned(),
            expires_at,
        })
    }

    async fn presign_put_with_size(
        &self,
        key: &str,
        content_type: &str,
        expected_size_bytes: u64,
        ttl: Duration,
    ) -> Result<PresignedUrl, StorageError> {
        validate_object_key(key)?;
        let size_str = expected_size_bytes.to_string();
        let mut action = PutObject::new(&self.bucket, Some(&self.credentials), key);
        action.headers_mut().insert("content-type", content_type);
        action.headers_mut().insert("content-length", &size_str);
        let url = action.sign(ttl).to_string();
        let expires_at =
            Utc::now() + chrono::Duration::from_std(ttl).unwrap_or(chrono::Duration::seconds(900));
        Ok(PresignedUrl {
            url,
            method: "PUT".to_owned(),
            expires_at,
        })
    }

    async fn presign_get(&self, key: &str, ttl: Duration) -> Result<PresignedUrl, StorageError> {
        validate_object_key(key)?;
        let action = GetObject::new(&self.bucket, Some(&self.credentials), key);
        let url = action.sign(ttl).to_string();
        let expires_at =
            Utc::now() + chrono::Duration::from_std(ttl).unwrap_or(chrono::Duration::seconds(900));
        Ok(PresignedUrl {
            url,
            method: "GET".to_owned(),
            expires_at,
        })
    }

    async fn head(&self, key: &str) -> Result<ObjectHead, StorageError> {
        validate_object_key(key)?;
        let url = HeadObject::new(&self.bucket, Some(&self.credentials), key)
            .sign(Duration::from_secs(60));
        let res = self
            .client
            .head(url.as_str())
            .send()
            .await
            .map_err(|e| StorageError::Io(e.to_string()))?;

        if res.status() == StatusCode::NOT_FOUND {
            return Err(StorageError::NotFound);
        }
        if !res.status().is_success() {
            return Err(StorageError::Io(format!("S3 HEAD gagal: {}", res.status())));
        }
        let size_bytes = res
            .headers()
            .get(CONTENT_LENGTH)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.trim().parse::<u64>().ok())
            .ok_or_else(|| {
                StorageError::Io(
                    "S3 HEAD tidak mengembalikan header Content-Length yang valid".to_owned(),
                )
            })?;
        let content_type = res
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .map(ToOwned::to_owned);
        let etag = res
            .headers()
            .get(ETAG)
            .and_then(|v| v.to_str().ok())
            .map(|v| v.trim_matches('"').to_owned());

        Ok(ObjectHead {
            size_bytes,
            content_type,
            etag,
        })
    }

    async fn put_bytes(
        &self,
        key: &str,
        content_type: &str,
        data: Bytes,
    ) -> Result<(), StorageError> {
        validate_object_key(key)?;
        let mut action = PutObject::new(&self.bucket, Some(&self.credentials), key);
        action.headers_mut().insert("content-type", content_type);
        let url = action.sign(Duration::from_secs(120));
        let res = self
            .client
            .put(url.as_str())
            .header(CONTENT_TYPE, content_type)
            .body(data)
            .send()
            .await
            .map_err(|e| StorageError::Io(e.to_string()))?;
        if !res.status().is_success() {
            return Err(StorageError::Io(format!("S3 PUT gagal: {}", res.status())));
        }
        Ok(())
    }

    async fn get_bytes(&self, key: &str, max_bytes: u64) -> Result<Bytes, StorageError> {
        let head = self.head(key).await?;
        if head.size_bytes > max_bytes {
            return Err(StorageError::Io(format!(
                "ukuran objek {} melebihi batas {}",
                head.size_bytes, max_bytes
            )));
        }
        let url = GetObject::new(&self.bucket, Some(&self.credentials), key)
            .sign(Duration::from_secs(120));
        let res = self
            .client
            .get(url.as_str())
            .send()
            .await
            .map_err(|e| StorageError::Io(e.to_string()))?;
        if res.status() == StatusCode::NOT_FOUND {
            return Err(StorageError::NotFound);
        }
        if !res.status().is_success() {
            return Err(StorageError::Io(format!("S3 GET gagal: {}", res.status())));
        }
        res.bytes()
            .await
            .map_err(|e| StorageError::Io(e.to_string()))
    }

    async fn get_prefix_bytes(
        &self,
        key: &str,
        max_prefix_bytes: usize,
    ) -> Result<Bytes, StorageError> {
        validate_object_key(key)?;
        if max_prefix_bytes == 0 {
            return Ok(Bytes::new());
        }
        let range_end = max_prefix_bytes.saturating_sub(1);
        let url = GetObject::new(&self.bucket, Some(&self.credentials), key)
            .sign(Duration::from_secs(60));
        let res = self
            .client
            .get(url.as_str())
            .header(reqwest::header::RANGE, format!("bytes=0-{range_end}"))
            .send()
            .await
            .map_err(|e| StorageError::Io(e.to_string()))?;
        if res.status() == StatusCode::NOT_FOUND {
            return Err(StorageError::NotFound);
        }
        if res.status() != StatusCode::PARTIAL_CONTENT && !res.status().is_success() {
            return Err(StorageError::Io(format!(
                "S3 range GET gagal: {}",
                res.status()
            )));
        }
        let content_len = res
            .headers()
            .get(CONTENT_LENGTH)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<u64>().ok());
        // Guard against misbehaving servers ignoring `Range` and returning a full huge object.
        if let Some(len) = content_len {
            if len > max_prefix_bytes as u64 {
                return Err(StorageError::Io(format!(
                    "respons prefix melebihi batas: {len} > {max_prefix_bytes}"
                )));
            }
        } else if res.status() != StatusCode::PARTIAL_CONTENT {
            return Err(StorageError::Io(
                "respons server S3 tidak menghormati header Range".to_owned(),
            ));
        }
        let bytes = res
            .bytes()
            .await
            .map_err(|e| StorageError::Io(e.to_string()))?;
        let end = bytes.len().min(max_prefix_bytes);
        Ok(bytes.slice(..end))
    }

    async fn delete(&self, key: &str) -> Result<(), StorageError> {
        validate_object_key(key)?;
        let url = DeleteObject::new(&self.bucket, Some(&self.credentials), key)
            .sign(Duration::from_secs(60));
        let res = self
            .client
            .delete(url.as_str())
            .send()
            .await
            .map_err(|e| StorageError::Io(e.to_string()))?;
        if !res.status().is_success() && res.status() != StatusCode::NOT_FOUND {
            return Err(StorageError::Io(format!(
                "S3 DELETE gagal: {}",
                res.status()
            )));
        }
        Ok(())
    }

    async fn health_check(&self) -> Result<(), StorageError> {
        let url =
            HeadBucket::new(&self.bucket, Some(&self.credentials)).sign(Duration::from_secs(30));
        let res = self
            .client
            .head(url.as_str())
            .send()
            .await
            .map_err(|e| StorageError::Io(e.to_string()))?;
        if !res.status().is_success() {
            return Err(StorageError::Io(format!(
                "S3 HEAD bucket gagal: {}",
                res.status()
            )));
        }
        Ok(())
    }
}
