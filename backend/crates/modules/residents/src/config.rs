//! Isolated typed configuration for the MyTKI Supabase-backed `residents` module.
//! Disabled by default (`RESIDENT_ENABLED=false`) so the existing web/admin backend boots cleanly
//! before Supabase credentials are provisioned.

use std::env;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum ResidentConfigError {
    #[error("variabel lingkungan {key} tidak valid: {reason}")]
    Invalid { key: &'static str, reason: String },
    #[error("variabel lingkungan wajib {key} belum diisi")]
    Missing { key: &'static str },
}

#[derive(Debug, Clone)]
pub struct ResidentConfig {
    pub enabled: bool,
    pub allow_self_signup: bool,
    pub database_url: String,
    pub db_max_connections: u32,
    pub db_min_connections: u32,
    pub db_acquire_timeout_secs: u64,
    pub db_statement_timeout_ms: u64,
    pub db_statement_cache_capacity: usize,
    pub db_run_migrations: bool,
    pub supabase_url: String,
    /// Modern `sb_publishable_...` or legacy `anon` key sent in `apikey` header (BFF only).
    pub supabase_publishable_key: String,
    /// Modern `sb_secret_...` or legacy `service_role` key sent in `apikey` header (server-only).
    pub supabase_secret_key: String,
    pub supabase_jwks_url: String,
    pub supabase_jwt_issuer: String,
    pub supabase_jwt_audience: String,
    pub invite_pepper: String,
    pub jwks_refresh_cooldown_secs: u64,
    pub jwks_max_stale_secs: u64,
    pub http_timeout_secs: u64,
    pub require_https_in_prod: bool,
}

impl Default for ResidentConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            allow_self_signup: false,
            database_url: String::new(),
            db_max_connections: 10,
            db_min_connections: 1,
            db_acquire_timeout_secs: 10,
            db_statement_timeout_ms: 15_000,
            db_statement_cache_capacity: 0,
            db_run_migrations: false,
            supabase_url: String::new(),
            supabase_publishable_key: String::new(),
            supabase_secret_key: String::new(),
            supabase_jwks_url: String::new(),
            supabase_jwt_issuer: String::new(),
            supabase_jwt_audience: "authenticated".to_owned(),
            invite_pepper: String::new(),
            jwks_refresh_cooldown_secs: 60,
            jwks_max_stale_secs: 3600,
            http_timeout_secs: 5,
            require_https_in_prod: true,
        }
    }
}

impl ResidentConfig {
    /// Load resident configuration from process environment variables.
    pub fn from_env(is_production: bool) -> Result<Self, ResidentConfigError> {
        Self::parse_with(is_production, |key| env::var(key).ok())
    }

    /// Parse resident configuration from an injected getter (used by unit tests).
    pub fn parse_with<F>(is_production: bool, get: F) -> Result<Self, ResidentConfigError>
    where
        F: Fn(&str) -> Option<String>,
    {
        let enabled = read_bool(&get, "RESIDENT_ENABLED", false)?;
        if !enabled {
            return Ok(Self::default());
        }

        let allow_self_signup = read_bool(&get, "RESIDENT_ALLOW_SELF_SIGNUP", false)?;
        let database_url = read_required(&get, "RESIDENT_DATABASE_URL")?;
        if is_production && !has_strict_sslmode(&database_url) {
            return Err(ResidentConfigError::Invalid {
                key: "RESIDENT_DATABASE_URL",
                reason: "wajib memakai sslmode=require, verify-ca, atau verify-full tanpa override sslmode tidak aman di mode production".to_owned(),
            });
        }

        let db_max_connections: u32 = read_parsed(&get, "RESIDENT_DB_MAX_CONNECTIONS", 10)?;
        let db_min_connections: u32 = read_parsed(&get, "RESIDENT_DB_MIN_CONNECTIONS", 1)?;
        if db_max_connections == 0 || db_min_connections > db_max_connections {
            return Err(ResidentConfigError::Invalid {
                key: "RESIDENT_DB_MIN_CONNECTIONS",
                reason: "harus <= RESIDENT_DB_MAX_CONNECTIONS (minimal 1)".to_owned(),
            });
        }
        let db_acquire_timeout_secs: u64 =
            read_parsed(&get, "RESIDENT_DB_ACQUIRE_TIMEOUT_SECS", 10)?;
        let db_statement_timeout_ms: u64 =
            read_parsed(&get, "RESIDENT_DB_STATEMENT_TIMEOUT_MS", 15_000)?;
        let db_statement_cache_capacity: usize =
            read_parsed(&get, "RESIDENT_DB_STATEMENT_CACHE_CAPACITY", 0)?;
        let db_run_migrations = read_bool(&get, "RESIDENT_DB_RUN_MIGRATIONS", !is_production)?;

        let supabase_url = read_required(&get, "SUPABASE_URL")?
            .trim_end_matches('/')
            .to_owned();
        validate_url("SUPABASE_URL", &supabase_url, is_production)?;

        // Accept either modern `SUPABASE_PUBLISHABLE_KEY` or legacy `SUPABASE_ANON_KEY`.
        let supabase_publishable_key = read_opt(&get, "SUPABASE_PUBLISHABLE_KEY")
            .or_else(|| read_opt(&get, "SUPABASE_ANON_KEY"))
            .ok_or(ResidentConfigError::Missing {
                key: "SUPABASE_PUBLISHABLE_KEY",
            })?;
        // Accept either modern `SUPABASE_SECRET_KEY` or legacy `SUPABASE_SERVICE_ROLE_KEY`.
        let supabase_secret_key = read_opt(&get, "SUPABASE_SECRET_KEY")
            .or_else(|| read_opt(&get, "SUPABASE_SERVICE_ROLE_KEY"))
            .unwrap_or_default();

        // JWT-based user operations do not need an elevated Auth credential.
        // Privileged operations explicitly fail closed when it is unavailable.
        if is_production && !supabase_secret_key.is_empty() && supabase_secret_key.len() < 24 {
            return Err(ResidentConfigError::Invalid {
                key: "SUPABASE_SECRET_KEY",
                reason: "terlalu pendek untuk mode production".to_owned(),
            });
        }
        if supabase_publishable_key == supabase_secret_key {
            return Err(ResidentConfigError::Invalid {
                key: "SUPABASE_SECRET_KEY",
                reason: "tidak boleh sama dengan SUPABASE_PUBLISHABLE_KEY".to_owned(),
            });
        }
        if supabase_publishable_key.starts_with("sb_secret_") {
            return Err(ResidentConfigError::Invalid {
                key: "SUPABASE_PUBLISHABLE_KEY",
                reason: "kunci secret terdeteksi di SUPABASE_PUBLISHABLE_KEY (tertukar)".to_owned(),
            });
        }
        if supabase_secret_key.starts_with("sb_publishable_") {
            return Err(ResidentConfigError::Invalid {
                key: "SUPABASE_SECRET_KEY",
                reason: "kunci publishable terdeteksi di SUPABASE_SECRET_KEY (tertukar)".to_owned(),
            });
        }

        let supabase_jwks_url = read_opt(&get, "SUPABASE_JWKS_URL")
            .unwrap_or_else(|| format!("{supabase_url}/auth/v1/.well-known/jwks.json"));
        validate_url("SUPABASE_JWKS_URL", &supabase_jwks_url, is_production)?;

        let supabase_jwt_issuer = read_opt(&get, "SUPABASE_JWT_ISSUER")
            .unwrap_or_else(|| format!("{supabase_url}/auth/v1"))
            .trim_end_matches('/')
            .to_owned();
        if supabase_jwt_issuer.is_empty() {
            return Err(ResidentConfigError::Invalid {
                key: "SUPABASE_JWT_ISSUER",
                reason: "tidak boleh kosong".to_owned(),
            });
        }

        let supabase_jwt_audience =
            read_opt(&get, "SUPABASE_JWT_AUDIENCE").unwrap_or_else(|| "authenticated".to_owned());
        if supabase_jwt_audience != "authenticated" {
            return Err(ResidentConfigError::Invalid {
                key: "SUPABASE_JWT_AUDIENCE",
                reason: "wajib 'authenticated' agar token anon/service_role ditolak".to_owned(),
            });
        }

        let invite_pepper = read_required(&get, "INVITE_PEPPER")?;
        if invite_pepper.len() < 32 {
            return Err(ResidentConfigError::Invalid {
                key: "INVITE_PEPPER",
                reason: "wajib minimal 32 karakter acak".to_owned(),
            });
        }
        if is_production
            && (invite_pepper.contains("change-me")
                || invite_pepper.contains("change-this")
                || invite_pepper.contains("dev-only"))
        {
            return Err(ResidentConfigError::Invalid {
                key: "INVITE_PEPPER",
                reason: "nilai placeholder tidak diizinkan di mode production".to_owned(),
            });
        }

        let jwks_refresh_cooldown_secs: u64 = read_parsed(&get, "JWKS_REFRESH_COOLDOWN_SECS", 60)?;
        if !(5..=3600).contains(&jwks_refresh_cooldown_secs) {
            return Err(ResidentConfigError::Invalid {
                key: "JWKS_REFRESH_COOLDOWN_SECS",
                reason: "harus antara 5 dan 3600 detik".to_owned(),
            });
        }
        let jwks_max_stale_secs: u64 = read_parsed(&get, "JWKS_MAX_STALE_SECS", 3600)?;
        if !(60..=86_400).contains(&jwks_max_stale_secs) {
            return Err(ResidentConfigError::Invalid {
                key: "JWKS_MAX_STALE_SECS",
                reason: "harus antara 60 dan 86400 detik".to_owned(),
            });
        }
        let http_timeout_secs: u64 = read_parsed(&get, "SUPABASE_HTTP_TIMEOUT_SECS", 5)?;
        if !(1..=30).contains(&http_timeout_secs) {
            return Err(ResidentConfigError::Invalid {
                key: "SUPABASE_HTTP_TIMEOUT_SECS",
                reason: "harus antara 1 dan 30 detik".to_owned(),
            });
        }

        Ok(Self {
            enabled: true,
            allow_self_signup,
            database_url,
            db_max_connections,
            db_min_connections,
            db_acquire_timeout_secs,
            db_statement_timeout_ms,
            db_statement_cache_capacity,
            db_run_migrations,
            supabase_url,
            supabase_publishable_key,
            supabase_secret_key,
            supabase_jwks_url,
            supabase_jwt_issuer,
            supabase_jwt_audience,
            invite_pepper,
            jwks_refresh_cooldown_secs,
            jwks_max_stale_secs,
            http_timeout_secs,
            require_https_in_prod: is_production,
        })
    }
}

fn read_opt<F>(get: &F, key: &'static str) -> Option<String>
where
    F: Fn(&str) -> Option<String>,
{
    get(key)
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty())
}

fn read_required<F>(get: &F, key: &'static str) -> Result<String, ResidentConfigError>
where
    F: Fn(&str) -> Option<String>,
{
    read_opt(get, key).ok_or(ResidentConfigError::Missing { key })
}

fn read_bool<F>(get: &F, key: &'static str, fallback: bool) -> Result<bool, ResidentConfigError>
where
    F: Fn(&str) -> Option<String>,
{
    let Some(raw) = read_opt(get, key) else {
        return Ok(fallback);
    };
    match raw.to_ascii_lowercase().as_str() {
        "1" | "true" | "yes" | "on" => Ok(true),
        "0" | "false" | "no" | "off" => Ok(false),
        other => Err(ResidentConfigError::Invalid {
            key,
            reason: format!("nilai boolean tidak dikenal '{other}'"),
        }),
    }
}

fn read_parsed<F, T>(get: &F, key: &'static str, fallback: T) -> Result<T, ResidentConfigError>
where
    F: Fn(&str) -> Option<String>,
    T: std::str::FromStr,
{
    let Some(raw) = read_opt(get, key) else {
        return Ok(fallback);
    };
    raw.parse::<T>().map_err(|_| ResidentConfigError::Invalid {
        key,
        reason: format!("gagal membaca angka dari '{raw}'"),
    })
}

fn has_strict_sslmode(url: &str) -> bool {
    let Some((_, query)) = url.split_once('?') else {
        return false;
    };
    let query_no_frag = query.split('#').next().unwrap_or(query);
    let mut found_strict = false;
    for pair in query_no_frag.split('&') {
        let Some((k, v)) = pair.split_once('=') else {
            continue;
        };
        if k.trim().eq_ignore_ascii_case("sslmode") {
            match v.trim().to_ascii_lowercase().as_str() {
                "require" | "verify-ca" | "verify-full" => found_strict = true,
                _ => return false,
            }
        }
    }
    found_strict
}

fn validate_url(
    key: &'static str,
    raw: &str,
    is_production: bool,
) -> Result<(), ResidentConfigError> {
    if is_production && !raw.starts_with("https://") {
        return Err(ResidentConfigError::Invalid {
            key,
            reason: "wajib memakai https:// di mode production".to_owned(),
        });
    }
    if !raw.starts_with("https://") && !raw.starts_with("http://") {
        return Err(ResidentConfigError::Invalid {
            key,
            reason: "wajib diawali https:// atau http://".to_owned(),
        });
    }
    if raw.contains(char::is_whitespace) || raw.as_bytes().contains(&0) {
        return Err(ResidentConfigError::Invalid {
            key,
            reason: "mengandung karakter ilegal".to_owned(),
        });
    }
    Ok(())
}
