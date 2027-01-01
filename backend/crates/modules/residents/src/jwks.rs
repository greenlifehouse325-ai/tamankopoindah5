//! Asymmetric JWKS verifier (`ES256` / `RS256` only) for Supabase Auth JWTs.
//! Protects against algorithm confusion (`none` / `HS256`), audience/role confusion (`anon` /
//! `service_role`), and `kid`-flooding DoS using a lock-free `ArcSwap` cache plus single-flight
//! refresh cooldown.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use arc_swap::ArcSwap;
use async_trait::async_trait;
use chrono::Utc;
use jsonwebtoken::jwk::{Jwk, JwkSet};
use jsonwebtoken::{decode, decode_header, Algorithm, DecodingKey, Validation};
use serde::Deserialize;
use tki_http_common::AppError;
use tokio::sync::Mutex;
use uuid::Uuid;

use crate::domain::{TokenVerifier, VerifiedIdentityClaims};

const MAX_JWKS_BODY_BYTES: usize = 128 * 1024;
const ALLOWED_LEEWAY_SECS: u64 = 30;
const MAX_FUTURE_IAT_SKEW_SECS: i64 = 60;

#[derive(Clone)]
struct CachedKey {
    alg: Algorithm,
    decoding_key: DecodingKey,
}

#[derive(Default)]
struct JwksSnapshot {
    keys: HashMap<String, CachedKey>,
    fetched_at: Option<Instant>,
}

#[derive(Debug, Deserialize)]
struct SupabaseClaims {
    sub: String,
    #[allow(dead_code)]
    iss: String,
    #[allow(dead_code)]
    aud: serde_json::Value,
    role: Option<String>,
    email: Option<String>,
    iat: i64,
    exp: i64,
    nbf: Option<i64>,
    aal: Option<String>,
    session_id: Option<String>,
}

pub struct JwksTokenVerifier {
    jwks_url: String,
    expected_issuer: String,
    expected_audience: String,
    refresh_cooldown: Duration,
    max_stale: Duration,
    client: reqwest::Client,
    cache: ArcSwap<JwksSnapshot>,
    refresh_guard: Mutex<Option<Instant>>,
}

impl JwksTokenVerifier {
    pub fn new(
        jwks_url: String,
        expected_issuer: String,
        expected_audience: String,
        refresh_cooldown_secs: u64,
        max_stale_secs: u64,
        http_timeout_secs: u64,
    ) -> Result<Self, String> {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(http_timeout_secs))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|e| format!("gagal membangun HTTP client JWKS: {e}"))?;

        Ok(Self {
            jwks_url,
            expected_issuer: expected_issuer.trim_end_matches('/').to_owned(),
            expected_audience,
            refresh_cooldown: Duration::from_secs(refresh_cooldown_secs),
            max_stale: Duration::from_secs(max_stale_secs),
            client,
            cache: ArcSwap::from_pointee(JwksSnapshot::default()),
            refresh_guard: Mutex::new(None),
        })
    }

    fn is_valid_kid(kid: &str) -> bool {
        !kid.is_empty()
            && kid.len() <= 128
            && kid
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    }

    fn parse_jwk_map(jwk_set: &JwkSet) -> HashMap<String, CachedKey> {
        let mut map = HashMap::new();
        for jwk in &jwk_set.keys {
            let Some(kid) = jwk.common.key_id.as_deref() else {
                continue;
            };
            if !Self::is_valid_kid(kid) {
                continue;
            }
            let Some(alg) = allowed_alg_for_jwk(jwk) else {
                continue;
            };
            if let Ok(decoding_key) = DecodingKey::from_jwk(jwk) {
                map.insert(kid.to_owned(), CachedKey { alg, decoding_key });
            }
        }
        map
    }

    async fn resolve_key(&self, kid: &str, expected_alg: Algorithm) -> Result<CachedKey, AppError> {
        let snap = self.cache.load();
        if let Some(entry) = snap.keys.get(kid) {
            if entry.alg == expected_alg {
                return Ok(entry.clone());
            }
        }

        // Single-flight refresh guarded by cooldown to defeat random-`kid` DoS floods.
        let mut last_attempt = self.refresh_guard.lock().await;
        let fresh_snap = self.cache.load();
        if let Some(entry) = fresh_snap.keys.get(kid) {
            if entry.alg == expected_alg {
                return Ok(entry.clone());
            }
        }
        if let Some(prev) = *last_attempt {
            if prev.elapsed() < self.refresh_cooldown {
                let cache_usable = !fresh_snap.keys.is_empty()
                    && fresh_snap
                        .fetched_at
                        .is_some_and(|ts| ts.elapsed() <= self.max_stale);
                if cache_usable {
                    return Err(AppError::Unauthorized("Token tidak valid.".to_owned()));
                }
                return Err(AppError::ServiceUnavailable(
                    "Layanan verifikasi sesi sedang sibuk. Silakan coba lagi.".to_owned(),
                ));
            }
        }
        *last_attempt = Some(Instant::now());

        let fetch_res = self.fetch_remote_jwks().await;
        match fetch_res {
            Ok(keys) => {
                let next = JwksSnapshot {
                    keys,
                    fetched_at: Some(Instant::now()),
                };
                let found = next
                    .keys
                    .get(kid)
                    .filter(|entry| entry.alg == expected_alg)
                    .cloned();
                self.cache.store(Arc::new(next));
                found.ok_or_else(|| AppError::Unauthorized("Token tidak valid.".to_owned()))
            }
            Err(err) => {
                tracing::warn!(error = %err, "gagal menyegarkan JWKS Supabase");
                let stale_ok = fresh_snap
                    .fetched_at
                    .is_some_and(|ts| ts.elapsed() <= self.max_stale);
                if stale_ok {
                    if let Some(entry) = fresh_snap.keys.get(kid) {
                        if entry.alg == expected_alg {
                            return Ok(entry.clone());
                        }
                    }
                    return Err(AppError::Unauthorized("Token tidak valid.".to_owned()));
                }
                Err(AppError::ServiceUnavailable(
                    "Layanan verifikasi sesi sedang sibuk. Silakan coba lagi.".to_owned(),
                ))
            }
        }
    }

    async fn fetch_remote_jwks(&self) -> Result<HashMap<String, CachedKey>, String> {
        let mut resp = self
            .client
            .get(&self.jwks_url)
            .header(http::header::ACCEPT, "application/json")
            .send()
            .await
            .map_err(|e| format!("permintaan JWKS gagal: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("status JWKS tidak sukses: {}", resp.status()));
        }
        if resp
            .content_length()
            .is_some_and(|len| len as usize > MAX_JWKS_BODY_BYTES)
        {
            return Err("respons JWKS melebihi batas ukuran".to_owned());
        }
        let mut body = Vec::new();
        while let Some(chunk) = resp
            .chunk()
            .await
            .map_err(|e| format!("gagal membaca body JWKS: {e}"))?
        {
            if body.len().saturating_add(chunk.len()) > MAX_JWKS_BODY_BYTES {
                return Err("respons JWKS melebihi batas ukuran".to_owned());
            }
            body.extend_from_slice(&chunk);
        }
        let jwk_set: JwkSet =
            serde_json::from_slice(&body).map_err(|e| format!("JSON JWKS tidak valid: {e}"))?;
        let parsed = Self::parse_jwk_map(&jwk_set);
        if parsed.is_empty() {
            return Err("JWKS tidak memuat kunci asimetris ES256/RS256".to_owned());
        }
        Ok(parsed)
    }
}

fn allowed_alg_for_jwk(jwk: &Jwk) -> Option<Algorithm> {
    match jwk.common.key_algorithm {
        Some(jsonwebtoken::jwk::KeyAlgorithm::ES256) => Some(Algorithm::ES256),
        Some(jsonwebtoken::jwk::KeyAlgorithm::RS256) => Some(Algorithm::RS256),
        _ => match &jwk.algorithm {
            jsonwebtoken::jwk::AlgorithmParameters::EllipticCurve(ec)
                if matches!(ec.curve, jsonwebtoken::jwk::EllipticCurve::P256) =>
            {
                Some(Algorithm::ES256)
            }
            jsonwebtoken::jwk::AlgorithmParameters::RSA(_) => Some(Algorithm::RS256),
            _ => None,
        },
    }
}

#[async_trait]
impl TokenVerifier for JwksTokenVerifier {
    async fn verify_access_token(&self, token: &str) -> Result<VerifiedIdentityClaims, AppError> {
        let trimmed = token.trim();
        if trimmed.is_empty() || trimmed.len() > 8192 {
            return Err(AppError::Unauthorized("Token tidak valid.".to_owned()));
        }

        let header = decode_header(trimmed)
            .map_err(|_| AppError::Unauthorized("Token tidak valid.".to_owned()))?;

        // Strictly reject `none`, `HS256`, and all unexpected algorithms.
        if !matches!(header.alg, Algorithm::ES256 | Algorithm::RS256) {
            return Err(AppError::Unauthorized("Token tidak valid.".to_owned()));
        }
        let Some(kid) = header.kid.as_deref() else {
            return Err(AppError::Unauthorized("Token tidak valid.".to_owned()));
        };
        if !Self::is_valid_kid(kid) {
            return Err(AppError::Unauthorized("Token tidak valid.".to_owned()));
        }

        let cached_key = self.resolve_key(kid, header.alg).await?;
        let mut validation = Validation::new(cached_key.alg);
        validation.set_issuer(&[&self.expected_issuer]);
        validation.set_audience(&[&self.expected_audience]);
        validation.validate_exp = true;
        validation.validate_nbf = true;
        validation.leeway = ALLOWED_LEEWAY_SECS;
        validation.set_required_spec_claims(&["exp", "iss", "aud", "sub"]);

        let token_data = decode::<SupabaseClaims>(trimmed, &cached_key.decoding_key, &validation)
            .map_err(|_| {
            AppError::Unauthorized("Token tidak valid atau sudah kedaluwarsa.".to_owned())
        })?;

        let claims = token_data.claims;
        let now = Utc::now().timestamp();
        if claims.iat > now + MAX_FUTURE_IAT_SKEW_SECS {
            return Err(AppError::Unauthorized("Token tidak valid.".to_owned()));
        }
        if let Some(nbf) = claims.nbf {
            if nbf > now + i64::try_from(ALLOWED_LEEWAY_SECS).unwrap_or(30) {
                return Err(AppError::Unauthorized("Token belum berlaku.".to_owned()));
            }
        }
        // Only accept authenticated user tokens; reject `anon` and `service_role`.
        if claims.role.as_deref() != Some("authenticated") {
            return Err(AppError::Unauthorized("Token tidak valid.".to_owned()));
        }
        let user_id = Uuid::parse_str(&claims.sub)
            .map_err(|_| AppError::Unauthorized("Token tidak valid.".to_owned()))?;

        Ok(VerifiedIdentityClaims {
            user_id,
            email: claims.email,
            issued_at: claims.iat,
            expires_at: claims.exp,
            aal: claims.aal,
            session_id: claims.session_id,
        })
    }
}
