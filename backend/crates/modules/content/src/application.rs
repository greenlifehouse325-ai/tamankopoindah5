use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use arc_swap::ArcSwap;
use bytes::Bytes;
use rust_decimal::Decimal;
use serde_json::json;
use tki_audit::{AuditActorType, AuditService, NewAuditEvent};
use tki_http_common::{
    has_null_byte, is_safe_href, is_valid_email, is_valid_slug, normalize_wa_phone,
    strip_tel_prefix, trim_to_chars, AppError,
};
use uuid::Uuid;

const MAX_GALLERY_ITEMS: usize = 1_000;
const MAX_ARTICLE_BLOCKS: usize = 200;
const MAX_HOURS_ITEMS: usize = 14;
const MAX_FEATURES_ITEMS: usize = 40;

use crate::domain::{
    ArticleDetail, ArticleSummary, BrochureRecord, ClusterDetail, ClusterGalleryItem,
    ClusterSummary, ContentCounts, ContentRepository, DestinationRecord, EstateGalleryRecord,
    FacilityRecord, FaqRecord, HandoverChapterRecord, LandmarkRecord, MapPinRecord,
    MarketingContactRecord, PageHeroRecord, PageSectionRecord, PublishSnapshotMeta, RedirectRecord,
    SiteSettingsRecord, SyncStateRecord, TrashItemRecord, UnitRecord, UpsertArticle, UpsertCluster,
    UpsertFacility, UpsertUnit, VideoRecord,
};

/// Pre-serialized snapshot kept in RAM (`ArcSwap`) for sub-millisecond public reads.
/// Automatically invalidated on any admin content mutation.
pub struct CatalogSnapshot {
    pub site_json: Bytes,
    pub facilities_json: Bytes,
    pub clusters: Vec<ClusterDetail>,
    pub articles: Vec<ArticleDetail>,
    pub article_summaries: Vec<ArticleSummary>,
    pub brochures: Vec<BrochureRecord>,
    pub videos: Vec<VideoRecord>,
    pub destinations: Vec<DestinationRecord>,
    pub landmarks: Vec<LandmarkRecord>,
    pub faqs: Vec<FaqRecord>,
    pub redirects: Vec<RedirectRecord>,
    pub handover_chapters: Vec<HandoverChapterRecord>,
    pub estate_gallery: Vec<EstateGalleryRecord>,
    pub page_heroes: Vec<PageHeroRecord>,
    pub map_pins: Vec<MapPinRecord>,
    pub page_sections: Vec<PageSectionRecord>,
}

impl Default for CatalogSnapshot {
    fn default() -> Self {
        Self {
            site_json: Bytes::from_static(b"{}"),
            facilities_json: Bytes::from_static(b"[]"),
            clusters: Vec::new(),
            articles: Vec::new(),
            article_summaries: Vec::new(),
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
        }
    }
}

struct ExportSnapshot {
    json_bytes: Bytes,
    etag: String,
}

impl Default for ExportSnapshot {
    fn default() -> Self {
        Self {
            json_bytes: Bytes::from_static(b"{}"),
            etag: "\"empty\"".to_owned(),
        }
    }
}

impl CatalogSnapshot {
    fn build_export_snapshot(&self) -> ExportSnapshot {
        use sha2::{Digest, Sha256};

        let site_val: serde_json::Value =
            serde_json::from_slice(&self.site_json).unwrap_or_else(|_| json!({}));
        let facilities_val: serde_json::Value =
            serde_json::from_slice(&self.facilities_json).unwrap_or_else(|_| json!([]));
        let payload = json!({
            "site": site_val,
            "clusters": self.clusters,
            "facilities": facilities_val,
            "articles": self.articles,
            "brochures": self.brochures,
            "videos": self.videos,
            "destinations": self.destinations,
            "landmarks": self.landmarks,
            "faqs": self.faqs,
            "redirects": self.redirects,
            "handoverChapters": self.handover_chapters,
            "estateGallery": self.estate_gallery,
            "pageHeroes": self.page_heroes,
            "mapPins": self.map_pins,
            "pageSections": self.page_sections,
        });
        let json_bytes =
            Bytes::from(serde_json::to_vec(&payload).unwrap_or_else(|_| b"{}".to_vec()));
        let digest = Sha256::digest(&json_bytes);
        let etag = format!("\"{}\"", hex::encode(&digest[..16]));
        ExportSnapshot { json_bytes, etag }
    }
}

#[derive(Clone)]
pub struct ContentService {
    repo: Arc<dyn ContentRepository>,
    audit: AuditService,
    cache: Arc<ArcSwap<CatalogSnapshot>>,
    export_cache: Arc<ArcSwap<ExportSnapshot>>,
    cache_ready: Arc<AtomicBool>,
    refresh_seq: Arc<AtomicU64>,
    applied_seq: Arc<Mutex<u64>>,
}

impl ContentService {
    #[must_use]
    pub fn new(repo: Arc<dyn ContentRepository>, audit: AuditService) -> Self {
        Self {
            repo,
            audit,
            cache: Arc::new(ArcSwap::from_pointee(CatalogSnapshot::default())),
            export_cache: Arc::new(ArcSwap::from_pointee(ExportSnapshot::default())),
            cache_ready: Arc::new(AtomicBool::new(false)),
            refresh_seq: Arc::new(AtomicU64::new(0)),
            applied_seq: Arc::new(Mutex::new(0)),
        }
    }

    #[must_use]
    pub fn is_cache_ready(&self) -> bool {
        self.cache_ready.load(Ordering::Acquire)
    }

    /// Rebuild the in-memory public snapshot from PostgreSQL.
    /// Uses a monotonic generation stamp so slower concurrent refreshes cannot overwrite a newer snapshot (M9).
    pub async fn refresh_cache(&self) -> Result<(), AppError> {
        let gen = self.refresh_seq.fetch_add(1, Ordering::AcqRel) + 1;
        let (site, facilities, clusters, articles, brochures) = tokio::try_join!(
            self.repo.load_site(),
            self.repo.list_facilities(true),
            self.repo.list_clusters_detailed(true),
            self.repo.list_articles_detailed(true),
            self.repo.list_brochures(true),
        )
        .map_err(AppError::Internal)?;

        let (videos, destinations, landmarks, faqs, redirects) = tokio::try_join!(
            self.repo.list_videos(true),
            self.repo.list_destinations(None),
            self.repo.list_landmarks(),
            self.repo.list_faqs(true),
            self.repo.list_redirects(),
        )
        .map_err(AppError::Internal)?;

        let (handover_chapters, estate_gallery, page_heroes, map_pins, page_sections) =
            tokio::try_join!(
                self.repo.list_handover_chapters(true),
                self.repo.list_estate_gallery(true),
                self.repo.list_page_heroes(),
                self.repo.list_map_pins(true),
                self.repo.list_page_sections(),
            )
            .map_err(AppError::Internal)?;

        let site_json = match site {
            Some(s) => {
                Bytes::from(serde_json::to_vec(&s).map_err(|e| AppError::Internal(e.to_string()))?)
            }
            None => Bytes::from_static(b"{}"),
        };
        let facilities_json = Bytes::from(
            serde_json::to_vec(&facilities).map_err(|e| AppError::Internal(e.to_string()))?,
        );

        let article_summaries = articles
            .iter()
            .map(|a| ArticleSummary {
                id: a.id,
                slug: a.slug.clone(),
                title: a.title.clone(),
                date: a.date,
                category: a.category.clone(),
                image: a.image.clone(),
                image_asset_id: a.image_asset_id,
                excerpt: a.excerpt.clone(),
                source: a.source.clone(),
                external_source_url: a.external_source_url.clone(),
                focal_position: a.focal_position.clone(),
                editorial_slot: a.editorial_slot.clone(),
                reading_minutes: a.reading_minutes,
                is_published: a.is_published,
            })
            .collect();

        let raw_snapshot = CatalogSnapshot {
            site_json,
            facilities_json,
            clusters,
            articles,
            article_summaries,
            brochures,
            videos,
            destinations,
            landmarks,
            faqs,
            redirects,
            handover_chapters,
            estate_gallery,
            page_heroes,
            map_pins,
            page_sections,
        };
        let next_export = Arc::new(raw_snapshot.build_export_snapshot());
        let next_snapshot = Arc::new(raw_snapshot);
        if let Ok(mut applied) = self.applied_seq.lock() {
            if gen >= *applied {
                *applied = gen;
                self.cache.store(next_snapshot);
                self.export_cache.store(next_export);
                self.cache_ready.store(true, Ordering::Release);
            }
        }
        Ok(())
    }

    async fn after_mutation(&self) {
        drop(self.repo.mark_sync_dirty().await);
        if let Err(err) = self.refresh_cache().await {
            // Do not fail an already-committed DB write with 500 (#85).
            tracing::warn!(error = %err, "refresh cache gagal pasca-commit; perubahan tetap tersimpan di DB");
        }
    }

    /// Seed the in-memory snapshot directly (useful for unit tests without a live DB).
    pub fn set_snapshot(&self, snapshot: CatalogSnapshot) {
        let next_export = Arc::new(snapshot.build_export_snapshot());
        self.cache.store(Arc::new(snapshot));
        self.export_cache.store(next_export);
        self.cache_ready.store(true, Ordering::Release);
    }

    #[must_use]
    pub fn get_site_json(&self) -> Bytes {
        self.cache.load().site_json.clone()
    }

    #[must_use]
    pub fn get_facilities_json(&self) -> Bytes {
        self.cache.load().facilities_json.clone()
    }

    #[must_use]
    pub fn get_clusters(&self, category: Option<&str>, query: Option<&str>) -> Vec<ClusterDetail> {
        let search = trim_to_chars(query.unwrap_or(""), 120).to_lowercase();
        let snap = self.cache.load();
        snap.clusters
            .iter()
            .filter(|c| {
                let cat_ok = category
                    .filter(|v| !v.is_empty())
                    .is_none_or(|cat| c.category.eq_ignore_ascii_case(cat));
                let q_ok = search.is_empty()
                    || c.name.to_lowercase().contains(&search)
                    || c.tagline.to_lowercase().contains(&search);
                cat_ok && q_ok
            })
            .cloned()
            .collect()
    }

    pub fn get_cluster(&self, slug: &str) -> Result<ClusterDetail, AppError> {
        self.cache
            .load()
            .clusters
            .iter()
            .find(|c| c.slug == slug)
            .cloned()
            .ok_or_else(|| AppError::NotFound("Cluster tidak ditemukan.".to_owned()))
    }

    pub fn get_unit(
        &self,
        cluster_slug: &str,
        unit_slug: &str,
    ) -> Result<(String, String, UnitRecord), AppError> {
        let cluster = self.get_cluster(cluster_slug)?;
        let unit = cluster
            .units
            .iter()
            .find(|u| u.slug == unit_slug)
            .cloned()
            .ok_or_else(|| AppError::NotFound("Tipe hunian tidak ditemukan.".to_owned()))?;
        Ok((cluster.slug, cluster.name, unit))
    }

    #[must_use]
    pub fn has_cluster_slug(&self, slug: &str) -> bool {
        slug.is_empty() || self.cache.load().clusters.iter().any(|c| c.slug == slug)
    }

    #[must_use]
    pub fn get_articles(&self, category: Option<&str>, query: Option<&str>) -> Vec<ArticleSummary> {
        let search = trim_to_chars(query.unwrap_or(""), 120).to_lowercase();
        self.cache
            .load()
            .article_summaries
            .iter()
            .filter(|a| {
                let cat_ok = category
                    .filter(|v| !v.is_empty())
                    .is_none_or(|cat| a.category.eq_ignore_ascii_case(cat));
                let q_ok = search.is_empty()
                    || a.title.to_lowercase().contains(&search)
                    || a.excerpt.to_lowercase().contains(&search);
                cat_ok && q_ok
            })
            .cloned()
            .collect()
    }

    pub fn get_article(&self, slug: &str) -> Result<ArticleDetail, AppError> {
        self.cache
            .load()
            .articles
            .iter()
            .find(|a| a.slug == slug)
            .cloned()
            .ok_or_else(|| AppError::NotFound("Artikel tidak ditemukan.".to_owned()))
    }

    #[must_use]
    pub fn get_brochures(&self) -> Vec<BrochureRecord> {
        self.cache.load().brochures.clone()
    }

    #[must_use]
    pub fn get_videos(&self) -> Vec<VideoRecord> {
        self.cache.load().videos.clone()
    }

    #[must_use]
    pub fn get_destinations(&self) -> Vec<DestinationRecord> {
        self.cache.load().destinations.clone()
    }

    #[must_use]
    pub fn get_landmarks(&self) -> Vec<LandmarkRecord> {
        self.cache.load().landmarks.clone()
    }

    #[must_use]
    pub fn get_faqs(&self) -> Vec<FaqRecord> {
        self.cache.load().faqs.clone()
    }

    #[must_use]
    pub fn get_redirects(&self) -> Vec<RedirectRecord> {
        self.cache.load().redirects.clone()
    }

    #[must_use]
    pub fn get_handover_chapters(&self) -> Vec<HandoverChapterRecord> {
        self.cache.load().handover_chapters.clone()
    }

    #[must_use]
    pub fn get_estate_gallery(&self) -> Vec<EstateGalleryRecord> {
        self.cache.load().estate_gallery.clone()
    }

    #[must_use]
    pub fn get_page_heroes(&self) -> Vec<PageHeroRecord> {
        self.cache.load().page_heroes.clone()
    }

    #[must_use]
    pub fn get_map_pins(&self) -> Vec<MapPinRecord> {
        self.cache.load().map_pins.clone()
    }

    #[must_use]
    pub fn get_page_sections(&self) -> Vec<PageSectionRecord> {
        self.cache.load().page_sections.clone()
    }

    /// Zero-allocation pre-serialized catalog JSON + strong SHA-256 ETag.
    #[must_use]
    pub fn get_export_catalog_bytes_and_etag(&self) -> (Bytes, String) {
        let exp = self.export_cache.load();
        (exp.json_bytes.clone(), exp.etag.clone())
    }

    #[must_use]
    pub fn export_catalog(&self) -> serde_json::Value {
        let exp = self.export_cache.load();
        serde_json::from_slice(&exp.json_bytes).unwrap_or_else(|_| json!({}))
    }

    pub async fn count_all(&self) -> Result<ContentCounts, AppError> {
        self.repo.count_all().await.map_err(AppError::Internal)
    }

    pub async fn get_sync_state(&self) -> Result<SyncStateRecord, AppError> {
        self.repo.get_sync_state().await.map_err(AppError::Internal)
    }

    pub async fn mark_sync_published(
        &self,
        status: &str,
        error: Option<&str>,
    ) -> Result<SyncStateRecord, AppError> {
        self.repo
            .mark_sync_published(status, error)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn create_publish_snapshot(
        &self,
        actor_id: Option<Uuid>,
        note: &str,
    ) -> Result<PublishSnapshotMeta, AppError> {
        self.repo
            .create_publish_snapshot(actor_id, note)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn get_latest_publish_snapshot(
        &self,
    ) -> Result<Option<PublishSnapshotMeta>, AppError> {
        self.repo
            .get_latest_publish_snapshot()
            .await
            .map_err(AppError::Internal)
    }

    pub async fn rollback_to_latest_snapshot(
        &self,
        actor_id: Uuid,
        is_api_key: bool,
        request_id: Option<String>,
    ) -> Result<PublishSnapshotMeta, AppError> {
        let snap = self
            .repo
            .rollback_to_latest_snapshot()
            .await
            .map_err(map_db_err)?
            .ok_or_else(|| {
                AppError::BadRequest(
                    "Belum ada titik snapshot terbit sebelumnya untuk di-rollback.".to_owned(),
                )
            })?;
        self.refresh_cache().await?;
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: if is_api_key {
                    AuditActorType::ApiKey
                } else {
                    AuditActorType::User
                },
                action: "content.sync.rollback".to_owned(),
                resource_type: "sync_state".to_owned(),
                resource_id: Some(snap.id.to_string()),
                summary: json!({ "snapshot_created_at": snap.created_at, "note": snap.note }),
                request_id,
            })
            .await;
        Ok(snap)
    }

    pub async fn list_trash_items(&self) -> Result<Vec<TrashItemRecord>, AppError> {
        self.repo
            .list_trash_items()
            .await
            .map_err(AppError::Internal)
    }

    pub async fn restore_trash_item(
        &self,
        id: Uuid,
        actor_id: Uuid,
        is_api_key: bool,
        request_id: Option<String>,
    ) -> Result<TrashItemRecord, AppError> {
        let restored = self
            .repo
            .restore_trash_item(id, Some(actor_id))
            .await
            .map_err(map_db_err)?
            .ok_or_else(|| {
                AppError::NotFound(
                    "Data tidak ditemukan di cache 7 hari atau sudah kedaluwarsa.".to_owned(),
                )
            })?;
        self.refresh_cache().await?;
        if self.repo.mark_sync_dirty().await.is_err() {
            tracing::warn!("Status sinkronisasi konten gagal disimpan");
        }
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: if is_api_key {
                    AuditActorType::ApiKey
                } else {
                    AuditActorType::User
                },
                action: "content.trash.restore".to_owned(),
                resource_type: restored.entity_type.clone(),
                resource_id: Some(restored.entity_id.clone()),
                summary: json!({ "display_name": restored.display_name }),
                request_id,
            })
            .await;
        Ok(restored)
    }

    pub async fn purge_trash_item(
        &self,
        id: Uuid,
        actor_id: Uuid,
        is_api_key: bool,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        let ok = self
            .repo
            .purge_trash_item(id)
            .await
            .map_err(AppError::Internal)?;
        if !ok {
            return Err(AppError::NotFound(
                "Item sampah tidak ditemukan.".to_owned(),
            ));
        }
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: if is_api_key {
                    AuditActorType::ApiKey
                } else {
                    AuditActorType::User
                },
                action: "content.trash.purge".to_owned(),
                resource_type: "trash".to_owned(),
                resource_id: Some(id.to_string()),
                summary: json!({ "purged": true }),
                request_id,
            })
            .await;
        Ok(())
    }

    pub async fn list_faqs_admin(&self) -> Result<Vec<FaqRecord>, AppError> {
        self.repo.list_faqs(false).await.map_err(AppError::Internal)
    }

    pub async fn upsert_faq(
        &self,
        mut faq: FaqRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<FaqRecord, AppError> {
        validate_text_field("Pertanyaan FAQ", &faq.question, 3, 240)?;
        validate_text_field("Jawaban FAQ", &faq.answer, 3, 2000)?;
        if let Some(href) = faq.link_href.as_deref() {
            if !is_safe_href(href, true) {
                return Err(AppError::BadRequest("URL FAQ tidak valid.".to_owned()));
            }
        }
        if faq.id.is_nil() {
            faq.id = Uuid::new_v4();
        }
        let saved = self.repo.upsert_faq(&faq).await.map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.faq.upsert",
            "faq",
            Some(&saved.id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_faq(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self.repo.delete_faq(id).await.map_err(AppError::Internal)? {
            return Err(AppError::NotFound("FAQ tidak ditemukan.".to_owned()));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.faq.delete",
            "faq",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_brochures_admin(&self) -> Result<Vec<BrochureRecord>, AppError> {
        self.repo
            .list_brochures(false)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn upsert_brochure(
        &self,
        mut b: BrochureRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<BrochureRecord, AppError> {
        if !is_valid_slug(&b.slug) {
            return Err(AppError::BadRequest("Slug brosur tidak valid.".to_owned()));
        }
        validate_text_field("Judul brosur", &b.title, 1, 160)?;
        validate_media_ref("file_path brosur", &b.file_path, false)?;
        if let Some(cp) = b.cover_path.as_deref() {
            validate_media_ref("cover_path brosur", cp, true)?;
        }
        if let Some(sub) = b.subtitle.as_deref() {
            validate_text_field("Subjudul brosur", sub, 0, 400)?;
        }
        validate_text_field("Ukuran brosur", &b.size_label, 0, 40)?;
        if !matches!(b.edition.as_str(), "main" | "print" | "map") {
            return Err(AppError::BadRequest("Edisi brosur tidak valid.".to_owned()));
        }
        if b.pages < 1 || b.pages > 1000 {
            return Err(AppError::BadRequest(
                "Jumlah halaman brosur tidak valid.".to_owned(),
            ));
        }
        if b.id.is_nil() {
            b.id = Uuid::new_v4();
        }
        let saved = self.repo.upsert_brochure(&b).await.map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.brochure.upsert",
            "brochure",
            Some(&saved.id.to_string()),
            json!({ "slug": saved.slug }),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_brochure(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_brochure(id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound("Brosur tidak ditemukan.".to_owned()));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.brochure.delete",
            "brochure",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_videos_admin(&self) -> Result<Vec<VideoRecord>, AppError> {
        self.repo
            .list_videos(false)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn upsert_video(
        &self,
        mut v: VideoRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<VideoRecord, AppError> {
        if !is_valid_slug(&v.slug) {
            return Err(AppError::BadRequest("Slug video tidak valid.".to_owned()));
        }
        validate_text_field("Judul video", &v.title, 1, 160)?;
        validate_media_ref("video_path", &v.video_path, false)?;
        validate_media_ref("poster_path", &v.poster_path, true)?;
        if v.id.is_nil() {
            v.id = Uuid::new_v4();
        }
        let saved = self.repo.upsert_video(&v).await.map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.video.upsert",
            "video",
            Some(&saved.id.to_string()),
            json!({ "slug": saved.slug }),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_video(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_video(id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound("Video tidak ditemukan.".to_owned()));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.video.delete",
            "video",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_destinations_admin(&self) -> Result<Vec<DestinationRecord>, AppError> {
        self.repo
            .list_destinations(None)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn upsert_destination(
        &self,
        mut d: DestinationRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<DestinationRecord, AppError> {
        if !is_valid_slug(&d.facility_slug) {
            return Err(AppError::BadRequest(
                "Slug fasilitas destinasi tidak valid.".to_owned(),
            ));
        }
        validate_text_field("Label destinasi", &d.label, 1, 160)?;
        validate_text_field("Alamat destinasi", &d.address, 0, 400)?;
        validate_text_field("Query peta destinasi", &d.query, 0, 300)?;
        validate_media_ref("Gambar destinasi", &d.image, false)?;
        validate_text_field("Alt gambar destinasi", &d.alt, 0, 300)?;
        if let Some(pos) = d.position.as_deref() {
            validate_text_field("Posisi fokus gambar", pos, 0, 60)?;
        }
        if d.id.is_nil() {
            d.id = Uuid::new_v4();
        }
        let saved = self.repo.upsert_destination(&d).await.map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.destination.upsert",
            "destination",
            Some(&saved.id.to_string()),
            json!({ "facility_slug": saved.facility_slug, "label": saved.label }),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_destination(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_destination(id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound("Destinasi tidak ditemukan.".to_owned()));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.destination.delete",
            "destination",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_landmarks_admin(&self) -> Result<Vec<LandmarkRecord>, AppError> {
        self.repo.list_landmarks().await.map_err(AppError::Internal)
    }

    pub async fn upsert_landmark(
        &self,
        mut l: LandmarkRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<LandmarkRecord, AppError> {
        if !is_valid_slug(&l.facility_slug) {
            return Err(AppError::BadRequest(
                "Slug fasilitas landmark tidak valid.".to_owned(),
            ));
        }
        if !l.nearby.is_array() {
            return Err(AppError::BadRequest(
                "nearby landmark harus berupa array JSON.".to_owned(),
            ));
        }
        validate_media_ref("Gambar tambahan landmark", &l.extra, true)?;
        validate_text_field("Caption landmark", &l.caption, 0, 300)?;
        if l.id.is_nil() {
            l.id = Uuid::new_v4();
        }
        let saved = self.repo.upsert_landmark(&l).await.map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.landmark.upsert",
            "landmark",
            Some(&saved.id.to_string()),
            json!({ "facility_slug": saved.facility_slug }),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_landmark(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_landmark(id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound("Landmark tidak ditemukan.".to_owned()));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.landmark.delete",
            "landmark",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_handover_chapters_admin(
        &self,
    ) -> Result<Vec<HandoverChapterRecord>, AppError> {
        self.repo
            .list_handover_chapters(false)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn upsert_handover_chapter(
        &self,
        mut c: HandoverChapterRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<HandoverChapterRecord, AppError> {
        if !is_valid_slug(&c.slug) {
            return Err(AppError::BadRequest(
                "Slug serah terima tidak valid.".to_owned(),
            ));
        }
        validate_text_field("Judul serah terima", &c.title, 1, 160)?;
        validate_media_ref("image_key serah terima", &c.image_key, false)?;
        if let Some(vs) = c.video_slug.as_deref() {
            if !vs.trim().is_empty() && !is_valid_slug(vs.trim()) {
                return Err(AppError::BadRequest(
                    "video_slug serah terima tidak valid.".to_owned(),
                ));
            }
        }
        if c.start_seconds < 0 || c.start_seconds > 86_400 {
            return Err(AppError::BadRequest(
                "start_seconds harus antara 0 dan 86400.".to_owned(),
            ));
        }
        if c.id.is_nil() {
            c.id = Uuid::new_v4();
        }
        let saved = self
            .repo
            .upsert_handover_chapter(&c)
            .await
            .map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.handover.upsert",
            "handover_chapter",
            Some(&saved.id.to_string()),
            json!({ "slug": saved.slug }),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_handover_chapter(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_handover_chapter(id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound(
                "Bab serah terima tidak ditemukan.".to_owned(),
            ));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.handover.delete",
            "handover_chapter",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_estate_gallery_admin(&self) -> Result<Vec<EstateGalleryRecord>, AppError> {
        self.repo
            .list_estate_gallery(false)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn upsert_estate_gallery_item(
        &self,
        mut item: EstateGalleryRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<EstateGalleryRecord, AppError> {
        validate_text_field("Kelompok galeri", &item.group_label, 1, 100)?;
        validate_media_ref("image_key galeri kawasan", &item.image_key, false)?;
        validate_text_field("Caption galeri kawasan", &item.caption, 0, 300)?;
        if item.id.is_nil() {
            item.id = Uuid::new_v4();
        }
        let saved = self
            .repo
            .upsert_estate_gallery_item(&item)
            .await
            .map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.estate_gallery.upsert",
            "estate_gallery",
            Some(&saved.id.to_string()),
            json!({ "image_key": saved.image_key }),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_estate_gallery_item(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_estate_gallery_item(id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound(
                "Foto galeri kawasan tidak ditemukan.".to_owned(),
            ));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.estate_gallery.delete",
            "estate_gallery",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_page_heroes_admin(&self) -> Result<Vec<PageHeroRecord>, AppError> {
        self.repo
            .list_page_heroes()
            .await
            .map_err(AppError::Internal)
    }

    pub async fn upsert_page_hero(
        &self,
        h: PageHeroRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<PageHeroRecord, AppError> {
        if !is_valid_content_key(&h.page_key) {
            return Err(AppError::BadRequest(
                "page_key hero tidak valid.".to_owned(),
            ));
        }
        validate_media_ref("image_key hero", &h.image_key, false)?;
        if let Some(pp) = h.portrait_path.as_deref() {
            validate_media_ref("portrait_path hero", pp, true)?;
        }
        validate_text_field("Alt hero", &h.alt_text, 0, 300)?;
        let saved = self.repo.upsert_page_hero(&h).await.map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.page_hero.upsert",
            "page_hero",
            Some(&saved.page_key),
            json!({}),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_page_hero(
        &self,
        page_key: &str,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !is_valid_content_key(page_key) {
            return Err(AppError::BadRequest(
                "page_key hero tidak valid.".to_owned(),
            ));
        }
        if !self
            .repo
            .delete_page_hero(page_key)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound(
                "Hero halaman tidak ditemukan.".to_owned(),
            ));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.page_hero.delete",
            "page_hero",
            Some(page_key),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_map_pins_admin(&self) -> Result<Vec<MapPinRecord>, AppError> {
        self.repo
            .list_map_pins(false)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn upsert_map_pin(
        &self,
        mut p: MapPinRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<MapPinRecord, AppError> {
        if !is_valid_slug(&p.slug) {
            return Err(AppError::BadRequest(
                "Slug pin peta tidak valid.".to_owned(),
            ));
        }
        validate_text_field("Nama pin peta", &p.name, 1, 160)?;
        if !p.pos_x.is_finite() || !p.pos_y.is_finite() {
            return Err(AppError::BadRequest(
                "Koordinat pin peta harus berupa angka valid.".to_owned(),
            ));
        }
        if !(0.0..=100.0).contains(&p.pos_x) || !(0.0..=100.0).contains(&p.pos_y) {
            return Err(AppError::BadRequest(
                "Koordinat pin peta harus dalam rentang 0 sampai 100.".to_owned(),
            ));
        }
        validate_text_field("Info pin peta", &p.info, 0, 500)?;
        if let Some(url) = p.target_url.as_deref() {
            if !is_safe_href(url, true) {
                return Err(AppError::BadRequest(
                    "URL tujuan pin peta tidak valid.".to_owned(),
                ));
            }
        }
        if let Some(lbl) = p.target_label.as_deref() {
            validate_text_field("Label tombol pin peta", lbl, 0, 80)?;
        }
        if p.id.is_nil() {
            p.id = Uuid::new_v4();
        }
        let saved = self.repo.upsert_map_pin(&p).await.map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.map_pin.upsert",
            "map_pin",
            Some(&saved.id.to_string()),
            json!({ "slug": saved.slug }),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_map_pin(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_map_pin(id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound("Pin peta tidak ditemukan.".to_owned()));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.map_pin.delete",
            "map_pin",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_page_sections_admin(&self) -> Result<Vec<PageSectionRecord>, AppError> {
        self.repo
            .list_page_sections()
            .await
            .map_err(AppError::Internal)
    }

    pub async fn upsert_page_section(
        &self,
        s: PageSectionRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<PageSectionRecord, AppError> {
        if !is_valid_content_key(&s.section_key) {
            return Err(AppError::BadRequest("section_key tidak valid.".to_owned()));
        }
        if !s.items.is_array() && !s.items.is_object() {
            return Err(AppError::BadRequest(
                "items bagian halaman harus berupa array atau objek JSON.".to_owned(),
            ));
        }
        let saved = self
            .repo
            .upsert_page_section(&s)
            .await
            .map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.page_section.upsert",
            "page_section",
            Some(&saved.section_key),
            json!({}),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_page_section(
        &self,
        section_key: &str,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !is_valid_content_key(section_key) {
            return Err(AppError::BadRequest("section_key tidak valid.".to_owned()));
        }
        if !self
            .repo
            .delete_page_section(section_key)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound(
                "Bagian halaman tidak ditemukan.".to_owned(),
            ));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.page_section.delete",
            "page_section",
            Some(section_key),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_redirects_admin(&self) -> Result<Vec<RedirectRecord>, AppError> {
        self.repo.list_redirects().await.map_err(AppError::Internal)
    }

    pub async fn upsert_redirect(
        &self,
        mut r: RedirectRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<RedirectRecord, AppError> {
        r.source_path = r.source_path.trim().to_owned();
        r.destination_path = r.destination_path.trim().to_owned();
        validate_redirect_path("source_path", &r.source_path, false)?;
        validate_redirect_path("destination_path", &r.destination_path, true)?;
        if r.source_path == r.destination_path {
            return Err(AppError::BadRequest(
                "source_path dan destination_path tidak boleh sama.".to_owned(),
            ));
        }
        let saved = self.repo.upsert_redirect(&r).await.map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.redirect.upsert",
            "redirect",
            Some(&saved.source_path),
            json!({ "destination_path": saved.destination_path, "permanent": saved.permanent }),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_redirect(
        &self,
        source_path: &str,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        let trimmed = source_path.trim();
        validate_redirect_path("source_path", trimmed, false)?;
        if !self
            .repo
            .delete_redirect(trimmed)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound("Redirect tidak ditemukan.".to_owned()));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.redirect.delete",
            "redirect",
            Some(trimmed),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    // ---- Admin CRUD methods ----

    pub async fn update_site(
        &self,
        mut site: SiteSettingsRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<SiteSettingsRecord, AppError> {
        site.phone_href = strip_tel_prefix(&site.phone_href);
        validate_site(&site)?;
        let updated = self
            .repo
            .upsert_site(&site)
            .await
            .map_err(AppError::Internal)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.site.update",
            "site",
            Some("1"),
            json!({}),
            request_id,
        )
        .await;
        Ok(updated)
    }

    pub async fn upsert_marketing_contact(
        &self,
        mut contact: MarketingContactRecord,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<MarketingContactRecord, AppError> {
        validate_text_field("Nama kontak marketing", &contact.name, 1, 100)?;
        let normalized_phone = normalize_wa_phone(&contact.phone);
        if normalized_phone.len() < 8 || normalized_phone.len() > 18 {
            return Err(AppError::BadRequest(
                "Nomor WhatsApp marketing harus berisi 8 sampai 18 digit.".to_owned(),
            ));
        }
        contact.phone = normalized_phone;
        let saved = self
            .repo
            .upsert_marketing_contact(&contact)
            .await
            .map_err(AppError::Internal)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.marketing.upsert",
            "marketing_contact",
            Some(&saved.id.to_string()),
            json!({ "name": saved.name }),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_marketing_contact(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_marketing_contact(id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound(
                "Kontak marketing tidak ditemukan.".to_owned(),
            ));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.marketing.delete",
            "marketing_contact",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_clusters_admin(&self) -> Result<Vec<ClusterDetail>, AppError> {
        self.repo
            .list_clusters_detailed(false)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn create_cluster(
        &self,
        mut input: UpsertCluster,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<ClusterSummary, AppError> {
        validate_cluster(&input)?;
        input.id = Uuid::new_v4();
        let created = self.repo.create_cluster(&input).await.map_err(map_db_err)?;
        if created.is_published {
            drop(
                self.repo
                    .delete_redirect(&format!("/cluster/{}/", created.slug))
                    .await,
            );
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.cluster.create",
            "cluster",
            Some(&created.id.to_string()),
            json!({ "slug": created.slug }),
            request_id,
        )
        .await;
        Ok(created)
    }

    pub async fn update_cluster(
        &self,
        id: Uuid,
        mut input: UpsertCluster,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<ClusterSummary, AppError> {
        validate_cluster(&input)?;
        let prev_slug = self
            .cache
            .load()
            .clusters
            .iter()
            .find(|c| c.id == id && c.is_published)
            .map(|c| c.slug.clone());
        input.id = id;
        let updated = self
            .repo
            .update_cluster(&input)
            .await
            .map_err(map_db_err)?
            .ok_or_else(|| AppError::NotFound("Cluster tidak ditemukan.".to_owned()))?;
        if updated.is_published {
            let canonical = format!("/cluster/{}/", updated.slug);
            drop(self.repo.delete_redirect(&canonical).await);
            if let Some(old_slug) = prev_slug {
                if old_slug != updated.slug {
                    drop(
                        self.repo
                            .upsert_redirect(&RedirectRecord {
                                source_path: format!("/cluster/{old_slug}/"),
                                destination_path: canonical,
                                permanent: true,
                            })
                            .await,
                    );
                }
            }
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.cluster.update",
            "cluster",
            Some(&id.to_string()),
            json!({ "slug": updated.slug }),
            request_id,
        )
        .await;
        Ok(updated)
    }

    pub async fn delete_cluster(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_cluster(id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound("Cluster tidak ditemukan.".to_owned()));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.cluster.delete",
            "cluster",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn replace_cluster_gallery(
        &self,
        cluster_id: Uuid,
        items: Vec<ClusterGalleryItem>,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<Vec<ClusterGalleryItem>, AppError> {
        if items.len() > MAX_GALLERY_ITEMS {
            return Err(AppError::BadRequest(format!(
                "Maksimal {MAX_GALLERY_ITEMS} item galeri per klaster."
            )));
        }
        for item in &items {
            validate_media_ref("image_key galeri", &item.image_key, false)?;
            validate_text_field("caption galeri", &item.caption, 0, 300)?;
        }
        if !self
            .repo
            .cluster_exists(cluster_id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound("Cluster tidak ditemukan.".to_owned()));
        }
        let saved = self
            .repo
            .replace_cluster_gallery(cluster_id, &items)
            .await
            .map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.cluster.gallery.replace",
            "cluster",
            Some(&cluster_id.to_string()),
            json!({ "count": saved.len() }),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn add_cluster_gallery_item(
        &self,
        cluster_id: Uuid,
        mut item: ClusterGalleryItem,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<ClusterGalleryItem, AppError> {
        validate_media_ref("image_key galeri", &item.image_key, false)?;
        validate_text_field("caption galeri", &item.caption, 0, 300)?;
        if !self
            .repo
            .cluster_exists(cluster_id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound("Cluster tidak ditemukan.".to_owned()));
        }
        if item.id.is_nil() {
            item.id = Uuid::new_v4();
        }
        let saved = self
            .repo
            .add_gallery_item(cluster_id, &item)
            .await
            .map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.cluster.gallery.add",
            "cluster",
            Some(&cluster_id.to_string()),
            json!({ "item_id": saved.id }),
            request_id,
        )
        .await;
        Ok(saved)
    }

    pub async fn delete_cluster_gallery_item(
        &self,
        cluster_id: Uuid,
        item_id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_gallery_item(cluster_id, item_id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound(
                "Foto galeri tidak ditemukan.".to_owned(),
            ));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.cluster.gallery.delete",
            "cluster",
            Some(&cluster_id.to_string()),
            json!({ "item_id": item_id }),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn create_unit(
        &self,
        mut input: UpsertUnit,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<UnitRecord, AppError> {
        validate_unit(&input)?;
        input.id = Uuid::new_v4();
        let created = self.repo.create_unit(&input).await.map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.unit.create",
            "unit",
            Some(&created.id.to_string()),
            json!({ "slug": created.slug }),
            request_id,
        )
        .await;
        Ok(created)
    }

    pub async fn update_unit(
        &self,
        id: Uuid,
        mut input: UpsertUnit,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<UnitRecord, AppError> {
        validate_unit(&input)?;
        input.id = id;
        let updated = self
            .repo
            .update_unit(&input)
            .await
            .map_err(map_db_err)?
            .ok_or_else(|| AppError::NotFound("Tipe hunian tidak ditemukan.".to_owned()))?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.unit.update",
            "unit",
            Some(&id.to_string()),
            json!({ "slug": updated.slug, "is_sold": updated.is_sold }),
            request_id,
        )
        .await;
        Ok(updated)
    }

    pub async fn delete_unit(
        &self,
        cluster_id: Uuid,
        unit_id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_unit(cluster_id, unit_id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound(
                "Tipe hunian tidak ditemukan.".to_owned(),
            ));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.unit.delete",
            "unit",
            Some(&unit_id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_facilities_admin(&self) -> Result<Vec<FacilityRecord>, AppError> {
        self.repo
            .list_facilities(false)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn create_facility(
        &self,
        mut input: UpsertFacility,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<FacilityRecord, AppError> {
        validate_facility(&input)?;
        input.id = Uuid::new_v4();
        let created = self
            .repo
            .create_facility(&input)
            .await
            .map_err(map_db_err)?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.facility.create",
            "facility",
            Some(&created.id.to_string()),
            json!({ "slug": created.slug }),
            request_id,
        )
        .await;
        Ok(created)
    }

    pub async fn update_facility(
        &self,
        id: Uuid,
        mut input: UpsertFacility,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<FacilityRecord, AppError> {
        validate_facility(&input)?;
        input.id = id;
        let updated = self
            .repo
            .update_facility(&input)
            .await
            .map_err(map_db_err)?
            .ok_or_else(|| AppError::NotFound("Fasilitas tidak ditemukan.".to_owned()))?;
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.facility.update",
            "facility",
            Some(&id.to_string()),
            json!({ "slug": updated.slug }),
            request_id,
        )
        .await;
        Ok(updated)
    }

    pub async fn delete_facility(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_facility(id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound("Fasilitas tidak ditemukan.".to_owned()));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.facility.delete",
            "facility",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    pub async fn list_articles_admin(&self) -> Result<Vec<ArticleDetail>, AppError> {
        self.repo
            .list_articles_detailed(false)
            .await
            .map_err(AppError::Internal)
    }

    pub async fn create_article(
        &self,
        mut input: UpsertArticle,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<ArticleDetail, AppError> {
        validate_article(&input)?;
        input.id = Uuid::new_v4();
        let created = self.repo.create_article(&input).await.map_err(map_db_err)?;
        if created.is_published {
            drop(
                self.repo
                    .delete_redirect(&format!("/berita/{}/", created.slug))
                    .await,
            );
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.article.create",
            "article",
            Some(&created.id.to_string()),
            json!({ "slug": created.slug }),
            request_id,
        )
        .await;
        Ok(created)
    }

    pub async fn update_article(
        &self,
        id: Uuid,
        mut input: UpsertArticle,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<ArticleDetail, AppError> {
        validate_article(&input)?;
        let prev_slug = self
            .cache
            .load()
            .articles
            .iter()
            .find(|a| a.id == id && a.is_published)
            .map(|a| a.slug.clone());
        input.id = id;
        let updated = self
            .repo
            .update_article(&input)
            .await
            .map_err(map_db_err)?
            .ok_or_else(|| AppError::NotFound("Artikel tidak ditemukan.".to_owned()))?;
        if updated.is_published {
            let canonical = format!("/berita/{}/", updated.slug);
            drop(self.repo.delete_redirect(&canonical).await);
            if let Some(old_slug) = prev_slug {
                if old_slug != updated.slug {
                    drop(
                        self.repo
                            .upsert_redirect(&RedirectRecord {
                                source_path: format!("/berita/{old_slug}/"),
                                destination_path: canonical,
                                permanent: true,
                            })
                            .await,
                    );
                }
            }
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.article.update",
            "article",
            Some(&id.to_string()),
            json!({ "slug": updated.slug }),
            request_id,
        )
        .await;
        Ok(updated)
    }

    pub async fn delete_article(
        &self,
        id: Uuid,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<(), AppError> {
        if !self
            .repo
            .delete_article(id)
            .await
            .map_err(AppError::Internal)?
        {
            return Err(AppError::NotFound("Artikel tidak ditemukan.".to_owned()));
        }
        self.after_mutation().await;
        self.audit_event(
            actor_id,
            "content.article.delete",
            "article",
            Some(&id.to_string()),
            json!({}),
            request_id,
        )
        .await;
        Ok(())
    }

    async fn audit_event(
        &self,
        actor_id: Uuid,
        action: &str,
        resource_type: &str,
        resource_id: Option<&str>,
        summary: serde_json::Value,
        request_id: Option<String>,
    ) {
        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: AuditActorType::User,
                action: action.to_owned(),
                resource_type: resource_type.to_owned(),
                resource_id: resource_id.map(ToOwned::to_owned),
                summary,
                request_id,
            })
            .await;
    }
}

fn validate_text_field(label: &str, value: &str, min: usize, max: usize) -> Result<(), AppError> {
    if has_null_byte(value) {
        return Err(AppError::BadRequest(format!(
            "{label} mengandung karakter terlarang."
        )));
    }
    let len = value.trim().chars().count();
    if len < min || len > max {
        return Err(AppError::BadRequest(format!("{label} tidak valid.")));
    }
    Ok(())
}

/// Allow safe image/video keys (relative slugs/paths) or `https://`/`http://` URLs; block `javascript:`/`data:`, `..`, and `\`.
fn validate_media_ref(label: &str, raw: &str, allow_empty: bool) -> Result<(), AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return if allow_empty {
            Ok(())
        } else {
            Err(AppError::BadRequest(format!("{label} wajib diisi.")))
        };
    }
    if has_null_byte(trimmed)
        || trimmed.len() > 1024
        || trimmed.contains('\\')
        || trimmed
            .bytes()
            .any(|b| b < 0x20 || b == 0x7f || matches!(b, b'<' | b'>' | b'"' | b'\''))
        || trimmed.split('/').any(|seg| seg == "..")
    {
        return Err(AppError::BadRequest(format!("{label} tidak valid.")));
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.contains(':') && !is_safe_href(trimmed, allow_empty) {
        return Err(AppError::BadRequest(format!(
            "Skema URL {label} tidak diizinkan."
        )));
    }
    if trimmed.starts_with("//") {
        return Err(AppError::BadRequest(format!(
            "URL protocol-relative pada {label} tidak diizinkan."
        )));
    }
    Ok(())
}

fn validate_site(site: &SiteSettingsRecord) -> Result<(), AppError> {
    validate_text_field("Nama situs", &site.name, 1, 120)?;
    validate_text_field("Tagline", &site.tagline, 0, 240)?;
    validate_text_field("Nomor telepon", &site.phone, 0, 40)?;
    validate_text_field("Alamat", &site.address, 0, 400)?;
    if !site.email.trim().is_empty() && !is_valid_email(site.email.trim()) {
        return Err(AppError::BadRequest("Email situs tidak valid.".to_owned()));
    }
    if !site.phone_href.trim().is_empty() {
        let ph = site.phone_href.trim();
        let phone_ok = !has_null_byte(ph)
            && ph.len() <= 40
            && ph.chars().any(|c| c.is_ascii_digit())
            && ph
                .chars()
                .all(|c| c.is_ascii_digit() || matches!(c, '+' | '-' | ' ' | '(' | ')'));
        if !phone_ok {
            return Err(AppError::BadRequest("phoneHref tidak valid.".to_owned()));
        }
    }
    if let Some(lat) = site.office_lat {
        if !lat.is_finite() || !(-90.0..=90.0).contains(&lat) {
            return Err(AppError::BadRequest(
                "Latitude kantor tidak valid.".to_owned(),
            ));
        }
    }
    if let Some(lng) = site.office_lng {
        if !lng.is_finite() || !(-180.0..=180.0).contains(&lng) {
            return Err(AppError::BadRequest(
                "Longitude kantor tidak valid.".to_owned(),
            ));
        }
    }
    if let Some(url) = site.office_maps_url.as_deref() {
        if !is_safe_href(url, true) {
            return Err(AppError::BadRequest(
                "URL peta kantor tidak valid.".to_owned(),
            ));
        }
    }
    if !is_safe_href(&site.instagram, true) {
        return Err(AppError::BadRequest(
            "URL Instagram tidak valid.".to_owned(),
        ));
    }
    if !is_safe_href(&site.maps, true) {
        return Err(AppError::BadRequest("URL Maps tidak valid.".to_owned()));
    }
    if site.hours.len() > MAX_HOURS_ITEMS {
        return Err(AppError::BadRequest(
            "Daftar jam operasional terlalu panjang.".to_owned(),
        ));
    }
    for h in &site.hours {
        validate_text_field("Jam operasional", h, 0, 120)?;
    }
    Ok(())
}

fn validate_facility(input: &UpsertFacility) -> Result<(), AppError> {
    if !is_valid_slug(&input.slug) {
        return Err(AppError::BadRequest(
            "Slug fasilitas tidak valid.".to_owned(),
        ));
    }
    validate_text_field("Nama fasilitas", &input.name, 1, 120)?;
    validate_text_field("Label fasilitas", &input.label, 0, 120)?;
    validate_text_field("Deskripsi fasilitas", &input.description, 0, 4_000)?;
    validate_media_ref("image fasilitas", &input.image, true)?;
    if input.items.len() > MAX_FEATURES_ITEMS {
        return Err(AppError::BadRequest(
            "Terlalu banyak item fasilitas.".to_owned(),
        ));
    }
    for item in &input.items {
        validate_text_field("Item fasilitas", item, 0, 200)?;
    }
    Ok(())
}

fn validate_cluster(input: &UpsertCluster) -> Result<(), AppError> {
    if !is_valid_slug(&input.slug) {
        return Err(AppError::BadRequest("Slug cluster tidak valid.".to_owned()));
    }
    validate_text_field("Nama cluster", &input.name, 1, 120)?;
    validate_text_field("Tagline cluster", &input.tagline, 0, 240)?;
    validate_text_field("Deskripsi cluster", &input.description, 0, 8_000)?;
    validate_media_ref("hero cluster", &input.hero, true)?;
    if let Some(sp) = &input.siteplan {
        validate_media_ref("siteplan cluster", sp, true)?;
    }
    if let Some(v) = &input.video {
        validate_media_ref("video cluster", v, true)?;
    }
    if let Some(src) = &input.source {
        validate_media_ref("source cluster", src, true)?;
    }
    if let Some(lbl) = &input.label {
        validate_text_field("label cluster", lbl, 0, 100)?;
    }
    if let Some(avail) = &input.availability {
        validate_text_field("availability cluster", avail, 0, 100)?;
    }
    if input.features.len() > MAX_FEATURES_ITEMS {
        return Err(AppError::BadRequest(
            "Terlalu banyak fitur cluster.".to_owned(),
        ));
    }
    for f in &input.features {
        validate_text_field("Fitur cluster", f, 0, 200)?;
    }
    if !matches!(input.category.as_str(), "residential" | "commercial") {
        return Err(AppError::BadRequest(
            "Kategori cluster harus residential atau commercial.".to_owned(),
        ));
    }
    Ok(())
}

fn validate_unit(input: &UpsertUnit) -> Result<(), AppError> {
    if !is_valid_slug(&input.slug) {
        return Err(AppError::BadRequest("Slug unit tidak valid.".to_owned()));
    }
    validate_text_field("Nama unit", &input.name, 1, 120)?;
    validate_media_ref("image unit", &input.image, true)?;
    if let Some(fp) = &input.floorplan {
        validate_media_ref("floorplan unit", fp, true)?;
    }
    let max_area = Decimal::from(9_999_999);
    if input.building < Decimal::ZERO
        || input.building > max_area
        || input.land < Decimal::ZERO
        || input.land > max_area
        || input.bedrooms < 0
        || input.bedrooms > 99
        || input.bathrooms < 0
        || input.bathrooms > 99
        || input.carports < 0
        || input.carports > 50
        || input.floors < 1
        || input.floors > 20
    {
        return Err(AppError::BadRequest(
            "Spesifikasi luas, kamar, carport, atau lantai di luar batas valid.".to_owned(),
        ));
    }
    Ok(())
}

fn validate_article(input: &UpsertArticle) -> Result<(), AppError> {
    if !is_valid_slug(&input.slug) {
        return Err(AppError::BadRequest("Slug artikel tidak valid.".to_owned()));
    }
    validate_text_field("Judul artikel", &input.title, 1, 200)?;
    validate_text_field("Kategori artikel", &input.category, 0, 80)?;
    validate_text_field("Ringkasan artikel", &input.excerpt, 0, 1_000)?;
    validate_media_ref("image artikel", &input.image, true)?;
    if let Some(src) = &input.source {
        validate_media_ref("source artikel", src, true)?;
    }
    if let Some(ext) = &input.external_source_url {
        if !is_safe_href(ext, true) {
            return Err(AppError::BadRequest(
                "external_source_url tidak valid.".to_owned(),
            ));
        }
    }
    if input.reading_minutes < 1 || input.reading_minutes > 240 {
        return Err(AppError::BadRequest(
            "reading_minutes harus antara 1 dan 240.".to_owned(),
        ));
    }
    if input.blocks.len() > MAX_ARTICLE_BLOCKS {
        return Err(AppError::BadRequest(
            "Terlalu banyak blok artikel.".to_owned(),
        ));
    }
    for block in &input.blocks {
        if !matches!(block.block_type.as_str(), "paragraph" | "heading") {
            return Err(AppError::BadRequest(
                "Tipe blok artikel harus paragraph atau heading.".to_owned(),
            ));
        }
        validate_text_field("Isi blok artikel", &block.text, 0, 20_000)?;
    }
    Ok(())
}

fn is_valid_content_key(raw: &str) -> bool {
    !raw.is_empty()
        && raw.len() <= 80
        && raw
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}

fn validate_redirect_path(label: &str, raw: &str, allow_external: bool) -> Result<(), AppError> {
    if has_null_byte(raw)
        || raw.is_empty()
        || raw.len() > 300
        || raw.contains('\\')
        || raw
            .bytes()
            .any(|b| b <= 0x20 || b == 0x7f || matches!(b, b'<' | b'>' | b'"' | b'\''))
    {
        return Err(AppError::BadRequest(format!("{label} tidak valid.")));
    }
    if allow_external && (raw.starts_with("https://") || raw.starts_with("http://")) {
        if !is_safe_href(raw, false) {
            return Err(AppError::BadRequest(format!("{label} tidak valid.")));
        }
        return Ok(());
    }
    if !raw.starts_with('/') || raw.starts_with("//") || raw.split('/').any(|seg| seg == "..") {
        return Err(AppError::BadRequest(format!(
            "{label} harus berupa path lokal diawali '/' tanpa '..'."
        )));
    }
    Ok(())
}

fn map_db_err(err: String) -> AppError {
    if err.contains("23505") || err.contains("duplicate key") {
        AppError::Conflict("Data dengan slug yang sama sudah ada.".to_owned())
    } else if err.contains("23503") || err.contains("foreign key") {
        AppError::BadRequest("Referensi data induk tidak ditemukan.".to_owned())
    } else if err.contains("23514") || err.contains("22003") {
        AppError::BadRequest(
            "Nilai angka atau format data di luar batas yang diizinkan.".to_owned(),
        )
    } else {
        AppError::Internal(err)
    }
}
