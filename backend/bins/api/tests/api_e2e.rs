#![allow(clippy::expect_used, clippy::unwrap_used, clippy::panic)]
//! End-to-end parity & security tests against the real Axum router (no live DB required).

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use async_trait::async_trait;
use axum::body::Body;
use axum::http::{header, Request, StatusCode};
use bytes::Bytes;
use chrono::{DateTime, NaiveDate, Utc};
use http_body_util::BodyExt;
use rust_decimal::Decimal;
use serde_json::{json, Value};
use tki_api::{build_app, AppDeps, ContentClusterLookup, MediaAssetLookup, ReadinessProbe};
use tki_audit::{AuditLogEntry, AuditRepository, AuditService, NewAuditEvent};
use tki_config::AppConfig;
use tki_content::{
    ArticleBlockRecord, ArticleDetail, ArticleSummary, BrochureRecord, CatalogSnapshot,
    ClusterDetail, ClusterGalleryItem, ClusterSummary, ContentRepository, ContentService,
    DestinationRecord, FacilityRecord, MarketingContactRecord, SiteSettingsRecord, UnitRecord,
    VideoRecord,
};
use tki_iam::domain::{ApiKeyRecord, RefreshTokenRecord};
use tki_iam::{hash_password, IamRepository, IamService, UserRecord};
use tki_inquiries::{InquiriesService, InquiryRecord, InquiryRepository, NewInquiry};
use tki_media::{AssetKind, AssetRecord, AssetRepository, MediaService, NewPendingAsset};
use tki_models3d::{
    Model3dRecord, Model3dRepository, ModelRoomRecord, Models3dService, UpsertModel3d, UpsertRoom,
    UpsertWalkableGrid, WalkableGridRecord,
};
use tki_storage::LocalStorage;
use tower::ServiceExt;
use uuid::Uuid;

struct MockProbe;
#[async_trait]
impl ReadinessProbe for MockProbe {
    async fn check_db(&self) -> Result<(), String> {
        Ok(())
    }
}

#[derive(Default)]
struct MockAudit(Mutex<Vec<NewAuditEvent>>);
#[async_trait]
impl AuditRepository for MockAudit {
    async fn append(&self, event: &NewAuditEvent) -> Result<(), String> {
        self.0.lock().expect("lock").push(event.clone());
        Ok(())
    }
    async fn list_recent(
        &self,
        _limit: i64,
        _before: Option<DateTime<Utc>>,
    ) -> Result<Vec<AuditLogEntry>, String> {
        let items = self.0.lock().expect("lock");
        Ok(items
            .iter()
            .rev()
            .map(|e| AuditLogEntry {
                id: Uuid::new_v4(),
                actor_id: e.actor_id,
                actor_type: e.actor_type.as_str().to_owned(),
                action: e.action.clone(),
                resource_type: e.resource_type.clone(),
                resource_id: e.resource_id.clone(),
                summary: e.summary.clone(),
                request_id: e.request_id.clone(),
                created_at: Utc::now(),
            })
            .collect())
    }
}

struct MockIam {
    admin: Mutex<UserRecord>,
    tokens: Mutex<HashMap<String, RefreshTokenRecord>>,
    api_keys: Mutex<HashMap<String, ApiKeyRecord>>,
}
#[async_trait]
impl IamRepository for MockIam {
    async fn find_user_by_email(&self, email: &str) -> Result<Option<UserRecord>, String> {
        let user = self.admin.lock().expect("lock").clone();
        Ok((email == user.email).then_some(user))
    }
    async fn find_user_by_id(&self, id: Uuid) -> Result<Option<UserRecord>, String> {
        let user = self.admin.lock().expect("lock").clone();
        Ok((id == user.id).then_some(user))
    }
    async fn insert_refresh_token(
        &self,
        id: Uuid,
        family_id: Uuid,
        user_id: Uuid,
        token_hash: &str,
        expires_at: DateTime<Utc>,
    ) -> Result<(), String> {
        self.tokens.lock().expect("lock").insert(
            token_hash.to_owned(),
            RefreshTokenRecord {
                id,
                family_id,
                user_id,
                expires_at,
                revoked_at: None,
            },
        );
        Ok(())
    }
    async fn find_refresh_token(
        &self,
        token_hash: &str,
    ) -> Result<Option<RefreshTokenRecord>, String> {
        Ok(self.tokens.lock().expect("lock").get(token_hash).cloned())
    }
    async fn revoke_refresh_token(&self, id: Uuid) -> Result<bool, String> {
        for rec in self.tokens.lock().expect("lock").values_mut() {
            if rec.id == id {
                if rec.revoked_at.is_some() {
                    return Ok(false);
                }
                rec.revoked_at = Some(Utc::now());
                return Ok(true);
            }
        }
        Ok(false)
    }
    async fn revoke_refresh_family(&self, family_id: Uuid) -> Result<(), String> {
        let cutoff = Utc::now() - chrono::Duration::seconds(60);
        for rec in self.tokens.lock().expect("lock").values_mut() {
            if rec.family_id == family_id {
                rec.revoked_at = Some(rec.revoked_at.map_or(cutoff, |t| t.min(cutoff)));
            }
        }
        Ok(())
    }
    async fn record_failed_login(
        &self,
        _user_id: Uuid,
        max_attempts: i32,
        lock_minutes: i64,
    ) -> Result<(), String> {
        let mut user = self.admin.lock().expect("lock");
        user.failed_login_count += 1;
        if user.failed_login_count >= max_attempts {
            user.locked_until = Some(Utc::now() + chrono::Duration::minutes(lock_minutes));
        }
        Ok(())
    }
    async fn reset_failed_logins(&self, _user_id: Uuid) -> Result<(), String> {
        let mut user = self.admin.lock().expect("lock");
        user.failed_login_count = 0;
        user.locked_until = None;
        Ok(())
    }
    async fn find_api_key_by_hash(&self, key_hash: &str) -> Result<Option<ApiKeyRecord>, String> {
        Ok(self.api_keys.lock().expect("lock").get(key_hash).cloned())
    }
    async fn touch_api_key(&self, _id: Uuid) -> Result<(), String> {
        Ok(())
    }
}

struct MockContentRepo;
#[async_trait]
impl ContentRepository for MockContentRepo {
    async fn load_site(&self) -> Result<Option<SiteSettingsRecord>, String> {
        Ok(None)
    }
    async fn upsert_site(&self, site: &SiteSettingsRecord) -> Result<SiteSettingsRecord, String> {
        Ok(site.clone())
    }
    async fn upsert_marketing_contact(
        &self,
        c: &MarketingContactRecord,
    ) -> Result<MarketingContactRecord, String> {
        Ok(c.clone())
    }
    async fn delete_marketing_contact(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_clusters_detailed(&self, _only: bool) -> Result<Vec<ClusterDetail>, String> {
        Ok(Vec::new())
    }
    async fn create_cluster(
        &self,
        i: &tki_content::domain::UpsertCluster,
    ) -> Result<ClusterSummary, String> {
        Ok(ClusterSummary {
            id: i.id,
            slug: i.slug.clone(),
            name: i.name.clone(),
            category: i.category.clone(),
            tagline: i.tagline.clone(),
            description: i.description.clone(),
            hero: i.hero.clone(),
            hero_asset_id: i.hero_asset_id,
            siteplan: i.siteplan.clone(),
            siteplan_asset_id: i.siteplan_asset_id,
            features: i.features.clone(),
            source: i.source.clone(),
            label: i.label.clone(),
            availability: i.availability.clone(),
            video: i.video.clone(),
            video_asset_id: i.video_asset_id,
            is_published: i.is_published,
            is_featured: i.is_featured,
            sort_order: i.sort_order,
        })
    }
    async fn update_cluster(
        &self,
        _i: &tki_content::domain::UpsertCluster,
    ) -> Result<Option<ClusterSummary>, String> {
        Ok(None)
    }
    async fn delete_cluster(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn replace_cluster_gallery(
        &self,
        _cluster_id: Uuid,
        items: &[ClusterGalleryItem],
    ) -> Result<Vec<ClusterGalleryItem>, String> {
        Ok(items.to_vec())
    }
    async fn create_unit(
        &self,
        _i: &tki_content::domain::UpsertUnit,
    ) -> Result<UnitRecord, String> {
        Err("unused".to_owned())
    }
    async fn update_unit(
        &self,
        _i: &tki_content::domain::UpsertUnit,
    ) -> Result<Option<UnitRecord>, String> {
        Ok(None)
    }
    async fn delete_unit(&self, _c: Uuid, _u: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_facilities(&self, _only: bool) -> Result<Vec<FacilityRecord>, String> {
        Ok(Vec::new())
    }
    async fn create_facility(
        &self,
        _i: &tki_content::domain::UpsertFacility,
    ) -> Result<FacilityRecord, String> {
        Err("unused".to_owned())
    }
    async fn update_facility(
        &self,
        _i: &tki_content::domain::UpsertFacility,
    ) -> Result<Option<FacilityRecord>, String> {
        Ok(None)
    }
    async fn delete_facility(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_destinations(&self, _f: Option<&str>) -> Result<Vec<DestinationRecord>, String> {
        Ok(Vec::new())
    }
    async fn list_articles_detailed(&self, _only: bool) -> Result<Vec<ArticleDetail>, String> {
        Ok(Vec::new())
    }
    async fn create_article(
        &self,
        _i: &tki_content::domain::UpsertArticle,
    ) -> Result<ArticleDetail, String> {
        Err("unused".to_owned())
    }
    async fn update_article(
        &self,
        _i: &tki_content::domain::UpsertArticle,
    ) -> Result<Option<ArticleDetail>, String> {
        Ok(None)
    }
    async fn delete_article(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_brochures(&self, _only: bool) -> Result<Vec<BrochureRecord>, String> {
        Ok(Vec::new())
    }
    async fn list_videos(&self, _only: bool) -> Result<Vec<VideoRecord>, String> {
        Ok(Vec::new())
    }
}

#[derive(Default)]
struct MockInquiries {
    items: Mutex<Vec<NewInquiry>>,
    last_assigned_to: Mutex<Option<Option<Uuid>>>,
}
#[async_trait]
impl InquiryRepository for MockInquiries {
    async fn insert(&self, inquiry: &NewInquiry) -> Result<(), String> {
        self.items.lock().expect("lock").push(inquiry.clone());
        Ok(())
    }
    async fn list(
        &self,
        _status: Option<&str>,
        _limit: i64,
        _before: Option<DateTime<Utc>>,
    ) -> Result<Vec<InquiryRecord>, String> {
        Ok(Vec::new())
    }
    async fn update_workflow(
        &self,
        id: Uuid,
        status: Option<&str>,
        assigned_to: Option<Option<Uuid>>,
        notes: Option<&str>,
    ) -> Result<Option<InquiryRecord>, String> {
        *self.last_assigned_to.lock().expect("lock") = assigned_to;
        let now = Utc::now();
        Ok(Some(InquiryRecord {
            id,
            created_at: now,
            updated_at: now,
            name: "Pengunjung".to_owned(),
            phone: "081234567890".to_owned(),
            email: String::new(),
            interest: "gardenville".to_owned(),
            request: "visit".to_owned(),
            message: "Pesan uji".to_owned(),
            consent_at: now,
            status: status.unwrap_or("contacted").to_owned(),
            assigned_to: assigned_to.flatten(),
            notes: notes.unwrap_or_default().to_owned(),
        }))
    }
}

#[derive(Default)]
struct MockAssets(Mutex<HashMap<Uuid, AssetRecord>>);
#[async_trait]
impl AssetRepository for MockAssets {
    async fn insert_pending(&self, a: &NewPendingAsset) -> Result<AssetRecord, String> {
        let now = Utc::now();
        let rec = AssetRecord {
            id: a.id,
            kind: a.kind.as_str().to_owned(),
            original_filename: a.original_filename.clone(),
            bucket: a.bucket.clone(),
            object_key: a.object_key.clone(),
            mime_type: a.mime_type.clone(),
            expected_size_bytes: a.expected_size_bytes,
            actual_size_bytes: None,
            sha256: None,
            width: None,
            height: None,
            status: "pending".to_owned(),
            metadata: json!({}),
            uploaded_by: a.uploaded_by,
            created_at: now,
            updated_at: now,
        };
        self.0.lock().expect("lock").insert(a.id, rec.clone());
        Ok(rec)
    }
    async fn find_by_id(&self, id: Uuid) -> Result<Option<AssetRecord>, String> {
        Ok(self.0.lock().expect("lock").get(&id).cloned())
    }
    async fn mark_active(
        &self,
        id: Uuid,
        actual_size_bytes: i64,
        sha256: &str,
        metadata: &Value,
    ) -> Result<Option<AssetRecord>, String> {
        let mut map = self.0.lock().expect("lock");
        let Some(rec) = map.get_mut(&id) else {
            return Ok(None);
        };
        rec.status = "active".to_owned();
        rec.actual_size_bytes = Some(actual_size_bytes);
        rec.sha256 = Some(sha256.to_owned());
        rec.metadata = metadata.clone();
        Ok(Some(rec.clone()))
    }
    async fn list(
        &self,
        _kind: Option<&str>,
        _status: Option<&str>,
        _limit: i64,
        _before: Option<DateTime<Utc>>,
    ) -> Result<Vec<AssetRecord>, String> {
        Ok(self.0.lock().expect("lock").values().cloned().collect())
    }
    async fn find_by_object_key(&self, key: &str) -> Result<Option<AssetRecord>, String> {
        Ok(self
            .0
            .lock()
            .expect("lock")
            .values()
            .find(|a| a.object_key == key)
            .cloned())
    }
    async fn soft_delete(&self, id: Uuid) -> Result<bool, String> {
        let mut map = self.0.lock().expect("lock");
        let Some(rec) = map.get_mut(&id) else {
            return Ok(false);
        };
        if rec.status == "deleted" {
            return Ok(false);
        }
        rec.status = "deleted".to_owned();
        Ok(true)
    }
}

#[derive(Default)]
struct MockModels3d {
    sample: Option<Model3dRecord>,
}
#[async_trait]
impl Model3dRepository for MockModels3d {
    async fn list(&self, only_published: bool) -> Result<Vec<Model3dRecord>, String> {
        Ok(self
            .sample
            .iter()
            .filter(|m| !only_published || m.is_published)
            .cloned()
            .collect())
    }
    async fn find_by_id(&self, id: Uuid) -> Result<Option<Model3dRecord>, String> {
        Ok(self.sample.clone().filter(|m| m.id == id))
    }
    async fn find_by_slug(&self, slug: &str) -> Result<Option<Model3dRecord>, String> {
        Ok(self.sample.clone().filter(|m| m.slug == slug))
    }
    async fn create(&self, _i: &UpsertModel3d) -> Result<Model3dRecord, String> {
        Err("unused".to_owned())
    }
    async fn update(&self, _i: &UpsertModel3d) -> Result<Option<Model3dRecord>, String> {
        Ok(None)
    }
    async fn set_published(&self, _id: Uuid, _p: bool) -> Result<Option<Model3dRecord>, String> {
        Ok(None)
    }
    async fn delete(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_rooms(&self, _id: Uuid) -> Result<Vec<ModelRoomRecord>, String> {
        Ok(Vec::new())
    }
    async fn replace_rooms(
        &self,
        _id: Uuid,
        _rooms: &[UpsertRoom],
    ) -> Result<Vec<ModelRoomRecord>, String> {
        Ok(Vec::new())
    }
    async fn get_walkable(&self, _id: Uuid) -> Result<Option<WalkableGridRecord>, String> {
        Ok(None)
    }
    async fn upsert_walkable(
        &self,
        _input: &UpsertWalkableGrid,
    ) -> Result<WalkableGridRecord, String> {
        Err("unused".to_owned())
    }
}

struct TestHarness {
    app: axum::Router,
    dir: std::path::PathBuf,
    iam_repo: Arc<MockIam>,
    inquiries_repo: Arc<MockInquiries>,
}

async fn setup_app() -> (axum::Router, std::path::PathBuf) {
    let h = setup_harness(
        vec!["super_admin".to_owned()],
        vec!["*".to_owned()],
        HashMap::new(),
    )
    .await;
    (h.app, h.dir)
}

async fn setup_harness(
    roles: Vec<String>,
    permissions: Vec<String>,
    api_keys: HashMap<String, ApiKeyRecord>,
) -> TestHarness {
    let temp_dir = std::env::temp_dir().join(format!("tki-e2e-{}", Uuid::new_v4()));
    let storage: Arc<dyn tki_storage::ObjectStorage> = Arc::new(
        LocalStorage::new(
            temp_dir.clone(),
            "0123456789abcdef0123456789abcdef".to_owned(),
            "http://127.0.0.1:3000".to_owned(),
            "local".to_owned(),
        )
        .await
        .expect("storage"),
    );

    let cfg = AppConfig::parse_with(|_| None).expect("default config");
    let audit = AuditService::new(Arc::new(MockAudit::default()));
    let admin = UserRecord {
        id: Uuid::new_v4(),
        email: "admin@tki.local".to_owned(),
        full_name: "Admin Uji".to_owned(),
        password_hash: hash_password("PasswordKuat123!").expect("hash"),
        is_active: true,
        token_version: 1,
        failed_login_count: 0,
        locked_until: None,
        roles,
        permissions,
    };
    let iam_repo = Arc::new(MockIam {
        admin: Mutex::new(admin),
        tokens: Mutex::new(HashMap::new()),
        api_keys: Mutex::new(api_keys),
    });
    let iam = IamService::new(
        Arc::clone(&iam_repo) as Arc<dyn IamRepository>,
        audit.clone(),
        &cfg.auth,
    );
    let content = ContentService::new(Arc::new(MockContentRepo), audit.clone());
    let gardenville_id = Uuid::new_v4();
    let date = NaiveDate::from_ymd_opt(2025, 2, 14).expect("valid date");
    content.set_snapshot(CatalogSnapshot {
        site_json: Bytes::from_static(br#"{"name":"Taman Kopo Indah"}"#),
        facilities_json: Bytes::from_static(br#"[]"#),
        clusters: vec![
            ClusterDetail {
                id: gardenville_id,
                slug: "gardenville".to_owned(),
                name: "Gardenville".to_owned(),
                category: "residential".to_owned(),
                tagline: "Hunian".to_owned(),
                description: "Deskripsi".to_owned(),
                hero: "hero".to_owned(),
                hero_asset_id: None,
                gallery: Vec::new(),
                captions: Vec::new(),
                gallery_items: Vec::new(),
                siteplan: None,
                siteplan_asset_id: None,
                features: Vec::new(),
                units: vec![UnitRecord {
                    id: Uuid::new_v4(),
                    cluster_id: gardenville_id,
                    slug: "elara".to_owned(),
                    name: "Elara".to_owned(),
                    building: Decimal::from(46),
                    land: Decimal::from(78),
                    building_label: None,
                    land_label: None,
                    bedrooms: 2,
                    bathrooms: 1,
                    bedrooms_label: None,
                    bathrooms_label: None,
                    carports: 1,
                    floors: 1,
                    note: None,
                    price_label: None,
                    image: "elara".to_owned(),
                    floorplan: Some("elara-denah".to_owned()),
                    image_asset_id: None,
                    floorplan_asset_id: None,
                    is_sold: false,
                    sort_order: 0,
                }],
                source: None,
                label: None,
                availability: None,
                sold_units: Vec::new(),
                video: None,
                video_asset_id: None,
                is_published: true,
                is_featured: true,
                sort_order: 0,
            },
            ClusterDetail {
                id: Uuid::new_v4(),
                slug: "pinewood-soho".to_owned(),
                name: "S.O.H.O. Pinewood".to_owned(),
                category: "commercial".to_owned(),
                tagline: "Komersial".to_owned(),
                description: "Deskripsi".to_owned(),
                hero: "hero".to_owned(),
                hero_asset_id: None,
                gallery: Vec::new(),
                captions: Vec::new(),
                gallery_items: Vec::new(),
                siteplan: None,
                siteplan_asset_id: None,
                features: Vec::new(),
                units: Vec::new(),
                source: None,
                label: None,
                availability: None,
                sold_units: Vec::new(),
                video: None,
                video_asset_id: None,
                is_published: true,
                is_featured: true,
                sort_order: 1,
            },
        ],
        articles: vec![ArticleDetail {
            id: Uuid::new_v4(),
            slug: "artikel-uji".to_owned(),
            title: "Artikel Uji".to_owned(),
            date,
            category: "berita".to_owned(),
            image: "img".to_owned(),
            image_asset_id: None,
            excerpt: "Ringkasan".to_owned(),
            blocks: vec![ArticleBlockRecord {
                block_type: "paragraph".to_owned(),
                text: "Isi lengkap".to_owned(),
            }],
            source: None,
            external_source_url: None,
            focal_position: None,
            editorial_slot: None,
            reading_minutes: 2,
            is_published: true,
            updated_at: Utc::now(),
        }],
        article_summaries: vec![ArticleSummary {
            id: Uuid::new_v4(),
            slug: "artikel-uji".to_owned(),
            title: "Artikel Uji".to_owned(),
            date,
            category: "berita".to_owned(),
            image: "img".to_owned(),
            image_asset_id: None,
            excerpt: "Ringkasan".to_owned(),
            source: None,
            external_source_url: None,
            focal_position: None,
            editorial_slot: None,
            reading_minutes: 2,
            is_published: true,
        }],
        brochures: Vec::new(),
        videos: Vec::new(),
        destinations: Vec::new(),
        landmarks: Vec::new(),
        faqs: Vec::new(),
        redirects: Vec::new(),
        handover_chapters: Vec::new(),
        estate_gallery: Vec::new(),
        page_heroes: Vec::new(),
        map_pins: Vec::new(),
        page_sections: Vec::new(),
    });
    let inquiries_repo = Arc::new(MockInquiries::default());
    let inquiries = InquiriesService::new(
        Arc::clone(&inquiries_repo) as Arc<dyn InquiryRepository>,
        Arc::new(ContentClusterLookup(content.clone())),
        audit.clone(),
    );
    let media = MediaService::new(
        Arc::new(MockAssets::default()),
        Arc::clone(&storage),
        audit.clone(),
        &cfg.storage,
    );
    let now = Utc::now();
    let models3d = Models3dService::new(
        Arc::new(MockModels3d {
            sample: Some(Model3dRecord {
                id: Uuid::new_v4(),
                slug: "elara-1".to_owned(),
                title: "Elara Lantai 1".to_owned(),
                cluster_slug: Some("gardenville".to_owned()),
                unit_slug: Some("elara".to_owned()),
                kind: "interior".to_owned(),
                floor_level: 1,
                format: "tki_bin_v1".to_owned(),
                version: 1,
                width_m: Some(Decimal::new(65, 1)),
                depth_m: Some(Decimal::new(120, 1)),
                mesh_asset_id: None,
                packed_mesh_asset_id: None,
                light_asset_id: None,
                mobile_asset_id: None,
                mood_asset_id: None,
                is_published: true,
                metadata: json!({}),
                created_at: now,
                updated_at: now,
            }),
        }),
        Arc::new(MediaAssetLookup(media.clone())),
        audit.clone(),
    );

    let app = build_app(AppDeps {
        config: cfg,
        probe: Arc::new(MockProbe),
        storage,
        audit,
        iam,
        content,
        inquiries,
        media,
        models3d,
        residents: None,
    });
    TestHarness {
        app,
        dir: temp_dir,
        iam_repo,
        inquiries_repo,
    }
}

async fn read_json(res: axum::response::Response) -> Value {
    let bytes = res.into_body().collect().await.expect("body").to_bytes();
    serde_json::from_slice(&bytes).expect("json")
}

#[tokio::test]
async fn health_cors_and_content_parity() {
    let (app, dir) = setup_app().await;

    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/health")
                .header(header::ORIGIN, "http://localhost:4321")
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::OK);
    assert_eq!(
        res.headers()
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .and_then(|v| v.to_str().ok()),
        Some("http://localhost:4321")
    );
    assert_eq!(
        read_json(res).await,
        json!({ "status": "ok", "service": "taman-kopo-indah-api", "check": "liveness" })
    );

    // Unrelated origin gets no CORS header
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/health")
                .header(header::ORIGIN, "https://unrelated.example")
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::OK);
    assert!(res
        .headers()
        .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
        .is_none());

    // Commercial filter & cache header
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/clusters?category=commercial")
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::OK);
    assert_eq!(
        res.headers()
            .get(header::CACHE_CONTROL)
            .and_then(|v| v.to_str().ok()),
        Some("public, max-age=60")
    );
    let clusters = read_json(res).await;
    assert_eq!(clusters.as_array().expect("arr").len(), 1);

    // Unit detail
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/clusters/gardenville/units/elara")
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::OK);
    assert_eq!(read_json(res).await["unit"]["name"], "Elara");

    // Articles list strips blocks, detail includes blocks
    let list_json = read_json(
        app.clone()
            .oneshot(
                Request::builder()
                    .uri("/api/articles")
                    .body(Body::empty())
                    .expect("req"),
            )
            .await
            .expect("res"),
    )
    .await;
    assert!(list_json[0].get("blocks").is_none());
    let detail_json = read_json(
        app.clone()
            .oneshot(
                Request::builder()
                    .uri("/api/articles/artikel-uji")
                    .body(Body::empty())
                    .expect("req"),
            )
            .await
            .expect("res"),
    )
    .await;
    assert_eq!(detail_json["blocks"].as_array().expect("blocks").len(), 1);

    // 404 parity
    let res = app
        .oneshot(
            Request::builder()
                .uri("/api/clusters/not-a-cluster")
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::NOT_FOUND);

    drop(tokio::fs::remove_dir_all(&dir).await);
}

#[tokio::test]
async fn inquiries_validation_privacy_and_rate_limit() {
    let (app, dir) = setup_app().await;
    let inquiry = json!({
        "name": "Pengunjung Uji",
        "phone": "081234567890",
        "email": "test@example.com",
        "interest": "gardenville",
        "request": "visit",
        "message": "Saya ingin menjadwalkan kunjungan rumah contoh.",
        "consent": true,
        "website": ""
    });

    // GET /api/inquiries stays 404
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/inquiries")
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::NOT_FOUND);

    for i in 0..5 {
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/inquiries")
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(inquiry.to_string()))
                    .expect("req"),
            )
            .await
            .expect("res");
        assert_eq!(res.status(), StatusCode::CREATED, "request {i}");
        assert_eq!(
            res.headers()
                .get(header::CACHE_CONTROL)
                .and_then(|v| v.to_str().ok()),
            Some("no-store")
        );
        let body = read_json(res).await;
        assert!(body.get("id").is_some());
        assert!(body.get("phone").is_none());
    }

    // 6th request hits 429
    let res = app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/inquiries")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(inquiry.to_string()))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::TOO_MANY_REQUESTS);

    drop(tokio::fs::remove_dir_all(&dir).await);
}

#[tokio::test]
async fn auth_rbac_and_local_3d_upload_pipeline() {
    let (app, dir) = setup_app().await;

    // Admin endpoint rejects anonymous access
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/api/v1/admin/audit-logs")
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::UNAUTHORIZED);

    // Login as super_admin
    let login_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/login")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "email": "admin@tki.local", "password": "PasswordKuat123!" })
                        .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(login_res.status(), StatusCode::OK);
    let login_json = read_json(login_res).await;
    let token = login_json["access_token"]
        .as_str()
        .expect("token")
        .to_owned();

    // Build a valid minimal tki_bin_v1 mesh (3 vertices, 1 triangle, 1 hull point)
    let mut mesh = Vec::new();
    mesh.extend_from_slice(&3_u32.to_le_bytes());
    mesh.extend_from_slice(&3_u32.to_le_bytes());
    mesh.extend_from_slice(&0_u32.to_le_bytes());
    mesh.resize(12 + 3 * 14, 0);
    mesh.extend_from_slice(&0_u16.to_le_bytes());
    mesh.extend_from_slice(&1_u16.to_le_bytes());
    mesh.extend_from_slice(&2_u16.to_le_bytes());
    mesh.extend_from_slice(&[0_u8; 6]);

    // Step 1: Presign upload
    let presign_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/admin/media/presign-upload")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "kind": AssetKind::Model3dMesh,
                        "filename": "flora-test.bin",
                        "mime_type": "application/octet-stream",
                        "size_bytes": mesh.len()
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(presign_res.status(), StatusCode::CREATED);
    let presign_json = read_json(presign_res).await;
    let asset_id = presign_json["asset"]["id"]
        .as_str()
        .expect("asset id")
        .to_owned();
    let upload_url = presign_json["upload_url"].as_str().expect("url");
    let upload_path = upload_url
        .strip_prefix("http://127.0.0.1:3000")
        .expect("local path");

    // Step 2: Upload bytes directly to HMAC-signed local endpoint
    let put_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri(upload_path)
                .header(header::CONTENT_TYPE, "application/octet-stream")
                .body(Body::from(mesh))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(put_res.status(), StatusCode::OK);

    // Step 3: Complete upload triggers binary header validation & activates asset
    let complete_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri(format!("/api/v1/admin/media/{asset_id}/complete"))
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(complete_res.status(), StatusCode::OK);
    let completed = read_json(complete_res).await;
    assert_eq!(completed["asset"]["status"], "active");
    assert_eq!(completed["asset"]["metadata"]["format"], "tki_bin_v1");
    assert_eq!(completed["asset"]["metadata"]["vertices"], 3);

    // Audit log captured login + presign + complete
    let audit_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/admin/audit-logs")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(audit_res.status(), StatusCode::OK);
    assert!(
        read_json(audit_res).await["items"]
            .as_array()
            .expect("items")
            .len()
            >= 3
    );

    // Dashboard stats endpoint returns structured KPIs
    let stats_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/admin/dashboard/stats")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(stats_res.status(), StatusCode::OK);
    assert_eq!(
        stats_res
            .headers()
            .get(header::X_FRAME_OPTIONS)
            .and_then(|v| v.to_str().ok()),
        Some("DENY")
    );
    assert_eq!(
        stats_res
            .headers()
            .get(header::CACHE_CONTROL)
            .and_then(|v| v.to_str().ok()),
        Some("no-store")
    );

    // CSRF Origin guard rejects mutating cookie request from untrusted origin
    let csrf_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/logout")
                .header(header::COOKIE, "tki_access=abc")
                .header(header::ORIGIN, "https://evil.example")
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(csrf_res.status(), StatusCode::FORBIDDEN);

    // Refresh token rotation + reuse detection revokes entire family
    let rt1 = login_json["refresh_token"].as_str().expect("rt1");
    let ref1 = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/refresh")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(json!({ "refresh_token": rt1 }).to_string()))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(ref1.status(), StatusCode::OK);
    let rt2 = read_json(ref1).await["refresh_token"]
        .as_str()
        .expect("rt2")
        .to_owned();

    // Replaying revoked rt1 immediately (< 5s grace window) returns 409 Conflict
    // so multi-tab concurrent refreshes do not wipe the active session family (#68).
    let replay = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/refresh")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(json!({ "refresh_token": rt1 }).to_string()))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(replay.status(), StatusCode::CONFLICT);

    // rt2 in the same family remains valid during the race grace window!
    let rt2_after = app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/refresh")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(json!({ "refresh_token": rt2 }).to_string()))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(rt2_after.status(), StatusCode::OK);

    drop(tokio::fs::remove_dir_all(&dir).await);
}

#[tokio::test]
async fn account_locks_after_five_failed_logins() {
    let (app, dir) = setup_app().await;
    for i in 0..5 {
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/auth/login")
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(
                        json!({ "email": "admin@tki.local", "password": "SalahPassword!" })
                            .to_string(),
                    ))
                    .expect("req"),
            )
            .await
            .expect("res");
        assert_eq!(res.status(), StatusCode::UNAUTHORIZED, "attempt {i}");
    }
    // Even with correct password, account is locked (429)
    let res = app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/login")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "email": "admin@tki.local", "password": "PasswordKuat123!" })
                        .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::TOO_MANY_REQUESTS);

    drop(tokio::fs::remove_dir_all(&dir).await);
}

#[tokio::test]
async fn defensive_security_regression_checks() {
    let (app, dir) = setup_app().await;

    // 1. Private storage prefixes and path traversal cannot be fetched anonymously.
    for path in [
        "/api/v1/storage/local/public/cctv/clips/private.mp4",
        "/api/v1/storage/local/public/other/secret.pdf",
        "/api/v1/storage/local/public/..%2F..%2F.env",
    ] {
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri(path)
                    .body(Body::empty())
                    .expect("req"),
            )
            .await
            .expect("res");
        assert_eq!(res.status(), StatusCode::NOT_FOUND, "path {path}");
    }

    // 2. Oversized JSON payload (> 2 MiB) is rejected with 413.
    let huge = vec![b'a'; 2 * 1024 * 1024 + 1024];
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/inquiries")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(huge))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(
        res.headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok()),
        Some("application/json; charset=utf-8")
    );
    assert_eq!(
        res.headers()
            .get(header::CONTENT_SECURITY_POLICY)
            .and_then(|v| v.to_str().ok()),
        Some("default-src 'none'; frame-ancestors 'none'")
    );

    // 2b. Malformed JSON returns standardized JSON ErrorBody (no plain-text parser leak).
    let bad_json = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/inquiries")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from("{not-json"))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(bad_json.status(), StatusCode::BAD_REQUEST);
    assert_eq!(
        bad_json
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok()),
        Some("application/json; charset=utf-8")
    );
    assert_eq!(
        read_json(bad_json).await["message"],
        "Format JSON tidak valid."
    );

    // 3. Unknown extra fields on login DTO are rejected (deny_unknown_fields).
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/login")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "email": "admin@tki.local", "password": "x", "role": "super_admin" })
                        .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        res.headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok()),
        Some("application/json; charset=utf-8")
    );

    // 4. Honeypot spam submission is rejected with 400.
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/inquiries")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "name": "Bot Uji",
                        "phone": "081234567890",
                        "email": "bot@example.com",
                        "interest": "gardenville",
                        "request": "visit",
                        "message": "Pesan otomatis dari bot pengujian keamanan.",
                        "consent": true,
                        "website": "https://spam.example"
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::BAD_REQUEST);

    // 5. Missing Origin on cookie-authenticated mutation is rejected by CSRF guard (403).
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/admin/facilities")
                .header(header::COOKIE, "tki_access=fake")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from("{}"))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::FORBIDDEN);

    // 5b. Cookie-session refresh rejects evil Origin even with fake Authorization header (403).
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/refresh")
                .header(header::COOKIE, "tki_refresh=fake")
                .header(header::ORIGIN, "https://evil.example")
                .header(header::AUTHORIZATION, "FakeBypass")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from("{}"))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::FORBIDDEN);

    // 6. X-Forwarded-For spoofing does NOT bypass inquiry rate limit when TRUST_PROXY=false.
    // Note: steps 2 (413), 2b (400 malformed JSON), and 4 (400 honeypot) already consumed
    // 3 of the 5/min quota slots BEFORE JSON parsing (anti-DoS ordering).
    for i in 0..2 {
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/inquiries")
                    .header("x-forwarded-for", format!("198.51.100.{i}"))
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(
                        json!({
                            "name": "Spoof Test",
                            "phone": "081234567890",
                            "email": "",
                            "interest": "gardenville",
                            "request": "visit",
                            "message": "Uji spoof header forwarded for pengujian rate limit.",
                            "consent": true
                        })
                        .to_string(),
                    ))
                    .expect("req"),
            )
            .await
            .expect("res");
        assert_eq!(res.status(), StatusCode::CREATED, "inquiry {i}");
    }
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/inquiries")
                .header("x-forwarded-for", "198.51.100.99")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "name": "Spoof Test",
                        "phone": "081234567890",
                        "email": "",
                        "interest": "gardenville",
                        "request": "visit",
                        "message": "Uji spoof header forwarded for harus kena 429.",
                        "consent": true
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::TOO_MANY_REQUESTS);

    // 7. Active web MIME types (SVG/HTML) blocked on presign; spoofed PNG bytes rejected & deleted.
    let login_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/login")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "email": "admin@tki.local", "password": "PasswordKuat123!" })
                        .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    let token = read_json(login_res).await["access_token"]
        .as_str()
        .expect("token")
        .to_owned();

    for mime in ["image/svg+xml", "text/html"] {
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/admin/media/presign-upload")
                    .header(header::AUTHORIZATION, format!("Bearer {token}"))
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(
                        json!({
                            "kind": "other",
                            "filename": "payload.svg",
                            "mime_type": mime,
                            "size_bytes": 64
                        })
                        .to_string(),
                    ))
                    .expect("req"),
            )
            .await
            .expect("res");
        assert_eq!(res.status(), StatusCode::BAD_REQUEST, "mime {mime}");
    }

    let fake_png = b"<script>alert(1)</script>".to_vec();
    let presign_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/admin/media/presign-upload")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "kind": "image",
                        "filename": "evil.png",
                        "mime_type": "image/png",
                        "size_bytes": fake_png.len()
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(presign_res.status(), StatusCode::CREATED);
    let presign_json = read_json(presign_res).await;
    let asset_id = presign_json["asset"]["id"].as_str().expect("id");
    let object_key = presign_json["asset"]["object_key"].as_str().expect("key");
    let upload_path = presign_json["upload_url"]
        .as_str()
        .expect("url")
        .strip_prefix("http://127.0.0.1:3000")
        .expect("local");

    let put_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri(upload_path)
                .header(header::CONTENT_TYPE, "image/png")
                .body(Body::from(fake_png))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(put_res.status(), StatusCode::OK);

    let complete_res = app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri(format!("/api/v1/admin/media/{asset_id}/complete"))
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(complete_res.status(), StatusCode::BAD_REQUEST);
    assert!(
        !dir.join(object_key).exists(),
        "spoofed file must be purged"
    );

    drop(tokio::fs::remove_dir_all(&dir).await);
}

#[tokio::test]
async fn production_mode_hides_api_docs_and_sets_hsts() {
    let dir = std::env::temp_dir().join(format!("tki-e2e-prod-{}", Uuid::new_v4()));
    let storage: Arc<dyn tki_storage::ObjectStorage> = Arc::new(
        LocalStorage::new(
            dir.clone(),
            "prod-storage-0123456789abcdef0123456789".to_owned(),
            "https://api.example.com".to_owned(),
            "prod".to_owned(),
        )
        .await
        .expect("storage"),
    );
    let cfg = AppConfig::parse_with(|key| match key {
        "APP_ENV" => Some("production".to_owned()),
        "JWT_SECRET" => Some("prod-jwt-0123456789abcdef0123456789".to_owned()),
        "LOCAL_STORAGE_SIGNING_SECRET" => {
            Some("prod-storage-0123456789abcdef0123456789".to_owned())
        }
        "FRONTEND_ORIGIN" => Some("https://tamankopoindah.co.id".to_owned()),
        _ => None,
    })
    .expect("prod config");
    let audit = AuditService::new(Arc::new(MockAudit::default()));
    let admin = UserRecord {
        id: Uuid::new_v4(),
        email: "admin@tki.local".to_owned(),
        full_name: "Admin Uji".to_owned(),
        password_hash: "unused".to_owned(),
        is_active: true,
        token_version: 1,
        failed_login_count: 0,
        locked_until: None,
        roles: vec!["super_admin".to_owned()],
        permissions: vec!["*".to_owned()],
    };
    let iam = IamService::new(
        Arc::new(MockIam {
            admin: Mutex::new(admin),
            tokens: Mutex::new(HashMap::new()),
            api_keys: Mutex::new(HashMap::new()),
        }),
        audit.clone(),
        &cfg.auth,
    );
    let content = ContentService::new(Arc::new(MockContentRepo), audit.clone());
    let inquiries = InquiriesService::new(
        Arc::new(MockInquiries::default()),
        Arc::new(ContentClusterLookup(content.clone())),
        audit.clone(),
    );
    let media = MediaService::new(
        Arc::new(MockAssets::default()),
        Arc::clone(&storage),
        audit.clone(),
        &cfg.storage,
    );
    let models3d = Models3dService::new(
        Arc::new(MockModels3d::default()),
        Arc::new(MediaAssetLookup(media.clone())),
        audit.clone(),
    );
    let app = build_app(AppDeps {
        config: cfg,
        probe: Arc::new(MockProbe),
        storage,
        audit,
        iam,
        content,
        inquiries,
        media,
        models3d,
        residents: None,
    });

    for doc_path in ["/api/docs", "/api-docs/openapi.json"] {
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri(doc_path)
                    .body(Body::empty())
                    .expect("req"),
            )
            .await
            .expect("res");
        assert_eq!(res.status(), StatusCode::NOT_FOUND, "path {doc_path}");
        assert_eq!(
            res.headers()
                .get(header::STRICT_TRANSPORT_SECURITY)
                .and_then(|v| v.to_str().ok()),
            Some("max-age=31536000")
        );
    }

    drop(tokio::fs::remove_dir_all(&dir).await);
}

#[tokio::test]
async fn local_upload_rejects_bad_sig_and_size_tampering_before_buffering() {
    let (app, dir) = setup_app().await;

    // 0. Zero-byte PUT returns 400 Bad Request (not 413 Payload Too Large).
    let zero_put = app
        .clone()
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri("/api/v1/storage/local/object/images/empty.png?expires=0&ct=image%2Fpng&sz=0&sig=bad")
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(zero_put.status(), StatusCode::BAD_REQUEST);

    // 1. Unauthenticated PUT with huge declared Content-Length & invalid sig fails fast with 401.
    let bad_put = app
        .clone()
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri("/api/v1/storage/local/object/images/evil.png?expires=0&ct=image%2Fpng&sz=100&sig=bad")
                .header(header::CONTENT_LENGTH, "104857600")
                .body(Body::from(b"tiny".to_vec()))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(bad_put.status(), StatusCode::UNAUTHORIZED);

    // 2. Presign for exact size 8 bytes; tampering sz= or sending wrong body length is rejected.
    let login_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/login")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "email": "admin@tki.local", "password": "PasswordKuat123!" })
                        .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    let token = read_json(login_res).await["access_token"]
        .as_str()
        .expect("token")
        .to_owned();

    let zero_presign = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/admin/media/presign-upload")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "kind": "image",
                        "filename": "empty.png",
                        "mime_type": "image/png",
                        "size_bytes": 0
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(zero_presign.status(), StatusCode::BAD_REQUEST);

    let presign_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/admin/media/presign-upload")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "kind": "image",
                        "filename": "small.png",
                        "mime_type": "image/png",
                        "size_bytes": 8
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(presign_res.status(), StatusCode::CREATED);
    let upload_url = read_json(presign_res).await["upload_url"]
        .as_str()
        .expect("url")
        .to_owned();
    let upload_path = upload_url
        .strip_prefix("http://127.0.0.1:3000")
        .expect("local");

    // Tamper sz=8 -> sz=999
    let tampered = upload_path.replace("sz=8", "sz=999");
    let tamper_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri(tampered)
                .body(Body::from(vec![0_u8; 8]))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(tamper_res.status(), StatusCode::UNAUTHORIZED);

    // Valid signature, oversized body (16 bytes instead of signed 8)
    let oversize_res = app
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri(upload_path)
                .body(Body::from(vec![0_u8; 16]))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(oversize_res.status(), StatusCode::PAYLOAD_TOO_LARGE);

    drop(tokio::fs::remove_dir_all(&dir).await);
}

#[tokio::test]
async fn round3_to_5_security_regressions() {
    let (app, dir) = setup_app().await;

    // H1: Oversized password (> 256 bytes) rejected immediately with 401.
    let huge_pw = "a".repeat(2048);
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/login")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "email": "admin@tki.local", "password": huge_pw }).to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::UNAUTHORIZED);

    // H2: Null byte in inquiry text rejected with 400 (prevents Postgres 22021 500).
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/inquiries")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "name": "Pengunjung\0Uji",
                        "phone": "081234567890",
                        "email": "ok@example.com",
                        "interest": "gardenville",
                        "request": "visit",
                        "message": "Pesan pengujian karakter null byte yang aman.",
                        "consent": true
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::BAD_REQUEST);

    // H4: Forged invalid X-Request-ID is replaced with a fresh valid UUID v4.
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/health")
                .header("x-request-id", "forged value with spaces!!!")
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::OK);
    let req_id = res
        .headers()
        .get("x-request-id")
        .and_then(|v| v.to_str().ok())
        .expect("request id");
    assert!(Uuid::parse_str(req_id).is_ok(), "got {req_id}");

    // M1: Admin login + `javascript:` URL blocked on site settings and cluster video.
    let login_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/login")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "email": "admin@tki.local", "password": "PasswordKuat123!" })
                        .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    let token = read_json(login_res).await["access_token"]
        .as_str()
        .expect("token")
        .to_owned();

    let xss_site = app
        .clone()
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri("/api/v1/admin/site")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "name": "Taman Kopo Indah",
                        "tagline": "Tag",
                        "phone": "0225400000",
                        "phoneHref": "+62225400000",
                        "email": "info@tki.co.id",
                        "address": "Bandung",
                        "hours": ["08:00-17:00"],
                        "instagram": "javascript:alert(1)",
                        "maps": "https://maps.google.com",
                        "marketing": []
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(xss_site.status(), StatusCode::BAD_REQUEST);

    // M2: Parameterized active MIME (`text/html; charset=utf-8`) blocked on presign.
    let mime_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/admin/media/presign-upload")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "kind": "other",
                        "filename": "page.txt",
                        "mime_type": "text/html; charset=utf-8",
                        "size_bytes": 16
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(mime_res.status(), StatusCode::BAD_REQUEST);

    drop(tokio::fs::remove_dir_all(&dir).await);
}

fn minimal_valid_mesh() -> Vec<u8> {
    let mut mesh = Vec::new();
    mesh.extend_from_slice(&3_u32.to_le_bytes());
    mesh.extend_from_slice(&3_u32.to_le_bytes());
    mesh.extend_from_slice(&0_u32.to_le_bytes());
    mesh.resize(12 + 3 * 14, 0);
    mesh.extend_from_slice(&0_u16.to_le_bytes());
    mesh.extend_from_slice(&1_u16.to_le_bytes());
    mesh.extend_from_slice(&2_u16.to_le_bytes());
    mesh.extend_from_slice(&[0_u8; 6]);
    mesh
}

async fn login_admin(app: &axum::Router) -> Value {
    let login_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/login")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "email": "admin@tki.local", "password": "PasswordKuat123!" })
                        .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(login_res.status(), StatusCode::OK);
    read_json(login_res).await
}

#[tokio::test]
async fn assigned_to_null_unassigns_inquiry_pic() {
    let h = setup_harness(
        vec!["super_admin".to_owned()],
        vec!["*".to_owned()],
        HashMap::new(),
    )
    .await;
    let token = login_admin(&h.app).await["access_token"]
        .as_str()
        .expect("token")
        .to_owned();
    let inq_id = Uuid::new_v4();

    let res = h
        .app
        .clone()
        .oneshot(
            Request::builder()
                .method("PATCH")
                .uri(format!("/api/v1/admin/inquiries/{inq_id}"))
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(json!({ "assigned_to": null }).to_string()))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::OK);
    assert_eq!(
        *h.inquiries_repo.last_assigned_to.lock().expect("lock"),
        Some(None),
        "JSON null must map to Some(None) to unassign PIC"
    );
    assert!(read_json(res).await["assigned_to"].is_null());

    drop(tokio::fs::remove_dir_all(&h.dir).await);
}

#[tokio::test]
async fn local_put_rejects_replay_after_asset_becomes_active() {
    let (app, dir) = setup_app().await;
    let token = login_admin(&app).await["access_token"]
        .as_str()
        .expect("token")
        .to_owned();
    let mesh = minimal_valid_mesh();

    let presign_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/admin/media/presign-upload")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "kind": AssetKind::Model3dMesh,
                        "filename": "replay.bin",
                        "mime_type": "application/octet-stream",
                        "size_bytes": mesh.len()
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(presign_res.status(), StatusCode::CREATED);
    let presign_json = read_json(presign_res).await;
    let asset_id = presign_json["asset"]["id"].as_str().expect("id");
    let upload_path = presign_json["upload_url"]
        .as_str()
        .expect("url")
        .strip_prefix("http://127.0.0.1:3000")
        .expect("local");

    let first_put = app
        .clone()
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri(upload_path)
                .body(Body::from(mesh.clone()))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(first_put.status(), StatusCode::OK);

    let complete_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri(format!("/api/v1/admin/media/{asset_id}/complete"))
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(complete_res.status(), StatusCode::OK);

    let replay_put = app
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri(upload_path)
                .body(Body::from(mesh))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(replay_put.status(), StatusCode::CONFLICT);

    drop(tokio::fs::remove_dir_all(&dir).await);
}

#[tokio::test]
async fn soft_delete_hides_asset_from_public_local_storage() {
    let (app, dir) = setup_app().await;
    let token = login_admin(&app).await["access_token"]
        .as_str()
        .expect("token")
        .to_owned();
    let mesh = minimal_valid_mesh();

    let presign_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/admin/media/presign-upload")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "kind": AssetKind::Model3dMesh,
                        "filename": "public-check.bin",
                        "mime_type": "application/octet-stream",
                        "size_bytes": mesh.len()
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    let presign_json = read_json(presign_res).await;
    let asset_id = presign_json["asset"]["id"].as_str().expect("id");
    let object_key = presign_json["asset"]["object_key"].as_str().expect("key");
    let upload_path = presign_json["upload_url"]
        .as_str()
        .expect("url")
        .strip_prefix("http://127.0.0.1:3000")
        .expect("local");

    let put_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri(upload_path)
                .body(Body::from(mesh))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(put_res.status(), StatusCode::OK);

    let complete_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri(format!("/api/v1/admin/media/{asset_id}/complete"))
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(complete_res.status(), StatusCode::OK);

    let public_before = app
        .clone()
        .oneshot(
            Request::builder()
                .uri(format!("/api/v1/storage/local/public/{object_key}"))
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(public_before.status(), StatusCode::OK);

    let delete_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("DELETE")
                .uri(format!("/api/v1/admin/media/{asset_id}"))
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(delete_res.status(), StatusCode::NO_CONTENT);

    let public_after = app
        .oneshot(
            Request::builder()
                .uri(format!("/api/v1/storage/local/public/{object_key}"))
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(public_after.status(), StatusCode::NOT_FOUND);

    drop(tokio::fs::remove_dir_all(&dir).await);
}

#[tokio::test]
async fn device_cctv_api_key_restricted_to_cctv_clip_and_denied_delete() {
    let raw_key = "tki_device_cctv_test_key_001";
    let mut keys = HashMap::new();
    keys.insert(
        tki_iam::hash_secret_token(raw_key),
        ApiKeyRecord {
            id: Uuid::new_v4(),
            name: "Kamera Gerbang".to_owned(),
            scopes: vec![
                "media:read".to_owned(),
                "media:write".to_owned(),
                "cctv:ingest".to_owned(),
            ],
            is_active: true,
            expires_at: None,
        },
    );
    let h = setup_harness(vec!["super_admin".to_owned()], vec!["*".to_owned()], keys).await;

    let deny_image = h
        .app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/admin/media/presign-upload")
                .header("x-api-key", raw_key)
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "kind": "image",
                        "filename": "hijack.png",
                        "mime_type": "image/png",
                        "size_bytes": 64
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(deny_image.status(), StatusCode::FORBIDDEN);

    let allow_cctv = h
        .app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/admin/media/presign-upload")
                .header("x-api-key", raw_key)
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "kind": "cctv_clip",
                        "filename": "gate-01.mp4",
                        "mime_type": "video/mp4",
                        "size_bytes": 1024
                    })
                    .to_string(),
                ))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(allow_cctv.status(), StatusCode::CREATED);
    let asset_id = read_json(allow_cctv).await["asset"]["id"]
        .as_str()
        .expect("id")
        .to_owned();

    let deny_delete = h
        .app
        .oneshot(
            Request::builder()
                .method("DELETE")
                .uri(format!("/api/v1/admin/media/{asset_id}"))
                .header("x-api-key", raw_key)
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(deny_delete.status(), StatusCode::FORBIDDEN);

    drop(tokio::fs::remove_dir_all(&h.dir).await);
}

#[tokio::test]
async fn dashboard_stats_scoped_for_media_manager_role() {
    let h = setup_harness(
        vec!["media_manager".to_owned()],
        vec!["media:read".to_owned(), "media:write".to_owned()],
        HashMap::new(),
    )
    .await;
    let token = login_admin(&h.app).await["access_token"]
        .as_str()
        .expect("token")
        .to_owned();

    let res = h
        .app
        .oneshot(
            Request::builder()
                .uri("/api/v1/admin/dashboard/stats")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(res.status(), StatusCode::OK);
    let stats = read_json(res).await;
    assert_eq!(stats["clustersCount"], 0);
    assert_eq!(stats["articlesCount"], 0);
    assert_eq!(stats["inquiriesTotalCount"], 0);
    assert!(stats["recentAuditLogs"].as_array().expect("arr").is_empty());

    drop(tokio::fs::remove_dir_all(&h.dir).await);
}

#[tokio::test]
async fn json_float_dimensions_and_delayed_refresh_revokes_family() {
    let h = setup_harness(
        vec!["super_admin".to_owned()],
        vec!["*".to_owned()],
        HashMap::new(),
    )
    .await;

    let unit_json = read_json(
        h.app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/clusters/gardenville/units/elara")
                    .body(Body::empty())
                    .expect("req"),
            )
            .await
            .expect("res"),
    )
    .await;
    assert!(unit_json["unit"]["building"].is_number());
    assert!(unit_json["unit"]["land"].is_number());

    let model_json = read_json(
        h.app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/v1/models3d/elara-1")
                    .body(Body::empty())
                    .expect("req"),
            )
            .await
            .expect("res"),
    )
    .await;
    assert!(model_json["model"]["width_m"].is_number());
    assert!(model_json["model"]["depth_m"].is_number());

    let login = login_admin(&h.app).await;
    let rt1 = login["refresh_token"].as_str().expect("rt1").to_owned();
    let ref1 = h
        .app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/refresh")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(json!({ "refresh_token": rt1 }).to_string()))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(ref1.status(), StatusCode::OK);
    let rt2 = read_json(ref1).await["refresh_token"]
        .as_str()
        .expect("rt2")
        .to_owned();

    // Push rt1's revoked_at beyond the 5-second concurrent tab grace window.
    let rt1_hash = tki_iam::hash_secret_token(&rt1);
    if let Some(rec) = h.iam_repo.tokens.lock().expect("lock").get_mut(&rt1_hash) {
        rec.revoked_at = Some(Utc::now() - chrono::Duration::seconds(10));
    }

    let delayed_replay = h
        .app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/refresh")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(json!({ "refresh_token": rt1 }).to_string()))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(delayed_replay.status(), StatusCode::UNAUTHORIZED);

    // Entire family (including rt2) must now be revoked.
    let rt2_after = h
        .app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/auth/refresh")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(json!({ "refresh_token": rt2 }).to_string()))
                .expect("req"),
        )
        .await
        .expect("res");
    assert_eq!(rt2_after.status(), StatusCode::UNAUTHORIZED);

    drop(tokio::fs::remove_dir_all(&h.dir).await);
}
