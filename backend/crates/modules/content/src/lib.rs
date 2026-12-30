//! Content & CMS module: full CRUD for website catalog entities plus
//! legacy-compatible public `/api/*` endpoints backed by an ArcSwap RAM cache.

pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod presentation;

pub use application::{CatalogSnapshot, ContentService};
pub use domain::{
    ArticleBlockInput, ArticleBlockRecord, ArticleDetail, ArticleSummary, BrochureRecord,
    ClusterDetail, ClusterGalleryItem, ClusterSummary, ContentCounts, ContentRepository,
    DestinationRecord, EstateGalleryRecord, FacilityRecord, FaqRecord, HandoverChapterRecord,
    LandmarkRecord, MapPinRecord, MarketingContactRecord, PageHeroRecord, PageSectionRecord,
    PublishSnapshotMeta, RedirectRecord, SiteSettingsRecord, SyncStateRecord, TrashItemRecord,
    UnitRecord, VideoRecord,
};
pub use infrastructure::PgContentRepository;
pub use presentation::{admin_router, public_router, ContentState};
