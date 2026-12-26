use utoipa::openapi::security::{ApiKey, ApiKeyValue, HttpAuthScheme, HttpBuilder, SecurityScheme};
use utoipa::{Modify, OpenApi};

#[derive(OpenApi)]
#[openapi(
    info(
        title = "Taman Kopo Indah Unified Backend API",
        version = "0.1.0",
        description = "Rust Modular Monolith (Axum 0.8 + PostgreSQL 17 + S3/Local Storage). Mencakup API publik kompatibel, autentikasi RBAC, CMS CRUD, upload aset/3D, dan audit trail."
    ),
    modifiers(&SecurityAddon),
    paths(
        crate::get_info_handler,
        crate::get_health_handler,
        crate::get_ready_handler,
        crate::dashboard_stats_handler,
        crate::list_audit_logs_handler,
        tki_iam::presentation::login_handler,
        tki_iam::presentation::refresh_handler,
        tki_iam::presentation::logout_handler,
        tki_iam::presentation::me_handler,
        tki_content::presentation::get_site_handler,
        tki_content::presentation::get_facilities_handler,
        tki_content::presentation::get_clusters_handler,
        tki_content::presentation::get_cluster_handler,
        tki_content::presentation::get_unit_handler,
        tki_content::presentation::get_articles_handler,
        tki_content::presentation::get_article_handler,
        tki_content::presentation::get_brochures_handler,
        tki_content::presentation::get_videos_handler,
        tki_content::presentation::get_destinations_handler,
        tki_content::presentation::update_site_handler,
        tki_content::presentation::upsert_marketing_handler,
        tki_content::presentation::delete_marketing_handler,
        tki_content::presentation::list_clusters_admin_handler,
        tki_content::presentation::create_cluster_handler,
        tki_content::presentation::update_cluster_handler,
        tki_content::presentation::delete_cluster_handler,
        tki_content::presentation::replace_gallery_handler,
        tki_content::presentation::create_unit_handler,
        tki_content::presentation::update_unit_handler,
        tki_content::presentation::delete_unit_handler,
        tki_content::presentation::list_facilities_admin_handler,
        tki_content::presentation::create_facility_handler,
        tki_content::presentation::update_facility_handler,
        tki_content::presentation::delete_facility_handler,
        tki_content::presentation::list_articles_admin_handler,
        tki_content::presentation::create_article_handler,
        tki_content::presentation::update_article_handler,
        tki_content::presentation::delete_article_handler,
        tki_inquiries::presentation::create_inquiry_handler,
        tki_inquiries::presentation::list_inquiries_handler,
        tki_inquiries::presentation::update_inquiry_handler,
        tki_media::presentation::presign_upload_handler,
        tki_media::presentation::complete_upload_handler,
        tki_media::presentation::list_assets_handler,
        tki_media::presentation::get_asset_handler,
        tki_media::presentation::download_url_handler,
        tki_media::presentation::delete_asset_handler,
        tki_models3d::presentation::list_public_handler,
        tki_models3d::presentation::get_public_handler,
        tki_models3d::presentation::list_admin_handler,
        tki_models3d::presentation::get_admin_handler,
        tki_models3d::presentation::create_handler,
        tki_models3d::presentation::update_handler,
        tki_models3d::presentation::publish_handler,
        tki_models3d::presentation::unpublish_handler,
        tki_models3d::presentation::delete_handler,
        tki_models3d::presentation::replace_rooms_handler,
        tki_models3d::presentation::upsert_walkable_handler,
    ),
    tags(
        (name = "system", description = "Status dan kesehatan layanan"),
        (name = "auth", description = "Login JWT, refresh token, dan profil pengguna"),
        (name = "content", description = "API baca publik (RAM cached)"),
        (name = "inquiries", description = "Formulir pesan pengunjung"),
        (name = "models3d", description = "Katalog model 3D publik"),
        (name = "admin-content", description = "CRUD CMS konten properti"),
        (name = "admin-inquiries", description = "Workflow tindak lanjut prospek"),
        (name = "admin-media", description = "Presigned upload & registry aset"),
        (name = "admin-models3d", description = "CRUD model 3D, pose kamera & walkable grid"),
        (name = "admin-dashboard", description = "Statistik ringkas dashboard eksekutif"),
        (name = "admin-audit", description = "Audit trail append-only")
    )
)]
pub struct ApiDoc;

struct SecurityAddon;

impl Modify for SecurityAddon {
    fn modify(&self, openapi: &mut utoipa::openapi::OpenApi) {
        if let Some(components) = openapi.components.as_mut() {
            components.add_security_scheme(
                "bearer_auth",
                SecurityScheme::Http(
                    HttpBuilder::new()
                        .scheme(HttpAuthScheme::Bearer)
                        .bearer_format("JWT")
                        .build(),
                ),
            );
            components.add_security_scheme(
                "api_key",
                SecurityScheme::ApiKey(ApiKey::Header(ApiKeyValue::new("x-api-key"))),
            );
        }
    }
}
