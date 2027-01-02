//! Hardened security & contract test suite for `tki-residents`:
//! - Real ES256 JWKS verification, algorithm confusion, claims, kid-flood cooldown, key rotation
//! - Cold-start JWKS failure returns 503 (never mass 401 force-logout)
//! - Real HTTP mock GoTrue server verifying `POST /auth/v1/logout?scope=global` + `sb_secret_*` headers
//! - Config guards (`sslmode` override bypass, swapped `sb_publishable_`/`sb_secret_` keys)
//! - Mandatory `X-Device-Id` + `session_id` mismatch rejection (closes revocation bypass)
//! - `activate` validation before attempt burn, compensating rollback, BOLA, M-17, UU PDP
//! - `proof_storage_key` traversal block, `Retry-After` on 429, `deny_unknown_fields`, `no-store`

use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use async_trait::async_trait;
use axum::body::Body;
use axum::extract::State;
use axum::http::{header, Request, StatusCode};
use axum::routing::{get, post};
use axum::{Json, Router};
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use chrono::{DateTime, NaiveDate, Utc};
use jsonwebtoken::{encode, Algorithm, EncodingKey, Header};
use p256::ecdsa::SigningKey;
use p256::pkcs8::EncodePrivateKey;
use rand::rngs::OsRng;
use serde_json::{json, Value};
use tki_http_common::AppError;
use tki_residents::{
    ActivateAccountRequest, AdminCreateInvitationRequest, AdminCreateOccupancyRequest,
    AdminOccupancyView, AdminUpdateOccupancyRequest, AuthSessionTokens, ConsentEvidence,
    CreateDeletionRequest, CreateIdentityChangeRequest, CreateUnitClaimRequest,
    DeletionRequestRecord, DeviceInput, DevicePlatform, DeviceSessionStatus, DeviceSessionView,
    ForgotPasswordRequest, IdentityChangeRecord, IdentityField, IdentityProvider, InvitationRecord,
    InvitationSummary, JwksTokenVerifier, NewResidentAuditEvent, RegisterRequest,
    ResidentAuditEntry, ResidentConfig, ResidentPreferences, ResidentProfileRecord, ResidentTier,
    ResidentUnitView, ResidentsRepository, ResidentsService, ResidentsState, SupabaseAuthClient,
    TokenVerifier, UnitClaimRecord, UnitRelation, UpdateDeviceTokenRequest,
    UpdatePreferencesRequest, VerifiedIdentityClaims,
};
use tokio::net::TcpListener;
use tokio::sync::Mutex;
use tower::ServiceExt;
use uuid::Uuid;

struct Es256KeyPair {
    kid: String,
    encoding_key: EncodingKey,
    jwk: Value,
}

impl Es256KeyPair {
    fn generate(kid: &str) -> Result<Self, String> {
        let sk = SigningKey::random(&mut OsRng);
        let pk = sk.verifying_key();
        let point = pk.to_encoded_point(false);
        let x = point.x().ok_or_else(|| "missing x".to_owned())?;
        let y = point.y().ok_or_else(|| "missing y".to_owned())?;
        let der = sk.to_pkcs8_der().map_err(|e| e.to_string())?;
        let encoding_key = EncodingKey::from_ec_der(der.as_bytes());
        let jwk = json!({
            "kty": "EC",
            "crv": "P-256",
            "use": "sig",
            "alg": "ES256",
            "kid": kid,
            "x": URL_SAFE_NO_PAD.encode(x),
            "y": URL_SAFE_NO_PAD.encode(y),
        });
        Ok(Self {
            kid: kid.to_owned(),
            encoding_key,
            jwk,
        })
    }

    fn sign(&self, claims: &Value) -> Result<String, String> {
        let mut header = Header::new(Algorithm::ES256);
        header.kid = Some(self.kid.clone());
        encode(&header, claims, &self.encoding_key).map_err(|e| e.to_string())
    }
}

#[derive(Clone)]
struct MockJwksState {
    keys: Arc<Mutex<Vec<Value>>>,
    fetches: Arc<AtomicUsize>,
    fail_status: Arc<Mutex<Option<StatusCode>>>,
}

async fn jwks_handler(State(state): State<MockJwksState>) -> (StatusCode, Json<Value>) {
    state.fetches.fetch_add(1, Ordering::SeqCst);
    if let Some(st) = *state.fail_status.lock().await {
        return (st, Json(json!({ "error": "down" })));
    }
    let keys = state.keys.lock().await.clone();
    (StatusCode::OK, Json(json!({ "keys": keys })))
}

async fn start_mock_jwks(
    initial_keys: Vec<Value>,
) -> Result<(String, MockJwksState), Box<dyn std::error::Error>> {
    let state = MockJwksState {
        keys: Arc::new(Mutex::new(initial_keys)),
        fetches: Arc::new(AtomicUsize::new(0)),
        fail_status: Arc::new(Mutex::new(None)),
    };
    let app = Router::new()
        .route("/.well-known/jwks.json", get(jwks_handler))
        .with_state(state.clone());
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let addr = listener.local_addr()?;
    tokio::spawn(async move {
        drop(axum::serve(listener, app).await);
    });
    Ok((format!("http://{addr}/.well-known/jwks.json"), state))
}

#[test]
fn resident_config_enforces_production_guards_and_key_prefixes() {
    let mut env = HashMap::new();
    env.insert("RESIDENT_ENABLED", "true");
    env.insert(
        "RESIDENT_DATABASE_URL",
        "postgresql://tki_resident_app:pw@db.example:6543/postgres",
    );
    env.insert("SUPABASE_URL", "https://demo.supabase.co");
    env.insert(
        "SUPABASE_PUBLISHABLE_KEY",
        "sb_publishable_12345678901234567890",
    );
    env.insert(
        "SUPABASE_SECRET_KEY",
        "sb_secret_abcdefghijklmnopqrstuvwxyz",
    );
    env.insert("INVITE_PEPPER", "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6");

    assert!(ResidentConfig::parse_with(true, |k| env.get(k).map(|s| (*s).to_owned())).is_err());

    // Reject duplicate sslmode override (`require` followed by `disable`).
    env.insert(
        "RESIDENT_DATABASE_URL",
        "postgresql://tki_resident_app:pw@db.example:6543/postgres?sslmode=require&sslmode=disable",
    );
    assert!(ResidentConfig::parse_with(true, |k| env.get(k).map(|s| (*s).to_owned())).is_err());

    env.insert(
        "RESIDENT_DATABASE_URL",
        "postgresql://tki_resident_app:pw@db.example:6543/postgres?sslmode=require",
    );
    assert!(ResidentConfig::parse_with(true, |k| env.get(k).map(|s| (*s).to_owned())).is_ok());

    // Reject swapped sb_publishable_ and sb_secret_ keys.
    env.insert(
        "SUPABASE_PUBLISHABLE_KEY",
        "sb_secret_abcdefghijklmnopqrstuvwxyz",
    );
    env.insert("SUPABASE_SECRET_KEY", "sb_publishable_12345678901234567890");
    assert!(ResidentConfig::parse_with(true, |k| env.get(k).map(|s| (*s).to_owned())).is_err());
    env.insert(
        "SUPABASE_PUBLISHABLE_KEY",
        "sb_publishable_12345678901234567890",
    );
    env.insert(
        "SUPABASE_SECRET_KEY",
        "sb_secret_abcdefghijklmnopqrstuvwxyz",
    );

    env.insert("SUPABASE_URL", "http://demo.supabase.co");
    assert!(ResidentConfig::parse_with(true, |k| env.get(k).map(|s| (*s).to_owned())).is_err());
    env.insert("SUPABASE_URL", "https://demo.supabase.co");

    env.insert("SUPABASE_JWT_AUDIENCE", "anon");
    assert!(ResidentConfig::parse_with(true, |k| env.get(k).map(|s| (*s).to_owned())).is_err());
}

#[tokio::test]
async fn jwks_cold_start_failure_returns_503_not_401() -> Result<(), Box<dyn std::error::Error>> {
    let kp = Es256KeyPair::generate("kid-cold")?;
    let (jwks_url, state) = start_mock_jwks(vec![kp.jwk.clone()]).await?;
    *state.fail_status.lock().await = Some(StatusCode::INTERNAL_SERVER_ERROR);

    let issuer = "https://mytki-test.supabase.co/auth/v1".to_owned();
    let verifier = JwksTokenVerifier::new(
        jwks_url,
        issuer.clone(),
        "authenticated".to_owned(),
        60,
        3600,
        5,
    )?;
    let now = Utc::now().timestamp();
    let tok = kp.sign(&json!({
        "sub": Uuid::new_v4().to_string(),
        "iss": issuer,
        "aud": "authenticated",
        "role": "authenticated",
        "iat": now,
        "exp": now + 300,
    }))?;

    // First failed fetch returns 503.
    assert!(matches!(
        verifier.verify_access_token(&tok).await,
        Err(AppError::ServiceUnavailable(_))
    ));
    // Second call during 60s cooldown with EMPTY cache must ALSO return 503 (never mass 401!).
    assert!(matches!(
        verifier.verify_access_token(&tok).await,
        Err(AppError::ServiceUnavailable(_))
    ));
    assert_eq!(state.fetches.load(Ordering::SeqCst), 1);
    Ok(())
}

#[tokio::test]
async fn jwks_verifier_enforces_es256_claims_cooldown_and_rotation(
) -> Result<(), Box<dyn std::error::Error>> {
    let kp1 = Es256KeyPair::generate("kid-1")?;
    let kp2 = Es256KeyPair::generate("kid-2")?;
    let (jwks_url, state) = start_mock_jwks(vec![kp1.jwk.clone()]).await?;
    let issuer = "https://mytki-test.supabase.co/auth/v1".to_owned();
    let verifier = JwksTokenVerifier::new(
        jwks_url,
        issuer.clone(),
        "authenticated".to_owned(),
        5,
        3600,
        5,
    )?;

    let now = Utc::now().timestamp();
    let uid = Uuid::new_v4();
    let valid_claims = json!({
        "sub": uid.to_string(),
        "iss": issuer,
        "aud": "authenticated",
        "role": "authenticated",
        "session_id": "sess-123",
        "iat": now - 5,
        "exp": now + 300,
    });
    let valid_tok = kp1.sign(&valid_claims)?;
    let verified = verifier.verify_access_token(&valid_tok).await?;
    assert_eq!(verified.user_id, uid);
    assert_eq!(verified.session_id.as_deref(), Some("sess-123"));

    // Reject HS256 & none confusion.
    let hs_tok = encode(
        &Header::new(Algorithm::HS256),
        &valid_claims,
        &EncodingKey::from_secret(b"super-secret-symmetric-key-123456"),
    )?;
    assert!(verifier.verify_access_token(&hs_tok).await.is_err());

    let none_tok = format!(
        "{}.{}.",
        URL_SAFE_NO_PAD.encode(r#"{"alg":"none","typ":"JWT","kid":"kid-1"}"#),
        URL_SAFE_NO_PAD.encode(valid_claims.to_string())
    );
    assert!(verifier.verify_access_token(&none_tok).await.is_err());

    for bad in [
        json!({ "sub": uid, "iss": issuer, "aud": "anon", "role": "authenticated", "iat": now, "exp": now + 300 }),
        json!({ "sub": uid, "iss": issuer, "aud": "authenticated", "role": "service_role", "iat": now, "exp": now + 300 }),
        json!({ "sub": uid, "iss": "https://evil.example/auth/v1", "aud": "authenticated", "role": "authenticated", "iat": now, "exp": now + 300 }),
        json!({ "sub": uid, "iss": issuer, "aud": "authenticated", "role": "authenticated", "iat": now - 600, "exp": now - 60 }),
        json!({ "sub": uid, "iss": issuer, "aud": "authenticated", "role": "authenticated", "iat": now + 300, "exp": now + 600 }),
    ] {
        assert!(verifier
            .verify_access_token(&kp1.sign(&bad)?)
            .await
            .is_err());
    }

    for i in 0..15 {
        let mut hdr = Header::new(Algorithm::ES256);
        hdr.kid = Some(format!("random-kid-{i}"));
        if let Ok(tok) = encode(&hdr, &valid_claims, &kp2.encoding_key) {
            assert!(verifier.verify_access_token(&tok).await.is_err());
        }
    }
    assert_eq!(state.fetches.load(Ordering::SeqCst), 1);

    state.keys.lock().await.push(kp2.jwk.clone());
    tokio::time::sleep(std::time::Duration::from_millis(5100)).await;
    assert!(verifier
        .verify_access_token(&kp2.sign(&valid_claims)?)
        .await
        .is_ok());
    assert_eq!(state.fetches.load(Ordering::SeqCst), 2);
    Ok(())
}

#[tokio::test]
async fn supabase_auth_client_uses_real_logout_global_and_modern_apikey_headers(
) -> Result<(), Box<dyn std::error::Error>> {
    #[derive(Clone)]
    struct SeenReq {
        method: String,
        uri: String,
        apikey: Option<String>,
        auth: Option<String>,
    }

    #[derive(Clone, Default)]
    struct Capture(Arc<Mutex<Vec<SeenReq>>>);

    async fn logout_mock(State(cap): State<Capture>, req: Request<Body>) -> StatusCode {
        let uri = req.uri().to_string();
        let apikey = req
            .headers()
            .get("apikey")
            .and_then(|v| v.to_str().ok())
            .map(str::to_owned);
        let auth = req
            .headers()
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .map(str::to_owned);
        cap.0.lock().await.push(SeenReq {
            method: req.method().to_string(),
            uri,
            apikey,
            auth,
        });
        StatusCode::NO_CONTENT
    }

    let cap = Capture::default();
    let app = Router::new()
        .route("/auth/v1/logout", post(logout_mock))
        .with_state(cap.clone());
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let addr = listener.local_addr()?;
    tokio::spawn(async move {
        drop(axum::serve(listener, app).await);
    });

    let client = SupabaseAuthClient::new(
        format!("http://{addr}"),
        "sb_publishable_test_key_123456".to_owned(),
        "sb_secret_test_key_1234567890".to_owned(),
        5,
    )?;
    client.sign_out_global("user-es256-jwt-token").await?;

    let seen = cap.0.lock().await.clone();
    assert_eq!(seen.len(), 1);
    assert_eq!(seen[0].method, "POST");
    assert_eq!(seen[0].uri, "/auth/v1/logout?scope=global");
    assert_eq!(
        seen[0].apikey.as_deref(),
        Some("sb_publishable_test_key_123456")
    );
    assert_eq!(seen[0].auth.as_deref(), Some("Bearer user-es256-jwt-token"));
    Ok(())
}

#[derive(Default)]
struct MockStore {
    profiles: HashMap<Uuid, ResidentProfileRecord>,
    invitations: HashMap<Uuid, InvitationRecord>,
    units: HashMap<(Uuid, Uuid), ResidentUnitView>,
    devices: HashMap<(Uuid, Uuid), (bool, Option<String>)>, // (revoked, session_id)
    clusters: Vec<String>,
    identity_requests: Vec<IdentityChangeRecord>,
    deletion_requests: Vec<DeletionRequestRecord>,
    fail_activation_tx: bool,
}

#[derive(Clone, Default)]
struct MockRepo {
    store: Arc<Mutex<MockStore>>,
}

#[async_trait]
impl ResidentsRepository for MockRepo {
    async fn list_accounts(
        &self,
        _: &str,
        _: i64,
        _: i64,
    ) -> Result<Vec<tki_residents::domain::AccountReview>, String> {
        Ok(vec![])
    }
    async fn review_account(
        &self,
        id: Uuid,
        _: Uuid,
        next: &str,
        _: Option<&str>,
    ) -> Result<bool, String> {
        let mut store = self.store.lock().await;
        let Some(profile) = store.profiles.get_mut(&id) else {
            return Ok(false);
        };
        if profile.status != "pending" {
            return Ok(false);
        }
        profile.status = next.to_owned();
        Ok(true)
    }
    async fn get_profile(&self, profile_id: Uuid) -> Result<Option<ResidentProfileRecord>, String> {
        Ok(self.store.lock().await.profiles.get(&profile_id).cloned())
    }
    async fn get_profile_by_email(
        &self,
        email: &str,
    ) -> Result<Option<ResidentProfileRecord>, String> {
        Ok(self
            .store
            .lock()
            .await
            .profiles
            .values()
            .find(|p| p.email.eq_ignore_ascii_case(email))
            .cloned())
    }
    async fn list_active_units(
        &self,
        profile_id: Uuid,
        today: NaiveDate,
    ) -> Result<Vec<ResidentUnitView>, String> {
        Ok(self
            .store
            .lock()
            .await
            .units
            .iter()
            .filter(|((pid, _), u)| {
                *pid == profile_id
                    && u.status == "active"
                    && u.valid_from <= today
                    && u.valid_to.is_none_or(|vt| vt >= today)
            })
            .map(|(_, u)| u.clone())
            .collect())
    }
    async fn get_active_unit(
        &self,
        profile_id: Uuid,
        unit_id: Uuid,
        today: NaiveDate,
    ) -> Result<Option<ResidentUnitView>, String> {
        Ok(self
            .store
            .lock()
            .await
            .units
            .get(&(profile_id, unit_id))
            .filter(|u| {
                u.status == "active"
                    && u.valid_from <= today
                    && u.valid_to.is_none_or(|vt| vt >= today)
            })
            .cloned())
    }
    async fn cluster_exists(&self, slug: &str) -> Result<bool, String> {
        Ok(self.store.lock().await.clusters.iter().any(|c| c == slug))
    }
    async fn unit_has_active_owner(&self, unit_id: Uuid, today: NaiveDate) -> Result<bool, String> {
        Ok(self.store.lock().await.units.iter().any(|((_, uid), u)| {
            *uid == unit_id
                && u.relation == "owner"
                && u.status == "active"
                && u.valid_from <= today
                && u.valid_to.is_none_or(|vt| vt >= today)
        }))
    }
    async fn upsert_device(
        &self,
        profile_id: Uuid,
        input: &DeviceInput,
        _ip: &str,
        session_id: Option<&str>,
    ) -> Result<(), String> {
        self.store.lock().await.devices.insert(
            (profile_id, input.device_id),
            (false, session_id.map(str::to_owned)),
        );
        Ok(())
    }
    async fn check_device_session(
        &self,
        profile_id: Uuid,
        device_id: Uuid,
        jwt_session_id: Option<&str>,
    ) -> Result<DeviceSessionStatus, String> {
        let s = self.store.lock().await;
        let Some((revoked, stored)) = s.devices.get(&(profile_id, device_id)) else {
            return Ok(DeviceSessionStatus::Missing);
        };
        if *revoked {
            return Ok(DeviceSessionStatus::Revoked);
        }
        if let (Some(st), Some(pr)) = (stored.as_deref(), jwt_session_id) {
            if st != pr {
                return Ok(DeviceSessionStatus::SessionMismatch);
            }
        }
        Ok(DeviceSessionStatus::Active)
    }
    async fn list_active_devices(&self, _p: Uuid) -> Result<Vec<DeviceSessionView>, String> {
        Ok(vec![])
    }
    async fn revoke_device(&self, profile_id: Uuid, device_id: Uuid) -> Result<bool, String> {
        let mut s = self.store.lock().await;
        if let Some(entry) = s.devices.get_mut(&(profile_id, device_id)) {
            entry.0 = true;
            entry.1 = None;
            return Ok(true);
        }
        Ok(false)
    }
    async fn revoke_all_devices_and_bump(
        &self,
        profile_id: Uuid,
        new_status: Option<&str>,
    ) -> Result<(), String> {
        let mut s = self.store.lock().await;
        for ((pid, _), entry) in &mut s.devices {
            if *pid == profile_id {
                entry.0 = true;
                entry.1 = None;
            }
        }
        if let Some(p) = s.profiles.get_mut(&profile_id) {
            p.token_revoked_before = Some(Utc::now());
            if let Some(st) = new_status {
                p.status = st.to_owned();
            }
        }
        Ok(())
    }
    async fn update_device_token(
        &self,
        _p: Uuid,
        _r: &UpdateDeviceTokenRequest,
    ) -> Result<bool, String> {
        Ok(true)
    }
    async fn push_tokens(
        &self,
        _id: Uuid,
        _device: Option<Uuid>,
        _category: &str,
    ) -> Result<Vec<String>, String> {
        Ok(Vec::new())
    }
    async fn remove_push_token(&self, _id: Uuid, _token: &str) -> Result<(), String> {
        Ok(())
    }
    async fn get_preferences(&self, _p: Uuid) -> Result<ResidentPreferences, String> {
        Ok(ResidentPreferences {
            billing_alerts: true,
            cluster_announcements: true,
            estate_updates: false,
            theme_mode: "system".to_owned(),
            updated_at: Utc::now(),
        })
    }
    async fn upsert_preferences(
        &self,
        _p: Uuid,
        r: &UpdatePreferencesRequest,
    ) -> Result<ResidentPreferences, String> {
        Ok(ResidentPreferences {
            billing_alerts: r.billing_alerts,
            cluster_announcements: r.cluster_announcements,
            estate_updates: r.estate_updates,
            theme_mode: r.theme_mode.as_str().to_owned(),
            updated_at: Utc::now(),
        })
    }
    async fn list_consents(&self, _p: Uuid) -> Result<Vec<ConsentEvidence>, String> {
        Ok(vec![])
    }
    async fn insert_consent(&self, _p: Uuid, _t: &str, _v: &str, _ip: &str) -> Result<(), String> {
        Ok(())
    }
    async fn create_unit_claim(
        &self,
        profile_id: Uuid,
        r: &CreateUnitClaimRequest,
    ) -> Result<UnitClaimRecord, String> {
        Ok(UnitClaimRecord {
            id: Uuid::new_v4(),
            profile_id,
            cluster_slug: r.cluster_slug.clone(),
            block: r.block.clone(),
            house_number: r.house_number.clone(),
            relation: r.relation.as_str().to_owned(),
            contact_phone_e164: r.contact_phone_e164.clone(),
            note: r.note.clone(),
            proof_storage_key: r.proof_storage_key.clone(),
            status: "pending".to_owned(),
            reviewed_by: None,
            reviewed_at: None,
            review_note: None,
            created_at: Utc::now(),
            updated_at: Utc::now(),
        })
    }
    async fn list_my_unit_claims(&self, _p: Uuid) -> Result<Vec<UnitClaimRecord>, String> {
        Ok(vec![])
    }
    async fn list_all_unit_claims(
        &self,
        _s: Option<&str>,
        _l: i64,
    ) -> Result<Vec<UnitClaimRecord>, String> {
        Ok(vec![])
    }
    async fn review_unit_claim(
        &self,
        _c: Uuid,
        _r: Uuid,
        _s: &str,
        _u: Option<Uuid>,
        _vf: Option<NaiveDate>,
        _vt: Option<NaiveDate>,
        _n: Option<&str>,
    ) -> Result<UnitClaimRecord, String> {
        Err("unused".to_owned())
    }
    async fn create_identity_request(
        &self,
        profile_id: Uuid,
        field: &str,
        old_masked: Option<&str>,
        requested: &str,
        reason: Option<&str>,
    ) -> Result<IdentityChangeRecord, String> {
        let rec = IdentityChangeRecord {
            id: Uuid::new_v4(),
            profile_id,
            field_name: field.to_owned(),
            old_value_masked: old_masked.map(str::to_owned),
            requested_value: requested.to_owned(),
            reason: reason.map(str::to_owned),
            status: "pending".to_owned(),
            reviewed_by: None,
            reviewed_at: None,
            review_note: None,
            created_at: Utc::now(),
            updated_at: Utc::now(),
        };
        self.store.lock().await.identity_requests.push(rec.clone());
        Ok(rec)
    }
    async fn list_my_identity_requests(
        &self,
        profile_id: Uuid,
    ) -> Result<Vec<IdentityChangeRecord>, String> {
        Ok(self
            .store
            .lock()
            .await
            .identity_requests
            .iter()
            .filter(|r| r.profile_id == profile_id)
            .cloned()
            .collect())
    }
    async fn list_all_identity_requests(
        &self,
        status: Option<&str>,
        _l: i64,
    ) -> Result<Vec<IdentityChangeRecord>, String> {
        Ok(self
            .store
            .lock()
            .await
            .identity_requests
            .iter()
            .filter(|r| status.is_none_or(|st| r.status == st))
            .cloned()
            .collect())
    }
    async fn review_identity_request(
        &self,
        _id: Uuid,
        _r: Uuid,
        _s: &str,
        _n: Option<&str>,
    ) -> Result<IdentityChangeRecord, String> {
        Err("unused".to_owned())
    }
    async fn apply_profile_identity_change(
        &self,
        _p: Uuid,
        _f: &str,
        _v: &str,
    ) -> Result<(), String> {
        Ok(())
    }
    async fn create_deletion_request(
        &self,
        profile_id: Uuid,
        reason: Option<&str>,
    ) -> Result<DeletionRequestRecord, String> {
        let rec = DeletionRequestRecord {
            id: Uuid::new_v4(),
            profile_id,
            reason: reason.map(str::to_owned),
            status: "pending".to_owned(),
            requested_at: Utc::now(),
            processed_at: None,
        };
        self.store.lock().await.deletion_requests.push(rec.clone());
        Ok(rec)
    }
    async fn find_pending_invitations(
        &self,
        email: &str,
        unit_id: Option<Uuid>,
    ) -> Result<Vec<InvitationRecord>, String> {
        Ok(self
            .store
            .lock()
            .await
            .invitations
            .values()
            .filter(|i| {
                i.email.eq_ignore_ascii_case(email)
                    && unit_id.is_none_or(|u| i.unit_id == u)
                    && i.accepted_at.is_none()
                    && i.revoked_at.is_none()
            })
            .cloned()
            .collect())
    }
    async fn increment_invitation_attempts(&self, invitation_id: Uuid) -> Result<i32, String> {
        let mut s = self.store.lock().await;
        if let Some(inv) = s.invitations.get_mut(&invitation_id) {
            if inv.attempts >= inv.max_attempts {
                return Ok(i32::MAX);
            }
            inv.attempts += 1;
            return Ok(inv.attempts);
        }
        Ok(i32::MAX)
    }
    async fn complete_activation_tx(
        &self,
        invitation: &InvitationRecord,
        profile_id: Uuid,
        email: &str,
        full_name: &str,
        phone_e164: Option<&str>,
        device: &DeviceInput,
        _ip: &str,
        _pv: &str,
        _tv: &str,
    ) -> Result<(), String> {
        let mut s = self.store.lock().await;
        if s.fail_activation_tx {
            return Err("simulated db failure".to_owned());
        }
        if let Some(inv) = s.invitations.get_mut(&invitation.id) {
            inv.accepted_at = Some(Utc::now());
        }
        s.profiles.insert(
            profile_id,
            ResidentProfileRecord {
                id: profile_id,
                official_resident_code: None,
                full_name: full_name.to_owned(),
                email: email.to_owned(),
                phone_e164: phone_e164.map(str::to_owned),
                email_verified_at: Some(Utc::now()),
                status: "active".to_owned(),
                tier: "unit_verified".to_owned(),
                token_revoked_before: None,
                deleted_at: None,
                created_at: Utc::now(),
                updated_at: Utc::now(),
            },
        );
        s.units.insert(
            (profile_id, invitation.unit_id),
            ResidentUnitView {
                occupancy_id: Uuid::new_v4(),
                unit_id: invitation.unit_id,
                official_unit_code: "GV-A01".to_owned(),
                cluster_slug: "gardenville".to_owned(),
                cluster_name: "Gardenville".to_owned(),
                block: "A".to_owned(),
                house_number: "01".to_owned(),
                unit_label: "Blok A No. 01".to_owned(),
                relation: invitation.relation.clone(),
                valid_from: invitation.valid_from,
                valid_to: invitation.valid_to,
                status: "active".to_owned(),
            },
        );
        s.devices
            .insert((profile_id, device.device_id), (false, None));
        Ok(())
    }
    async fn ensure_profile_for_verified_user(
        &self,
        _u: Uuid,
        _e: &str,
        _n: &str,
        _p: Option<&str>,
    ) -> Result<ResidentProfileRecord, String> {
        Err("unused".to_owned())
    }
    async fn admin_create_invitation(
        &self,
        id: Uuid,
        admin_id: Uuid,
        email: &str,
        full_name: &str,
        phone_e164: Option<&str>,
        unit_id: Uuid,
        relation: &str,
        valid_from: NaiveDate,
        valid_to: Option<NaiveDate>,
        code_hash: &str,
        expires_at: DateTime<Utc>,
    ) -> Result<InvitationSummary, String> {
        let mut s = self.store.lock().await;
        s.invitations.insert(
            id,
            InvitationRecord {
                id,
                email: email.to_owned(),
                full_name: full_name.to_owned(),
                phone_e164: phone_e164.map(str::to_owned),
                unit_id,
                relation: relation.to_owned(),
                valid_from,
                valid_to,
                code_hash: code_hash.to_owned(),
                attempts: 0,
                max_attempts: 5,
                expires_at,
                accepted_at: None,
                revoked_at: None,
            },
        );
        Ok(InvitationSummary {
            id,
            email: email.to_owned(),
            full_name: full_name.to_owned(),
            unit_id,
            relation: relation.to_owned(),
            valid_from,
            valid_to,
            attempts: 0,
            max_attempts: 5,
            expires_at,
            accepted_at: None,
            revoked_at: None,
            created_by: admin_id,
            created_at: Utc::now(),
        })
    }
    async fn admin_list_invitations(&self, _l: i64) -> Result<Vec<InvitationSummary>, String> {
        Ok(vec![])
    }
    async fn admin_revoke_invitation(&self, _id: Uuid) -> Result<bool, String> {
        Ok(true)
    }
    async fn admin_list_occupancies(
        &self,
        _p: Option<Uuid>,
        _l: i64,
    ) -> Result<Vec<AdminOccupancyView>, String> {
        Ok(vec![])
    }
    async fn admin_create_occupancy(
        &self,
        _a: Uuid,
        _r: &AdminCreateOccupancyRequest,
    ) -> Result<Uuid, String> {
        Ok(Uuid::new_v4())
    }
    async fn admin_update_occupancy(
        &self,
        _a: Uuid,
        _o: Uuid,
        _r: &AdminUpdateOccupancyRequest,
    ) -> Result<Option<Uuid>, String> {
        Ok(None)
    }
    async fn admin_refresh_tier(&self, _p: Uuid, _t: NaiveDate) -> Result<ResidentTier, String> {
        Ok(ResidentTier::UnitVerified)
    }
    async fn append_audit(&self, _e: &NewResidentAuditEvent) -> Result<(), String> {
        Ok(())
    }
    async fn list_audit_logs(
        &self,
        _l: i64,
        _b: Option<DateTime<Utc>>,
        _id: Option<Uuid>,
    ) -> Result<Vec<ResidentAuditEntry>, String> {
        Ok(vec![])
    }
}

#[derive(Clone, Default)]
struct MockIdp {
    deleted_users: Arc<Mutex<Vec<Uuid>>>,
    banned_users: Arc<Mutex<Vec<Uuid>>>,
    global_logouts: Arc<Mutex<Vec<String>>>,
    user_id: Uuid,
}

#[async_trait]
impl IdentityProvider for MockIdp {
    fn require_admin(&self) -> Result<(), AppError> {
        Ok(())
    }
    async fn admin_create_confirmed_user(
        &self,
        _e: &str,
        _p: &str,
        _n: &str,
    ) -> Result<Uuid, AppError> {
        Ok(self.user_id)
    }
    async fn admin_delete_user(&self, user_id: Uuid) -> Result<(), AppError> {
        self.deleted_users.lock().await.push(user_id);
        Ok(())
    }
    async fn admin_ban_user(&self, user_id: Uuid, _d: &str) -> Result<(), AppError> {
        self.banned_users.lock().await.push(user_id);
        Ok(())
    }
    async fn admin_update_email(&self, _u: Uuid, _e: &str) -> Result<(), AppError> {
        Ok(())
    }
    async fn update_own_password(&self, _u: &str, _p: &str) -> Result<(), AppError> {
        Ok(())
    }
    async fn sign_out_global(&self, access_token: &str) -> Result<(), AppError> {
        self.global_logouts
            .lock()
            .await
            .push(access_token.to_owned());
        Ok(())
    }
    async fn sign_up(&self, _e: &str, _p: &str, _n: &str) -> Result<(), AppError> {
        Ok(())
    }
    async fn verify_email_otp(
        &self,
        email: &str,
        otp: &str,
        purpose: &str,
    ) -> Result<AuthSessionTokens, AppError> {
        if purpose == "recovery" && otp == "098765" {
            return self.sign_in_with_password(email, "unused").await;
        }
        Err(AppError::Unauthorized("bad".to_owned()))
    }
    async fn resend_signup_otp(&self, _e: &str) -> Result<(), AppError> {
        Ok(())
    }
    async fn sign_in_with_password(
        &self,
        email: &str,
        _p: &str,
    ) -> Result<AuthSessionTokens, AppError> {
        Ok(AuthSessionTokens {
            access_token: "mock-es256-jwt".to_owned(),
            refresh_token: "mock-refresh".to_owned(),
            expires_in: 3600,
            user_id: self.user_id,
            email: email.to_owned(),
            full_name: Some("Budi Santoso".to_owned()),
            email_confirmed: true,
        })
    }
    async fn refresh_session(&self, _rt: &str) -> Result<AuthSessionTokens, AppError> {
        Err(AppError::Unauthorized("bad".to_owned()))
    }
    async fn send_password_recovery(&self, _e: &str) -> Result<(), AppError> {
        Ok(())
    }
    async fn sign_out_local(&self, _t: &str) -> Result<(), AppError> {
        Ok(())
    }
}

struct FixedVerifier {
    user_id: Uuid,
    issued_at: i64,
    session_id: String,
}

#[async_trait]
impl TokenVerifier for FixedVerifier {
    async fn verify_access_token(&self, token: &str) -> Result<VerifiedIdentityClaims, AppError> {
        if token != "mock-es256-jwt" {
            return Err(AppError::Unauthorized("bad token".to_owned()));
        }
        Ok(VerifiedIdentityClaims {
            user_id: self.user_id,
            email: Some("warga@tki.co.id".to_owned()),
            issued_at: self.issued_at,
            expires_at: self.issued_at + 3600,
            aal: Some("aal1".to_owned()),
            session_id: Some(self.session_id.clone()),
        })
    }
}

#[tokio::test]
async fn hardened_activation_device_binding_proof_key_bola_m17_and_pdp(
) -> Result<(), Box<dyn std::error::Error>> {
    let uid = Uuid::new_v4();
    let unit_a = Uuid::new_v4();
    let unit_b = Uuid::new_v4();
    let dev_id = Uuid::new_v4();
    let fake_dev_id = Uuid::new_v4();
    let admin_id = Uuid::new_v4();

    let repo = MockRepo::default();
    repo.store
        .lock()
        .await
        .clusters
        .push("gardenville".to_owned());
    let idp = MockIdp {
        deleted_users: Arc::new(Mutex::new(vec![])),
        banned_users: Arc::new(Mutex::new(vec![])),
        global_logouts: Arc::new(Mutex::new(vec![])),
        user_id: uid,
    };
    let verifier = FixedVerifier {
        user_id: uid,
        issued_at: Utc::now().timestamp(),
        session_id: "sess-bound-1".to_owned(),
    };
    let svc = ResidentsService::new(
        Arc::new(repo.clone()),
        Arc::new(verifier),
        Arc::new(idp.clone()),
        "test-pepper-at-least-32-chars-long-123456".to_owned(),
        false,
    );

    assert!(matches!(
        svc.register(
            RegisterRequest {
                email: "baru@tki.co.id".to_owned(),
                password: "StrongPassword!9".to_owned(),
                full_name: "Warga Baru".to_owned(),
                phone_e164: None,
                accept_privacy_version: "1.0".to_owned(),
                accept_terms_version: "1.0".to_owned(),
            },
            "127.0.0.0/24",
            None,
        )
        .await,
        Err(AppError::Forbidden(_))
    ));

    let created = svc
        .admin_create_invitation(
            admin_id,
            AdminCreateInvitationRequest {
                email: "warga@tki.co.id".to_owned(),
                full_name: "Budi Santoso".to_owned(),
                phone_e164: Some("081234567890".to_owned()),
                unit_id: unit_a,
                relation: UnitRelation::Owner,
                valid_from: Utc::now().date_naive(),
                valid_to: None,
                expires_in_hours: Some(24),
            },
            None,
            None,
        )
        .await?;

    svc.check_invitation(
        tki_residents::domain::CheckInvitationRequest {
            email: "warga@tki.co.id".to_owned(),
            invite_code: created.invite_code.clone(),
        },
        "127.0.0.1",
        "127.0.0.0/24",
        None,
    )
    .await?;
    // Weak password typo MUST fail BEFORE burning invitation attempts!
    assert!(svc
        .activate(
            ActivateAccountRequest {
                email: "warga@tki.co.id".to_owned(),
                invite_code: created.invite_code.clone(),
                password: "123".to_owned(),
                unit_id: None,
                full_name: None,
                phone_e164: None,
                device: DeviceInput {
                    device_id: dev_id,
                    device_name: Some("Pixel 9".to_owned()),
                    platform: DevicePlatform::Android,
                    app_version: Some("1.0.0".to_owned()),
                    fcm_token: None,
                },
                accept_privacy_version: "1.0".to_owned(),
                accept_terms_version: "1.0".to_owned(),
            },
            "127.0.0.1",
            "127.0.0.0/24",
            None,
        )
        .await
        .is_err());
    assert_eq!(
        repo.store.lock().await.invitations[&created.invitation.id].attempts,
        0
    );

    // Compensating rollback deletes Auth user if DB tx fails.
    repo.store.lock().await.fail_activation_tx = true;
    assert!(svc
        .activate(
            ActivateAccountRequest {
                email: "warga@tki.co.id".to_owned(),
                invite_code: created.invite_code.clone(),
                password: "StrongPassword!9".to_owned(),
                unit_id: None,
                full_name: None,
                phone_e164: None,
                device: DeviceInput {
                    device_id: dev_id,
                    device_name: Some("Pixel 9".to_owned()),
                    platform: DevicePlatform::Android,
                    app_version: Some("1.0.0".to_owned()),
                    fcm_token: None,
                },
                accept_privacy_version: "1.0".to_owned(),
                accept_terms_version: "1.0".to_owned(),
            },
            "127.0.0.1",
            "127.0.0.0/24",
            None,
        )
        .await
        .is_err());
    assert_eq!(idp.deleted_users.lock().await.as_slice(), &[uid]);

    // Successful activation binds `session_id = sess-bound-1` to `dev_id`.
    repo.store.lock().await.fail_activation_tx = false;
    assert!(svc
        .activate(
            ActivateAccountRequest {
                email: "warga@tki.co.id".to_owned(),
                invite_code: created.invite_code,
                password: "StrongPassword!9".to_owned(),
                unit_id: None,
                full_name: None,
                phone_e164: None,
                device: DeviceInput {
                    device_id: dev_id,
                    device_name: Some("Pixel 9".to_owned()),
                    platform: DevicePlatform::Android,
                    app_version: Some("1.0.0".to_owned()),
                    fcm_token: None,
                },
                accept_privacy_version: "1.0".to_owned(),
                accept_terms_version: "1.0".to_owned(),
            },
            "127.0.0.1",
            "127.0.0.0/24",
            None,
        )
        .await
        .is_ok());

    // Unregistered invented `X-Device-Id` MUST be rejected (closes revocation bypass!).
    assert!(svc
        .authenticate("mock-es256-jwt", fake_dev_id)
        .await
        .is_err());

    // Registered `dev_id` with matching `session_id` succeeds.
    let principal = svc.authenticate("mock-es256-jwt", dev_id).await?;
    assert!(svc.require_unit_access(&principal, unit_a).await.is_ok());
    assert!(matches!(
        svc.require_unit_access(&principal, unit_b).await,
        Err(AppError::NotFound(_))
    ));

    // `proof_storage_key` path traversal / cross-user key MUST be rejected.
    for bad_key in [
        "../other/file.jpg",
        "https://evil.example/a.jpg",
        &format!("resident-proofs/{}/proof.jpg", Uuid::new_v4()),
    ] {
        assert!(svc
            .create_unit_claim(
                &principal,
                CreateUnitClaimRequest {
                    cluster_slug: "gardenville".to_owned(),
                    block: "A".to_owned(),
                    house_number: "12".to_owned(),
                    relation: UnitRelation::Tenant,
                    contact_phone_e164: "081234567890".to_owned(),
                    note: None,
                    proof_storage_key: Some(bad_key.to_owned()),
                },
                "127.0.0.0/24",
                None,
            )
            .await
            .is_err());
    }
    // Valid scoped proof key succeeds.
    assert!(svc
        .create_unit_claim(
            &principal,
            CreateUnitClaimRequest {
                cluster_slug: "gardenville".to_owned(),
                block: "A".to_owned(),
                house_number: "12".to_owned(),
                relation: UnitRelation::Tenant,
                contact_phone_e164: "081234567890".to_owned(),
                note: None,
                proof_storage_key: Some(format!("resident-proofs/{uid}/ktp_1.jpg")),
            },
            "127.0.0.0/24",
            None,
        )
        .await
        .is_ok());

    // M-17 rejects no-op identity change and queues real change.
    assert!(svc
        .create_identity_request(
            &principal,
            CreateIdentityChangeRequest {
                field_name: IdentityField::FullName,
                requested_value: "Budi Santoso".to_owned(),
                reason: None,
            },
            "127.0.0.0/24",
            None,
        )
        .await
        .is_err());
    assert!(svc
        .create_identity_request(
            &principal,
            CreateIdentityChangeRequest {
                field_name: IdentityField::FullName,
                requested_value: "Budi Hartono".to_owned(),
                reason: Some("Koreksi KTP".to_owned()),
            },
            "127.0.0.0/24",
            None,
        )
        .await
        .is_ok());

    // Anti-enumeration forgot-password.
    assert!(svc
        .forgot_password(
            ForgotPasswordRequest {
                email: "tidakada@tki.co.id".to_owned()
            },
            "127.0.0.0/24",
            None
        )
        .await
        .is_ok());

    // Router requires `X-Device-Id` on protected routes (missing -> 401), enforces deny_unknown_fields, no-store.
    let app = tki_residents::router(ResidentsState::new(
        svc.clone(),
        false,
        Arc::from("x-forwarded-for"),
    ));
    let missing_dev_req = Request::builder()
        .method("GET")
        .uri("/me")
        .header(header::AUTHORIZATION, "bearer mock-es256-jwt")
        .body(Body::empty())?;
    assert_eq!(
        app.clone().oneshot(missing_dev_req).await?.status(),
        StatusCode::UNAUTHORIZED
    );

    let ok_dev_req = Request::builder()
        .method("GET")
        .uri("/me")
        .header(header::AUTHORIZATION, "bearer mock-es256-jwt")
        .header("x-device-id", dev_id.to_string())
        .body(Body::empty())?;
    assert_eq!(
        app.clone().oneshot(ok_dev_req).await?.status(),
        StatusCode::OK
    );

    // UU PDP deletion requires "HAPUS-AKUN", bans user, calls global logout with user JWT.
    assert!(svc
        .request_deletion(
            &principal,
            CreateDeletionRequest {
                current_password: "StrongPassword!9".to_owned(),
                confirm: "HAPUS-AKUN".to_owned(),
                reason: Some("Pindah".to_owned()),
            },
            "127.0.0.1",
            "127.0.0.0/24",
            None,
        )
        .await
        .is_ok());
    assert_eq!(idp.banned_users.lock().await.as_slice(), &[uid]);
    assert_eq!(
        idp.global_logouts.lock().await.as_slice(),
        &["mock-es256-jwt".to_owned()]
    );
    assert!(svc.authenticate("mock-es256-jwt", dev_id).await.is_err());

    let mass_req = Request::builder()
        .method("POST")
        .uri("/auth/activate")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(
            json!({
                "email": "a@b.co.id",
                "invite_code": "ABCDEFGHJK",
                "password": "StrongPassword!9",
                "role": "super_admin",
                "device": { "device_id": Uuid::new_v4(), "platform": "android" },
                "accept_privacy_version": "1.0",
                "accept_terms_version": "1.0"
            })
            .to_string(),
        ))?;
    let res = app.oneshot(mass_req).await?;
    assert_eq!(res.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        res.headers()
            .get(header::CACHE_CONTROL)
            .and_then(|v| v.to_str().ok()),
        Some("no-store")
    );
    Ok(())
}

#[tokio::test]
async fn confirmed_email_requires_one_admin_decision_before_device_login(
) -> Result<(), Box<dyn std::error::Error>> {
    for decision in ["reject", "approve"] {
        let uid = Uuid::new_v4();
        let admin = Uuid::new_v4();
        let device_id = Uuid::new_v4();
        let repo = MockRepo::default();
        let idp = MockIdp {
            deleted_users: Arc::new(Mutex::new(vec![])),
            banned_users: Arc::new(Mutex::new(vec![])),
            global_logouts: Arc::new(Mutex::new(vec![])),
            user_id: uid,
        };
        let verifier = FixedVerifier {
            user_id: uid,
            issued_at: Utc::now().timestamp(),
            session_id: "sess-bound-1".to_owned(),
        };
        let svc = ResidentsService::new(
            Arc::new(repo.clone()),
            Arc::new(verifier),
            Arc::new(idp.clone()),
            "test-pepper-at-least-32-chars-long-123456".to_owned(),
            true,
        );

        repo.store.lock().await.profiles.insert(
            uid,
            ResidentProfileRecord {
                id: uid,
                official_resident_code: None,
                full_name: "Budi Santoso".to_owned(),
                email: "warga@tki.co.id".to_owned(),
                phone_e164: None,
                email_verified_at: Some(Utc::now()),
                status: "pending".to_owned(),
                tier: "account_verified".to_owned(),
                token_revoked_before: None,
                deleted_at: None,
                created_at: Utc::now(),
                updated_at: Utc::now(),
            },
        );
        let login = || {
            svc.login(
                tki_residents::domain::ResidentLoginRequest {
                    email: "warga@tki.co.id".to_owned(),
                    password: "test-only-password".to_owned(),
                    device: DeviceInput {
                        device_id,
                        device_name: None,
                        platform: DevicePlatform::Android,
                        app_version: None,
                        fcm_token: None,
                    },
                },
                "127.0.0.1",
                "127.0.0.0/24",
                None,
            )
        };
        assert!(matches!(login().await, Err(AppError::Forbidden(_))));
        assert!(repo.store.lock().await.devices.is_empty());
        svc.admin_review_account(uid, admin, decision, None).await?;
        assert!(matches!(
            svc.admin_review_account(uid, admin, "approve", None).await,
            Err(AppError::Conflict(_))
        ));
        if decision == "approve" {
            let result = login().await?;
            assert_eq!(
                svc.authenticate(&result.access_token, device_id)
                    .await?
                    .profile_id,
                uid
            );
        } else {
            assert!(matches!(login().await, Err(AppError::Forbidden(_))));
            assert!(repo.store.lock().await.devices.is_empty());
        }
    }
    Ok(())
}

#[tokio::test]
async fn auth_admin_missing_fails_before_network() -> Result<(), Box<dyn std::error::Error>> {
    let idp = SupabaseAuthClient::new(
        "https://example.invalid".to_owned(),
        "publishable".to_owned(),
        String::new(),
        1,
    )?;
    assert!(
        matches!(idp.admin_ban_user(Uuid::new_v4(),"1h").await,Err(AppError::ServiceUnavailable(m)) if m.contains("Administrasi"))
    );
    Ok(())
}

#[tokio::test]
async fn recovery_otp_is_six_digits_scoped_to_device_and_single_use(
) -> Result<(), Box<dyn std::error::Error>> {
    use tki_residents::domain::{ResetPasswordRequest, VerifyRecoveryRequest};
    let uid = Uuid::new_v4();
    let repo = MockRepo::default();
    let idp = MockIdp {
        deleted_users: Arc::default(),
        banned_users: Arc::default(),
        global_logouts: Arc::default(),
        user_id: uid,
    };
    let verifier = FixedVerifier {
        user_id: uid,
        issued_at: Utc::now().timestamp(),
        session_id: "recovery".to_owned(),
    };
    let svc = ResidentsService::new(
        Arc::new(repo.clone()),
        Arc::new(verifier),
        Arc::new(idp.clone()),
        "test-not-for-live-accounts".to_owned(),
        true,
    );
    let email = "warga@tki.co.id";
    let device = Uuid::new_v4();
    let send = || {
        svc.forgot_password(
            ForgotPasswordRequest {
                email: email.into(),
            },
            "127.0.0.0/24",
            None,
        )
    };
    send().await?;
    assert!(matches!(send().await, Err(AppError::TooManyRequests(_))));
    let verify = |code: &str| {
        svc.verify_recovery(
            VerifyRecoveryRequest {
                email: email.into(),
                otp_code: code.into(),
            },
            "127.0.0.1",
            device,
        )
    };
    assert!(matches!(
        verify("1234567").await,
        Err(AppError::BadRequest(_))
    ));
    assert!(matches!(
        verify("123456").await,
        Err(AppError::Unauthorized(_))
    ));
    let approval = verify("098765").await?;
    assert!(repo.store.lock().await.devices.is_empty());
    assert_eq!(approval.expires_in, 300);
    let reset = |device| {
        svc.reset_password(
            ResetPasswordRequest {
                email: email.into(),
                recovery_ticket: approval.recovery_ticket.clone(),
                new_password: "StrongPass9#1".into(),
            },
            device,
            "127.0.0.0/24",
            None,
        )
    };
    assert!(matches!(
        reset(Uuid::new_v4()).await,
        Err(AppError::Unauthorized(_))
    ));
    reset(device).await?;
    assert!(matches!(
        reset(device).await,
        Err(AppError::Unauthorized(_))
    ));
    assert_eq!(idp.global_logouts.lock().await.len(), 1);
    Ok(())
}
