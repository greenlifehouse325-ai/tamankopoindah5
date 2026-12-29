use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::IntoResponse;
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use chrono::NaiveDate;
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use tki_http_common::AppError;
use tki_iam::presentation::{request_id_from, require_permission};
use tki_iam::IamService;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::application::ContentService;
use crate::domain::{
    ArticleBlockInput, ArticleDetail, ArticleSummary, BrochureRecord, ClusterDetail,
    ClusterGalleryItem, ClusterSummary, DestinationRecord, EstateGalleryRecord, FacilityRecord,
    FaqRecord, HandoverChapterRecord, LandmarkRecord, MapPinRecord, MarketingContactRecord,
    PageHeroRecord, PageSectionRecord, RedirectRecord, SiteSettingsRecord, SyncStateRecord,
    UnitRecord, UpsertArticle, UpsertCluster, UpsertFacility, UpsertUnit, VideoRecord,
};

#[derive(Clone)]
pub struct ContentState {
    pub service: ContentService,
    pub iam: IamService,
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct FilterQuery {
    pub category: Option<String>,
    pub q: Option<String>,
    pub limit: Option<usize>,
    pub offset: Option<usize>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct UnitClusterBrief {
    pub slug: String,
    pub name: String,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct UnitDetailResponse {
    pub cluster: UnitClusterBrief,
    pub unit: UnitRecord,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertClusterRequest {
    pub slug: String,
    pub name: String,
    pub category: String,
    pub tagline: String,
    pub description: String,
    pub hero: String,
    pub hero_asset_id: Option<Uuid>,
    pub siteplan: Option<String>,
    pub siteplan_asset_id: Option<Uuid>,
    pub features: Option<Vec<String>>,
    pub source: Option<String>,
    pub label: Option<String>,
    pub availability: Option<String>,
    pub video: Option<String>,
    pub video_asset_id: Option<Uuid>,
    pub is_published: Option<bool>,
    pub is_featured: Option<bool>,
    pub sort_order: Option<i32>,
}

impl From<UpsertClusterRequest> for UpsertCluster {
    fn from(r: UpsertClusterRequest) -> Self {
        Self {
            id: Uuid::nil(),
            slug: r.slug,
            name: r.name,
            category: r.category,
            tagline: r.tagline,
            description: r.description,
            hero: r.hero,
            hero_asset_id: r.hero_asset_id,
            siteplan: r.siteplan,
            siteplan_asset_id: r.siteplan_asset_id,
            features: r.features.unwrap_or_default(),
            source: r.source,
            label: r.label,
            availability: r.availability,
            video: r.video,
            video_asset_id: r.video_asset_id,
            is_published: r.is_published.unwrap_or(true),
            is_featured: r.is_featured.unwrap_or(true),
            sort_order: r.sort_order.unwrap_or(0),
        }
    }
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct GalleryItemInput {
    pub image_key: String,
    pub caption: Option<String>,
    pub asset_id: Option<Uuid>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ReplaceGalleryRequest {
    pub items: Vec<GalleryItemInput>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertUnitRequest {
    pub slug: String,
    pub name: String,
    #[schema(value_type = f64)]
    pub building: Decimal,
    #[schema(value_type = f64)]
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
    pub is_sold: Option<bool>,
    pub sort_order: Option<i32>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertFacilityRequest {
    pub slug: String,
    pub name: String,
    pub label: String,
    pub description: String,
    pub image: String,
    pub image_asset_id: Option<Uuid>,
    pub items: Option<Vec<String>>,
    pub sort_order: Option<i32>,
    pub is_published: Option<bool>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertArticleRequest {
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
    pub reading_minutes: Option<i32>,
    pub is_published: Option<bool>,
    pub blocks: Vec<ArticleBlockInput>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertFaqRequest {
    pub id: Option<Uuid>,
    pub question: String,
    pub answer: String,
    pub link_label: Option<String>,
    pub link_href: Option<String>,
    pub sort_order: Option<i32>,
    pub is_published: Option<bool>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertBrochureRequest {
    pub id: Option<Uuid>,
    pub slug: String,
    pub cluster_slug: Option<String>,
    pub title: String,
    pub subtitle: Option<String>,
    pub file_path: String,
    pub asset_id: Option<Uuid>,
    pub cover_path: Option<String>,
    pub cover_asset_id: Option<Uuid>,
    pub unit_page_map: Option<serde_json::Value>,
    pub pages: i32,
    pub size_label: String,
    pub edition: Option<String>,
    pub sort_order: Option<i32>,
    pub is_published: Option<bool>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertVideoRequest {
    pub id: Option<Uuid>,
    pub slug: String,
    pub title: String,
    pub duration: String,
    pub poster_path: String,
    pub video_path: String,
    pub poster_asset_id: Option<Uuid>,
    pub video_asset_id: Option<Uuid>,
    pub sort_order: Option<i32>,
    pub is_published: Option<bool>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertMarketingRequest {
    pub id: Option<Uuid>,
    pub name: String,
    pub phone: String,
    pub sort_order: Option<i32>,
    pub is_active: Option<bool>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertDestinationRequest {
    pub id: Option<Uuid>,
    pub facility_slug: String,
    pub label: String,
    pub address: String,
    pub query: String,
    pub place_id: Option<String>,
    pub image: String,
    pub image_asset_id: Option<Uuid>,
    pub alt: String,
    pub position: Option<String>,
    pub is_wide: Option<bool>,
    pub sort_order: Option<i32>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertLandmarkRequest {
    pub id: Option<Uuid>,
    pub facility_slug: String,
    pub nearby: serde_json::Value,
    pub extra: String,
    pub extra_asset_id: Option<Uuid>,
    pub caption: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertHandoverChapterRequest {
    pub id: Option<Uuid>,
    pub slug: String,
    pub title: String,
    pub image_key: String,
    pub asset_id: Option<Uuid>,
    pub video_slug: Option<String>,
    pub start_seconds: Option<i32>,
    pub sort_order: Option<i32>,
    pub is_published: Option<bool>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertEstateGalleryRequest {
    pub id: Option<Uuid>,
    pub group_label: String,
    pub image_key: String,
    pub asset_id: Option<Uuid>,
    pub caption: String,
    pub sort_order: Option<i32>,
    pub is_published: Option<bool>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertPageHeroRequest {
    pub page_key: String,
    pub image_key: String,
    pub asset_id: Option<Uuid>,
    pub portrait_path: Option<String>,
    pub portrait_asset_id: Option<Uuid>,
    pub alt_text: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertMapPinRequest {
    pub id: Option<Uuid>,
    pub slug: String,
    pub name: String,
    pub pos_x: f64,
    pub pos_y: f64,
    pub info: String,
    pub target_url: Option<String>,
    pub target_label: Option<String>,
    pub is_3d_entry: Option<bool>,
    pub sort_order: Option<i32>,
    pub is_published: Option<bool>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertPageSectionRequest {
    pub section_key: String,
    pub items: serde_json::Value,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertRedirectRequest {
    pub source_path: String,
    pub destination_path: String,
    pub permanent: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct DeleteRedirectQuery {
    pub source_path: String,
}

pub fn public_router(state: ContentState) -> Router {
    Router::new()
        .route("/site", get(get_site_handler))
        .route("/facilities", get(get_facilities_handler))
        .route("/clusters", get(get_clusters_handler))
        .route("/clusters/{slug}", get(get_cluster_handler))
        .route("/clusters/{slug}/units/{unit}", get(get_unit_handler))
        .route("/articles", get(get_articles_handler))
        .route("/articles/{slug}", get(get_article_handler))
        .route("/brochures", get(get_brochures_handler))
        .route("/videos", get(get_videos_handler))
        .route("/destinations", get(get_destinations_handler))
        .route("/landmarks", get(get_landmarks_handler))
        .route("/faqs", get(get_faqs_handler))
        .route("/redirects", get(get_redirects_handler))
        .route("/handover-chapters", get(get_handover_chapters_handler))
        .route("/estate-gallery", get(get_estate_gallery_handler))
        .route("/page-heroes", get(get_page_heroes_handler))
        .route("/map-pins", get(get_map_pins_handler))
        .route("/page-sections", get(get_page_sections_handler))
        .route("/v1/export/catalog", get(export_catalog_handler))
        .with_state(state)
}

pub fn admin_router(state: ContentState) -> Router {
    Router::new()
        .route("/site", put(update_site_handler))
        .route("/cache/refresh", post(refresh_cache_handler))
        .route("/sync/state", get(get_sync_state_handler))
        .route("/marketing-contacts", post(upsert_marketing_handler))
        .route("/marketing-contacts/{id}", delete(delete_marketing_handler))
        .route(
            "/clusters",
            get(list_clusters_admin_handler).post(create_cluster_handler),
        )
        .route(
            "/clusters/{id}",
            put(update_cluster_handler).delete(delete_cluster_handler),
        )
        .route("/clusters/{id}/gallery", put(replace_gallery_handler))
        .route(
            "/clusters/{id}/gallery/items",
            post(add_gallery_item_handler),
        )
        .route(
            "/clusters/{id}/gallery/items/{item_id}",
            delete(delete_gallery_item_handler),
        )
        .route("/clusters/{cluster_id}/units", post(create_unit_handler))
        .route(
            "/clusters/{cluster_id}/units/{unit_id}",
            put(update_unit_handler).delete(delete_unit_handler),
        )
        .route(
            "/facilities",
            get(list_facilities_admin_handler).post(create_facility_handler),
        )
        .route(
            "/facilities/{id}",
            put(update_facility_handler).delete(delete_facility_handler),
        )
        .route(
            "/articles",
            get(list_articles_admin_handler).post(create_article_handler),
        )
        .route(
            "/articles/{id}",
            put(update_article_handler).delete(delete_article_handler),
        )
        .route(
            "/faqs",
            get(list_faqs_admin_handler).post(upsert_faq_handler),
        )
        .route("/faqs/{id}", delete(delete_faq_handler))
        .route(
            "/brochures",
            get(list_brochures_admin_handler).post(upsert_brochure_handler),
        )
        .route("/brochures/{id}", delete(delete_brochure_handler))
        .route(
            "/videos",
            get(list_videos_admin_handler).post(upsert_video_handler),
        )
        .route("/videos/{id}", delete(delete_video_handler))
        .route(
            "/destinations",
            get(list_destinations_admin_handler).post(upsert_destination_handler),
        )
        .route("/destinations/{id}", delete(delete_destination_handler))
        .route(
            "/landmarks",
            get(list_landmarks_admin_handler).post(upsert_landmark_handler),
        )
        .route("/landmarks/{id}", delete(delete_landmark_handler))
        .route(
            "/handover-chapters",
            get(list_handover_chapters_admin_handler).post(upsert_handover_chapter_handler),
        )
        .route(
            "/handover-chapters/{id}",
            delete(delete_handover_chapter_handler),
        )
        .route(
            "/estate-gallery",
            get(list_estate_gallery_admin_handler).post(upsert_estate_gallery_handler),
        )
        .route(
            "/estate-gallery/{id}",
            delete(delete_estate_gallery_handler),
        )
        .route(
            "/page-heroes",
            get(list_page_heroes_admin_handler).post(upsert_page_hero_handler),
        )
        .route("/page-heroes/{page_key}", delete(delete_page_hero_handler))
        .route(
            "/map-pins",
            get(list_map_pins_admin_handler).post(upsert_map_pin_handler),
        )
        .route("/map-pins/{id}", delete(delete_map_pin_handler))
        .route(
            "/page-sections",
            get(list_page_sections_admin_handler).post(upsert_page_section_handler),
        )
        .route(
            "/page-sections/{section_key}",
            delete(delete_page_section_handler),
        )
        .route(
            "/redirects",
            get(list_redirects_admin_handler)
                .post(upsert_redirect_handler)
                .delete(delete_redirect_handler),
        )
        .with_state(state)
}

fn json_bytes_response(bytes: Bytes, cache_control: Option<&'static str>) -> impl IntoResponse {
    let mut headers = HeaderMap::new();
    headers.insert(
        CONTENT_TYPE,
        HeaderValue::from_static("application/json; charset=utf-8"),
    );
    if let Some(cc) = cache_control {
        headers.insert(CACHE_CONTROL, HeaderValue::from_static(cc));
    }
    (StatusCode::OK, headers, bytes)
}

fn public_cache_headers() -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert(
        CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=60"),
    );
    headers
}

#[utoipa::path(get, path = "/api/site", responses((status = 200)), tag = "content")]
pub async fn get_site_handler(State(state): State<ContentState>) -> impl IntoResponse {
    json_bytes_response(state.service.get_site_json(), Some("public, max-age=60"))
}

#[utoipa::path(get, path = "/api/facilities", responses((status = 200)), tag = "content")]
pub async fn get_facilities_handler(State(state): State<ContentState>) -> impl IntoResponse {
    json_bytes_response(
        state.service.get_facilities_json(),
        Some("public, max-age=60"),
    )
}

#[utoipa::path(
    get,
    path = "/api/clusters",
    params(FilterQuery),
    responses((status = 200, body = Vec<ClusterDetail>)),
    tag = "content"
)]
pub async fn get_clusters_handler(
    State(state): State<ContentState>,
    Query(query): Query<FilterQuery>,
) -> impl IntoResponse {
    let mut items = state
        .service
        .get_clusters(query.category.as_deref(), query.q.as_deref());
    if let Some(offset) = query.offset {
        if offset < items.len() {
            items = items.split_off(offset);
        } else {
            items.clear();
        }
    }
    if let Some(limit) = query.limit {
        items.truncate(limit.clamp(1, 100));
    }
    (StatusCode::OK, public_cache_headers(), Json(items))
}

#[utoipa::path(
    get,
    path = "/api/clusters/{slug}",
    params(("slug" = String, Path)),
    responses((status = 200, body = ClusterDetail), (status = 404)),
    tag = "content"
)]
pub async fn get_cluster_handler(
    State(state): State<ContentState>,
    Path(slug): Path<String>,
) -> Result<Json<ClusterDetail>, AppError> {
    Ok(Json(state.service.get_cluster(&slug)?))
}

#[utoipa::path(
    get,
    path = "/api/clusters/{slug}/units/{unit}",
    params(("slug" = String, Path), ("unit" = String, Path)),
    responses((status = 200, body = UnitDetailResponse), (status = 404)),
    tag = "content"
)]
pub async fn get_unit_handler(
    State(state): State<ContentState>,
    Path((slug, unit)): Path<(String, String)>,
) -> Result<Json<UnitDetailResponse>, AppError> {
    let (cluster_slug, cluster_name, unit_record) = state.service.get_unit(&slug, &unit)?;
    Ok(Json(UnitDetailResponse {
        cluster: UnitClusterBrief {
            slug: cluster_slug,
            name: cluster_name,
        },
        unit: unit_record,
    }))
}

#[utoipa::path(
    get,
    path = "/api/articles",
    params(FilterQuery),
    responses((status = 200, body = Vec<ArticleSummary>)),
    tag = "content"
)]
pub async fn get_articles_handler(
    State(state): State<ContentState>,
    Query(query): Query<FilterQuery>,
) -> impl IntoResponse {
    let mut items = state
        .service
        .get_articles(query.category.as_deref(), query.q.as_deref());
    if let Some(offset) = query.offset {
        if offset < items.len() {
            items = items.split_off(offset);
        } else {
            items.clear();
        }
    }
    if let Some(limit) = query.limit {
        items.truncate(limit.clamp(1, 100));
    }
    (StatusCode::OK, public_cache_headers(), Json(items))
}

#[utoipa::path(
    get,
    path = "/api/articles/{slug}",
    params(("slug" = String, Path)),
    responses((status = 200, body = ArticleDetail), (status = 404)),
    tag = "content"
)]
pub async fn get_article_handler(
    State(state): State<ContentState>,
    Path(slug): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    let article = state.service.get_article(&slug)?;
    Ok((StatusCode::OK, public_cache_headers(), Json(article)))
}

#[utoipa::path(get, path = "/api/brochures", responses((status = 200, body = Vec<BrochureRecord>)), tag = "content")]
pub async fn get_brochures_handler(State(state): State<ContentState>) -> impl IntoResponse {
    (
        StatusCode::OK,
        public_cache_headers(),
        Json(state.service.get_brochures()),
    )
}

#[utoipa::path(get, path = "/api/videos", responses((status = 200, body = Vec<VideoRecord>)), tag = "content")]
pub async fn get_videos_handler(State(state): State<ContentState>) -> impl IntoResponse {
    (
        StatusCode::OK,
        public_cache_headers(),
        Json(state.service.get_videos()),
    )
}

#[utoipa::path(get, path = "/api/destinations", responses((status = 200, body = Vec<DestinationRecord>)), tag = "content")]
pub async fn get_destinations_handler(State(state): State<ContentState>) -> impl IntoResponse {
    (
        StatusCode::OK,
        public_cache_headers(),
        Json(state.service.get_destinations()),
    )
}

pub async fn get_landmarks_handler(State(state): State<ContentState>) -> impl IntoResponse {
    (
        StatusCode::OK,
        public_cache_headers(),
        Json(state.service.get_landmarks()),
    )
}

pub async fn get_faqs_handler(State(state): State<ContentState>) -> impl IntoResponse {
    (
        StatusCode::OK,
        public_cache_headers(),
        Json(state.service.get_faqs()),
    )
}

pub async fn get_redirects_handler(State(state): State<ContentState>) -> impl IntoResponse {
    (
        StatusCode::OK,
        public_cache_headers(),
        Json(state.service.get_redirects()),
    )
}

pub async fn get_handover_chapters_handler(State(state): State<ContentState>) -> impl IntoResponse {
    (
        StatusCode::OK,
        public_cache_headers(),
        Json(state.service.get_handover_chapters()),
    )
}

pub async fn get_estate_gallery_handler(State(state): State<ContentState>) -> impl IntoResponse {
    (
        StatusCode::OK,
        public_cache_headers(),
        Json(state.service.get_estate_gallery()),
    )
}

pub async fn get_page_heroes_handler(State(state): State<ContentState>) -> impl IntoResponse {
    (
        StatusCode::OK,
        public_cache_headers(),
        Json(state.service.get_page_heroes()),
    )
}

pub async fn get_map_pins_handler(State(state): State<ContentState>) -> impl IntoResponse {
    (
        StatusCode::OK,
        public_cache_headers(),
        Json(state.service.get_map_pins()),
    )
}

pub async fn get_page_sections_handler(State(state): State<ContentState>) -> impl IntoResponse {
    (
        StatusCode::OK,
        public_cache_headers(),
        Json(state.service.get_page_sections()),
    )
}

pub async fn export_catalog_handler(
    State(state): State<ContentState>,
    req_headers: HeaderMap,
) -> impl IntoResponse {
    let (bytes, etag) = state.service.get_export_catalog_bytes_and_etag();
    let mut headers = public_cache_headers();
    if let Ok(etag_val) = HeaderValue::from_str(&etag) {
        headers.insert(axum::http::header::ETAG, etag_val);
    }
    let matched = req_headers
        .get(axum::http::header::IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|raw| {
            raw.trim() == "*"
                || raw
                    .split(',')
                    .any(|tag| tag.trim().strip_prefix("W/").unwrap_or(tag.trim()) == etag)
        });
    if matched {
        return (StatusCode::NOT_MODIFIED, headers).into_response();
    }
    headers.insert(
        CONTENT_TYPE,
        HeaderValue::from_static("application/json; charset=utf-8"),
    );
    (StatusCode::OK, headers, bytes).into_response()
}

pub async fn refresh_cache_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<serde_json::Value>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:write").await?;
    state.service.refresh_cache().await?;
    Ok(Json(serde_json::json!({ "status": "refreshed" })))
}

pub async fn get_sync_state_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<SyncStateRecord>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.get_sync_state().await?))
}

pub async fn add_gallery_item_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(item): Json<GalleryItemInput>,
) -> Result<(StatusCode, Json<ClusterGalleryItem>), AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .add_cluster_gallery_item(
            id,
            ClusterGalleryItem {
                id: Uuid::new_v4(),
                image_key: item.image_key,
                caption: item.caption.unwrap_or_default(),
                asset_id: item.asset_id,
                sort_order: 0,
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok((StatusCode::CREATED, Json(saved)))
}

pub async fn delete_gallery_item_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path((id, item_id)): Path<(Uuid, Uuid)>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_cluster_gallery_item(id, item_id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_faqs_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<FaqRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_faqs_admin().await?))
}

pub async fn upsert_faq_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertFaqRequest>,
) -> Result<Json<FaqRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .upsert_faq(
            FaqRecord {
                id: p.id.unwrap_or_else(Uuid::new_v4),
                question: p.question,
                answer: p.answer,
                link_label: p.link_label,
                link_href: p.link_href,
                sort_order: p.sort_order.unwrap_or(0),
                is_published: p.is_published.unwrap_or(true),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(saved))
}

pub async fn delete_faq_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_faq(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_brochures_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<BrochureRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_brochures_admin().await?))
}

pub async fn upsert_brochure_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertBrochureRequest>,
) -> Result<Json<BrochureRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .upsert_brochure(
            BrochureRecord {
                id: p.id.unwrap_or_else(Uuid::new_v4),
                slug: p.slug,
                cluster_slug: p.cluster_slug,
                title: p.title,
                subtitle: p.subtitle,
                file_path: p.file_path,
                asset_id: p.asset_id,
                cover_path: p.cover_path,
                cover_asset_id: p.cover_asset_id,
                unit_page_map: p.unit_page_map.unwrap_or_else(|| serde_json::json!({})),
                pages: p.pages,
                size_label: p.size_label,
                edition: p.edition.unwrap_or_else(|| "main".to_owned()),
                sort_order: p.sort_order.unwrap_or(0),
                is_published: p.is_published.unwrap_or(true),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(saved))
}

pub async fn delete_brochure_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_brochure(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_videos_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<VideoRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_videos_admin().await?))
}

pub async fn upsert_video_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertVideoRequest>,
) -> Result<Json<VideoRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .upsert_video(
            VideoRecord {
                id: p.id.unwrap_or_else(Uuid::new_v4),
                slug: p.slug,
                title: p.title,
                duration: p.duration,
                poster_path: p.poster_path,
                video_path: p.video_path,
                poster_asset_id: p.poster_asset_id,
                video_asset_id: p.video_asset_id,
                sort_order: p.sort_order.unwrap_or(0),
                is_published: p.is_published.unwrap_or(true),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(saved))
}

pub async fn delete_video_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_video(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_destinations_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<DestinationRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_destinations_admin().await?))
}

pub async fn upsert_destination_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertDestinationRequest>,
) -> Result<Json<DestinationRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .upsert_destination(
            DestinationRecord {
                id: p.id.unwrap_or_else(Uuid::new_v4),
                facility_slug: p.facility_slug,
                label: p.label,
                address: p.address,
                query: p.query,
                place_id: p.place_id,
                image: p.image,
                image_asset_id: p.image_asset_id,
                alt: p.alt,
                position: p.position,
                is_wide: p.is_wide.unwrap_or(false),
                sort_order: p.sort_order.unwrap_or(0),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(saved))
}

pub async fn delete_destination_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_destination(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_landmarks_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<LandmarkRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_landmarks_admin().await?))
}

pub async fn upsert_landmark_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertLandmarkRequest>,
) -> Result<Json<LandmarkRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .upsert_landmark(
            LandmarkRecord {
                id: p.id.unwrap_or_else(Uuid::new_v4),
                facility_slug: p.facility_slug,
                nearby: p.nearby,
                extra: p.extra,
                extra_asset_id: p.extra_asset_id,
                caption: p.caption,
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(saved))
}

pub async fn delete_landmark_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_landmark(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_handover_chapters_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<HandoverChapterRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_handover_chapters_admin().await?))
}

pub async fn upsert_handover_chapter_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertHandoverChapterRequest>,
) -> Result<Json<HandoverChapterRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .upsert_handover_chapter(
            HandoverChapterRecord {
                id: p.id.unwrap_or_else(Uuid::new_v4),
                slug: p.slug,
                title: p.title,
                image_key: p.image_key,
                asset_id: p.asset_id,
                video_slug: p.video_slug,
                start_seconds: p.start_seconds.unwrap_or(0),
                sort_order: p.sort_order.unwrap_or(0),
                is_published: p.is_published.unwrap_or(true),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(saved))
}

pub async fn delete_handover_chapter_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_handover_chapter(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_estate_gallery_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<EstateGalleryRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_estate_gallery_admin().await?))
}

pub async fn upsert_estate_gallery_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertEstateGalleryRequest>,
) -> Result<Json<EstateGalleryRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .upsert_estate_gallery_item(
            EstateGalleryRecord {
                id: p.id.unwrap_or_else(Uuid::new_v4),
                group_label: p.group_label,
                image_key: p.image_key,
                asset_id: p.asset_id,
                caption: p.caption,
                sort_order: p.sort_order.unwrap_or(0),
                is_published: p.is_published.unwrap_or(true),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(saved))
}

pub async fn delete_estate_gallery_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_estate_gallery_item(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_page_heroes_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<PageHeroRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_page_heroes_admin().await?))
}

pub async fn upsert_page_hero_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertPageHeroRequest>,
) -> Result<Json<PageHeroRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .upsert_page_hero(
            PageHeroRecord {
                page_key: p.page_key,
                image_key: p.image_key,
                asset_id: p.asset_id,
                portrait_path: p.portrait_path,
                portrait_asset_id: p.portrait_asset_id,
                alt_text: p.alt_text,
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(saved))
}

pub async fn delete_page_hero_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(page_key): Path<String>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_page_hero(&page_key, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_map_pins_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<MapPinRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_map_pins_admin().await?))
}

pub async fn upsert_map_pin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertMapPinRequest>,
) -> Result<Json<MapPinRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .upsert_map_pin(
            MapPinRecord {
                id: p.id.unwrap_or_else(Uuid::new_v4),
                slug: p.slug,
                name: p.name,
                pos_x: p.pos_x,
                pos_y: p.pos_y,
                info: p.info,
                target_url: p.target_url,
                target_label: p.target_label,
                is_3d_entry: p.is_3d_entry.unwrap_or(false),
                sort_order: p.sort_order.unwrap_or(0),
                is_published: p.is_published.unwrap_or(true),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(saved))
}

pub async fn delete_map_pin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_map_pin(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_page_sections_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<PageSectionRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_page_sections_admin().await?))
}

pub async fn upsert_page_section_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertPageSectionRequest>,
) -> Result<Json<PageSectionRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .upsert_page_section(
            PageSectionRecord {
                section_key: p.section_key,
                items: p.items,
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(saved))
}

pub async fn delete_page_section_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(section_key): Path<String>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_page_section(&section_key, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_redirects_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<RedirectRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_redirects_admin().await?))
}

pub async fn upsert_redirect_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertRedirectRequest>,
) -> Result<Json<RedirectRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let saved = state
        .service
        .upsert_redirect(
            RedirectRecord {
                source_path: p.source_path,
                destination_path: p.destination_path,
                permanent: p.permanent.unwrap_or(true),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(saved))
}

pub async fn delete_redirect_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Query(query): Query<DeleteRedirectQuery>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_redirect(&query.source_path, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---- Admin Handlers ----

#[utoipa::path(
    put,
    path = "/api/v1/admin/site",
    request_body = SiteSettingsRecord,
    responses((status = 200, body = SiteSettingsRecord)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn update_site_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(payload): Json<SiteSettingsRecord>,
) -> Result<Json<SiteSettingsRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    Ok(Json(
        state
            .service
            .update_site(payload, principal.id, request_id_from(&headers))
            .await?,
    ))
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/marketing-contacts",
    request_body = UpsertMarketingRequest,
    responses((status = 200, body = MarketingContactRecord)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn upsert_marketing_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(payload): Json<UpsertMarketingRequest>,
) -> Result<Json<MarketingContactRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let contact = MarketingContactRecord {
        id: payload.id.unwrap_or_else(Uuid::new_v4),
        name: payload.name,
        phone: payload.phone,
        sort_order: payload.sort_order.unwrap_or(0),
        is_active: payload.is_active.unwrap_or(true),
    };
    Ok(Json(
        state
            .service
            .upsert_marketing_contact(contact, principal.id, request_id_from(&headers))
            .await?,
    ))
}

#[utoipa::path(
    delete,
    path = "/api/v1/admin/marketing-contacts/{id}",
    params(("id" = Uuid, Path)),
    responses((status = 204), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn delete_marketing_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_marketing_contact(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/clusters",
    responses((status = 200, body = Vec<ClusterDetail>)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn list_clusters_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<ClusterDetail>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_clusters_admin().await?))
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/clusters",
    request_body = UpsertClusterRequest,
    responses((status = 201, body = ClusterSummary)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn create_cluster_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(payload): Json<UpsertClusterRequest>,
) -> Result<(StatusCode, Json<ClusterSummary>), AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let created = state
        .service
        .create_cluster(payload.into(), principal.id, request_id_from(&headers))
        .await?;
    Ok((StatusCode::CREATED, Json(created)))
}

#[utoipa::path(
    put,
    path = "/api/v1/admin/clusters/{id}",
    params(("id" = Uuid, Path)),
    request_body = UpsertClusterRequest,
    responses((status = 200, body = ClusterSummary), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn update_cluster_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpsertClusterRequest>,
) -> Result<Json<ClusterSummary>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let updated = state
        .service
        .update_cluster(id, payload.into(), principal.id, request_id_from(&headers))
        .await?;
    Ok(Json(updated))
}

#[utoipa::path(
    delete,
    path = "/api/v1/admin/clusters/{id}",
    params(("id" = Uuid, Path)),
    responses((status = 204), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn delete_cluster_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_cluster(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    put,
    path = "/api/v1/admin/clusters/{id}/gallery",
    params(("id" = Uuid, Path)),
    request_body = ReplaceGalleryRequest,
    responses((status = 200, body = Vec<ClusterGalleryItem>)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn replace_gallery_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<ReplaceGalleryRequest>,
) -> Result<Json<Vec<ClusterGalleryItem>>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let items = payload
        .items
        .into_iter()
        .enumerate()
        .map(|(i, item)| ClusterGalleryItem {
            id: Uuid::new_v4(),
            image_key: item.image_key,
            caption: item.caption.unwrap_or_default(),
            asset_id: item.asset_id,
            sort_order: i32::try_from(i).unwrap_or(0),
        })
        .collect();
    Ok(Json(
        state
            .service
            .replace_cluster_gallery(id, items, principal.id, request_id_from(&headers))
            .await?,
    ))
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/clusters/{cluster_id}/units",
    params(("cluster_id" = Uuid, Path)),
    request_body = UpsertUnitRequest,
    responses((status = 201, body = UnitRecord)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn create_unit_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(cluster_id): Path<Uuid>,
    Json(p): Json<UpsertUnitRequest>,
) -> Result<(StatusCode, Json<UnitRecord>), AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let unit = state
        .service
        .create_unit(
            UpsertUnit {
                id: Uuid::nil(),
                cluster_id,
                slug: p.slug,
                name: p.name,
                building: p.building,
                land: p.land,
                building_label: p.building_label,
                land_label: p.land_label,
                bedrooms: p.bedrooms,
                bathrooms: p.bathrooms,
                bedrooms_label: p.bedrooms_label,
                bathrooms_label: p.bathrooms_label,
                carports: p.carports,
                floors: p.floors,
                note: p.note,
                price_label: p.price_label,
                image: p.image,
                floorplan: p.floorplan,
                image_asset_id: p.image_asset_id,
                floorplan_asset_id: p.floorplan_asset_id,
                is_sold: p.is_sold.unwrap_or(false),
                sort_order: p.sort_order.unwrap_or(0),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok((StatusCode::CREATED, Json(unit)))
}

#[utoipa::path(
    put,
    path = "/api/v1/admin/clusters/{cluster_id}/units/{unit_id}",
    params(("cluster_id" = Uuid, Path), ("unit_id" = Uuid, Path)),
    request_body = UpsertUnitRequest,
    responses((status = 200, body = UnitRecord), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn update_unit_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path((cluster_id, unit_id)): Path<(Uuid, Uuid)>,
    Json(p): Json<UpsertUnitRequest>,
) -> Result<Json<UnitRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let unit = state
        .service
        .update_unit(
            unit_id,
            UpsertUnit {
                id: unit_id,
                cluster_id,
                slug: p.slug,
                name: p.name,
                building: p.building,
                land: p.land,
                building_label: p.building_label,
                land_label: p.land_label,
                bedrooms: p.bedrooms,
                bathrooms: p.bathrooms,
                bedrooms_label: p.bedrooms_label,
                bathrooms_label: p.bathrooms_label,
                carports: p.carports,
                floors: p.floors,
                note: p.note,
                price_label: p.price_label,
                image: p.image,
                floorplan: p.floorplan,
                image_asset_id: p.image_asset_id,
                floorplan_asset_id: p.floorplan_asset_id,
                is_sold: p.is_sold.unwrap_or(false),
                sort_order: p.sort_order.unwrap_or(0),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(unit))
}

#[utoipa::path(
    delete,
    path = "/api/v1/admin/clusters/{cluster_id}/units/{unit_id}",
    params(("cluster_id" = Uuid, Path), ("unit_id" = Uuid, Path)),
    responses((status = 204), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn delete_unit_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path((cluster_id, unit_id)): Path<(Uuid, Uuid)>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_unit(cluster_id, unit_id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/facilities",
    responses((status = 200, body = Vec<FacilityRecord>)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn list_facilities_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<FacilityRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_facilities_admin().await?))
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/facilities",
    request_body = UpsertFacilityRequest,
    responses((status = 201, body = FacilityRecord)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn create_facility_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertFacilityRequest>,
) -> Result<(StatusCode, Json<FacilityRecord>), AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let created = state
        .service
        .create_facility(
            UpsertFacility {
                id: Uuid::nil(),
                slug: p.slug,
                name: p.name,
                label: p.label,
                description: p.description,
                image: p.image,
                image_asset_id: p.image_asset_id,
                items: p.items.unwrap_or_default(),
                sort_order: p.sort_order.unwrap_or(0),
                is_published: p.is_published.unwrap_or(true),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok((StatusCode::CREATED, Json(created)))
}

#[utoipa::path(
    put,
    path = "/api/v1/admin/facilities/{id}",
    params(("id" = Uuid, Path)),
    request_body = UpsertFacilityRequest,
    responses((status = 200, body = FacilityRecord), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn update_facility_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(p): Json<UpsertFacilityRequest>,
) -> Result<Json<FacilityRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let updated = state
        .service
        .update_facility(
            id,
            UpsertFacility {
                id,
                slug: p.slug,
                name: p.name,
                label: p.label,
                description: p.description,
                image: p.image,
                image_asset_id: p.image_asset_id,
                items: p.items.unwrap_or_default(),
                sort_order: p.sort_order.unwrap_or(0),
                is_published: p.is_published.unwrap_or(true),
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(updated))
}

#[utoipa::path(
    delete,
    path = "/api/v1/admin/facilities/{id}",
    params(("id" = Uuid, Path)),
    responses((status = 204), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn delete_facility_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_facility(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/articles",
    responses((status = 200, body = Vec<ArticleDetail>)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn list_articles_admin_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
) -> Result<Json<Vec<ArticleDetail>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "content:read").await?;
    Ok(Json(state.service.list_articles_admin().await?))
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/articles",
    request_body = UpsertArticleRequest,
    responses((status = 201, body = ArticleDetail)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn create_article_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Json(p): Json<UpsertArticleRequest>,
) -> Result<(StatusCode, Json<ArticleDetail>), AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let created = state
        .service
        .create_article(
            UpsertArticle {
                id: Uuid::nil(),
                slug: p.slug,
                title: p.title,
                date: p.date,
                category: p.category,
                image: p.image,
                image_asset_id: p.image_asset_id,
                excerpt: p.excerpt,
                source: p.source,
                external_source_url: p.external_source_url,
                focal_position: p.focal_position,
                editorial_slot: p.editorial_slot,
                reading_minutes: p.reading_minutes.unwrap_or(1),
                is_published: p.is_published.unwrap_or(true),
                blocks: p.blocks,
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok((StatusCode::CREATED, Json(created)))
}

#[utoipa::path(
    put,
    path = "/api/v1/admin/articles/{id}",
    params(("id" = Uuid, Path)),
    request_body = UpsertArticleRequest,
    responses((status = 200, body = ArticleDetail), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn update_article_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(p): Json<UpsertArticleRequest>,
) -> Result<Json<ArticleDetail>, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    let updated = state
        .service
        .update_article(
            id,
            UpsertArticle {
                id,
                slug: p.slug,
                title: p.title,
                date: p.date,
                category: p.category,
                image: p.image,
                image_asset_id: p.image_asset_id,
                excerpt: p.excerpt,
                source: p.source,
                external_source_url: p.external_source_url,
                focal_position: p.focal_position,
                editorial_slot: p.editorial_slot,
                reading_minutes: p.reading_minutes.unwrap_or(1),
                is_published: p.is_published.unwrap_or(true),
                blocks: p.blocks,
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(updated))
}

#[utoipa::path(
    delete,
    path = "/api/v1/admin/articles/{id}",
    params(("id" = Uuid, Path)),
    responses((status = 204), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-content"
)]
pub async fn delete_article_handler(
    State(state): State<ContentState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "content:write").await?;
    state
        .service
        .delete_article(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}
