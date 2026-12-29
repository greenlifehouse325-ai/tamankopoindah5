//! Typed, fail-fast environment configuration for the Taman Kopo Indah backend.

use std::env;
use std::path::PathBuf;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("variabel lingkungan {key} tidak valid: {reason}")]
    Invalid { key: &'static str, reason: String },
    #[error("variabel lingkungan wajib {key} belum diisi")]
    Missing { key: &'static str },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AppEnv {
    Development,
    Production,
}

impl AppEnv {
    #[must_use]
    pub fn is_production(self) -> bool {
        matches!(self, Self::Production)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StorageBackend {
    Local,
    S3,
}

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub env: AppEnv,
    pub host: String,
    pub port: u16,
    pub frontend_origins: Vec<String>,
    pub trust_proxy: bool,
    pub trust_proxy_header: String,
    pub enable_api_docs: bool,
    pub max_json_body_bytes: usize,
    pub deploy_webhook_url: Option<String>,
    pub local_build_command: Option<String>,
    pub railway_deploy_token: Option<String>,
    pub railway_website_service_id: Option<String>,
    pub railway_website_env_id: Option<String>,
    pub auto_publish_debounce_secs: u64,
    pub database: DatabaseConfig,
    pub storage: StorageConfig,
    pub auth: AuthConfig,
    pub seed: SeedConfig,
}

#[derive(Debug, Clone)]
pub struct DatabaseConfig {
    pub url: String,
    pub max_connections: u32,
    pub min_connections: u32,
    pub acquire_timeout_secs: u64,
    pub idle_timeout_secs: u64,
    pub max_lifetime_secs: u64,
    pub statement_timeout_ms: u64,
    pub statement_cache_capacity: usize,
    pub run_migrations: bool,
}

#[derive(Debug, Clone)]
pub struct StorageConfig {
    pub backend: StorageBackend,
    pub local_dir: PathBuf,
    pub local_signing_secret: String,
    pub public_base_url: String,
    pub s3_bucket: String,
    pub s3_endpoint: Option<String>,
    pub s3_region: String,
    pub s3_access_key_id: Option<String>,
    pub s3_secret_access_key: Option<String>,
    pub s3_force_path_style: bool,
    pub s3_public_url: Option<String>,
    pub presign_upload_ttl_secs: u64,
    pub presign_download_ttl_secs: u64,
    pub max_upload_bytes: u64,
}

#[derive(Debug, Clone)]
pub struct AuthConfig {
    pub jwt_secret: String,
    pub jwt_issuer: String,
    pub jwt_access_ttl_secs: u64,
    pub refresh_token_ttl_days: i64,
}

#[derive(Debug, Clone)]
pub struct SeedConfig {
    pub catalog_file: PathBuf,
    pub frontend_public_dir: PathBuf,
    pub interior_ts_file: PathBuf,
    pub walkable_json_file: PathBuf,
    pub bootstrap_admin_email: Option<String>,
    pub bootstrap_admin_name: String,
    pub bootstrap_admin_password: Option<String>,
}

impl AppConfig {
    /// Load `.env` if present and parse all configuration strictly.
    pub fn from_env() -> Result<Self, ConfigError> {
        drop(dotenvy::dotenv());
        Self::parse_with(|key| env::var(key).ok())
    }

    /// Parse configuration from an injected lookup function (useful for unit tests).
    pub fn parse_with<F>(get: F) -> Result<Self, ConfigError>
    where
        F: Fn(&str) -> Option<String>,
    {
        let env = match read_string(&get, "APP_ENV", "development")
            .to_ascii_lowercase()
            .as_str()
        {
            "production" | "prod" => AppEnv::Production,
            "development" | "dev" | "test" => AppEnv::Development,
            other => {
                return Err(ConfigError::Invalid {
                    key: "APP_ENV",
                    reason: format!(
                        "nilai tidak dikenal '{other}', gunakan development atau production"
                    ),
                });
            }
        };

        let host = {
            let val = read_string(&get, "HOST", "127.0.0.1");
            if val.is_empty() {
                "127.0.0.1".to_owned()
            } else {
                val
            }
        };

        let port: u16 = read_parsed(&get, "PORT", 3000)?;
        if port == 0 {
            return Err(ConfigError::Invalid {
                key: "PORT",
                reason: "harus antara 1 dan 65535".to_owned(),
            });
        }

        let frontend_origins = parse_origins(&read_string(
            &get,
            "FRONTEND_ORIGIN",
            "http://localhost:4321,http://127.0.0.1:4321,http://localhost:5173,http://127.0.0.1:5173",
        ))?;

        let trust_proxy = read_bool(&get, "TRUST_PROXY", false)?;
        let trust_proxy_header =
            read_string(&get, "TRUST_PROXY_HEADER", "x-forwarded-for").to_ascii_lowercase();
        if !matches!(
            trust_proxy_header.as_str(),
            "x-forwarded-for" | "x-real-ip" | "cf-connecting-ip"
        ) {
            return Err(ConfigError::Invalid {
                key: "TRUST_PROXY_HEADER",
                reason: "gunakan x-forwarded-for, x-real-ip, atau cf-connecting-ip".to_owned(),
            });
        }
        let enable_api_docs = read_bool(&get, "ENABLE_API_DOCS", !env.is_production())?;
        let max_json_body_bytes: usize = read_parsed(&get, "MAX_JSON_BODY_BYTES", 2 * 1024 * 1024)?;
        if !(1024..=50 * 1024 * 1024).contains(&max_json_body_bytes) {
            return Err(ConfigError::Invalid {
                key: "MAX_JSON_BODY_BYTES",
                reason: "harus antara 1024 dan 52428800 byte".to_owned(),
            });
        }
        let deploy_webhook_url = read_opt(&get, "DEPLOY_WEBHOOK_URL");
        if let Some(url) = deploy_webhook_url.as_deref() {
            validate_http_url("DEPLOY_WEBHOOK_URL", url)?;
        }
        let local_build_command = read_opt(&get, "LOCAL_BUILD_COMMAND");
        let railway_deploy_token = read_opt(&get, "RAILWAY_DEPLOY_TOKEN");
        let railway_website_service_id = read_opt(&get, "RAILWAY_WEBSITE_SERVICE_ID");
        let railway_website_env_id = read_opt(&get, "RAILWAY_WEBSITE_ENV_ID");
        let auto_publish_debounce_secs: u64 = read_parsed(&get, "AUTO_PUBLISH_DEBOUNCE_SECS", 0)?;
        if auto_publish_debounce_secs > 3600 {
            return Err(ConfigError::Invalid {
                key: "AUTO_PUBLISH_DEBOUNCE_SECS",
                reason: "maksimal 3600 detik".to_owned(),
            });
        }

        let database_url = read_string(
            &get,
            "DATABASE_URL",
            "postgres://tki:tki_local_dev_password@127.0.0.1:5432/tki",
        );
        if database_url.is_empty() {
            return Err(ConfigError::Missing {
                key: "DATABASE_URL",
            });
        }
        let db_max_connections: u32 = read_parsed(&get, "DB_MAX_CONNECTIONS", 10)?;
        let db_min_connections: u32 = read_parsed(&get, "DB_MIN_CONNECTIONS", 1)?;
        if db_max_connections == 0 || db_min_connections > db_max_connections {
            return Err(ConfigError::Invalid {
                key: "DB_MIN_CONNECTIONS",
                reason: "harus >= 0 dan <= DB_MAX_CONNECTIONS (minimal 1)".to_owned(),
            });
        }
        let database = DatabaseConfig {
            url: database_url,
            max_connections: db_max_connections,
            min_connections: db_min_connections,
            acquire_timeout_secs: read_parsed(&get, "DB_ACQUIRE_TIMEOUT_SECS", 10)?,
            idle_timeout_secs: read_parsed(&get, "DB_IDLE_TIMEOUT_SECS", 300)?,
            max_lifetime_secs: read_parsed(&get, "DB_MAX_LIFETIME_SECS", 1800)?,
            statement_timeout_ms: read_parsed(&get, "DB_STATEMENT_TIMEOUT_MS", 15_000)?,
            statement_cache_capacity: read_parsed(&get, "DB_STATEMENT_CACHE_CAPACITY", 100)?,
            run_migrations: read_bool(&get, "DB_RUN_MIGRATIONS", true)?,
        };

        let storage_backend = match read_string(&get, "STORAGE_BACKEND", "local")
            .to_ascii_lowercase()
            .as_str()
        {
            "local" => StorageBackend::Local,
            "s3" => StorageBackend::S3,
            other => {
                return Err(ConfigError::Invalid {
                    key: "STORAGE_BACKEND",
                    reason: format!("nilai tidak dikenal '{other}', gunakan local atau s3"),
                });
            }
        };

        let local_signing_secret = read_string(
            &get,
            "LOCAL_STORAGE_SIGNING_SECRET",
            "dev-only-local-storage-signing-secret-change-me",
        );
        if env.is_production()
            && storage_backend == StorageBackend::Local
            && (local_signing_secret.len() < 32
                || local_signing_secret.contains("change-")
                || local_signing_secret.contains("dev-only"))
        {
            return Err(ConfigError::Invalid {
                key: "LOCAL_STORAGE_SIGNING_SECRET",
                reason: "wajib >= 32 karakter acak di mode production".to_owned(),
            });
        }

        let s3_endpoint = read_opt(&get, "S3_ENDPOINT");
        let s3_access_key_id = read_opt(&get, "S3_ACCESS_KEY_ID");
        let s3_secret_access_key = read_opt(&get, "S3_SECRET_ACCESS_KEY");
        if storage_backend == StorageBackend::S3 {
            if s3_access_key_id.is_none() {
                return Err(ConfigError::Missing {
                    key: "S3_ACCESS_KEY_ID",
                });
            }
            if s3_secret_access_key.is_none() {
                return Err(ConfigError::Missing {
                    key: "S3_SECRET_ACCESS_KEY",
                });
            }
        }

        let public_base_url =
            read_string(&get, "PUBLIC_BASE_URL", &format!("http://127.0.0.1:{port}"))
                .trim_end_matches('/')
                .to_owned();
        validate_http_url("PUBLIC_BASE_URL", &public_base_url)?;
        if let Some(ep) = s3_endpoint.as_deref() {
            validate_http_url("S3_ENDPOINT", ep)?;
        }
        let s3_public_url =
            read_opt(&get, "S3_PUBLIC_URL").map(|url| url.trim_end_matches('/').to_owned());
        if let Some(pub_url) = s3_public_url.as_deref() {
            validate_http_url("S3_PUBLIC_URL", pub_url)?;
        }
        let presign_upload_ttl_secs: u64 = read_parsed(&get, "PRESIGN_UPLOAD_TTL_SECS", 900)?;
        let presign_download_ttl_secs: u64 = read_parsed(&get, "PRESIGN_DOWNLOAD_TTL_SECS", 900)?;
        let max_upload_bytes: u64 = read_parsed(&get, "MAX_UPLOAD_BYTES", 250 * 1024 * 1024)?;
        if !(60..=7200).contains(&presign_upload_ttl_secs) {
            return Err(ConfigError::Invalid {
                key: "PRESIGN_UPLOAD_TTL_SECS",
                reason: "harus antara 60 dan 7200 detik".to_owned(),
            });
        }
        if !(60..=7200).contains(&presign_download_ttl_secs) {
            return Err(ConfigError::Invalid {
                key: "PRESIGN_DOWNLOAD_TTL_SECS",
                reason: "harus antara 60 dan 7200 detik".to_owned(),
            });
        }
        if !(1024 * 1024..=2 * 1024 * 1024 * 1024).contains(&max_upload_bytes) {
            return Err(ConfigError::Invalid {
                key: "MAX_UPLOAD_BYTES",
                reason: "harus antara 1 MiB dan 2 GiB".to_owned(),
            });
        }

        let storage = StorageConfig {
            backend: storage_backend,
            local_dir: PathBuf::from(read_string(&get, "LOCAL_STORAGE_DIR", "./data/objects")),
            local_signing_secret,
            public_base_url,
            s3_bucket: read_string(&get, "S3_BUCKET", "tki-assets"),
            s3_endpoint,
            s3_region: read_string(&get, "S3_REGION", "us-east-1"),
            s3_access_key_id,
            s3_secret_access_key,
            s3_force_path_style: read_bool(&get, "S3_FORCE_PATH_STYLE", true)?,
            s3_public_url,
            presign_upload_ttl_secs,
            presign_download_ttl_secs,
            max_upload_bytes,
        };

        let jwt_secret = read_string(
            &get,
            "JWT_SECRET",
            "dev-only-jwt-secret-change-this-in-production-32bytes",
        );
        if jwt_secret.len() < 32 {
            return Err(ConfigError::Invalid {
                key: "JWT_SECRET",
                reason: "wajib minimal 32 karakter".to_owned(),
            });
        }
        if env.is_production()
            && (jwt_secret.contains("change-this")
                || jwt_secret.contains("change-me")
                || jwt_secret.contains("dev-only"))
        {
            return Err(ConfigError::Invalid {
                key: "JWT_SECRET",
                reason: "nilai placeholder tidak diizinkan di mode production".to_owned(),
            });
        }

        let jwt_access_ttl_secs: u64 = read_parsed(&get, "JWT_ACCESS_TTL_SECS", 900)?;
        let refresh_token_ttl_days: i64 = read_parsed(&get, "REFRESH_TOKEN_TTL_DAYS", 30)?;
        if !(60..=86_400).contains(&jwt_access_ttl_secs) {
            return Err(ConfigError::Invalid {
                key: "JWT_ACCESS_TTL_SECS",
                reason: "harus antara 60 dan 86400 detik".to_owned(),
            });
        }
        if !(1..=365).contains(&refresh_token_ttl_days) {
            return Err(ConfigError::Invalid {
                key: "REFRESH_TOKEN_TTL_DAYS",
                reason: "harus antara 1 dan 365 hari".to_owned(),
            });
        }
        let auth = AuthConfig {
            jwt_secret,
            jwt_issuer: read_string(&get, "JWT_ISSUER", "tki-backend"),
            jwt_access_ttl_secs,
            refresh_token_ttl_days,
        };

        let seed = SeedConfig {
            catalog_file: PathBuf::from(read_string(
                &get,
                "CATALOG_FILE",
                "../shared/catalog.json",
            )),
            frontend_public_dir: PathBuf::from(read_string(
                &get,
                "FRONTEND_PUBLIC_DIR",
                "../frontend/public",
            )),
            interior_ts_file: PathBuf::from(read_string(
                &get,
                "INTERIOR_TS_FILE",
                "../frontend/src/data/interior.ts",
            )),
            walkable_json_file: PathBuf::from(read_string(
                &get,
                "WALKABLE_JSON_FILE",
                "../frontend/src/data/walkable.json",
            )),
            bootstrap_admin_email: read_opt(&get, "BOOTSTRAP_ADMIN_EMAIL"),
            bootstrap_admin_name: read_string(
                &get,
                "BOOTSTRAP_ADMIN_NAME",
                "Admin Taman Kopo Indah",
            ),
            bootstrap_admin_password: read_opt(&get, "BOOTSTRAP_ADMIN_PASSWORD"),
        };

        Ok(Self {
            env,
            host,
            port,
            frontend_origins,
            trust_proxy,
            trust_proxy_header,
            enable_api_docs,
            max_json_body_bytes,
            deploy_webhook_url,
            local_build_command,
            railway_deploy_token,
            railway_website_service_id,
            railway_website_env_id,
            auto_publish_debounce_secs,
            database,
            storage,
            auth,
            seed,
        })
    }
}

fn read_string<F>(get: &F, key: &str, fallback: &str) -> String
where
    F: Fn(&str) -> Option<String>,
{
    get(key)
        .map(|val| val.trim().to_owned())
        .filter(|val| !val.is_empty())
        .unwrap_or_else(|| fallback.to_owned())
}

fn read_opt<F>(get: &F, key: &str) -> Option<String>
where
    F: Fn(&str) -> Option<String>,
{
    get(key)
        .map(|val| val.trim().to_owned())
        .filter(|val| !val.is_empty())
}

fn read_parsed<T, F>(get: &F, key: &'static str, fallback: T) -> Result<T, ConfigError>
where
    T: std::str::FromStr,
    F: Fn(&str) -> Option<String>,
{
    match read_opt(get, key) {
        None => Ok(fallback),
        Some(raw) => raw.parse::<T>().map_err(|_| ConfigError::Invalid {
            key,
            reason: format!("gagal membaca '{raw}'"),
        }),
    }
}

fn read_bool<F>(get: &F, key: &'static str, fallback: bool) -> Result<bool, ConfigError>
where
    F: Fn(&str) -> Option<String>,
{
    match read_opt(get, key) {
        None => Ok(fallback),
        Some(raw) => match raw.to_ascii_lowercase().as_str() {
            "true" | "1" | "yes" => Ok(true),
            "false" | "0" | "no" => Ok(false),
            _ => Err(ConfigError::Invalid {
                key,
                reason: format!("gunakan true atau false, bukan '{raw}'"),
            }),
        },
    }
}

fn validate_http_url(key: &'static str, raw: &str) -> Result<(), ConfigError> {
    let lower = raw.to_ascii_lowercase();
    let Some(rest) = lower
        .strip_prefix("http://")
        .or_else(|| lower.strip_prefix("https://"))
    else {
        return Err(ConfigError::Invalid {
            key,
            reason: format!("URL harus diawali http:// atau https://: '{raw}'"),
        });
    };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    if host.is_empty() || host.chars().any(char::is_whitespace) {
        return Err(ConfigError::Invalid {
            key,
            reason: format!("host URL tidak valid: '{raw}'"),
        });
    }
    Ok(())
}

fn parse_origins(raw: &str) -> Result<Vec<String>, ConfigError> {
    let origins: Vec<String> = raw
        .split(',')
        .map(str::trim)
        .filter(|origin| !origin.is_empty())
        .map(|origin| origin.to_ascii_lowercase())
        .collect();

    if origins.is_empty() {
        return Err(ConfigError::Invalid {
            key: "FRONTEND_ORIGIN",
            reason: "harus memuat minimal satu origin HTTP/HTTPS".to_owned(),
        });
    }

    for origin in &origins {
        let rest = origin
            .strip_prefix("http://")
            .or_else(|| origin.strip_prefix("https://"))
            .ok_or_else(|| ConfigError::Invalid {
                key: "FRONTEND_ORIGIN",
                reason: format!("origin harus diawali http:// atau https://: '{origin}'"),
            })?;
        if rest.is_empty() || rest.contains('/') || rest.contains('?') || rest.contains('#') {
            return Err(ConfigError::Invalid {
                key: "FRONTEND_ORIGIN",
                reason: format!("origin tidak boleh memiliki path atau query: '{origin}'"),
            });
        }
    }

    Ok(origins)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn lookup<'a>(
        map: &'a HashMap<&'static str, &'static str>,
    ) -> impl Fn(&str) -> Option<String> + 'a {
        move |key| map.get(key).map(|v| (*v).to_owned())
    }

    #[test]
    fn parses_defaults_for_local_dev() {
        let map = HashMap::new();
        let cfg = AppConfig::parse_with(lookup(&map)).expect("default config should parse");
        assert_eq!(cfg.host, "127.0.0.1");
        assert_eq!(cfg.port, 3000);
        assert_eq!(cfg.storage.backend, StorageBackend::Local);
        assert_eq!(cfg.frontend_origins.len(), 4);
    }

    #[test]
    fn rejects_origin_with_path() {
        let mut map = HashMap::new();
        map.insert("FRONTEND_ORIGIN", "https://example.com/subpath");
        let err = AppConfig::parse_with(lookup(&map)).expect_err("path in origin must fail");
        assert!(err.to_string().contains("FRONTEND_ORIGIN"));
    }

    #[test]
    fn rejects_placeholder_jwt_in_production() {
        let mut map = HashMap::new();
        map.insert("APP_ENV", "production");
        map.insert("STORAGE_BACKEND", "local");
        map.insert(
            "LOCAL_STORAGE_SIGNING_SECRET",
            "0123456789abcdef0123456789abcdef",
        );
        let err = AppConfig::parse_with(lookup(&map)).expect_err("placeholder secret must fail");
        assert!(err.to_string().contains("JWT_SECRET"));
    }

    #[test]
    fn requires_s3_credentials_when_s3_backend_enabled() {
        let mut map = HashMap::new();
        map.insert("STORAGE_BACKEND", "s3");
        let err = AppConfig::parse_with(lookup(&map)).expect_err("missing S3 creds must fail");
        assert!(err.to_string().contains("S3_ACCESS_KEY_ID"));
    }

    #[test]
    fn disables_api_docs_by_default_in_production() {
        let dev_map = HashMap::new();
        let dev_cfg = AppConfig::parse_with(lookup(&dev_map)).expect("dev cfg");
        assert!(dev_cfg.enable_api_docs);

        let mut prod_map = HashMap::new();
        prod_map.insert("APP_ENV", "production");
        prod_map.insert("JWT_SECRET", "prod-secret-0123456789abcdef0123456789");
        prod_map.insert(
            "LOCAL_STORAGE_SIGNING_SECRET",
            "prod-storage-0123456789abcdef0123456789",
        );
        let prod_cfg = AppConfig::parse_with(lookup(&prod_map)).expect("prod cfg");
        assert!(!prod_cfg.enable_api_docs);
        assert_eq!(prod_cfg.database.statement_timeout_ms, 15_000);
    }
}
