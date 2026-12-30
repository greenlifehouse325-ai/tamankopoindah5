use async_trait::async_trait;
use chrono::{DateTime, NaiveDate, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct MarketingContactRecord {
    pub id: Uuid,
    pub name: String,
    pub phone: String,
    pub sort_order: i32,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SiteSettingsRecord {
    pub name: String,
    pub tagline: String,
    pub phone: String,
    #[serde(rename = "phoneHref")]
    pub phone_href: String,
    pub email: String,
    pub address: String,
    pub hours: Vec<String>,
    pub instagram: String,
    pub maps: String,
    #[serde(default)]
    pub office_lat: Option<f64>,
    #[serde(default)]
    pub office_lng: Option<f64>,
    #[serde(default)]
    pub office_maps_url: Option<String>,
    #[serde(default)]
    pub marketing: Vec<MarketingContactRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct UnitRecord {
    pub id: Uuid,
    pub cluster_id: Uuid,
    pub slug: String,
    pub name: String,
    #[schema(value_type = f64)]
    #[serde(with = "rust_decimal::serde::float")]
    pub building: Decimal,
    #[schema(value_type = f64)]
    #[serde(with = "rust_decimal::serde::float")]
    pub land: Decimal,
    #[serde(default)]
    pub building_label: Option<String>,
    #[serde(default)]
    pub land_label: Option<String>,
    pub bedrooms: i32,
    pub bathrooms: i32,
    #[serde(default)]
    pub bedrooms_label: Option<String>,
    #[serde(default)]
    pub bathrooms_label: Option<String>,
    pub carports: i32,
    pub floors: i32,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub price_label: Option<String>,
    pub image: String,
    pub floorplan: Option<String>,
    pub image_asset_id: Option<Uuid>,
    pub floorplan_asset_id: Option<Uuid>,
    pub is_sold: bool,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ClusterGalleryItem {
    pub id: Uuid,
    pub image_key: String,
    pub caption: String,
    pub asset_id: Option<Uuid>,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ClusterSummary {
    pub id: Uuid,
    pub slug: String,
    pub name: String,
    pub category: String,
    pub tagline: String,
    pub description: String,
    pub hero: String,
    pub hero_asset_id: Option<Uuid>,
    pub siteplan: Option<String>,
    pub siteplan_asset_id: Option<Uuid>,
    pub features: Vec<String>,
    pub source: Option<String>,
    pub label: Option<String>,
    pub availability: Option<String>,
    pub video: Option<String>,
    pub video_asset_id: Option<Uuid>,
    pub is_published: bool,
    pub is_featured: bool,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ClusterDetail {
    pub id: Uuid,
    pub slug: String,
    pub name: String,
    pub category: String,
    pub tagline: String,
    pub description: String,
    pub hero: String,
    pub hero_asset_id: Option<Uuid>,
    pub gallery: Vec<String>,
    pub captions: Vec<String>,
    pub gallery_items: Vec<ClusterGalleryItem>,
    pub siteplan: Option<String>,
    pub siteplan_asset_id: Option<Uuid>,
    pub features: Vec<String>,
    pub units: Vec<UnitRecord>,
    pub source: Option<String>,
    pub label: Option<String>,
    pub availability: Option<String>,
    #[serde(rename = "soldUnits")]
    pub sold_units: Vec<String>,
    pub video: Option<String>,
    pub video_asset_id: Option<Uuid>,
    pub is_published: bool,
    pub is_featured: bool,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct FacilityRecord {
    pub id: Uuid,
    pub slug: String,
    pub name: String,
    pub label: String,
    pub description: String,
    pub image: String,
    pub image_asset_id: Option<Uuid>,
    pub items: Vec<String>,
    pub sort_order: i32,
    pub is_published: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct DestinationRecord {
    pub id: Uuid,
    pub facility_slug: String,
    pub label: String,
    pub address: String,
    pub query: String,
    pub place_id: Option<String>,
    pub image: String,
    pub image_asset_id: Option<Uuid>,
    pub alt: String,
    pub position: Option<String>,
    pub is_wide: bool,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ArticleBlockRecord {
    #[serde(rename = "type")]
    pub block_type: String,
    pub text: String,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct ArticleBlockInput {
    #[serde(rename = "type")]
    pub block_type: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ArticleSummary {
    pub id: Uuid,
    pub slug: String,
    pub title: String,
    pub date: NaiveDate,
    pub category: String,
    pub image: String,
    pub image_asset_id: Option<Uuid>,
    pub excerpt: String,
    pub source: Option<String>,
    pub external_source_url: Option<String>,
    pub focal_position: Option<String>,
    pub editorial_slot: Option<String>,
    #[serde(rename = "readingMinutes")]
    pub reading_minutes: i32,
    pub is_published: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ArticleDetail {
    pub id: Uuid,
    pub slug: String,
    pub title: String,
    pub date: NaiveDate,
    pub category: String,
    pub image: String,
    pub image_asset_id: Option<Uuid>,
    pub excerpt: String,
    pub blocks: Vec<ArticleBlockRecord>,
    pub source: Option<String>,
    pub external_source_url: Option<String>,
    pub focal_position: Option<String>,
    pub editorial_slot: Option<String>,
    #[serde(rename = "readingMinutes")]
    pub reading_minutes: i32,
    pub is_published: bool,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct BrochureRecord {
    pub id: Uuid,
    pub slug: String,
    pub cluster_slug: Option<String>,
    pub title: String,
    pub subtitle: Option<String>,
    pub file_path: String,
    pub asset_id: Option<Uuid>,
    pub cover_path: Option<String>,
    pub cover_asset_id: Option<Uuid>,
    pub unit_page_map: serde_json::Value,
    pub pages: i32,
    pub size_label: String,
    pub edition: String,
    pub sort_order: i32,
    pub is_published: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct LandmarkRecord {
    pub id: Uuid,
    pub facility_slug: String,
    pub nearby: serde_json::Value,
    pub extra: String,
    pub extra_asset_id: Option<Uuid>,
    pub caption: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct FaqRecord {
    pub id: Uuid,
    pub question: String,
    pub answer: String,
    pub link_label: Option<String>,
    pub link_href: Option<String>,
    pub sort_order: i32,
    pub is_published: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct RedirectRecord {
    pub source_path: String,
    pub destination_path: String,
    pub permanent: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct HandoverChapterRecord {
    pub id: Uuid,
    pub slug: String,
    pub title: String,
    pub image_key: String,
    pub asset_id: Option<Uuid>,
    pub video_slug: Option<String>,
    pub start_seconds: i32,
    pub sort_order: i32,
    pub is_published: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct EstateGalleryRecord {
    pub id: Uuid,
    pub group_label: String,
    pub image_key: String,
    pub asset_id: Option<Uuid>,
    pub caption: String,
    pub sort_order: i32,
    pub is_published: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PageHeroRecord {
    pub page_key: String,
    pub image_key: String,
    pub asset_id: Option<Uuid>,
    pub portrait_path: Option<String>,
    pub portrait_asset_id: Option<Uuid>,
    pub alt_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct MapPinRecord {
    pub id: Uuid,
    pub slug: String,
    pub name: String,
    pub pos_x: f64,
    pub pos_y: f64,
    pub info: String,
    pub target_url: Option<String>,
    pub target_label: Option<String>,
    pub is_3d_entry: bool,
    pub sort_order: i32,
    pub is_published: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PageSectionRecord {
    pub section_key: String,
    pub items: serde_json::Value,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, ToSchema)]
pub struct ContentCounts {
    pub clusters_count: usize,
    pub units_count: usize,
    pub sold_units_count: usize,
    pub facilities_count: usize,
    pub articles_count: usize,
    pub brochures_count: usize,
    pub videos_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SyncStateRecord {
    pub dirty: bool,
    pub pending_changes: i32,
    pub last_change_at: Option<DateTime<Utc>>,
    pub last_publish_at: Option<DateTime<Utc>>,
    pub last_publish_status: String,
    pub last_publish_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PublishSnapshotMeta {
    pub id: Uuid,
    pub created_at: DateTime<Utc>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct TrashItemRecord {
    pub id: Uuid,
    pub entity_type: String,
    pub entity_id: String,
    pub display_name: String,
    pub deleted_by: Option<Uuid>,
    pub deleted_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct VideoRecord {
    pub id: Uuid,
    pub slug: String,
    pub title: String,
    pub duration: String,
    pub poster_path: String,
    pub video_path: String,
    pub poster_asset_id: Option<Uuid>,
    pub video_asset_id: Option<Uuid>,
    pub sort_order: i32,
    pub is_published: bool,
}

#[derive(Debug, Clone)]
pub struct UpsertCluster {
    pub id: Uuid,
    pub slug: String,
    pub name: String,
    pub category: String,
    pub tagline: String,
    pub description: String,
    pub hero: String,
    pub hero_asset_id: Option<Uuid>,
    pub siteplan: Option<String>,
    pub siteplan_asset_id: Option<Uuid>,
    pub features: Vec<String>,
    pub source: Option<String>,
    pub label: Option<String>,
    pub availability: Option<String>,
    pub video: Option<String>,
    pub video_asset_id: Option<Uuid>,
    pub is_published: bool,
    pub is_featured: bool,
    pub sort_order: i32,
}

#[derive(Debug, Clone)]
pub struct UpsertUnit {
    pub id: Uuid,
    pub cluster_id: Uuid,
    pub slug: String,
    pub name: String,
    pub building: Decimal,
    pub land: Decimal,
    pub building_label: Option<String>,
    pub land_label: Option<String>,
    pub bedrooms: i32,
    pub bathrooms: i32,
    pub bedrooms_label: Option<String>,
    pub bathrooms_label: Option<String>,
    pub carports: i32,
    pub floors: i32,
    pub note: Option<String>,
    pub price_label: Option<String>,
    pub image: String,
    pub floorplan: Option<String>,
    pub image_asset_id: Option<Uuid>,
    pub floorplan_asset_id: Option<Uuid>,
    pub is_sold: bool,
    pub sort_order: i32,
}

#[derive(Debug, Clone)]
pub struct UpsertFacility {
    pub id: Uuid,
    pub slug: String,
    pub name: String,
    pub label: String,
    pub description: String,
    pub image: String,
    pub image_asset_id: Option<Uuid>,
    pub items: Vec<String>,
    pub sort_order: i32,
    pub is_published: bool,
}

#[derive(Debug, Clone)]
pub struct UpsertArticle {
    pub id: Uuid,
    pub slug: String,
    pub title: String,
    pub date: NaiveDate,
    pub category: String,
    pub image: String,
    pub image_asset_id: Option<Uuid>,
    pub excerpt: String,
    pub source: Option<String>,
    pub external_source_url: Option<String>,
    pub focal_position: Option<String>,
    pub editorial_slot: Option<String>,
    pub reading_minutes: i32,
    pub is_published: bool,
    pub blocks: Vec<ArticleBlockInput>,
}

#[async_trait]
pub trait ContentRepository: Send + Sync {
    async fn load_site(&self) -> Result<Option<SiteSettingsRecord>, String>;
    async fn upsert_site(&self, site: &SiteSettingsRecord) -> Result<SiteSettingsRecord, String>;
    async fn upsert_marketing_contact(
        &self,
        contact: &MarketingContactRecord,
    ) -> Result<MarketingContactRecord, String>;
    async fn delete_marketing_contact(&self, id: Uuid) -> Result<bool, String>;

    async fn list_clusters_detailed(
        &self,
        only_published: bool,
    ) -> Result<Vec<ClusterDetail>, String>;
    async fn create_cluster(&self, input: &UpsertCluster) -> Result<ClusterSummary, String>;
    async fn update_cluster(&self, input: &UpsertCluster)
        -> Result<Option<ClusterSummary>, String>;
    async fn delete_cluster(&self, id: Uuid) -> Result<bool, String>;
    async fn replace_cluster_gallery(
        &self,
        cluster_id: Uuid,
        items: &[ClusterGalleryItem],
    ) -> Result<Vec<ClusterGalleryItem>, String>;

    async fn create_unit(&self, input: &UpsertUnit) -> Result<UnitRecord, String>;
    async fn update_unit(&self, input: &UpsertUnit) -> Result<Option<UnitRecord>, String>;
    async fn delete_unit(&self, cluster_id: Uuid, unit_id: Uuid) -> Result<bool, String>;

    async fn list_facilities(&self, only_published: bool) -> Result<Vec<FacilityRecord>, String>;
    async fn create_facility(&self, input: &UpsertFacility) -> Result<FacilityRecord, String>;
    async fn update_facility(
        &self,
        input: &UpsertFacility,
    ) -> Result<Option<FacilityRecord>, String>;
    async fn delete_facility(&self, id: Uuid) -> Result<bool, String>;

    async fn list_destinations(
        &self,
        facility_slug: Option<&str>,
    ) -> Result<Vec<DestinationRecord>, String>;
    async fn upsert_destination(&self, d: &DestinationRecord) -> Result<DestinationRecord, String> {
        Ok(d.clone())
    }
    async fn delete_destination(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }

    async fn list_articles_detailed(
        &self,
        only_published: bool,
    ) -> Result<Vec<ArticleDetail>, String>;
    async fn create_article(&self, input: &UpsertArticle) -> Result<ArticleDetail, String>;
    async fn update_article(&self, input: &UpsertArticle) -> Result<Option<ArticleDetail>, String>;
    async fn delete_article(&self, id: Uuid) -> Result<bool, String>;

    async fn list_brochures(&self, only_published: bool) -> Result<Vec<BrochureRecord>, String>;
    async fn list_videos(&self, only_published: bool) -> Result<Vec<VideoRecord>, String>;
    async fn list_landmarks(&self) -> Result<Vec<LandmarkRecord>, String> {
        Ok(Vec::new())
    }
    async fn upsert_landmark(&self, l: &LandmarkRecord) -> Result<LandmarkRecord, String> {
        Ok(l.clone())
    }
    async fn delete_landmark(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_faqs(&self, _only_published: bool) -> Result<Vec<FaqRecord>, String> {
        Ok(Vec::new())
    }
    async fn upsert_faq(&self, faq: &FaqRecord) -> Result<FaqRecord, String> {
        Ok(faq.clone())
    }
    async fn delete_faq(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_redirects(&self) -> Result<Vec<RedirectRecord>, String> {
        Ok(Vec::new())
    }
    async fn upsert_redirect(&self, r: &RedirectRecord) -> Result<RedirectRecord, String> {
        Ok(r.clone())
    }
    async fn delete_redirect(&self, _source_path: &str) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_handover_chapters(
        &self,
        _only_published: bool,
    ) -> Result<Vec<HandoverChapterRecord>, String> {
        Ok(Vec::new())
    }
    async fn upsert_handover_chapter(
        &self,
        c: &HandoverChapterRecord,
    ) -> Result<HandoverChapterRecord, String> {
        Ok(c.clone())
    }
    async fn delete_handover_chapter(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_estate_gallery(
        &self,
        _only_published: bool,
    ) -> Result<Vec<EstateGalleryRecord>, String> {
        Ok(Vec::new())
    }
    async fn upsert_estate_gallery_item(
        &self,
        item: &EstateGalleryRecord,
    ) -> Result<EstateGalleryRecord, String> {
        Ok(item.clone())
    }
    async fn delete_estate_gallery_item(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_page_heroes(&self) -> Result<Vec<PageHeroRecord>, String> {
        Ok(Vec::new())
    }
    async fn upsert_page_hero(&self, h: &PageHeroRecord) -> Result<PageHeroRecord, String> {
        Ok(h.clone())
    }
    async fn delete_page_hero(&self, _page_key: &str) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_map_pins(&self, _only_published: bool) -> Result<Vec<MapPinRecord>, String> {
        Ok(Vec::new())
    }
    async fn upsert_map_pin(&self, p: &MapPinRecord) -> Result<MapPinRecord, String> {
        Ok(p.clone())
    }
    async fn delete_map_pin(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn list_page_sections(&self) -> Result<Vec<PageSectionRecord>, String> {
        Ok(Vec::new())
    }
    async fn upsert_page_section(
        &self,
        s: &PageSectionRecord,
    ) -> Result<PageSectionRecord, String> {
        Ok(s.clone())
    }
    async fn delete_page_section(&self, _section_key: &str) -> Result<bool, String> {
        Ok(false)
    }
    async fn upsert_brochure(&self, b: &BrochureRecord) -> Result<BrochureRecord, String> {
        Ok(b.clone())
    }
    async fn delete_brochure(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn upsert_video(&self, v: &VideoRecord) -> Result<VideoRecord, String> {
        Ok(v.clone())
    }
    async fn delete_video(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn cluster_exists(&self, _id: Uuid) -> Result<bool, String> {
        Ok(true)
    }
    async fn add_gallery_item(
        &self,
        _cluster_id: Uuid,
        item: &ClusterGalleryItem,
    ) -> Result<ClusterGalleryItem, String> {
        Ok(item.clone())
    }
    async fn delete_gallery_item(&self, _cluster_id: Uuid, _item_id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
    async fn count_all(&self) -> Result<ContentCounts, String> {
        Ok(ContentCounts::default())
    }
    async fn get_sync_state(&self) -> Result<SyncStateRecord, String> {
        Ok(SyncStateRecord {
            dirty: false,
            pending_changes: 0,
            last_change_at: None,
            last_publish_at: None,
            last_publish_status: "idle".to_owned(),
            last_publish_error: None,
        })
    }
    async fn mark_sync_dirty(&self) -> Result<(), String> {
        Ok(())
    }
    async fn mark_sync_published(
        &self,
        _status: &str,
        _error: Option<&str>,
    ) -> Result<SyncStateRecord, String> {
        self.get_sync_state().await
    }
    async fn create_publish_snapshot(
        &self,
        _actor_id: Option<Uuid>,
        note: &str,
    ) -> Result<PublishSnapshotMeta, String> {
        Ok(PublishSnapshotMeta {
            id: Uuid::new_v4(),
            created_at: Utc::now(),
            note: note.to_owned(),
        })
    }
    async fn get_latest_publish_snapshot(&self) -> Result<Option<PublishSnapshotMeta>, String> {
        Ok(None)
    }
    async fn rollback_to_latest_snapshot(&self) -> Result<Option<PublishSnapshotMeta>, String> {
        Ok(None)
    }
    async fn list_trash_items(&self) -> Result<Vec<TrashItemRecord>, String> {
        Ok(Vec::new())
    }
    async fn restore_trash_item(
        &self,
        _id: Uuid,
        _actor_id: Option<Uuid>,
    ) -> Result<Option<TrashItemRecord>, String> {
        Ok(None)
    }
    async fn purge_trash_item(&self, _id: Uuid) -> Result<bool, String> {
        Ok(false)
    }
}
