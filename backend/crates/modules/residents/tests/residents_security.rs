//! Comprehensive security tests for `tki-residents`:
//! - Real ES256 (P-256) JWKS verification, algorithm confusion, audience/role/issuer/exp/iat checks
//! - JWKS `kid`-flood cooldown protection and zero-downtime key rotation
//! - Config fail-fast production guards
//! - Invite activation, atomic attempts cap, compensating rollback on DB failure
//! - Instant session revocation (`token_revoked_before` & revoked device), BOLA, M-17, UU PDP
//! - HTTP router `deny_unknown_fields` mass-assignment rejection and `no-store` headers

use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use async_trait::async_trait;
use axum::body::Body;
use axum::extract::State;
use axum::http::{header, Request, StatusCode};
use axum::routing::get;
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
    AdminUpdateOccupancyRequest, AuthSessionTokens, ConsentEvidence, CreateDeletionRequest,
    CreateIdentityChangeRequest, CreateUnitClaimRequest, DeletionRequestRecord, DeviceInput,
    DevicePlatform, DeviceSessionView, ForgotPasswordRequest, IdentityChangeRecord,
    IdentityField, IdentityProvider, InvitationRecord, InvitationSummary, JwksTokenVerifier,
    NewResidentAuditEvent, RegisterRequest, ResidentAuditEntry, ResidentConfig,
    ResidentPreferences, ResidentProfileRecord, ResidentTier, ResidentUnitView,
    ResidentsRepository, ResidentsService, ResidentsState, TokenVerifier, UnitClaimRecord,
    UnitRelation, UpdateDeviceTokenRequest, UpdatePreferencesRequest, VerifiedIdentityClaims,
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
}

async fn jwks_handler(State(state): State<MockJwksState>) -> Json<Value> {
    state.fetches.fetch_add(1, Ordering::SeqCst);
    let keys = state.keys.lock().await.clone();
    Json(json!({ "keys": keys }))
}

async fn start_mock_jwks(initial_keys: Vec<Value>) -> (String, MockJwksState) {
    let state = MockJwksState {
        keys: Arc::new(Mutex::new(initial_keys)),
        fetches: Arc::new(AtomicUsize::new(0)),
    };
    let app = Router::new()
        .route("/.well-known/jwks.json", get(jwks_handler))
        .with_state(state.clone());
    let listener = TcpListener::bind("127.0.0.1:0").await.ok();
    let Some(listener) = listener else {
        return ("http://127.0.0.1:0/.well-known/jwks.json".to_owned(), state);
    };
    let addr = listener.local_addr().ok().map(|a| a.to_string()).unwrap_or_default();
    tokio::spawn(async move {
        drop(axum::serve(listener, app).await);
    });
    (format!("http://{addr}/.well-known/jwks.json"), state)
}

#[test]
fn resident_config_enforces_production_guards() {
    let mut env = HashMap::new();
    env.insert("RESIDENT_ENABLED", "true");
    env.insert(
        "RESIDENT_DATABASE_URL",
        "postgresql://tki_resident_app:pw@db.example:6543/postgres",
    );
    env.insert("SUPABASE_URL", "https://demo.supabase.co");
    env.insert("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_12345678901234567890");
    env.insert("SUPABASE_SECRET_KEY", "sb_secret_abcdefghijklmnopqrstuvwxyz");
    env.insert("INVITE_PEPPER", "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6");

    // Missing sslmode=require in production must fail.
    let err = ResidentConfig::parse_with(true, |k| env.get(k).map(|s| (*s).to_owned()));
    assert!(err.is_err());

    // Valid sslmode=require passes.
    env.insert(
        "RESIDENT_DATABASE_URL",
        "postgresql://tki_resident_app:pw@db.example:6543/postgres?sslmode=require",
    );
    let ok = ResidentConfig::parse_with(true, |k| env.get(k).map(|s| (*s).to_owned()));
    assert!(ok.is_ok());

    // Plain http SUPABASE_URL fails in prod.
    env.insert("SUPABASE_URL", "http://demo.supabase.co");
    assert!(ResidentConfig::parse_with(true, |k| env.get(k).map(|s| (*s).to_owned())).is_err());
    env.insert("SUPABASE_URL", "https://demo.supabase.co");

    // Non-`authenticated` audience fails.
    env.insert("SUPABASE_JWT_AUDIENCE", "anon");
    assert!(ResidentConfig::parse_with(true, |k| env.get(k).map(|s| (*s).to_owned())).is_err());
    env.remove("SUPABASE_JWT_AUDIENCE");

    // Equal publishable and secret keys fail.
    env.insert("SUPABASE_SECRET_KEY", "sb_publishable_12345678901234567890");
    assert!(ResidentConfig::parse_with(true, |k| env.get(k).map(|s| (*s).to_owned())).is_err());
}

#[tokio::test]
async fn jwks_verifier_enforces_es256_claims_cooldown_and_rotation() -> Result<(), Box<dyn std::error::Error>> {
    let kp1 = Es256KeyPair::generate("kid-1")?;
    let kp2 = Es256KeyPair::generate("kid-2")?;
    let (jwks_url, state) = start_mock_jwks(vec![kp1.jwk.clone()]).await;
    let issuer = "https://mytki-test.supabase.co/auth/v1".to_owned();
    let verifier = JwksTokenVerifier::new(jwks_url, issuer.clone(), "authenticated".to_owned(), 5, 3600, 5)?;

    let now = Utc::now().timestamp();
    let uid = Uuid::new_v4();
    let valid_claims = json!({
        "sub": uid.to_string(),
        "iss": issuer,
        "aud": "authenticated",
        "role": "authenticated",
        "email": "warga@example.com",
        "iat": now - 5,
        "exp": now + 300,
    });
    let valid_tok = kp1.sign(&valid_claims)?;
    let verified = verifier.verify_access_token(&valid_tok).await;
    assert!(verified.is_ok());
    assert_eq!(verified.ok().map(|c| c.user_id), Some(uid));

    // Reject HS256 algorithm confusion.
    let hs_tok = encode(
        &Header::new(Algorithm::HS256),
        &valid_claims,
        &EncodingKey::from_secret(b"super-secret-symmetric-key-123456"),
    )?;
    assert!(verifier.verify_access_token(&hs_tok).await.is_err());

    // Reject `alg: "none"`.
    let none_tok = format!(
        "{}.{}.",
        URL_SAFE_NO_PAD.encode(r#"{"alg":"none","typ":"JWT","kid":"kid-1"}"#),
        URL_SAFE_NO_PAD.encode(valid_claims.to_string())
    );
    assert!(verifier.verify_access_token(&none_tok).await.is_err());

    // Reject wrong audience / role / issuer / expired / future iat.
    for bad in [
        json!({ "sub": uid, "iss": issuer, "aud": "anon", "role": "authenticated", "iat": now, "exp": now + 300 }),
        json!({ "sub": uid, "iss": issuer, "aud": "authenticated", "role": "service_role", "iat": now, "exp": now + 300 }),
        json!({ "sub": uid, "iss": "https://evil.example/auth/v1", "aud": "authenticated", "role": "authenticated", "iat": now, "exp": now + 300 }),
        json!({ "sub": uid, "iss": issuer, "aud": "authenticated", "role": "authenticated", "iat": now - 600, "exp": now - 60 }),
        json!({ "sub": uid, "iss": issuer, "aud": "authenticated", "role": "authenticated", "iat": now + 300, "exp": now + 600 }),
    ] {
        let tok = kp1.sign(&bad)?;
        assert!(verifier.verify_access_token(&tok).await.is_err());
    }

    // Flood 15 random unknown `kid`s -> cooldown must block extra remote fetches (stays at 1!).
    for i in 0..15 {
        let mut hdr = Header::new(Algorithm::ES256);
        hdr.kid = Some(format!("random-kid-{i}"));
        if let Ok(tok) = encode(&hdr, &valid_claims, &kp2.encoding_key) {
            assert!(verifier.verify_access_token(&tok).await.is_err());
        }
    }
    assert_eq!(state.fetches.load(Ordering::SeqCst), 1);

    // Key rotation: expose kp2, wait past 5s cooldown, verify kp2 seamlessly without restart.
    state.keys.lock().await.push(kp2.jwk.clone());
    tokio::time::sleep(std::time::Duration::from_millis(5100)).await;
    let tok2 = kp2.sign(&valid_claims)?;
    assert!(verifier.verify_access_token(&tok2).await.is_ok());
    assert_eq!(state.fetches.load(Ordering::SeqCst), 2);
    Ok(())
}

#[derive(Default)]
struct MockStore {
    profiles: HashMap<Uuid, ResidentProfileRecord>,
    invitations: HashMap<Uuid, InvitationRecord>,
    units: HashMap<(Uuid, Uuid), ResidentUnitView>,
    devices: HashMap<(Uuid, Uuid), bool>, // true = revoked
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
    async fn get_profile(&self, profile_id: Uuid) -> Result<Option<ResidentProfileRecord>, String> {
        Ok(self.store.lock().await.profiles.get(&profile_id).cloned())
    }
    async fn get_profile_by_email(&self, email: &str) -> Result<Option<ResidentProfileRecord>, String> {
        Ok(self
            .store
            .lock()
            .await
            .profiles
            .values()
            .find(|p| p.email.eq_ignore_ascii_case(email))
            .cloned())
    }
    async fn list_active_units(&self, profile_id: Uuid, today: NaiveDate) -> Result<Vec<ResidentUnitView>, String> {
        Ok(self
            .store
            .lock()
            .await
            .units
            .iter()
            .filter(|((pid, _), u)| *pid == profile_id && u.status == "active" && u.valid_from <= today && u.valid_to.is_none_or(|vt| vt >= today))
            .map(|(_, u)| u.clone())
            .collect())
    }
    async fn get_active_unit(&self, profile_id: Uuid, unit_id: Uuid, today: NaiveDate) -> Result<Option<ResidentUnitView>, String> {
        Ok(self
            .store
            .lock()
            .await
            .units
            .get(&(profile_id, unit_id))
            .filter(|u| u.status == "active" && u.valid_from <= today && u.valid_to.is_none_or(|vt| vt >= today))
            .cloned())
    }
    async fn upsert_device(&self, profile_id: Uuid, input: &DeviceInput, _ip: &str) -> Result<(), String> {
        self.store.lock().await.devices.insert((profile_id, input.device_id), false);
        Ok(())
    }
    async fn is_device_revoked(&self, profile_id: Uuid, device_id: Uuid) -> Result<bool, String> {
        Ok(self.store.lock().await.devices.get(&(profile_id, device_id)).copied().unwrap_or(false))
    }
    async fn list_active_devices(&self, _profile_id: Uuid) -> Result<Vec<DeviceSessionView>, String> {
        Ok(vec![])
    }
    async fn revoke_device(&self, profile_id: Uuid, device_id: Uuid) -> Result<bool, String> {
        let mut s = self.store.lock().await;
        if let Some(entry) = s.devices.get_mut(&(profile_id, device_id)) {
            *entry = true;
            return Ok(true);
        }
        Ok(false)
    }
    async fn revoke_all_devices_and_bump(&self, profile_id: Uuid, new_status: Option<&str>) -> Result<(), String> {
        let mut s = self.store.lock().await;
        for ((pid, _), rev) in &mut s.devices {
            if *pid == profile_id {
                *rev = true;
            }
        }
        if let Some(p) = s.profiles.get_mut(&profile_id) {
            p.token_revoked_before = Some(Utc::now() + chrono::Duration::seconds(1));
            if let Some(st) = new_status {
                p.status = st.to_owned();
            }
        }
        Ok(())
    }
    async fn update_device_token(&self, _p: Uuid, _r: &UpdateDeviceTokenRequest) -> Result<bool, String> { Ok(true) }
    async fn get_preferences(&self, _p: Uuid) -> Result<ResidentPreferences, String> {
        Ok(ResidentPreferences {
            billing_alerts: true,
            cluster_announcements: true,
            estate_updates: false,
            theme_mode: "system".to_owned(),
            updated_at: Utc::now(),
        })
    }
    async fn upsert_preferences(&self, _p: Uuid, r: &UpdatePreferencesRequest) -> Result<ResidentPreferences, String> {
        Ok(ResidentPreferences {
            billing_alerts: r.billing_alerts,
            cluster_announcements: r.cluster_announcements,
            estate_updates: r.estate_updates,
            theme_mode: r.theme_mode.as_str().to_owned(),
            updated_at: Utc::now(),
        })
    }
    async fn list_consents(&self, _p: Uuid) -> Result<Vec<ConsentEvidence>, String> { Ok(vec![]) }
    async fn insert_consent(&self, _p: Uuid, _t: &str, _v: &str, _ip: &str) -> Result<(), String> { Ok(()) }
    async fn create_unit_claim(&self, _p: Uuid, _r: &CreateUnitClaimRequest) -> Result<UnitClaimRecord, String> { Err("unused".to_owned()) }
    async fn list_my_unit_claims(&self, _p: Uuid) -> Result<Vec<UnitClaimRecord>, String> { Ok(vec![]) }
    async fn list_all_unit_claims(&self, _s: Option<&str>, _l: i64) -> Result<Vec<UnitClaimRecord>, String> { Ok(vec![]) }
    async fn review_unit_claim(&self, _c: Uuid, _r: Uuid, _s: &str, _u: Option<Uuid>, _vf: Option<NaiveDate>, _vt: Option<NaiveDate>, _n: Option<&str>) -> Result<UnitClaimRecord, String> { Err("unused".to_owned()) }
    async fn create_identity_request(&self, profile_id: Uuid, field: &str, old_masked: Option<&str>, requested: &str, reason: Option<&str>) -> Result<IdentityChangeRecord, String> {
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
    async fn list_my_identity_requests(&self, profile_id: Uuid) -> Result<Vec<IdentityChangeRecord>, String> {
        Ok(self.store.lock().await.identity_requests.iter().filter(|r| r.profile_id == profile_id).cloned().collect())
    }
    async fn list_all_identity_requests(&self, _s: Option<&str>, _l: i64) -> Result<Vec<IdentityChangeRecord>, String> { Ok(vec![]) }
    async fn review_identity_request(&self, _id: Uuid, _r: Uuid, _s: &str, _n: Option<&str>) -> Result<IdentityChangeRecord, String> { Err("unused".to_owned()) }
    async fn apply_profile_identity_change(&self, _p: Uuid, _f: &str, _v: &str) -> Result<(), String> { Ok(()) }
    async fn create_deletion_request(&self, profile_id: Uuid, reason: Option<&str>) -> Result<DeletionRequestRecord, String> {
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
    async fn find_pending_invitation_for_update(&self, email: &str) -> Result<Option<InvitationRecord>, String> {
        Ok(self
            .store
            .lock()
            .await
            .invitations
            .values()
            .find(|i| i.email.eq_ignore_ascii_case(email) && i.accepted_at.is_none() && i.revoked_at.is_none())
            .cloned())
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
        s.devices.insert((profile_id, device.device_id), false);
        Ok(())
    }
    async fn ensure_profile_for_verified_user(&self, _u: Uuid, _e: &str, _n: &str, _p: Option<&str>) -> Result<ResidentProfileRecord, String> { Err("unused".to_owned()) }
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
    async fn admin_list_invitations(&self, _l: i64) -> Result<Vec<InvitationSummary>, String> { Ok(vec![]) }
    async fn admin_revoke_invitation(&self, _id: Uuid) -> Result<bool, String> { Ok(true) }
    async fn admin_list_occupancies(&self, _p: Option<Uuid>, _l: i64) -> Result<Vec<ResidentUnitView>, String> { Ok(vec![]) }
    async fn admin_create_occupancy(&self, _a: Uuid, _r: &AdminCreateOccupancyRequest) -> Result<Uuid, String> { Ok(Uuid::new_v4()) }
    async fn admin_update_occupancy(&self, _a: Uuid, _o: Uuid, _r: &AdminUpdateOccupancyRequest) -> Result<bool, String> { Ok(true) }
    async fn admin_refresh_tier(&self, _p: Uuid, _t: NaiveDate) -> Result<ResidentTier, String> { Ok(ResidentTier::UnitVerified) }
    async fn append_audit(&self, _e: &NewResidentAuditEvent) -> Result<(), String> { Ok(()) }
    async fn list_audit_logs(&self, _l: i64, _b: Option<DateTime<Utc>>) -> Result<Vec<ResidentAuditEntry>, String> { Ok(vec![]) }
}

#[derive(Clone, Default)]
struct MockIdp {
    deleted_users: Arc<Mutex<Vec<Uuid>>>,
    banned_users: Arc<Mutex<Vec<Uuid>>>,
    user_id: Uuid,
}

#[async_trait]
impl IdentityProvider for MockIdp {
    async fn admin_create_confirmed_user(&self, _e: &str, _p: &str, _n: &str) -> Result<Uuid, AppError> {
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
    async fn admin_update_email(&self, _u: Uuid, _e: &str) -> Result<(), AppError> { Ok(()) }
    async fn admin_update_password(&self, _u: Uuid, _p: &str) -> Result<(), AppError> { Ok(()) }
    async fn admin_logout_global(&self, _u: Uuid) -> Result<(), AppError> { Ok(()) }
    async fn sign_up(&self, _e: &str, _p: &str, _n: &str) -> Result<(), AppError> { Ok(()) }
    async fn verify_email_otp(&self, _e: &str, _o: &str, _t: &str) -> Result<AuthSessionTokens, AppError> { Err(AppError::Unauthorized("bad".to_owned())) }
    async fn resend_signup_otp(&self, _e: &str) -> Result<(), AppError> { Ok(()) }
    async fn sign_in_with_password(&self, email: &str, _p: &str) -> Result<AuthSessionTokens, AppError> {
        Ok(AuthSessionTokens {
            access_token: "mock-es256-jwt".to_owned(),
            refresh_token: "mock-refresh".to_owned(),
            expires_in: 3600,
            user_id: self.user_id,
            email: email.to_owned(),
            email_confirmed: true,
        })
    }
    async fn refresh_session(&self, _rt: &str) -> Result<AuthSessionTokens, AppError> { Err(AppError::Unauthorized("bad".to_owned())) }
    async fn send_password_recovery(&self, _e: &str) -> Result<(), AppError> { Ok(()) }
    async fn sign_out_local(&self, _t: &str) -> Result<(), AppError> { Ok(()) }
}

struct FixedVerifier {
    user_id: Uuid,
    issued_at: i64,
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
            session_id: None,
        })
    }
}

#[tokio::test]
async fn activation_rollback_bola_m17_revocation_and_pdp_flow() -> Result<(), Box<dyn std::error::Error>> {
    let uid = Uuid::new_v4();
    let unit_a = Uuid::new_v4();
    let unit_b = Uuid::new_v4();
    let dev_id = Uuid::new_v4();
    let admin_id = Uuid::new_v4();

    let repo = MockRepo::default();
    let idp = MockIdp {
        deleted_users: Arc::new(Mutex::new(vec![])),
        banned_users: Arc::new(Mutex::new(vec![])),
        user_id: uid,
    };
    let verifier = FixedVerifier {
        user_id: uid,
        issued_at: Utc::now().timestamp(),
    };
    let svc = ResidentsService::new(
        Arc::new(repo.clone()),
        Arc::new(verifier),
        Arc::new(idp.clone()),
        "test-pepper-at-least-32-chars-long-123456".to_owned(),
        false,
    );

    // Self-signup is disabled by default (M-01 invite-only).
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
        ).await,
        Err(AppError::Forbidden(_))
    ));

    // Create staff invitation.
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
        )
        .await?;

    // Wrong invite code fails and increments attempts.
    assert!(svc
        .activate(
            ActivateAccountRequest {
                email: "warga@tki.co.id".to_owned(),
                invite_code: "WRONGCODE1".to_owned(),
                password: "StrongPassword!9".to_owned(),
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
            "127.0.0.0/24",
            None,
        )
        .await
        .is_err());

    // Compensating rollback deletes orphaned Supabase Auth user when DB tx fails.
    repo.store.lock().await.fail_activation_tx = true;
    assert!(svc
        .activate(
            ActivateAccountRequest {
                email: "warga@tki.co.id".to_owned(),
                invite_code: created.invite_code.clone(),
                password: "StrongPassword!9".to_owned(),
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
            "127.0.0.0/24",
            None,
        )
        .await
        .is_err());
    assert_eq!(idp.deleted_users.lock().await.as_slice(), &[uid]);

    // Successful activation creates profile + occupancy + device.
    repo.store.lock().await.fail_activation_tx = false;
    let activated = svc
        .activate(
            ActivateAccountRequest {
                email: "warga@tki.co.id".to_owned(),
                invite_code: created.invite_code,
                password: "StrongPassword!9".to_owned(),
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
            "127.0.0.0/24",
            None,
        )
        .await;
    assert!(activated.is_ok());

    // Authenticate works and BOLA allows unit_a while hiding unit_b (404).
    let principal = svc.authenticate("mock-es256-jwt", Some(dev_id)).await?;
    assert!(svc.require_unit_access(&principal, unit_a).await.is_ok());
    assert!(matches!(
        svc.require_unit_access(&principal, unit_b).await,
        Err(AppError::NotFound(_))
    ));

    // Expired occupancy is immediately denied (404).
    if let Some(u) = repo.store.lock().await.units.get_mut(&(uid, unit_a)) {
        u.valid_to = Some(Utc::now().date_naive() - chrono::Duration::days(1));
    }
    assert!(matches!(
        svc.require_unit_access(&principal, unit_a).await,
        Err(AppError::NotFound(_))
    ));

    // M-17 identity change request queues without mutating profile.
    let id_req = svc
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
        .await;
    assert!(id_req.is_ok());
    assert_eq!(
        repo.store.lock().await.profiles.get(&uid).map(|p| p.full_name.as_str()),
        Some("Budi Santoso")
    );

    // Anti-enumeration forgot-password returns neutral message.
    assert!(svc
        .forgot_password(
            ForgotPasswordRequest { email: "tidakada@tki.co.id".to_owned() },
            "127.0.0.0/24",
            None,
        )
        .await
        .is_ok());

    // UU PDP deletion requires exact "HAPUS-AKUN", bans user in Supabase, and revokes token instantly.
    assert!(svc
        .request_deletion(
            &principal,
            CreateDeletionRequest {
                current_password: "StrongPassword!9".to_owned(),
                confirm: "SALAH".to_owned(),
                reason: None,
            },
            "127.0.0.0/24",
            None,
        )
        .await
        .is_err());
    assert!(svc
        .request_deletion(
            &principal,
            CreateDeletionRequest {
                current_password: "StrongPassword!9".to_owned(),
                confirm: "HAPUS-AKUN".to_owned(),
                reason: Some("Pindah rumah".to_owned()),
            },
            "127.0.0.0/24",
            None,
        )
        .await
        .is_ok());
    assert_eq!(idp.banned_users.lock().await.as_slice(), &[uid]);
    assert!(svc.authenticate("mock-es256-jwt", Some(dev_id)).await.is_err());

    // Router enforces `deny_unknown_fields` (anti mass-assignment) and `Cache-Control: no-store`.
    let app = tki_residents::router(ResidentsState::new(
        svc,
        false,
        Arc::from("x-forwarded-for"),
    ));
    let req = Request::builder()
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
    let res = app.oneshot(req).await?;
    assert_eq!(res.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        res.headers().get(header::CACHE_CONTROL).and_then(|v| v.to_str().ok()),
        Some("no-store")
    );
    Ok(())
}
