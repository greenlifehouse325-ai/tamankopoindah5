//! Local release-mode benchmark against the real `tki_api::build_app()` router over real TCP HTTP/1.1.
//! Run with:
//!   cargo run --release --manifest-path backend/Cargo.toml --example local_bench

use std::collections::HashMap;
use std::fs;
use std::net::SocketAddr;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use async_trait::async_trait;
use bytes::Bytes;
use chrono::{DateTime, NaiveDate, Utc};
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
use tki_media::{
    validate_tki_bin_mesh, AssetRecord, AssetRepository, MediaService, NewPendingAsset,
};
use tki_models3d::{
    Model3dRecord, Model3dRepository, ModelRoomRecord, Models3dService, UpsertModel3d, UpsertRoom,
    UpsertWalkableGrid, WalkableGridRecord,
};
use tki_storage::LocalStorage;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use uuid::Uuid;

struct MockProbe;
#[async_trait]
impl ReadinessProbe for MockProbe {
    async fn check_db(&self) -> Result<(), String> {
        Ok(())
    }
}

struct NoopAudit;
#[async_trait]
impl AuditRepository for NoopAudit {
    async fn append(&self, _e: &NewAuditEvent) -> Result<(), String> {
        Ok(())
    }
    async fn list_recent(
        &self,
        _limit: i64,
        _before: Option<DateTime<Utc>>,
    ) -> Result<Vec<AuditLogEntry>, String> {
        Ok(Vec::new())
    }
}

struct BenchIam {
    admin: UserRecord,
    tokens: Mutex<HashMap<String, RefreshTokenRecord>>,
}
#[async_trait]
impl IamRepository for BenchIam {
    async fn find_user_by_email(&self, email: &str) -> Result<Option<UserRecord>, String> {
        Ok((email == self.admin.email).then(|| self.admin.clone()))
    }
    async fn find_user_by_id(&self, id: Uuid) -> Result<Option<UserRecord>, String> {
        Ok((id == self.admin.id).then(|| self.admin.clone()))
    }
    async fn insert_refresh_token(
        &self,
        id: Uuid,
        family_id: Uuid,
        user_id: Uuid,
        token_hash: &str,
        expires_at: DateTime<Utc>,
    ) -> Result<(), String> {
        if let Ok(mut map) = self.tokens.lock() {
            map.insert(
                token_hash.to_owned(),
                RefreshTokenRecord {
                    id,
                    family_id,
                    user_id,
                    expires_at,
                    revoked_at: None,
                },
            );
        }
        Ok(())
    }
    async fn find_refresh_token(
        &self,
        _token_hash: &str,
    ) -> Result<Option<RefreshTokenRecord>, String> {
        Ok(None)
    }
    async fn revoke_refresh_token(&self, _id: Uuid) -> Result<bool, String> {
        Ok(true)
    }
    async fn revoke_refresh_family(&self, _family_id: Uuid) -> Result<(), String> {
        Ok(())
    }
    async fn record_failed_login(
        &self,
        _user_id: Uuid,
        _max_attempts: i32,
        _lock_minutes: i64,
    ) -> Result<(), String> {
        Ok(())
    }
    async fn reset_failed_logins(&self, _user_id: Uuid) -> Result<(), String> {
        Ok(())
    }
    async fn find_api_key_by_hash(&self, _key_hash: &str) -> Result<Option<ApiKeyRecord>, String> {
        Ok(None)
    }
    async fn touch_api_key(&self, _id: Uuid) -> Result<(), String> {
        Ok(())
    }
}

struct NoopContent;
#[async_trait]
impl ContentRepository for NoopContent {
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
        _i: &tki_content::domain::UpsertCluster,
    ) -> Result<ClusterSummary, String> {
        Err("noop".to_owned())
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
        _id: Uuid,
        items: &[ClusterGalleryItem],
    ) -> Result<Vec<ClusterGalleryItem>, String> {
        Ok(items.to_vec())
    }
    async fn create_unit(
        &self,
        _i: &tki_content::domain::UpsertUnit,
    ) -> Result<UnitRecord, String> {
        Err("noop".to_owned())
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
        Err("noop".to_owned())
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
        Err("noop".to_owned())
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

struct NoopInquiries;
#[async_trait]
impl InquiryRepository for NoopInquiries {
    async fn insert(&self, _i: &NewInquiry) -> Result<(), String> {
        Ok(())
    }
    async fn list(
        &self,
        _s: Option<&str>,
        _l: i64,
        _b: Option<DateTime<Utc>>,
    ) -> Result<Vec<InquiryRecord>, String> {
        Ok(Vec::new())
    }
    async fn update_workflow(
        &self,
        _id: Uuid,
        _s: Option<&str>,
        _a: Option<Option<Uuid>>,
        _n: Option<&str>,
    ) -> Result<Option<InquiryRecord>, String> {
        Ok(None)
    }
}

struct NoopAssets;
#[async_trait]
impl AssetRepository for NoopAssets {
    async fn insert_pending(&self, _a: &NewPendingAsset) -> Result<AssetRecord, String> {
        Err("noop".to_owned())
    }
    async fn find_by_id(&self, _id: Uuid) -> Result<Option<AssetRecord>, String> {
        Ok(None)
    }
    async fn mark_active(
        &self,
        _id: Uuid,
        _s: i64,
        _h: &str,
        _m: &Value,
    ) -> Result<Option<AssetRecord>, String> {
        Ok(None)
    }
    async fn list(
        &self,
        _k: Option<&str>,
        _s: Option<&str>,
        _l: i64,
        _b: Option<DateTime<Utc>>,
    ) -> Result<Vec<AssetRecord>, String> {
        Ok(Vec::new())
    }
    async fn soft_delete(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
}

struct NoopModels3d;
#[async_trait]
impl Model3dRepository for NoopModels3d {
    async fn list(&self, _o: bool) -> Result<Vec<Model3dRecord>, String> {
        Ok(Vec::new())
    }
    async fn find_by_id(&self, _id: Uuid) -> Result<Option<Model3dRecord>, String> {
        Ok(None)
    }
    async fn find_by_slug(&self, _s: &str) -> Result<Option<Model3dRecord>, String> {
        Ok(None)
    }
    async fn create(&self, _i: &UpsertModel3d) -> Result<Model3dRecord, String> {
        Err("noop".to_owned())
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
        _r: &[UpsertRoom],
    ) -> Result<Vec<ModelRoomRecord>, String> {
        Ok(Vec::new())
    }
    async fn get_walkable(&self, _id: Uuid) -> Result<Option<WalkableGridRecord>, String> {
        Ok(None)
    }
    async fn upsert_walkable(&self, _i: &UpsertWalkableGrid) -> Result<WalkableGridRecord, String> {
        Err("noop".to_owned())
    }
}

fn load_catalog_snapshot(catalog_path: &str) -> anyhow::Result<CatalogSnapshot> {
    let raw = fs::read_to_string(catalog_path)?;
    let val: Value = serde_json::from_str(&raw)?;
    let site_json = Bytes::from(serde_json::to_vec(&val["site"])?);
    let facilities_json = Bytes::from(serde_json::to_vec(&val["facilities"])?);

    let mut clusters = Vec::new();
    if let Some(arr) = val["clusters"].as_array() {
        for c in arr {
            let cid = Uuid::new_v4();
            let mut units = Vec::new();
            if let Some(uarr) = c["units"].as_array() {
                for (ui, u) in uarr.iter().enumerate() {
                    units.push(UnitRecord {
                        id: Uuid::new_v4(),
                        cluster_id: cid,
                        slug: u["slug"].as_str().unwrap_or("").to_owned(),
                        name: u["name"].as_str().unwrap_or("").to_owned(),
                        building: Decimal::from_f64_retain(u["building"].as_f64().unwrap_or(0.0))
                            .unwrap_or(Decimal::ZERO),
                        land: Decimal::from_f64_retain(u["land"].as_f64().unwrap_or(0.0))
                            .unwrap_or(Decimal::ZERO),
                        building_label: None,
                        land_label: None,
                        bedrooms: i32::try_from(u["bedrooms"].as_i64().unwrap_or(0)).unwrap_or(0),
                        bathrooms: i32::try_from(u["bathrooms"].as_i64().unwrap_or(0)).unwrap_or(0),
                        bedrooms_label: None,
                        bathrooms_label: None,
                        carports: i32::try_from(u["carports"].as_i64().unwrap_or(0)).unwrap_or(0),
                        floors: i32::try_from(u["floors"].as_i64().unwrap_or(1)).unwrap_or(1),
                        note: None,
                        price_label: None,
                        image: u["image"].as_str().unwrap_or("").to_owned(),
                        floorplan: u["floorplan"].as_str().map(ToOwned::to_owned),
                        image_asset_id: None,
                        floorplan_asset_id: None,
                        is_sold: false,
                        sort_order: i32::try_from(ui).unwrap_or(0),
                    });
                }
            }
            clusters.push(ClusterDetail {
                id: cid,
                slug: c["slug"].as_str().unwrap_or("").to_owned(),
                name: c["name"].as_str().unwrap_or("").to_owned(),
                category: c["category"].as_str().unwrap_or("").to_owned(),
                tagline: c["tagline"].as_str().unwrap_or("").to_owned(),
                description: c["description"].as_str().unwrap_or("").to_owned(),
                hero: c["hero"].as_str().unwrap_or("").to_owned(),
                hero_asset_id: None,
                gallery: c["gallery"]
                    .as_array()
                    .map(|g| {
                        g.iter()
                            .filter_map(Value::as_str)
                            .map(ToOwned::to_owned)
                            .collect()
                    })
                    .unwrap_or_default(),
                captions: c["captions"]
                    .as_array()
                    .map(|g| {
                        g.iter()
                            .filter_map(Value::as_str)
                            .map(ToOwned::to_owned)
                            .collect()
                    })
                    .unwrap_or_default(),
                gallery_items: Vec::new(),
                siteplan: c["siteplan"].as_str().map(ToOwned::to_owned),
                siteplan_asset_id: None,
                features: c["features"]
                    .as_array()
                    .map(|f| {
                        f.iter()
                            .filter_map(Value::as_str)
                            .map(ToOwned::to_owned)
                            .collect()
                    })
                    .unwrap_or_default(),
                units,
                source: c["source"].as_str().map(ToOwned::to_owned),
                label: c["label"].as_str().map(ToOwned::to_owned),
                availability: c["availability"].as_str().map(ToOwned::to_owned),
                sold_units: Vec::new(),
                video: None,
                video_asset_id: None,
                is_published: true,
                is_featured: true,
                sort_order: 0,
            });
        }
    }

    let mut articles = Vec::new();
    let mut article_summaries = Vec::new();
    if let Some(arr) = val["articles"].as_array() {
        for a in arr {
            let aid = Uuid::new_v4();
            let date = a["date"]
                .as_str()
                .and_then(|s| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok())
                .unwrap_or(NaiveDate::MIN);
            let blocks = a["blocks"]
                .as_array()
                .map(|b| {
                    b.iter()
                        .map(|x| ArticleBlockRecord {
                            block_type: x["type"].as_str().unwrap_or("paragraph").to_owned(),
                            text: x["text"].as_str().unwrap_or("").to_owned(),
                        })
                        .collect()
                })
                .unwrap_or_default();
            let slug = a["slug"].as_str().unwrap_or("").to_owned();
            let title = a["title"].as_str().unwrap_or("").to_owned();
            let category = a["category"].as_str().unwrap_or("").to_owned();
            let image = a["image"].as_str().unwrap_or("").to_owned();
            let excerpt = a["excerpt"].as_str().unwrap_or("").to_owned();
            let source = a["source"].as_str().map(ToOwned::to_owned);
            let reading_minutes =
                i32::try_from(a["readingMinutes"].as_i64().unwrap_or(1)).unwrap_or(1);
            article_summaries.push(ArticleSummary {
                id: aid,
                slug: slug.clone(),
                title: title.clone(),
                date,
                category: category.clone(),
                image: image.clone(),
                image_asset_id: None,
                excerpt: excerpt.clone(),
                source: source.clone(),
                external_source_url: None,
                focal_position: None,
                editorial_slot: None,
                reading_minutes,
                is_published: true,
            });
            articles.push(ArticleDetail {
                id: aid,
                slug,
                title,
                date,
                category,
                image,
                image_asset_id: None,
                excerpt,
                blocks,
                source,
                external_source_url: None,
                focal_position: None,
                editorial_slot: None,
                reading_minutes,
                is_published: true,
                updated_at: Utc::now(),
            });
        }
    }

    Ok(CatalogSnapshot {
        site_json,
        facilities_json,
        clusters,
        articles,
        article_summaries,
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
    })
}

fn percentile(sorted: &[f64], p: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    let idx = ((sorted.len() as f64 - 1.0) * p).round() as usize;
    sorted[idx.min(sorted.len() - 1)]
}

async fn bench_http(
    name: &str,
    addr: SocketAddr,
    method: &str,
    path: &str,
    body: Option<&str>,
    total_requests: usize,
    concurrency: usize,
) -> anyhow::Result<()> {
    let per_worker = total_requests / concurrency;
    let body_owned = body.map(ToOwned::to_owned);
    let wall_start = Instant::now();
    let mut handles = Vec::with_capacity(concurrency);

    for w in 0..concurrency {
        let path_s = path.to_owned();
        let method_s = method.to_owned();
        let body_opt = body_owned.clone();
        handles.push(tokio::spawn(async move {
            let mut latencies_ms = Vec::with_capacity(per_worker);
            let mut ok_count = 0_usize;
            for i in 0..per_worker {
                let mut stream = TcpStream::connect(addr).await?;
                let ip = format!("10.{}.{}.{}", w, (i / 250) % 250, (i % 250) + 1);
                let payload = body_opt.as_deref().unwrap_or("");
                let req = if body_opt.is_some() {
                    format!(
                        "{method_s} {path_s} HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Forwarded-For: {ip}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
                        payload.len()
                    )
                } else {
                    format!(
                        "{method_s} {path_s} HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Forwarded-For: {ip}\r\nConnection: close\r\n\r\n"
                    )
                };
                let t0 = Instant::now();
                stream.write_all(req.as_bytes()).await?;
                let mut resp = Vec::with_capacity(4096);
                let _ = stream.read_to_end(&mut resp).await?;
                let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
                latencies_ms.push(elapsed_ms);
                if resp.starts_with(b"HTTP/1.1 200") || resp.starts_with(b"HTTP/1.1 201") {
                    ok_count += 1;
                }
            }
            Ok::<_, std::io::Error>((latencies_ms, ok_count))
        }));
    }

    let mut all = Vec::with_capacity(total_requests);
    let mut total_ok = 0_usize;
    for h in handles {
        let (lats, ok) = h.await??;
        all.extend(lats);
        total_ok += ok;
    }
    let wall = wall_start.elapsed().as_secs_f64();
    all.sort_by(f64::total_cmp);
    let avg = all.iter().sum::<f64>() / all.len().max(1) as f64;
    let rps = total_ok as f64 / wall.max(0.0001);
    println!(
        "{name:<32} | ok={total_ok}/{total_requests} | {rps:>8.0} req/s | avg={avg:.3} ms | p50={:.3} ms | p95={:.3} ms | p99={:.3} ms",
        percentile(&all, 0.50),
        percentile(&all, 0.95),
        percentile(&all, 0.99),
    );
    Ok(())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let boot_start = Instant::now();
    let temp_dir = std::env::temp_dir().join(format!("tki-bench-{}", Uuid::new_v4()));
    let storage: Arc<dyn tki_storage::ObjectStorage> = Arc::new(
        LocalStorage::new(
            temp_dir.clone(),
            "0123456789abcdef0123456789abcdef".to_owned(),
            "http://127.0.0.1:3099".to_owned(),
            "local".to_owned(),
        )
        .await?,
    );
    let cfg = AppConfig::parse_with(|key| match key {
        "TRUST_PROXY" => Some("true".to_owned()),
        _ => None,
    })?;
    let audit = AuditService::new(Arc::new(NoopAudit));
    let admin = UserRecord {
        id: Uuid::new_v4(),
        email: "admin@tki.local".to_owned(),
        full_name: "Admin".to_owned(),
        password_hash: hash_password("PasswordKuat123!").map_err(|e| anyhow::anyhow!(e))?,
        is_active: true,
        token_version: 1,
        failed_login_count: 0,
        locked_until: None,
        roles: vec!["super_admin".to_owned()],
        permissions: vec!["*".to_owned()],
    };
    let iam = IamService::new(
        Arc::new(BenchIam {
            admin,
            tokens: Mutex::new(HashMap::new()),
        }),
        audit.clone(),
        &cfg.auth,
    );
    let content = ContentService::new(Arc::new(NoopContent), audit.clone());
    let catalog_path = if fs::metadata("../shared/catalog.json").is_ok() {
        "../shared/catalog.json"
    } else {
        "shared/catalog.json"
    };
    content.set_snapshot(load_catalog_snapshot(catalog_path)?);
    let inquiries = InquiriesService::new(
        Arc::new(NoopInquiries),
        Arc::new(ContentClusterLookup(content.clone())),
        audit.clone(),
    );
    let media = MediaService::new(
        Arc::new(NoopAssets),
        Arc::clone(&storage),
        audit.clone(),
        &cfg.storage,
    );
    let models3d = Models3dService::new(
        Arc::new(NoopModels3d),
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
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let addr = listener.local_addr()?;
    let server = tokio::spawn(async move {
        drop(
            axum::serve(
                listener,
                app.into_make_service_with_connect_info::<SocketAddr>(),
            )
            .await,
        );
    });
    tokio::time::sleep(Duration::from_millis(20)).await;
    let boot_ms = boot_start.elapsed().as_secs_f64() * 1000.0;
    println!("Boot + bind (termasuk 1x Argon2id seed hash): {boot_ms:.1} ms");
    println!("Endpoint                         | status      | throughput     | avg        | p50        | p95        | p99");
    println!("---------------------------------+-------------+----------------+------------+------------+------------+------------");

    bench_http(
        "GET /api/health",
        addr,
        "GET",
        "/api/health",
        None,
        2000,
        16,
    )
    .await?;
    bench_http(
        "GET /api/site (RAM Bytes)",
        addr,
        "GET",
        "/api/site",
        None,
        2000,
        16,
    )
    .await?;
    bench_http(
        "GET /api/clusters (JSON)",
        addr,
        "GET",
        "/api/clusters",
        None,
        1000,
        16,
    )
    .await?;
    bench_http(
        "GET /api/articles (strip blocks)",
        addr,
        "GET",
        "/api/articles",
        None,
        1000,
        16,
    )
    .await?;
    let inquiry_body = json!({
        "name": "Pengunjung Uji",
        "phone": "081234567890",
        "email": "test@example.com",
        "interest": "gardenville",
        "request": "visit",
        "message": "Saya ingin menjadwalkan kunjungan rumah contoh.",
        "consent": true,
        "website": ""
    })
    .to_string();
    bench_http(
        "POST /api/inquiries (no-DB)",
        addr,
        "POST",
        "/api/inquiries",
        Some(&inquiry_body),
        1000,
        16,
    )
    .await?;
    let login_body =
        json!({ "email": "admin@tki.local", "password": "PasswordKuat123!" }).to_string();
    bench_http(
        "POST /api/v1/auth/login (Argon2)",
        addr,
        "POST",
        "/api/v1/auth/login",
        Some(&login_body),
        20,
        4,
    )
    .await?;

    // Benchmark real 3D mesh binary validation across all 19 actual Flora .bin files (read-only).
    let flora_dir = if fs::metadata("../frontend/public/media/flora").is_ok() {
        "../frontend/public/media/flora"
    } else {
        "frontend/public/media/flora"
    };
    let mut mesh_files = Vec::new();
    for entry in fs::read_dir(flora_dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) == Some("bin") {
            let name = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_owned();
            let data = fs::read(&path)?;
            mesh_files.push((name, data));
        }
    }
    let total_bytes: usize = mesh_files.iter().map(|(_, d)| d.len()).sum();
    let t0 = Instant::now();
    for (name, data) in &mesh_files {
        validate_tki_bin_mesh(data, name == "jalan.bin")
            .map_err(|e| anyhow::anyhow!("{name}: {e}"))?;
    }
    let val_ms = t0.elapsed().as_secs_f64() * 1000.0;
    println!(
        "\nValidasi 3D tki_bin_v1 (read-only): {} file ({:.2} MB) valid dalam {:.2} ms (rata-rata {:.3} ms/file)",
        mesh_files.len(),
        total_bytes as f64 / (1024.0 * 1024.0),
        val_ms,
        val_ms / mesh_files.len().max(1) as f64
    );

    server.abort();
    drop(tokio::fs::remove_dir_all(&temp_dir).await);
    Ok(())
}
