use std::io::Read;
use std::path::PathBuf;
use std::time::Duration;

use async_trait::async_trait;
use bytes::Bytes;
use chrono::{DateTime, Utc};
use hmac::{Hmac, Mac};
use sha2::Sha256;
use tokio::fs;
use uuid::Uuid;

use crate::{validate_object_key, ObjectHead, ObjectStorage, PresignedUrl, StorageError};

type HmacSha256 = Hmac<Sha256>;

/// Bare-metal / local-disk object store with HMAC-signed temporary PUT/GET URLs.
/// Useful for single-server on-premise deployments or local development without MinIO.
pub struct LocalStorage {
    root_dir: PathBuf,
    signing_secret: Vec<u8>,
    public_base_url: String,
    bucket: String,
}

impl LocalStorage {
    pub async fn new(
        root_dir: PathBuf,
        signing_secret: String,
        public_base_url: String,
        bucket: String,
    ) -> Result<Self, StorageError> {
        fs::create_dir_all(&root_dir)
            .await
            .map_err(|e| StorageError::Io(e.to_string()))?;
        Ok(Self {
            root_dir,
            signing_secret: signing_secret.into_bytes(),
            public_base_url: public_base_url.trim_end_matches('/').to_owned(),
            bucket,
        })
    }

    fn resolve_path(&self, key: &str) -> Result<PathBuf, StorageError> {
        validate_object_key(key)?;
        let mut path = self.root_dir.clone();
        for segment in key.split('/') {
            path.push(segment);
        }
        Ok(path)
    }

    fn sign_payload(&self, payload: &str) -> Result<String, StorageError> {
        let mut mac = HmacSha256::new_from_slice(&self.signing_secret)
            .map_err(|e| StorageError::Config(e.to_string()))?;
        mac.update(payload.as_bytes());
        Ok(hex::encode(mac.finalize().into_bytes()))
    }

    fn sign(
        &self,
        method: &str,
        key: &str,
        content_type: &str,
        expires: i64,
    ) -> Result<String, StorageError> {
        self.sign_payload(&format!("{method}\n{key}\n{content_type}\n{expires}"))
    }

    fn sign_put_sized(
        &self,
        key: &str,
        content_type: &str,
        expires: i64,
        expected_size_bytes: u64,
    ) -> Result<String, StorageError> {
        self.sign_payload(&format!(
            "PUT\n{key}\n{content_type}\n{expires}\n{expected_size_bytes}"
        ))
    }
}

#[async_trait]
impl ObjectStorage for LocalStorage {
    fn backend_name(&self) -> &'static str {
        "local"
    }

    fn bucket(&self) -> &str {
        &self.bucket
    }

    fn public_url(&self, key: &str) -> Option<String> {
        validate_object_key(key).ok()?;
        Some(format!(
            "{}/api/v1/storage/local/public/{key}",
            self.public_base_url
        ))
    }

    async fn presign_put(
        &self,
        key: &str,
        content_type: &str,
        ttl: Duration,
    ) -> Result<PresignedUrl, StorageError> {
        validate_object_key(key)?;
        let expires_at =
            Utc::now() + chrono::Duration::from_std(ttl).unwrap_or(chrono::Duration::seconds(900));
        let expires = expires_at.timestamp();
        let sig = self.sign("PUT", key, content_type, expires)?;
        let encoded_ct = percent_encode(content_type);
        let url = format!(
            "{}/api/v1/storage/local/object/{key}?expires={expires}&ct={encoded_ct}&sig={sig}",
            self.public_base_url
        );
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
        let expires_at =
            Utc::now() + chrono::Duration::from_std(ttl).unwrap_or(chrono::Duration::seconds(900));
        let expires = expires_at.timestamp();
        let sig = self.sign_put_sized(key, content_type, expires, expected_size_bytes)?;
        let encoded_ct = percent_encode(content_type);
        let url = format!(
            "{}/api/v1/storage/local/object/{key}?expires={expires}&ct={encoded_ct}&sz={expected_size_bytes}&sig={sig}",
            self.public_base_url
        );
        Ok(PresignedUrl {
            url,
            method: "PUT".to_owned(),
            expires_at,
        })
    }

    async fn presign_get(&self, key: &str, ttl: Duration) -> Result<PresignedUrl, StorageError> {
        validate_object_key(key)?;
        let expires_at =
            Utc::now() + chrono::Duration::from_std(ttl).unwrap_or(chrono::Duration::seconds(900));
        let expires = expires_at.timestamp();
        let sig = self.sign("GET", key, "", expires)?;
        let url = format!(
            "{}/api/v1/storage/local/object/{key}?expires={expires}&sig={sig}",
            self.public_base_url
        );
        Ok(PresignedUrl {
            url,
            method: "GET".to_owned(),
            expires_at,
        })
    }

    async fn head(&self, key: &str) -> Result<ObjectHead, StorageError> {
        let path = self.resolve_path(key)?;
        let meta = fs::metadata(&path).await.map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                StorageError::NotFound
            } else {
                StorageError::Io(e.to_string())
            }
        })?;
        Ok(ObjectHead {
            size_bytes: meta.len(),
            content_type: None,
            etag: None,
        })
    }

    async fn put_bytes(
        &self,
        key: &str,
        _content_type: &str,
        data: Bytes,
    ) -> Result<(), StorageError> {
        let path = self.resolve_path(key)?;
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)
                .await
                .map_err(|e| StorageError::Io(e.to_string()))?;
        }
        let file_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("obj");
        let temp_path = path.with_file_name(format!("{file_name}.{}.tki_tmp", Uuid::new_v4()));
        fs::write(&temp_path, &data)
            .await
            .map_err(|e| StorageError::Io(e.to_string()))?;
        if let Err(err) = fs::rename(&temp_path, &path).await {
            drop(fs::remove_file(&temp_path).await);
            return Err(StorageError::Io(err.to_string()));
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
        let path = self.resolve_path(key)?;
        let data = fs::read(&path).await.map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                StorageError::NotFound
            } else {
                StorageError::Io(e.to_string())
            }
        })?;
        Ok(Bytes::from(data))
    }

    async fn get_prefix_bytes(
        &self,
        key: &str,
        max_prefix_bytes: usize,
    ) -> Result<Bytes, StorageError> {
        let path = self.resolve_path(key)?;
        let data = tokio::task::spawn_blocking(move || {
            let mut file = std::fs::File::open(&path).map_err(|e| {
                if e.kind() == std::io::ErrorKind::NotFound {
                    StorageError::NotFound
                } else {
                    StorageError::Io(e.to_string())
                }
            })?;
            let mut buf = vec![0_u8; max_prefix_bytes];
            let mut filled = 0_usize;
            while filled < max_prefix_bytes {
                let read = file
                    .read(&mut buf[filled..])
                    .map_err(|e| StorageError::Io(e.to_string()))?;
                if read == 0 {
                    break;
                }
                filled += read;
            }
            buf.truncate(filled);
            Ok::<_, StorageError>(Bytes::from(buf))
        })
        .await
        .map_err(|e| StorageError::Io(e.to_string()))??;
        Ok(data)
    }

    async fn delete(&self, key: &str) -> Result<(), StorageError> {
        let path = self.resolve_path(key)?;
        match fs::remove_file(&path).await {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(StorageError::Io(e.to_string())),
        }
    }

    async fn health_check(&self) -> Result<(), StorageError> {
        let meta = fs::metadata(&self.root_dir)
            .await
            .map_err(|e| StorageError::Io(e.to_string()))?;
        if !meta.is_dir() {
            return Err(StorageError::Config(
                "LOCAL_STORAGE_DIR bukan direktori".to_owned(),
            ));
        }
        Ok(())
    }

    fn local_path(&self, key: &str) -> Option<PathBuf> {
        self.resolve_path(key).ok()
    }

    fn verify_local_signature(
        &self,
        method: &str,
        key: &str,
        content_type: &str,
        expires: i64,
        signature: &str,
    ) -> Result<(), StorageError> {
        validate_object_key(key)?;
        let Some(expires_at) = DateTime::from_timestamp(expires, 0) else {
            return Err(StorageError::Unauthorized);
        };
        if Utc::now() > expires_at {
            return Err(StorageError::Unauthorized);
        }
        let sig_bytes = hex::decode(signature).map_err(|_| StorageError::Unauthorized)?;
        let mut mac = HmacSha256::new_from_slice(&self.signing_secret)
            .map_err(|e| StorageError::Config(e.to_string()))?;
        mac.update(format!("{method}\n{key}\n{content_type}\n{expires}").as_bytes());
        mac.verify_slice(&sig_bytes)
            .map_err(|_| StorageError::Unauthorized)
    }

    fn verify_local_put_signature(
        &self,
        key: &str,
        content_type: &str,
        expires: i64,
        expected_size_bytes: u64,
        signature: &str,
    ) -> Result<(), StorageError> {
        validate_object_key(key)?;
        let Some(expires_at) = DateTime::from_timestamp(expires, 0) else {
            return Err(StorageError::Unauthorized);
        };
        if Utc::now() > expires_at {
            return Err(StorageError::Unauthorized);
        }
        let sig_bytes = hex::decode(signature).map_err(|_| StorageError::Unauthorized)?;
        let mut mac = HmacSha256::new_from_slice(&self.signing_secret)
            .map_err(|e| StorageError::Config(e.to_string()))?;
        mac.update(
            format!("PUT\n{key}\n{content_type}\n{expires}\n{expected_size_bytes}").as_bytes(),
        );
        mac.verify_slice(&sig_bytes)
            .map_err(|_| StorageError::Unauthorized)
    }
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(byte as char);
        } else {
            out.push('%');
            out.push_str(&format!("{byte:02X}"));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn local_storage_roundtrip_and_signature() {
        let dir = std::env::temp_dir().join(format!(
            "tki-storage-test-{}",
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let store = LocalStorage::new(
            dir.clone(),
            "0123456789abcdef0123456789abcdef".to_owned(),
            "http://127.0.0.1:3000".to_owned(),
            "local".to_owned(),
        )
        .await
        .expect("init local storage");

        let key = "models3d/test/sample.bin";
        let presigned = store
            .presign_put(key, "application/octet-stream", Duration::from_secs(60))
            .await
            .expect("presign");
        let query = presigned.url.split('?').nth(1).expect("query");
        let mut expires = 0_i64;
        let mut sig = "";
        for part in query.split('&') {
            if let Some(val) = part.strip_prefix("expires=") {
                expires = val.parse().expect("expires int");
            } else if let Some(val) = part.strip_prefix("sig=") {
                sig = val;
            }
        }
        assert!(store
            .verify_local_signature("PUT", key, "application/octet-stream", expires, sig)
            .is_ok());
        assert!(store
            .verify_local_signature("PUT", key, "image/png", expires, sig)
            .is_err());

        store
            .put_bytes(
                key,
                "application/octet-stream",
                Bytes::from_static(b"hello"),
            )
            .await
            .expect("put");
        let head = store.head(key).await.expect("head");
        assert_eq!(head.size_bytes, 5);
        let bytes = store.get_bytes(key, 100).await.expect("get");
        assert_eq!(&bytes[..], b"hello");
        let prefix = store.get_prefix_bytes(key, 3).await.expect("prefix");
        assert_eq!(&prefix[..], b"hel");

        // Size-bound PUT signature rejects tampered expected size.
        let sized = store
            .presign_put_with_size(key, "application/octet-stream", 5, Duration::from_secs(60))
            .await
            .expect("presign sized");
        let s_query = sized.url.split('?').nth(1).expect("query");
        let mut s_exp = 0_i64;
        let mut s_sig = "";
        for part in s_query.split('&') {
            if let Some(val) = part.strip_prefix("expires=") {
                s_exp = val.parse().expect("expires int");
            } else if let Some(val) = part.strip_prefix("sig=") {
                s_sig = val;
            }
        }
        assert!(store
            .verify_local_put_signature(key, "application/octet-stream", s_exp, 5, s_sig)
            .is_ok());
        assert!(store
            .verify_local_put_signature(key, "application/octet-stream", s_exp, 999, s_sig)
            .is_err());

        store.delete(key).await.expect("delete");
        assert!(matches!(store.head(key).await, Err(StorageError::NotFound)));

        drop(fs::remove_dir_all(&dir).await);
    }
}
