use std::collections::HashMap;

use async_trait::async_trait;
use chrono::{DateTime, NaiveDate, Utc};
use rust_decimal::Decimal;
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::domain::{
    ArticleBlockRecord, ArticleDetail, BrochureRecord, ClusterDetail, ClusterGalleryItem,
    ClusterSummary, ContentCounts, ContentRepository, DestinationRecord, EstateGalleryRecord,
    FacilityRecord, FaqRecord, HandoverChapterRecord, LandmarkRecord, MapPinRecord,
    MarketingContactRecord, PageHeroRecord, PageSectionRecord, PublishSnapshotMeta, RedirectRecord,
    SiteSettingsRecord, SyncStateRecord, TrashItemRecord, UnitRecord, UpsertArticle, UpsertCluster,
    UpsertFacility, UpsertUnit, VideoRecord,
};

#[derive(Clone)]
pub struct PgContentRepository {
    pool: PgPool,
}

const SNAPSHOT_TABLES: &[&str] = &[
    "site_settings",
    "marketing_contacts",
    "clusters",
    "cluster_gallery",
    "units",
    "facilities",
    "destinations",
    "landmarks",
    "articles",
    "article_blocks",
    "brochures",
    "videos",
    "handover_chapters",
    "estate_gallery",
    "page_heroes",
    "map_pins",
    "faqs",
    "page_sections",
    "redirects",
];

const SNAPSHOT_DELETE_ORDER: &[&str] = &[
    "cluster_gallery",
    "units",
    "article_blocks",
    "clusters",
    "articles",
    "site_settings",
    "marketing_contacts",
    "facilities",
    "destinations",
    "landmarks",
    "brochures",
    "videos",
    "handover_chapters",
    "estate_gallery",
    "page_heroes",
    "map_pins",
    "faqs",
    "page_sections",
    "redirects",
];

impl PgContentRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn archive_to_trash(
        &self,
        entity_type: &str,
        entity_id: &str,
        display_name: &str,
        payload: serde_json::Value,
    ) -> Result<(), String> {
        if sqlx::query(
            "DELETE FROM content.trash_items WHERE restored_at IS NULL AND expires_at <= NOW()",
        )
        .execute(&self.pool)
        .await
        .is_err()
        {
            tracing::warn!("Pemeliharaan arsip konten gagal");
        }
        sqlx::query(
            "INSERT INTO content.trash_items (id, entity_type, entity_id, display_name, payload) \
             VALUES ($1, $2, $3, $4, $5)",
        )
        .bind(Uuid::new_v4())
        .bind(entity_type)
        .bind(entity_id)
        .bind(display_name)
        .bind(payload)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn snapshot_single_row_uuid(&self, table: &str, id: Uuid) -> Option<serde_json::Value> {
        let sql = format!("SELECT to_jsonb(t) FROM content.{table} t WHERE id = $1");
        sqlx::query_scalar::<_, serde_json::Value>(&sql)
            .bind(id)
            .fetch_optional(&self.pool)
            .await
            .ok()
            .flatten()
    }

    async fn snapshot_single_row_text(
        &self,
        table: &str,
        col: &str,
        val: &str,
    ) -> Option<serde_json::Value> {
        let sql = format!("SELECT to_jsonb(t) FROM content.{table} t WHERE {col} = $1");
        sqlx::query_scalar::<_, serde_json::Value>(&sql)
            .bind(val)
            .fetch_optional(&self.pool)
            .await
            .ok()
            .flatten()
    }

    async fn snapshot_rows_by_uuid_fk(
        &self,
        table: &str,
        fk_col: &str,
        fk_val: Uuid,
    ) -> serde_json::Value {
        let sql = format!(
            "SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM content.{table} t WHERE {fk_col} = $1"
        );
        sqlx::query_scalar::<_, serde_json::Value>(&sql)
            .bind(fk_val)
            .fetch_one(&self.pool)
            .await
            .unwrap_or_else(|_| serde_json::json!([]))
    }
}

#[derive(FromRow)]
struct SiteRow {
    name: String,
    tagline: String,
    phone: String,
    phone_href: String,
    email: String,
    address: String,
    hours: Vec<String>,
    instagram: String,
    maps: String,
    office_lat: Option<f64>,
    office_lng: Option<f64>,
    office_maps_url: Option<String>,
}

#[derive(FromRow)]
struct MarketingRow {
    id: Uuid,
    name: String,
    phone: String,
    sort_order: i32,
    is_active: bool,
}

#[derive(FromRow)]
struct ClusterRow {
    id: Uuid,
    slug: String,
    name: String,
    category: String,
    tagline: String,
    description: String,
    hero: String,
    hero_asset_id: Option<Uuid>,
    siteplan: Option<String>,
    siteplan_asset_id: Option<Uuid>,
    features: Vec<String>,
    source: Option<String>,
    label: Option<String>,
    availability: Option<String>,
    video: Option<String>,
    video_asset_id: Option<Uuid>,
    is_published: bool,
    is_featured: bool,
    sort_order: i32,
}

impl From<ClusterRow> for ClusterSummary {
    fn from(r: ClusterRow) -> Self {
        Self {
            id: r.id,
            slug: r.slug,
            name: r.name,
            category: r.category,
            tagline: r.tagline,
            description: r.description,
            hero: r.hero,
            hero_asset_id: r.hero_asset_id,
            siteplan: r.siteplan,
            siteplan_asset_id: r.siteplan_asset_id,
            features: r.features,
            source: r.source,
            label: r.label,
            availability: r.availability,
            video: r.video,
            video_asset_id: r.video_asset_id,
            is_published: r.is_published,
            is_featured: r.is_featured,
            sort_order: r.sort_order,
        }
    }
}

#[derive(FromRow)]
struct GalleryRow {
    id: Uuid,
    cluster_id: Uuid,
    image_key: String,
    caption: String,
    asset_id: Option<Uuid>,
    sort_order: i32,
}

#[derive(FromRow)]
struct UnitRow {
    id: Uuid,
    cluster_id: Uuid,
    slug: String,
    name: String,
    building_sqm: Decimal,
    land_sqm: Decimal,
    building_label: Option<String>,
    land_label: Option<String>,
    bedrooms: i32,
    bathrooms: i32,
    bedrooms_label: Option<String>,
    bathrooms_label: Option<String>,
    carports: i32,
    floors: i32,
    note: Option<String>,
    price_label: Option<String>,
    image: String,
    floorplan: Option<String>,
    image_asset_id: Option<Uuid>,
    floorplan_asset_id: Option<Uuid>,
    is_sold: bool,
    sort_order: i32,
}

impl From<UnitRow> for UnitRecord {
    fn from(r: UnitRow) -> Self {
        Self {
            id: r.id,
            cluster_id: r.cluster_id,
            slug: r.slug,
            name: r.name,
            building: r.building_sqm,
            land: r.land_sqm,
            building_label: r.building_label,
            land_label: r.land_label,
            bedrooms: r.bedrooms,
            bathrooms: r.bathrooms,
            bedrooms_label: r.bedrooms_label,
            bathrooms_label: r.bathrooms_label,
            carports: r.carports,
            floors: r.floors,
            note: r.note,
            price_label: r.price_label,
            image: r.image,
            floorplan: r.floorplan,
            image_asset_id: r.image_asset_id,
            floorplan_asset_id: r.floorplan_asset_id,
            is_sold: r.is_sold,
            sort_order: r.sort_order,
        }
    }
}

#[derive(FromRow)]
struct FacilityRow {
    id: Uuid,
    slug: String,
    name: String,
    label: String,
    description: String,
    image: String,
    image_asset_id: Option<Uuid>,
    items: Vec<String>,
    sort_order: i32,
    is_published: bool,
}

impl From<FacilityRow> for FacilityRecord {
    fn from(r: FacilityRow) -> Self {
        Self {
            id: r.id,
            slug: r.slug,
            name: r.name,
            label: r.label,
            description: r.description,
            image: r.image,
            image_asset_id: r.image_asset_id,
            items: r.items,
            sort_order: r.sort_order,
            is_published: r.is_published,
        }
    }
}

#[derive(FromRow)]
struct DestinationRow {
    id: Uuid,
    facility_slug: String,
    label: String,
    address: String,
    query: String,
    place_id: Option<String>,
    image: String,
    image_asset_id: Option<Uuid>,
    alt: String,
    position: Option<String>,
    is_wide: bool,
    sort_order: i32,
}

#[derive(FromRow)]
struct ArticleRow {
    id: Uuid,
    slug: String,
    title: String,
    published_date: NaiveDate,
    category: String,
    image: String,
    image_asset_id: Option<Uuid>,
    excerpt: String,
    source: Option<String>,
    external_source_url: Option<String>,
    focal_position: Option<String>,
    editorial_slot: Option<String>,
    reading_minutes: i32,
    is_published: bool,
    updated_at: DateTime<Utc>,
}

#[derive(FromRow)]
struct ArticleBlockRow {
    article_id: Uuid,
    block_type: String,
    text: String,
}

#[derive(FromRow)]
struct BrochureRow {
    id: Uuid,
    slug: String,
    cluster_slug: Option<String>,
    title: String,
    subtitle: Option<String>,
    file_path: String,
    asset_id: Option<Uuid>,
    cover_path: Option<String>,
    cover_asset_id: Option<Uuid>,
    unit_page_map: serde_json::Value,
    pages: i32,
    size_label: String,
    edition: String,
    sort_order: i32,
    is_published: bool,
}

#[derive(FromRow)]
struct VideoRow {
    id: Uuid,
    slug: String,
    title: String,
    duration: String,
    poster_path: String,
    video_path: String,
    poster_asset_id: Option<Uuid>,
    video_asset_id: Option<Uuid>,
    sort_order: i32,
    is_published: bool,
}

const CLUSTER_COLS: &str = "id, slug, name, category, tagline, description, hero, hero_asset_id, siteplan, \
    siteplan_asset_id, features, source, label, availability, video, video_asset_id, is_published, is_featured, sort_order";
const UNIT_COLS: &str = "id, cluster_id, slug, name, building_sqm, land_sqm, building_label, land_label, \
    bedrooms, bathrooms, bedrooms_label, bathrooms_label, carports, floors, note, price_label, image, \
    floorplan, image_asset_id, floorplan_asset_id, is_sold, sort_order";
const FACILITY_COLS: &str = "id, slug, name, label, description, image, image_asset_id, items, \
    sort_order, is_published";
const ARTICLE_COLS: &str = "id, slug, title, published_date, category, image, image_asset_id, \
    excerpt, source, external_source_url, focal_position, editorial_slot, reading_minutes, is_published, updated_at";

#[async_trait]
impl ContentRepository for PgContentRepository {
    async fn load_site(&self) -> Result<Option<SiteSettingsRecord>, String> {
        let site: Option<SiteRow> = sqlx::query_as(
            "SELECT name, tagline, phone, phone_href, email, address, hours, instagram, maps, \
                    office_lat, office_lng, office_maps_url \
             FROM content.site_settings WHERE id = 1",
        )
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        let Some(s) = site else {
            return Ok(None);
        };
        let marketing: Vec<MarketingRow> = sqlx::query_as(
            "SELECT id, name, phone, sort_order, is_active \
             FROM content.marketing_contacts \
             WHERE is_active = TRUE \
             ORDER BY sort_order ASC, name ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;

        Ok(Some(SiteSettingsRecord {
            name: s.name,
            tagline: s.tagline,
            phone: s.phone,
            phone_href: s.phone_href,
            email: s.email,
            address: s.address,
            hours: s.hours,
            instagram: s.instagram,
            maps: s.maps,
            office_lat: s.office_lat,
            office_lng: s.office_lng,
            office_maps_url: s.office_maps_url,
            marketing: marketing
                .into_iter()
                .map(|m| MarketingContactRecord {
                    id: m.id,
                    name: m.name,
                    phone: m.phone,
                    sort_order: m.sort_order,
                    is_active: m.is_active,
                })
                .collect(),
        }))
    }

    async fn upsert_site(&self, site: &SiteSettingsRecord) -> Result<SiteSettingsRecord, String> {
        sqlx::query(
            "INSERT INTO content.site_settings \
             (id, name, tagline, phone, phone_href, email, address, hours, instagram, maps, \
              office_lat, office_lng, office_maps_url) \
             VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) \
             ON CONFLICT (id) DO UPDATE SET \
                 name=EXCLUDED.name, tagline=EXCLUDED.tagline, phone=EXCLUDED.phone, \
                 phone_href=EXCLUDED.phone_href, email=EXCLUDED.email, address=EXCLUDED.address, \
                 hours=EXCLUDED.hours, instagram=EXCLUDED.instagram, maps=EXCLUDED.maps, \
                 office_lat=EXCLUDED.office_lat, office_lng=EXCLUDED.office_lng, \
                 office_maps_url=EXCLUDED.office_maps_url",
        )
        .bind(&site.name)
        .bind(&site.tagline)
        .bind(&site.phone)
        .bind(&site.phone_href)
        .bind(&site.email)
        .bind(&site.address)
        .bind(&site.hours)
        .bind(&site.instagram)
        .bind(&site.maps)
        .bind(site.office_lat)
        .bind(site.office_lng)
        .bind(&site.office_maps_url)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;

        self.load_site()
            .await?
            .ok_or_else(|| "Gagal membaca site settings setelah disimpan.".to_owned())
    }

    async fn upsert_marketing_contact(
        &self,
        contact: &MarketingContactRecord,
    ) -> Result<MarketingContactRecord, String> {
        let row: MarketingRow = sqlx::query_as(
            "INSERT INTO content.marketing_contacts (id, name, phone, sort_order, is_active) \
             VALUES ($1, $2, $3, $4, $5) \
             ON CONFLICT (id) DO UPDATE SET \
                 name=EXCLUDED.name, phone=EXCLUDED.phone, \
                 sort_order=EXCLUDED.sort_order, is_active=EXCLUDED.is_active \
             RETURNING id, name, phone, sort_order, is_active",
        )
        .bind(contact.id)
        .bind(&contact.name)
        .bind(&contact.phone)
        .bind(contact.sort_order)
        .bind(contact.is_active)
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(MarketingContactRecord {
            id: row.id,
            name: row.name,
            phone: row.phone,
            sort_order: row.sort_order,
            is_active: row.is_active,
        })
    }

    async fn delete_marketing_contact(&self, id: Uuid) -> Result<bool, String> {
        let snap = self
            .snapshot_single_row_uuid("marketing_contacts", id)
            .await;
        let res = sqlx::query("DELETE FROM content.marketing_contacts WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Kontak Marketing");
                if self
                    .archive_to_trash(
                        "marketing_contact",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_clusters_detailed(
        &self,
        only_published: bool,
    ) -> Result<Vec<ClusterDetail>, String> {
        let sql = format!(
            "SELECT {CLUSTER_COLS} FROM content.clusters \
             WHERE ($1 = FALSE OR is_published = TRUE) \
             ORDER BY sort_order ASC, name ASC"
        );
        let clusters: Vec<ClusterRow> = sqlx::query_as(&sql)
            .bind(only_published)
            .fetch_all(&self.pool)
            .await
            .map_err(|e| e.to_string())?;

        let gallery_rows: Vec<GalleryRow> = sqlx::query_as(
            "SELECT g.id, g.cluster_id, g.image_key, g.caption, g.asset_id, g.sort_order \
             FROM content.cluster_gallery g \
             INNER JOIN content.clusters c ON c.id = g.cluster_id \
             WHERE ($1 = FALSE OR c.is_published = TRUE) \
             ORDER BY g.sort_order ASC",
        )
        .bind(only_published)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;

        let unit_sql = "SELECT u.id, u.cluster_id, u.slug, u.name, u.building_sqm, u.land_sqm, \
            u.building_label, u.land_label, u.bedrooms, u.bathrooms, u.bedrooms_label, u.bathrooms_label, \
            u.carports, u.floors, u.note, u.price_label, u.image, u.floorplan, u.image_asset_id, \
            u.floorplan_asset_id, u.is_sold, u.sort_order \
            FROM content.units u \
            INNER JOIN content.clusters c ON c.id = u.cluster_id \
            WHERE ($1 = FALSE OR c.is_published = TRUE) \
            ORDER BY u.sort_order ASC, u.name ASC";
        let unit_rows: Vec<UnitRow> = sqlx::query_as(unit_sql)
            .bind(only_published)
            .fetch_all(&self.pool)
            .await
            .map_err(|e| e.to_string())?;

        let mut gallery_map: HashMap<Uuid, (Vec<String>, Vec<String>, Vec<ClusterGalleryItem>)> =
            HashMap::new();
        for g in gallery_rows {
            let entry = gallery_map.entry(g.cluster_id).or_default();
            entry.0.push(g.image_key.clone());
            entry.1.push(g.caption.clone());
            entry.2.push(ClusterGalleryItem {
                id: g.id,
                image_key: g.image_key,
                caption: g.caption,
                asset_id: g.asset_id,
                sort_order: g.sort_order,
            });
        }

        let mut unit_map: HashMap<Uuid, Vec<UnitRecord>> = HashMap::new();
        for u in unit_rows {
            unit_map.entry(u.cluster_id).or_default().push(u.into());
        }

        Ok(clusters
            .into_iter()
            .map(|c| {
                let (gallery, captions, gallery_items) =
                    gallery_map.remove(&c.id).unwrap_or_default();
                let units = unit_map.remove(&c.id).unwrap_or_default();
                let sold_units = units
                    .iter()
                    .filter(|u| u.is_sold)
                    .map(|u| u.slug.clone())
                    .collect();
                ClusterDetail {
                    id: c.id,
                    slug: c.slug,
                    name: c.name,
                    category: c.category,
                    tagline: c.tagline,
                    description: c.description,
                    hero: c.hero,
                    hero_asset_id: c.hero_asset_id,
                    gallery,
                    captions,
                    gallery_items,
                    siteplan: c.siteplan,
                    siteplan_asset_id: c.siteplan_asset_id,
                    features: c.features,
                    units,
                    source: c.source,
                    label: c.label,
                    availability: c.availability,
                    sold_units,
                    video: c.video,
                    video_asset_id: c.video_asset_id,
                    is_published: c.is_published,
                    is_featured: c.is_featured,
                    sort_order: c.sort_order,
                }
            })
            .collect())
    }

    async fn create_cluster(&self, input: &UpsertCluster) -> Result<ClusterSummary, String> {
        let sql = format!(
            "INSERT INTO content.clusters \
             (id, slug, name, category, tagline, description, hero, hero_asset_id, siteplan, \
              siteplan_asset_id, features, source, label, availability, video, video_asset_id, \
              is_published, is_featured, sort_order) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) \
             RETURNING {CLUSTER_COLS}"
        );
        let row: ClusterRow = sqlx::query_as(&sql)
            .bind(input.id)
            .bind(&input.slug)
            .bind(&input.name)
            .bind(&input.category)
            .bind(&input.tagline)
            .bind(&input.description)
            .bind(&input.hero)
            .bind(input.hero_asset_id)
            .bind(&input.siteplan)
            .bind(input.siteplan_asset_id)
            .bind(&input.features)
            .bind(&input.source)
            .bind(&input.label)
            .bind(&input.availability)
            .bind(&input.video)
            .bind(input.video_asset_id)
            .bind(input.is_published)
            .bind(input.is_featured)
            .bind(input.sort_order)
            .fetch_one(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.into())
    }

    async fn update_cluster(
        &self,
        input: &UpsertCluster,
    ) -> Result<Option<ClusterSummary>, String> {
        let sql = format!(
            "UPDATE content.clusters \
             SET slug=$2, name=$3, category=$4, tagline=$5, description=$6, hero=$7, \
                 hero_asset_id=$8, siteplan=$9, siteplan_asset_id=$10, features=$11, \
                 source=$12, label=$13, availability=$14, video=$15, video_asset_id=$16, \
                 is_published=$17, is_featured=$18, sort_order=$19 \
             WHERE id=$1 \
             RETURNING {CLUSTER_COLS}"
        );
        let row: Option<ClusterRow> = sqlx::query_as(&sql)
            .bind(input.id)
            .bind(&input.slug)
            .bind(&input.name)
            .bind(&input.category)
            .bind(&input.tagline)
            .bind(&input.description)
            .bind(&input.hero)
            .bind(input.hero_asset_id)
            .bind(&input.siteplan)
            .bind(input.siteplan_asset_id)
            .bind(&input.features)
            .bind(&input.source)
            .bind(&input.label)
            .bind(&input.availability)
            .bind(&input.video)
            .bind(input.video_asset_id)
            .bind(input.is_published)
            .bind(input.is_featured)
            .bind(input.sort_order)
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.map(Into::into))
    }

    async fn delete_cluster(&self, id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("clusters", id).await;
        let gallery = self
            .snapshot_rows_by_uuid_fk("cluster_gallery", "cluster_id", id)
            .await;
        let units = self
            .snapshot_rows_by_uuid_fk("units", "cluster_id", id)
            .await;
        let res = sqlx::query("DELETE FROM content.clusters WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Klaster");
                if self
                    .archive_to_trash(
                        "cluster",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row, "gallery": gallery, "units": units }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn replace_cluster_gallery(
        &self,
        cluster_id: Uuid,
        items: &[ClusterGalleryItem],
    ) -> Result<Vec<ClusterGalleryItem>, String> {
        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        sqlx::query("DELETE FROM content.cluster_gallery WHERE cluster_id = $1")
            .bind(cluster_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
        for item in items {
            sqlx::query(
                "INSERT INTO content.cluster_gallery (id, cluster_id, image_key, caption, asset_id, sort_order) \
                 VALUES ($1, $2, $3, $4, $5, $6)",
            )
            .bind(item.id)
            .bind(cluster_id)
            .bind(&item.image_key)
            .bind(&item.caption)
            .bind(item.asset_id)
            .bind(item.sort_order)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
        }
        tx.commit().await.map_err(|e| e.to_string())?;
        Ok(items.to_vec())
    }

    async fn create_unit(&self, input: &UpsertUnit) -> Result<UnitRecord, String> {
        let sql = format!(
            "INSERT INTO content.units \
             (id, cluster_id, slug, name, building_sqm, land_sqm, building_label, land_label, \
              bedrooms, bathrooms, bedrooms_label, bathrooms_label, carports, floors, note, \
              price_label, image, floorplan, image_asset_id, floorplan_asset_id, is_sold, sort_order) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) \
             RETURNING {UNIT_COLS}"
        );
        let row: UnitRow = sqlx::query_as(&sql)
            .bind(input.id)
            .bind(input.cluster_id)
            .bind(&input.slug)
            .bind(&input.name)
            .bind(input.building)
            .bind(input.land)
            .bind(&input.building_label)
            .bind(&input.land_label)
            .bind(input.bedrooms)
            .bind(input.bathrooms)
            .bind(&input.bedrooms_label)
            .bind(&input.bathrooms_label)
            .bind(input.carports)
            .bind(input.floors)
            .bind(&input.note)
            .bind(&input.price_label)
            .bind(&input.image)
            .bind(&input.floorplan)
            .bind(input.image_asset_id)
            .bind(input.floorplan_asset_id)
            .bind(input.is_sold)
            .bind(input.sort_order)
            .fetch_one(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.into())
    }

    async fn update_unit(&self, input: &UpsertUnit) -> Result<Option<UnitRecord>, String> {
        let sql = format!(
            "UPDATE content.units \
             SET slug=$3, name=$4, building_sqm=$5, land_sqm=$6, building_label=$7, \
                 land_label=$8, bedrooms=$9, bathrooms=$10, bedrooms_label=$11, \
                 bathrooms_label=$12, carports=$13, floors=$14, note=$15, price_label=$16, \
                 image=$17, floorplan=$18, image_asset_id=$19, floorplan_asset_id=$20, \
                 is_sold=$21, sort_order=$22 \
             WHERE id=$1 AND cluster_id=$2 \
             RETURNING {UNIT_COLS}"
        );
        let row: Option<UnitRow> = sqlx::query_as(&sql)
            .bind(input.id)
            .bind(input.cluster_id)
            .bind(&input.slug)
            .bind(&input.name)
            .bind(input.building)
            .bind(input.land)
            .bind(&input.building_label)
            .bind(&input.land_label)
            .bind(input.bedrooms)
            .bind(input.bathrooms)
            .bind(&input.bedrooms_label)
            .bind(&input.bathrooms_label)
            .bind(input.carports)
            .bind(input.floors)
            .bind(&input.note)
            .bind(&input.price_label)
            .bind(&input.image)
            .bind(&input.floorplan)
            .bind(input.image_asset_id)
            .bind(input.floorplan_asset_id)
            .bind(input.is_sold)
            .bind(input.sort_order)
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.map(Into::into))
    }

    async fn delete_unit(&self, cluster_id: Uuid, unit_id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("units", unit_id).await;
        let res = sqlx::query("DELETE FROM content.units WHERE id = $1 AND cluster_id = $2")
            .bind(unit_id)
            .bind(cluster_id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Tipe Rumah");
                if self
                    .archive_to_trash(
                        "unit",
                        &unit_id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_facilities(&self, only_published: bool) -> Result<Vec<FacilityRecord>, String> {
        let sql = format!(
            "SELECT {FACILITY_COLS} FROM content.facilities \
             WHERE ($1 = FALSE OR is_published = TRUE) \
             ORDER BY sort_order ASC, name ASC"
        );
        let rows: Vec<FacilityRow> = sqlx::query_as(&sql)
            .bind(only_published)
            .fetch_all(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(rows.into_iter().map(Into::into).collect())
    }

    async fn create_facility(&self, input: &UpsertFacility) -> Result<FacilityRecord, String> {
        let sql = format!(
            "INSERT INTO content.facilities \
             (id, slug, name, label, description, image, image_asset_id, items, sort_order, is_published) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) \
             RETURNING {FACILITY_COLS}"
        );
        let row: FacilityRow = sqlx::query_as(&sql)
            .bind(input.id)
            .bind(&input.slug)
            .bind(&input.name)
            .bind(&input.label)
            .bind(&input.description)
            .bind(&input.image)
            .bind(input.image_asset_id)
            .bind(&input.items)
            .bind(input.sort_order)
            .bind(input.is_published)
            .fetch_one(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.into())
    }

    async fn update_facility(
        &self,
        input: &UpsertFacility,
    ) -> Result<Option<FacilityRecord>, String> {
        let sql = format!(
            "UPDATE content.facilities \
             SET slug=$2, name=$3, label=$4, description=$5, image=$6, \
                 image_asset_id=$7, items=$8, sort_order=$9, is_published=$10 \
             WHERE id=$1 \
             RETURNING {FACILITY_COLS}"
        );
        let row: Option<FacilityRow> = sqlx::query_as(&sql)
            .bind(input.id)
            .bind(&input.slug)
            .bind(&input.name)
            .bind(&input.label)
            .bind(&input.description)
            .bind(&input.image)
            .bind(input.image_asset_id)
            .bind(&input.items)
            .bind(input.sort_order)
            .bind(input.is_published)
            .fetch_optional(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(row.map(Into::into))
    }

    async fn delete_facility(&self, id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("facilities", id).await;
        let res = sqlx::query("DELETE FROM content.facilities WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Fasilitas");
                if self
                    .archive_to_trash(
                        "facility",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_destinations(
        &self,
        facility_slug: Option<&str>,
    ) -> Result<Vec<DestinationRecord>, String> {
        let rows: Vec<DestinationRow> = sqlx::query_as(
            "SELECT id, facility_slug, label, address, query, place_id, image, image_asset_id, \
                    alt, position, is_wide, sort_order \
             FROM content.destinations \
             WHERE ($1::text IS NULL OR facility_slug = $1) \
             ORDER BY sort_order ASC, label ASC",
        )
        .bind(facility_slug)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| DestinationRecord {
                id: r.id,
                facility_slug: r.facility_slug,
                label: r.label,
                address: r.address,
                query: r.query,
                place_id: r.place_id,
                image: r.image,
                image_asset_id: r.image_asset_id,
                alt: r.alt,
                position: r.position,
                is_wide: r.is_wide,
                sort_order: r.sort_order,
            })
            .collect())
    }

    async fn upsert_destination(&self, d: &DestinationRecord) -> Result<DestinationRecord, String> {
        sqlx::query(
            "INSERT INTO content.destinations \
             (id, facility_slug, label, address, query, place_id, image, image_asset_id, \
              alt, position, is_wide, sort_order) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) \
             ON CONFLICT (id) DO UPDATE SET \
                 facility_slug=EXCLUDED.facility_slug, label=EXCLUDED.label, \
                 address=EXCLUDED.address, query=EXCLUDED.query, place_id=EXCLUDED.place_id, \
                 image=EXCLUDED.image, image_asset_id=EXCLUDED.image_asset_id, \
                 alt=EXCLUDED.alt, position=EXCLUDED.position, \
                 is_wide=EXCLUDED.is_wide, sort_order=EXCLUDED.sort_order",
        )
        .bind(d.id)
        .bind(&d.facility_slug)
        .bind(&d.label)
        .bind(&d.address)
        .bind(&d.query)
        .bind(&d.place_id)
        .bind(&d.image)
        .bind(d.image_asset_id)
        .bind(&d.alt)
        .bind(&d.position)
        .bind(d.is_wide)
        .bind(d.sort_order)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(d.clone())
    }

    async fn delete_destination(&self, id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("destinations", id).await;
        let res = sqlx::query("DELETE FROM content.destinations WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("label")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Destinasi");
                if self
                    .archive_to_trash(
                        "destination",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_articles_detailed(
        &self,
        only_published: bool,
    ) -> Result<Vec<ArticleDetail>, String> {
        let sql = format!(
            "SELECT {ARTICLE_COLS} FROM content.articles \
             WHERE ($1 = FALSE OR is_published = TRUE) \
             ORDER BY published_date DESC, title ASC"
        );
        let rows: Vec<ArticleRow> = sqlx::query_as(&sql)
            .bind(only_published)
            .fetch_all(&self.pool)
            .await
            .map_err(|e| e.to_string())?;

        let block_rows: Vec<ArticleBlockRow> = sqlx::query_as(
            "SELECT b.article_id, b.block_type, b.text \
             FROM content.article_blocks b \
             INNER JOIN content.articles a ON a.id = b.article_id \
             WHERE ($1 = FALSE OR a.is_published = TRUE) \
             ORDER BY b.sort_order ASC",
        )
        .bind(only_published)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;

        let mut block_map: HashMap<Uuid, Vec<ArticleBlockRecord>> = HashMap::new();
        for b in block_rows {
            block_map
                .entry(b.article_id)
                .or_default()
                .push(ArticleBlockRecord {
                    block_type: b.block_type,
                    text: b.text,
                });
        }

        Ok(rows
            .into_iter()
            .map(|r| {
                let blocks = block_map.remove(&r.id).unwrap_or_default();
                ArticleDetail {
                    id: r.id,
                    slug: r.slug,
                    title: r.title,
                    date: r.published_date,
                    category: r.category,
                    image: r.image,
                    image_asset_id: r.image_asset_id,
                    excerpt: r.excerpt,
                    blocks,
                    source: r.source,
                    external_source_url: r.external_source_url,
                    focal_position: r.focal_position,
                    editorial_slot: r.editorial_slot,
                    reading_minutes: r.reading_minutes,
                    is_published: r.is_published,
                    updated_at: r.updated_at,
                }
            })
            .collect())
    }

    async fn create_article(&self, input: &UpsertArticle) -> Result<ArticleDetail, String> {
        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        let sql = format!(
            "INSERT INTO content.articles \
             (id, slug, title, published_date, category, image, image_asset_id, excerpt, \
              source, external_source_url, focal_position, editorial_slot, reading_minutes, is_published) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) \
             RETURNING {ARTICLE_COLS}"
        );
        let row: ArticleRow = sqlx::query_as(&sql)
            .bind(input.id)
            .bind(&input.slug)
            .bind(&input.title)
            .bind(input.date)
            .bind(&input.category)
            .bind(&input.image)
            .bind(input.image_asset_id)
            .bind(&input.excerpt)
            .bind(&input.source)
            .bind(&input.external_source_url)
            .bind(&input.focal_position)
            .bind(&input.editorial_slot)
            .bind(input.reading_minutes)
            .bind(input.is_published)
            .fetch_one(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;

        for (i, block) in input.blocks.iter().enumerate() {
            sqlx::query(
                "INSERT INTO content.article_blocks (id, article_id, block_type, text, sort_order) \
                 VALUES ($1, $2, $3, $4, $5)",
            )
            .bind(Uuid::new_v4())
            .bind(row.id)
            .bind(&block.block_type)
            .bind(&block.text)
            .bind(i32::try_from(i).unwrap_or(0))
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
        }
        tx.commit().await.map_err(|e| e.to_string())?;

        Ok(ArticleDetail {
            id: row.id,
            slug: row.slug,
            title: row.title,
            date: row.published_date,
            category: row.category,
            image: row.image,
            image_asset_id: row.image_asset_id,
            excerpt: row.excerpt,
            blocks: input
                .blocks
                .iter()
                .map(|b| ArticleBlockRecord {
                    block_type: b.block_type.clone(),
                    text: b.text.clone(),
                })
                .collect(),
            source: row.source,
            external_source_url: row.external_source_url,
            focal_position: row.focal_position,
            editorial_slot: row.editorial_slot,
            reading_minutes: row.reading_minutes,
            is_published: row.is_published,
            updated_at: row.updated_at,
        })
    }

    async fn update_article(&self, input: &UpsertArticle) -> Result<Option<ArticleDetail>, String> {
        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        let sql = format!(
            "UPDATE content.articles \
             SET slug=$2, title=$3, published_date=$4, category=$5, image=$6, image_asset_id=$7, \
                 excerpt=$8, source=$9, external_source_url=$10, focal_position=$11, \
                 editorial_slot=$12, reading_minutes=$13, is_published=$14 \
             WHERE id=$1 \
             RETURNING {ARTICLE_COLS}"
        );
        let row: Option<ArticleRow> = sqlx::query_as(&sql)
            .bind(input.id)
            .bind(&input.slug)
            .bind(&input.title)
            .bind(input.date)
            .bind(&input.category)
            .bind(&input.image)
            .bind(input.image_asset_id)
            .bind(&input.excerpt)
            .bind(&input.source)
            .bind(&input.external_source_url)
            .bind(&input.focal_position)
            .bind(&input.editorial_slot)
            .bind(input.reading_minutes)
            .bind(input.is_published)
            .fetch_optional(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
        let Some(row) = row else {
            return Ok(None);
        };

        sqlx::query("DELETE FROM content.article_blocks WHERE article_id = $1")
            .bind(row.id)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
        for (i, block) in input.blocks.iter().enumerate() {
            sqlx::query(
                "INSERT INTO content.article_blocks (id, article_id, block_type, text, sort_order) \
                 VALUES ($1, $2, $3, $4, $5)",
            )
            .bind(Uuid::new_v4())
            .bind(row.id)
            .bind(&block.block_type)
            .bind(&block.text)
            .bind(i32::try_from(i).unwrap_or(0))
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
        }
        tx.commit().await.map_err(|e| e.to_string())?;

        Ok(Some(ArticleDetail {
            id: row.id,
            slug: row.slug,
            title: row.title,
            date: row.published_date,
            category: row.category,
            image: row.image,
            image_asset_id: row.image_asset_id,
            excerpt: row.excerpt,
            blocks: input
                .blocks
                .iter()
                .map(|b| ArticleBlockRecord {
                    block_type: b.block_type.clone(),
                    text: b.text.clone(),
                })
                .collect(),
            source: row.source,
            external_source_url: row.external_source_url,
            focal_position: row.focal_position,
            editorial_slot: row.editorial_slot,
            reading_minutes: row.reading_minutes,
            is_published: row.is_published,
            updated_at: row.updated_at,
        }))
    }

    async fn delete_article(&self, id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("articles", id).await;
        let blocks = self
            .snapshot_rows_by_uuid_fk("article_blocks", "article_id", id)
            .await;
        let res = sqlx::query("DELETE FROM content.articles WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("title")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Berita");
                if self
                    .archive_to_trash(
                        "article",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row, "blocks": blocks }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_brochures(&self, only_published: bool) -> Result<Vec<BrochureRecord>, String> {
        let rows: Vec<BrochureRow> = sqlx::query_as(
            "SELECT id, slug, cluster_slug, title, subtitle, file_path, asset_id, cover_path, \
                    cover_asset_id, unit_page_map, pages, size_label, edition, sort_order, is_published \
             FROM content.brochures \
             WHERE ($1 = FALSE OR is_published = TRUE) \
             ORDER BY sort_order ASC, title ASC",
        )
        .bind(only_published)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| BrochureRecord {
                id: r.id,
                slug: r.slug,
                cluster_slug: r.cluster_slug,
                title: r.title,
                subtitle: r.subtitle,
                file_path: r.file_path,
                asset_id: r.asset_id,
                cover_path: r.cover_path,
                cover_asset_id: r.cover_asset_id,
                unit_page_map: r.unit_page_map,
                pages: r.pages,
                size_label: r.size_label,
                edition: r.edition,
                sort_order: r.sort_order,
                is_published: r.is_published,
            })
            .collect())
    }

    async fn list_videos(&self, only_published: bool) -> Result<Vec<VideoRecord>, String> {
        let rows: Vec<VideoRow> = sqlx::query_as(
            "SELECT id, slug, title, duration, poster_path, video_path, poster_asset_id, \
                    video_asset_id, sort_order, is_published \
             FROM content.videos \
             WHERE ($1 = FALSE OR is_published = TRUE) \
             ORDER BY sort_order ASC, title ASC",
        )
        .bind(only_published)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| VideoRecord {
                id: r.id,
                slug: r.slug,
                title: r.title,
                duration: r.duration,
                poster_path: r.poster_path,
                video_path: r.video_path,
                poster_asset_id: r.poster_asset_id,
                video_asset_id: r.video_asset_id,
                sort_order: r.sort_order,
                is_published: r.is_published,
            })
            .collect())
    }

    async fn list_landmarks(&self) -> Result<Vec<LandmarkRecord>, String> {
        #[derive(FromRow)]
        struct Row {
            id: Uuid,
            facility_slug: String,
            nearby: serde_json::Value,
            extra: String,
            extra_asset_id: Option<Uuid>,
            caption: String,
        }
        let rows: Vec<Row> = sqlx::query_as(
            "SELECT id, facility_slug, nearby, extra, extra_asset_id, caption \
             FROM content.landmarks ORDER BY facility_slug ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| LandmarkRecord {
                id: r.id,
                facility_slug: r.facility_slug,
                nearby: r.nearby,
                extra: r.extra,
                extra_asset_id: r.extra_asset_id,
                caption: r.caption,
            })
            .collect())
    }

    async fn upsert_landmark(&self, l: &LandmarkRecord) -> Result<LandmarkRecord, String> {
        sqlx::query(
            "INSERT INTO content.landmarks (id, facility_slug, nearby, extra, extra_asset_id, caption) \
             VALUES ($1,$2,$3,$4,$5,$6) \
             ON CONFLICT (id) DO UPDATE SET \
                 facility_slug=EXCLUDED.facility_slug, nearby=EXCLUDED.nearby, \
                 extra=EXCLUDED.extra, extra_asset_id=EXCLUDED.extra_asset_id, caption=EXCLUDED.caption",
        )
        .bind(l.id)
        .bind(&l.facility_slug)
        .bind(&l.nearby)
        .bind(&l.extra)
        .bind(l.extra_asset_id)
        .bind(&l.caption)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(l.clone())
    }

    async fn delete_landmark(&self, id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("landmarks", id).await;
        let res = sqlx::query("DELETE FROM content.landmarks WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("facility_slug")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Landmark");
                if self
                    .archive_to_trash(
                        "landmark",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_faqs(&self, only_published: bool) -> Result<Vec<FaqRecord>, String> {
        #[derive(FromRow)]
        struct Row {
            id: Uuid,
            question: String,
            answer: String,
            link_label: Option<String>,
            link_href: Option<String>,
            sort_order: i32,
            is_published: bool,
        }
        let rows: Vec<Row> = sqlx::query_as(
            "SELECT id, question, answer, link_label, link_href, sort_order, is_published \
             FROM content.faqs \
             WHERE ($1 = FALSE OR is_published = TRUE) \
             ORDER BY sort_order ASC, question ASC",
        )
        .bind(only_published)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| FaqRecord {
                id: r.id,
                question: r.question,
                answer: r.answer,
                link_label: r.link_label,
                link_href: r.link_href,
                sort_order: r.sort_order,
                is_published: r.is_published,
            })
            .collect())
    }

    async fn upsert_faq(&self, faq: &FaqRecord) -> Result<FaqRecord, String> {
        sqlx::query(
            "INSERT INTO content.faqs (id, question, answer, link_label, link_href, sort_order, is_published) \
             VALUES ($1,$2,$3,$4,$5,$6,$7) \
             ON CONFLICT (id) DO UPDATE SET \
                 question=EXCLUDED.question, answer=EXCLUDED.answer, link_label=EXCLUDED.link_label, \
                 link_href=EXCLUDED.link_href, sort_order=EXCLUDED.sort_order, is_published=EXCLUDED.is_published",
        )
        .bind(faq.id)
        .bind(&faq.question)
        .bind(&faq.answer)
        .bind(&faq.link_label)
        .bind(&faq.link_href)
        .bind(faq.sort_order)
        .bind(faq.is_published)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(faq.clone())
    }

    async fn delete_faq(&self, id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("faqs", id).await;
        let res = sqlx::query("DELETE FROM content.faqs WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("question")
                    .and_then(|v| v.as_str())
                    .unwrap_or("FAQ");
                if self
                    .archive_to_trash(
                        "faq",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_redirects(&self) -> Result<Vec<RedirectRecord>, String> {
        #[derive(FromRow)]
        struct Row {
            source_path: String,
            destination_path: String,
            permanent: bool,
        }
        let rows: Vec<Row> = sqlx::query_as(
            "SELECT source_path, destination_path, permanent FROM content.redirects ORDER BY source_path ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| RedirectRecord {
                source_path: r.source_path,
                destination_path: r.destination_path,
                permanent: r.permanent,
            })
            .collect())
    }

    async fn upsert_redirect(&self, r: &RedirectRecord) -> Result<RedirectRecord, String> {
        sqlx::query(
            "INSERT INTO content.redirects (source_path, destination_path, permanent) \
             VALUES ($1,$2,$3) \
             ON CONFLICT (source_path) DO UPDATE SET \
                 destination_path=EXCLUDED.destination_path, permanent=EXCLUDED.permanent",
        )
        .bind(&r.source_path)
        .bind(&r.destination_path)
        .bind(r.permanent)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(r.clone())
    }

    async fn delete_redirect(&self, source_path: &str) -> Result<bool, String> {
        let snap = self
            .snapshot_single_row_text("redirects", "source_path", source_path)
            .await;
        let res = sqlx::query("DELETE FROM content.redirects WHERE source_path = $1")
            .bind(source_path)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                if self
                    .archive_to_trash(
                        "redirect",
                        source_path,
                        source_path,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_handover_chapters(
        &self,
        only_published: bool,
    ) -> Result<Vec<HandoverChapterRecord>, String> {
        #[derive(FromRow)]
        struct Row {
            id: Uuid,
            slug: String,
            title: String,
            image_key: String,
            asset_id: Option<Uuid>,
            video_slug: Option<String>,
            start_seconds: i32,
            sort_order: i32,
            is_published: bool,
        }
        let rows: Vec<Row> = sqlx::query_as(
            "SELECT id, slug, title, image_key, asset_id, video_slug, start_seconds, sort_order, is_published \
             FROM content.handover_chapters \
             WHERE ($1 = FALSE OR is_published = TRUE) \
             ORDER BY sort_order ASC",
        )
        .bind(only_published)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| HandoverChapterRecord {
                id: r.id,
                slug: r.slug,
                title: r.title,
                image_key: r.image_key,
                asset_id: r.asset_id,
                video_slug: r.video_slug,
                start_seconds: r.start_seconds,
                sort_order: r.sort_order,
                is_published: r.is_published,
            })
            .collect())
    }

    async fn upsert_handover_chapter(
        &self,
        c: &HandoverChapterRecord,
    ) -> Result<HandoverChapterRecord, String> {
        sqlx::query(
            "INSERT INTO content.handover_chapters \
             (id, slug, title, image_key, asset_id, video_slug, start_seconds, sort_order, is_published) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) \
             ON CONFLICT (id) DO UPDATE SET \
                 slug=EXCLUDED.slug, title=EXCLUDED.title, image_key=EXCLUDED.image_key, \
                 asset_id=EXCLUDED.asset_id, video_slug=EXCLUDED.video_slug, \
                 start_seconds=EXCLUDED.start_seconds, sort_order=EXCLUDED.sort_order, \
                 is_published=EXCLUDED.is_published",
        )
        .bind(c.id)
        .bind(&c.slug)
        .bind(&c.title)
        .bind(&c.image_key)
        .bind(c.asset_id)
        .bind(&c.video_slug)
        .bind(c.start_seconds)
        .bind(c.sort_order)
        .bind(c.is_published)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(c.clone())
    }

    async fn delete_handover_chapter(&self, id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("handover_chapters", id).await;
        let res = sqlx::query("DELETE FROM content.handover_chapters WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("title")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Serah Terima");
                if self
                    .archive_to_trash(
                        "handover",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_estate_gallery(
        &self,
        only_published: bool,
    ) -> Result<Vec<EstateGalleryRecord>, String> {
        #[derive(FromRow)]
        struct Row {
            id: Uuid,
            group_label: String,
            image_key: String,
            asset_id: Option<Uuid>,
            caption: String,
            sort_order: i32,
            is_published: bool,
        }
        let rows: Vec<Row> = sqlx::query_as(
            "SELECT id, group_label, image_key, asset_id, caption, sort_order, is_published \
             FROM content.estate_gallery \
             WHERE ($1 = FALSE OR is_published = TRUE) \
             ORDER BY sort_order ASC, image_key ASC",
        )
        .bind(only_published)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| EstateGalleryRecord {
                id: r.id,
                group_label: r.group_label,
                image_key: r.image_key,
                asset_id: r.asset_id,
                caption: r.caption,
                sort_order: r.sort_order,
                is_published: r.is_published,
            })
            .collect())
    }

    async fn upsert_estate_gallery_item(
        &self,
        item: &EstateGalleryRecord,
    ) -> Result<EstateGalleryRecord, String> {
        sqlx::query(
            "INSERT INTO content.estate_gallery \
             (id, group_label, image_key, asset_id, caption, sort_order, is_published) \
             VALUES ($1,$2,$3,$4,$5,$6,$7) \
             ON CONFLICT (id) DO UPDATE SET \
                 group_label=EXCLUDED.group_label, image_key=EXCLUDED.image_key, \
                 asset_id=EXCLUDED.asset_id, caption=EXCLUDED.caption, \
                 sort_order=EXCLUDED.sort_order, is_published=EXCLUDED.is_published",
        )
        .bind(item.id)
        .bind(&item.group_label)
        .bind(&item.image_key)
        .bind(item.asset_id)
        .bind(&item.caption)
        .bind(item.sort_order)
        .bind(item.is_published)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(item.clone())
    }

    async fn delete_estate_gallery_item(&self, id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("estate_gallery", id).await;
        let res = sqlx::query("DELETE FROM content.estate_gallery WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("caption")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .or_else(|| row.get("image_key").and_then(|v| v.as_str()))
                    .unwrap_or("Foto Galeri Kawasan");
                if self
                    .archive_to_trash(
                        "estate_gallery",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_page_heroes(&self) -> Result<Vec<PageHeroRecord>, String> {
        #[derive(FromRow)]
        struct Row {
            page_key: String,
            image_key: String,
            asset_id: Option<Uuid>,
            portrait_path: Option<String>,
            portrait_asset_id: Option<Uuid>,
            alt_text: String,
        }
        let rows: Vec<Row> = sqlx::query_as(
            "SELECT page_key, image_key, asset_id, portrait_path, portrait_asset_id, alt_text \
             FROM content.page_heroes ORDER BY page_key ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| PageHeroRecord {
                page_key: r.page_key,
                image_key: r.image_key,
                asset_id: r.asset_id,
                portrait_path: r.portrait_path,
                portrait_asset_id: r.portrait_asset_id,
                alt_text: r.alt_text,
            })
            .collect())
    }

    async fn upsert_page_hero(&self, h: &PageHeroRecord) -> Result<PageHeroRecord, String> {
        sqlx::query(
            "INSERT INTO content.page_heroes \
             (page_key, image_key, asset_id, portrait_path, portrait_asset_id, alt_text) \
             VALUES ($1,$2,$3,$4,$5,$6) \
             ON CONFLICT (page_key) DO UPDATE SET \
                 image_key=EXCLUDED.image_key, asset_id=EXCLUDED.asset_id, \
                 portrait_path=EXCLUDED.portrait_path, portrait_asset_id=EXCLUDED.portrait_asset_id, \
                 alt_text=EXCLUDED.alt_text",
        )
        .bind(&h.page_key)
        .bind(&h.image_key)
        .bind(h.asset_id)
        .bind(&h.portrait_path)
        .bind(h.portrait_asset_id)
        .bind(&h.alt_text)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(h.clone())
    }

    async fn delete_page_hero(&self, page_key: &str) -> Result<bool, String> {
        let snap = self
            .snapshot_single_row_text("page_heroes", "page_key", page_key)
            .await;
        let res = sqlx::query("DELETE FROM content.page_heroes WHERE page_key = $1")
            .bind(page_key)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                if self
                    .archive_to_trash(
                        "page_hero",
                        page_key,
                        page_key,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_map_pins(&self, only_published: bool) -> Result<Vec<MapPinRecord>, String> {
        #[derive(FromRow)]
        struct Row {
            id: Uuid,
            slug: String,
            name: String,
            pos_x: f64,
            pos_y: f64,
            info: String,
            target_url: Option<String>,
            target_label: Option<String>,
            is_3d_entry: bool,
            sort_order: i32,
            is_published: bool,
        }
        let rows: Vec<Row> = sqlx::query_as(
            "SELECT id, slug, name, pos_x, pos_y, info, target_url, target_label, is_3d_entry, sort_order, is_published \
             FROM content.map_pins \
             WHERE ($1 = FALSE OR is_published = TRUE) \
             ORDER BY sort_order ASC, name ASC",
        )
        .bind(only_published)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| MapPinRecord {
                id: r.id,
                slug: r.slug,
                name: r.name,
                pos_x: r.pos_x,
                pos_y: r.pos_y,
                info: r.info,
                target_url: r.target_url,
                target_label: r.target_label,
                is_3d_entry: r.is_3d_entry,
                sort_order: r.sort_order,
                is_published: r.is_published,
            })
            .collect())
    }

    async fn upsert_map_pin(&self, p: &MapPinRecord) -> Result<MapPinRecord, String> {
        sqlx::query(
            "INSERT INTO content.map_pins \
             (id, slug, name, pos_x, pos_y, info, target_url, target_label, is_3d_entry, sort_order, is_published) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) \
             ON CONFLICT (id) DO UPDATE SET \
                 slug=EXCLUDED.slug, name=EXCLUDED.name, pos_x=EXCLUDED.pos_x, pos_y=EXCLUDED.pos_y, \
                 info=EXCLUDED.info, target_url=EXCLUDED.target_url, target_label=EXCLUDED.target_label, \
                 is_3d_entry=EXCLUDED.is_3d_entry, sort_order=EXCLUDED.sort_order, is_published=EXCLUDED.is_published",
        )
        .bind(p.id)
        .bind(&p.slug)
        .bind(&p.name)
        .bind(p.pos_x)
        .bind(p.pos_y)
        .bind(&p.info)
        .bind(&p.target_url)
        .bind(&p.target_label)
        .bind(p.is_3d_entry)
        .bind(p.sort_order)
        .bind(p.is_published)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(p.clone())
    }

    async fn delete_map_pin(&self, id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("map_pins", id).await;
        let res = sqlx::query("DELETE FROM content.map_pins WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Pin Peta");
                if self
                    .archive_to_trash(
                        "map_pin",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn list_page_sections(&self) -> Result<Vec<PageSectionRecord>, String> {
        #[derive(FromRow)]
        struct Row {
            section_key: String,
            items: serde_json::Value,
        }
        let rows: Vec<Row> = sqlx::query_as(
            "SELECT section_key, items FROM content.page_sections ORDER BY section_key ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| PageSectionRecord {
                section_key: r.section_key,
                items: r.items,
            })
            .collect())
    }

    async fn upsert_page_section(
        &self,
        s: &PageSectionRecord,
    ) -> Result<PageSectionRecord, String> {
        sqlx::query(
            "INSERT INTO content.page_sections (section_key, items) \
             VALUES ($1,$2) \
             ON CONFLICT (section_key) DO UPDATE SET items=EXCLUDED.items",
        )
        .bind(&s.section_key)
        .bind(&s.items)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(s.clone())
    }

    async fn delete_page_section(&self, section_key: &str) -> Result<bool, String> {
        let snap = self
            .snapshot_single_row_text("page_sections", "section_key", section_key)
            .await;
        let res = sqlx::query("DELETE FROM content.page_sections WHERE section_key = $1")
            .bind(section_key)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                if self
                    .archive_to_trash(
                        "page_section",
                        section_key,
                        section_key,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn upsert_brochure(&self, b: &BrochureRecord) -> Result<BrochureRecord, String> {
        sqlx::query(
            "INSERT INTO content.brochures \
             (id, slug, cluster_slug, title, subtitle, file_path, asset_id, cover_path, \
              cover_asset_id, unit_page_map, pages, size_label, edition, sort_order, is_published) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) \
             ON CONFLICT (id) DO UPDATE SET \
                 slug=EXCLUDED.slug, cluster_slug=EXCLUDED.cluster_slug, title=EXCLUDED.title, \
                 subtitle=EXCLUDED.subtitle, file_path=EXCLUDED.file_path, asset_id=EXCLUDED.asset_id, \
                 cover_path=EXCLUDED.cover_path, cover_asset_id=EXCLUDED.cover_asset_id, \
                 unit_page_map=EXCLUDED.unit_page_map, pages=EXCLUDED.pages, \
                 size_label=EXCLUDED.size_label, edition=EXCLUDED.edition, \
                 sort_order=EXCLUDED.sort_order, is_published=EXCLUDED.is_published",
        )
        .bind(b.id)
        .bind(&b.slug)
        .bind(&b.cluster_slug)
        .bind(&b.title)
        .bind(&b.subtitle)
        .bind(&b.file_path)
        .bind(b.asset_id)
        .bind(&b.cover_path)
        .bind(b.cover_asset_id)
        .bind(&b.unit_page_map)
        .bind(b.pages)
        .bind(&b.size_label)
        .bind(&b.edition)
        .bind(b.sort_order)
        .bind(b.is_published)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(b.clone())
    }

    async fn delete_brochure(&self, id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("brochures", id).await;
        let res = sqlx::query("DELETE FROM content.brochures WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("title")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Brosur");
                if self
                    .archive_to_trash(
                        "brochure",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn upsert_video(&self, v: &VideoRecord) -> Result<VideoRecord, String> {
        sqlx::query(
            "INSERT INTO content.videos \
             (id, slug, title, duration, poster_path, video_path, poster_asset_id, video_asset_id, sort_order, is_published) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) \
             ON CONFLICT (id) DO UPDATE SET \
                 slug=EXCLUDED.slug, title=EXCLUDED.title, duration=EXCLUDED.duration, \
                 poster_path=EXCLUDED.poster_path, video_path=EXCLUDED.video_path, \
                 poster_asset_id=EXCLUDED.poster_asset_id, video_asset_id=EXCLUDED.video_asset_id, \
                 sort_order=EXCLUDED.sort_order, is_published=EXCLUDED.is_published",
        )
        .bind(v.id)
        .bind(&v.slug)
        .bind(&v.title)
        .bind(&v.duration)
        .bind(&v.poster_path)
        .bind(&v.video_path)
        .bind(v.poster_asset_id)
        .bind(v.video_asset_id)
        .bind(v.sort_order)
        .bind(v.is_published)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(v.clone())
    }

    async fn delete_video(&self, id: Uuid) -> Result<bool, String> {
        let snap = self.snapshot_single_row_uuid("videos", id).await;
        let res = sqlx::query("DELETE FROM content.videos WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row.get("title").and_then(|v| v.as_str()).unwrap_or("Video");
                if self
                    .archive_to_trash(
                        "video",
                        &id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn cluster_exists(&self, id: Uuid) -> Result<bool, String> {
        let exists: bool =
            sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM content.clusters WHERE id = $1)")
                .bind(id)
                .fetch_one(&self.pool)
                .await
                .map_err(|e| e.to_string())?;
        Ok(exists)
    }

    async fn add_gallery_item(
        &self,
        cluster_id: Uuid,
        item: &ClusterGalleryItem,
    ) -> Result<ClusterGalleryItem, String> {
        sqlx::query(
            "INSERT INTO content.cluster_gallery (id, cluster_id, image_key, caption, asset_id, sort_order) \
             VALUES ($1,$2,$3,$4,$5,$6)",
        )
        .bind(item.id)
        .bind(cluster_id)
        .bind(&item.image_key)
        .bind(&item.caption)
        .bind(item.asset_id)
        .bind(item.sort_order)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(item.clone())
    }

    async fn delete_gallery_item(&self, cluster_id: Uuid, item_id: Uuid) -> Result<bool, String> {
        let snap = self
            .snapshot_single_row_uuid("cluster_gallery", item_id)
            .await;
        let res =
            sqlx::query("DELETE FROM content.cluster_gallery WHERE id = $1 AND cluster_id = $2")
                .bind(item_id)
                .bind(cluster_id)
                .execute(&self.pool)
                .await
                .map_err(|e| e.to_string())?;
        if res.rows_affected() > 0 {
            if let Some(row) = snap {
                let label = row
                    .get("caption")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .or_else(|| row.get("image_key").and_then(|v| v.as_str()))
                    .unwrap_or("Foto Galeri Klaster");
                if self
                    .archive_to_trash(
                        "cluster_gallery",
                        &item_id.to_string(),
                        label,
                        serde_json::json!({ "row": row }),
                    )
                    .await
                    .is_err()
                {
                    tracing::warn!("Pencatatan arsip konten gagal");
                }
            }
        }
        Ok(res.rows_affected() > 0)
    }

    async fn count_all(&self) -> Result<ContentCounts, String> {
        let (clusters, units, sold, facilities, articles, brochures, videos): (
            i64,
            i64,
            i64,
            i64,
            i64,
            i64,
            i64,
        ) = sqlx::query_as(
            "SELECT \
                 (SELECT COUNT(*) FROM content.clusters), \
                 (SELECT COUNT(*) FROM content.units), \
                 (SELECT COUNT(*) FROM content.units WHERE is_sold = TRUE), \
                 (SELECT COUNT(*) FROM content.facilities), \
                 (SELECT COUNT(*) FROM content.articles), \
                 (SELECT COUNT(*) FROM content.brochures), \
                 (SELECT COUNT(*) FROM content.videos)",
        )
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        let to_u = |v: i64| usize::try_from(v.max(0)).unwrap_or(0);
        Ok(ContentCounts {
            clusters_count: to_u(clusters),
            units_count: to_u(units),
            sold_units_count: to_u(sold),
            facilities_count: to_u(facilities),
            articles_count: to_u(articles),
            brochures_count: to_u(brochures),
            videos_count: to_u(videos),
        })
    }

    async fn get_sync_state(&self) -> Result<SyncStateRecord, String> {
        #[derive(FromRow)]
        struct Row {
            dirty: bool,
            pending_changes: i32,
            last_change_at: Option<DateTime<Utc>>,
            last_publish_at: Option<DateTime<Utc>>,
            last_publish_status: String,
            last_publish_error: Option<String>,
        }
        let row: Option<Row> = sqlx::query_as(
            "SELECT dirty, pending_changes, last_change_at, last_publish_at, last_publish_status, last_publish_error \
             FROM content.sync_state WHERE id = 1",
        )
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(match row {
            Some(r) => SyncStateRecord {
                dirty: r.dirty,
                pending_changes: r.pending_changes,
                last_change_at: r.last_change_at,
                last_publish_at: r.last_publish_at,
                last_publish_status: r.last_publish_status,
                last_publish_error: r.last_publish_error,
            },
            None => SyncStateRecord {
                dirty: false,
                pending_changes: 0,
                last_change_at: None,
                last_publish_at: None,
                last_publish_status: "idle".to_owned(),
                last_publish_error: None,
            },
        })
    }

    async fn mark_sync_dirty(&self) -> Result<(), String> {
        sqlx::query(
            "INSERT INTO content.sync_state (id, dirty, pending_changes, last_change_at, last_publish_status) \
             VALUES (1, TRUE, 1, NOW(), 'pending') \
             ON CONFLICT (id) DO UPDATE SET \
                 dirty = TRUE, \
                 pending_changes = content.sync_state.pending_changes + 1, \
                 last_change_at = NOW(), \
                 last_publish_status = 'pending'",
        )
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn mark_sync_published(
        &self,
        status: &str,
        error: Option<&str>,
    ) -> Result<SyncStateRecord, String> {
        sqlx::query(
            "INSERT INTO content.sync_state (id, dirty, pending_changes, last_publish_at, last_publish_status, last_publish_error) \
             VALUES (1, FALSE, 0, NOW(), $1, $2) \
             ON CONFLICT (id) DO UPDATE SET \
                 dirty = CASE WHEN $1 = 'ok' THEN FALSE ELSE content.sync_state.dirty END, \
                 pending_changes = CASE WHEN $1 = 'ok' THEN 0 ELSE content.sync_state.pending_changes END, \
                 last_publish_at = NOW(), \
                 last_publish_status = $1, \
                 last_publish_error = $2",
        )
        .bind(status)
        .bind(error)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        self.get_sync_state().await
    }

    async fn create_publish_snapshot(
        &self,
        actor_id: Option<Uuid>,
        note: &str,
    ) -> Result<PublishSnapshotMeta, String> {
        let mut tables_map = serde_json::Map::new();
        for table in SNAPSHOT_TABLES {
            let sql = format!(
                "SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM content.{table} t"
            );
            let arr: serde_json::Value = sqlx::query_scalar(&sql)
                .fetch_one(&self.pool)
                .await
                .map_err(|e| e.to_string())?;
            tables_map.insert((*table).to_owned(), arr);
        }
        let id = Uuid::new_v4();
        let created_at: DateTime<Utc> = sqlx::query_scalar(
            "INSERT INTO content.publish_snapshots (id, created_by, note, tables) \
             VALUES ($1, $2, $3, $4) RETURNING created_at",
        )
        .bind(id)
        .bind(actor_id)
        .bind(note)
        .bind(serde_json::Value::Object(tables_map))
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;

        // Retain the 10 most recent publish snapshots.
        if sqlx::query(
            "DELETE FROM content.publish_snapshots \
             WHERE id NOT IN (SELECT id FROM content.publish_snapshots ORDER BY created_at DESC LIMIT 10)",
        )
        .execute(&self.pool)
        .await.is_err() { tracing::warn!("Pemeliharaan arsip konten gagal"); }

        Ok(PublishSnapshotMeta {
            id,
            created_at,
            note: note.to_owned(),
        })
    }

    async fn get_latest_publish_snapshot(&self) -> Result<Option<PublishSnapshotMeta>, String> {
        #[derive(FromRow)]
        struct Row {
            id: Uuid,
            created_at: DateTime<Utc>,
            note: String,
        }
        let row: Option<Row> = sqlx::query_as(
            "SELECT id, created_at, note FROM content.publish_snapshots \
             ORDER BY created_at DESC LIMIT 1",
        )
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(row.map(|r| PublishSnapshotMeta {
            id: r.id,
            created_at: r.created_at,
            note: r.note,
        }))
    }

    async fn rollback_to_latest_snapshot(&self) -> Result<Option<PublishSnapshotMeta>, String> {
        #[derive(FromRow)]
        struct SnapRow {
            id: Uuid,
            created_at: DateTime<Utc>,
            note: String,
            tables: serde_json::Value,
        }
        let Some(snap): Option<SnapRow> = sqlx::query_as(
            "SELECT id, created_at, note, tables FROM content.publish_snapshots \
             ORDER BY created_at DESC LIMIT 1",
        )
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?
        else {
            return Ok(None);
        };

        let Some(obj) = snap.tables.as_object() else {
            return Err("Format snapshot tidak valid.".to_owned());
        };

        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        for table in SNAPSHOT_DELETE_ORDER {
            let sql = format!("DELETE FROM content.{table}");
            sqlx::query(&sql)
                .execute(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;
        }
        for table in SNAPSHOT_TABLES {
            let rows = obj
                .get(*table)
                .cloned()
                .unwrap_or_else(|| serde_json::json!([]));
            if rows.as_array().is_some_and(|a| !a.is_empty()) {
                let sql = format!(
                    "INSERT INTO content.{table} \
                     SELECT * FROM jsonb_populate_recordset(NULL::content.{table}, $1)"
                );
                sqlx::query(&sql)
                    .bind(rows)
                    .execute(&mut *tx)
                    .await
                    .map_err(|e| e.to_string())?;
            }
        }
        sqlx::query(
            "INSERT INTO content.sync_state (id, dirty, pending_changes, last_publish_status, last_publish_error) \
             VALUES (1, FALSE, 0, 'ok', NULL) \
             ON CONFLICT (id) DO UPDATE SET \
                 dirty = FALSE, pending_changes = 0, last_publish_status = 'ok', last_publish_error = NULL",
        )
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
        tx.commit().await.map_err(|e| e.to_string())?;

        Ok(Some(PublishSnapshotMeta {
            id: snap.id,
            created_at: snap.created_at,
            note: snap.note,
        }))
    }

    async fn list_trash_items(&self) -> Result<Vec<TrashItemRecord>, String> {
        if sqlx::query(
            "DELETE FROM content.trash_items WHERE restored_at IS NULL AND expires_at <= NOW()",
        )
        .execute(&self.pool)
        .await
        .is_err()
        {
            tracing::warn!("Pemeliharaan arsip konten gagal");
        }
        #[derive(FromRow)]
        struct Row {
            id: Uuid,
            entity_type: String,
            entity_id: String,
            display_name: String,
            deleted_by: Option<Uuid>,
            deleted_at: DateTime<Utc>,
            expires_at: DateTime<Utc>,
        }
        let rows: Vec<Row> = sqlx::query_as(
            "SELECT id, entity_type, entity_id, display_name, deleted_by, deleted_at, expires_at \
             FROM content.trash_items \
             WHERE restored_at IS NULL AND expires_at > NOW() \
             ORDER BY deleted_at DESC LIMIT 100",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| TrashItemRecord {
                id: r.id,
                entity_type: r.entity_type,
                entity_id: r.entity_id,
                display_name: r.display_name,
                deleted_by: r.deleted_by,
                deleted_at: r.deleted_at,
                expires_at: r.expires_at,
            })
            .collect())
    }

    async fn restore_trash_item(
        &self,
        id: Uuid,
        actor_id: Option<Uuid>,
    ) -> Result<Option<TrashItemRecord>, String> {
        #[derive(FromRow)]
        struct TrashRow {
            id: Uuid,
            entity_type: String,
            entity_id: String,
            display_name: String,
            payload: serde_json::Value,
            deleted_by: Option<Uuid>,
            deleted_at: DateTime<Utc>,
            expires_at: DateTime<Utc>,
        }
        let Some(item): Option<TrashRow> = sqlx::query_as(
            "SELECT id, entity_type, entity_id, display_name, payload, deleted_by, deleted_at, expires_at \
             FROM content.trash_items \
             WHERE id = $1 AND restored_at IS NULL AND expires_at > NOW()",
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?
        else {
            return Ok(None);
        };

        let table = match item.entity_type.as_str() {
            "marketing_contact" => "marketing_contacts",
            "cluster" => "clusters",
            "cluster_gallery" => "cluster_gallery",
            "unit" => "units",
            "facility" => "facilities",
            "destination" => "destinations",
            "landmark" => "landmarks",
            "article" => "articles",
            "brochure" => "brochures",
            "video" => "videos",
            "handover" => "handover_chapters",
            "estate_gallery" => "estate_gallery",
            "page_hero" => "page_heroes",
            "map_pin" => "map_pins",
            "faq" => "faqs",
            "page_section" => "page_sections",
            "redirect" => "redirects",
            _ => return Err("Jenis data sampah tidak dikenal.".to_owned()),
        };

        let Some(row_val) = item.payload.get("row").cloned() else {
            return Err("Isi cadangan data tidak valid.".to_owned());
        };

        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        let insert_sql = format!(
            "INSERT INTO content.{table} \
             SELECT * FROM jsonb_populate_record(NULL::content.{table}, $1)"
        );
        sqlx::query(&insert_sql)
            .bind(row_val)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;

        if table == "clusters" {
            if let Some(gallery) = item
                .payload
                .get("gallery")
                .filter(|v| v.as_array().is_some_and(|a| !a.is_empty()))
            {
                sqlx::query(
                    "INSERT INTO content.cluster_gallery \
                     SELECT * FROM jsonb_populate_recordset(NULL::content.cluster_gallery, $1)",
                )
                .bind(gallery.clone())
                .execute(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;
            }
            if let Some(units) = item
                .payload
                .get("units")
                .filter(|v| v.as_array().is_some_and(|a| !a.is_empty()))
            {
                sqlx::query(
                    "INSERT INTO content.units \
                     SELECT * FROM jsonb_populate_recordset(NULL::content.units, $1)",
                )
                .bind(units.clone())
                .execute(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;
            }
        }
        if table == "articles" {
            if let Some(blocks) = item
                .payload
                .get("blocks")
                .filter(|v| v.as_array().is_some_and(|a| !a.is_empty()))
            {
                sqlx::query(
                    "INSERT INTO content.article_blocks \
                     SELECT * FROM jsonb_populate_recordset(NULL::content.article_blocks, $1)",
                )
                .bind(blocks.clone())
                .execute(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;
            }
        }

        sqlx::query(
            "UPDATE content.trash_items SET restored_at = NOW(), restored_by = $2 WHERE id = $1",
        )
        .bind(id)
        .bind(actor_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
        tx.commit().await.map_err(|e| e.to_string())?;

        Ok(Some(TrashItemRecord {
            id: item.id,
            entity_type: item.entity_type,
            entity_id: item.entity_id,
            display_name: item.display_name,
            deleted_by: item.deleted_by,
            deleted_at: item.deleted_at,
            expires_at: item.expires_at,
        }))
    }

    async fn purge_trash_item(&self, id: Uuid) -> Result<bool, String> {
        let res =
            sqlx::query("DELETE FROM content.trash_items WHERE id = $1 AND restored_at IS NULL")
                .bind(id)
                .execute(&self.pool)
                .await
                .map_err(|e| e.to_string())?;
        Ok(res.rows_affected() > 0)
    }
}
