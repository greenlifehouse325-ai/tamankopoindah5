use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;

use async_trait::async_trait;
use sqlx_probe::PgProbe;
use tki_api::{
    build_app, AppDeps, ContentClusterLookup, IamUserLookup, MediaAssetLookup, ReadinessProbe,
};
use tki_audit::{AuditService, PgAuditRepository};
use tki_config::{AppConfig, DatabaseConfig};
use tki_content::{ContentService, PgContentRepository};
use tki_database::{init_pool, ping, run_migrations};
use tki_iam::{IamService, PgIamRepository};
use tki_inquiries::{InquiriesService, PgInquiryRepository};
use tki_media::{MediaService, PgAssetRepository};
use tki_models3d::{Models3dService, PgModel3dRepository};
use tki_residents::{
    JwksTokenVerifier, PgResidentsRepository, ResidentConfig, ResidentsService, SupabaseAuthClient,
};
use tki_storage::build_storage;
use tokio::net::TcpListener;

mod sqlx_probe {
    use super::*;

    pub struct PgProbe {
        pub pool: tki_database_pool::PgPool,
    }

    #[async_trait]
    impl ReadinessProbe for PgProbe {
        async fn check_db(&self) -> Result<(), String> {
            ping(&self.pool).await.map_err(|e| e.to_string())
        }
    }
}

// Re-export alias to keep `bins/api` free of direct `sqlx` dependency.
mod tki_database_pool {
    pub type PgPool = ::tki_database::PgPool;
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let config = AppConfig::from_env()?;
    tki_telemetry::init(config.env.is_production());

    let pool = init_pool(&config.database).await?;
    if config.database.run_migrations {
        run_migrations(&pool).await?;
    }

    let storage = build_storage(&config.storage).await?;
    tracing::info!(
        storage_backend = storage.backend_name(),
        bucket = storage.bucket(),
        "object storage siap"
    );

    let audit = AuditService::new(Arc::new(PgAuditRepository::new(pool.clone())));
    let iam = IamService::new(
        Arc::new(PgIamRepository::new(pool.clone())),
        audit.clone(),
        &config.auth,
    );
    let content = ContentService::new(
        Arc::new(PgContentRepository::new(pool.clone())),
        audit.clone(),
    );
    if let Err(err) = content.refresh_cache().await {
        tracing::warn!(error = %err, "gagal memuat cache katalog awal; akan dimulai kosong");
    }
    let inquiries = InquiriesService::new(
        Arc::new(PgInquiryRepository::new(pool.clone())),
        Arc::new(ContentClusterLookup(content.clone())),
        audit.clone(),
    )
    .with_user_lookup(Arc::new(IamUserLookup(iam.clone())));
    let media = MediaService::new(
        Arc::new(PgAssetRepository::new(pool.clone())),
        Arc::clone(&storage),
        audit.clone(),
        &config.storage,
    );
    let models3d = Models3dService::new(
        Arc::new(PgModel3dRepository::new(pool.clone())),
        Arc::new(MediaAssetLookup(media.clone())),
        audit.clone(),
    );

    let resident_cfg = ResidentConfig::from_env(config.env.is_production())?;
    let residents = if resident_cfg.enabled {
        let resident_db_cfg = DatabaseConfig {
            url: resident_cfg.database_url.clone(),
            max_connections: resident_cfg.db_max_connections,
            min_connections: resident_cfg.db_min_connections,
            acquire_timeout_secs: resident_cfg.db_acquire_timeout_secs,
            idle_timeout_secs: 300,
            max_lifetime_secs: 1800,
            statement_timeout_ms: resident_cfg.db_statement_timeout_ms,
            statement_cache_capacity: resident_cfg.db_statement_cache_capacity,
            run_migrations: false,
        };
        let resident_pool = init_pool(&resident_db_cfg).await?;
        let verifier = Arc::new(
            JwksTokenVerifier::new(
                resident_cfg.supabase_jwks_url.clone(),
                resident_cfg.supabase_jwt_issuer.clone(),
                resident_cfg.supabase_jwt_audience.clone(),
                resident_cfg.jwks_refresh_cooldown_secs,
                resident_cfg.jwks_max_stale_secs,
                resident_cfg.http_timeout_secs,
            )
            .map_err(|e| anyhow::anyhow!("{e}"))?,
        );
        let idp = Arc::new(
            SupabaseAuthClient::new(
                resident_cfg.supabase_url.clone(),
                resident_cfg.supabase_publishable_key.clone(),
                resident_cfg.supabase_secret_key.clone(),
                resident_cfg.http_timeout_secs,
            )
            .map_err(|e| anyhow::anyhow!("{e}"))?,
        );
        let repo = Arc::new(PgResidentsRepository::new(resident_pool));
        tracing::info!(
            issuer = %resident_cfg.supabase_jwt_issuer,
            allow_self_signup = resident_cfg.allow_self_signup,
            "modul residents (MyTKI Supabase) aktif"
        );
        Some(ResidentsService::new(
            repo,
            verifier,
            idp,
            resident_cfg.invite_pepper,
            resident_cfg.allow_self_signup,
        ))
    } else {
        tracing::info!("modul residents (MyTKI Supabase) nonaktif (RESIDENT_ENABLED=false)");
        None
    };

    let ip: IpAddr = config
        .host
        .trim_matches(|c| c == '[' || c == ']')
        .parse()
        .map_err(|e| anyhow::anyhow!("HOST '{}' tidak valid: {e}", config.host))?;
    let addr = SocketAddr::new(ip, config.port);
    let app = build_app(AppDeps {
        config,
        probe: Arc::new(PgProbe { pool }),
        storage,
        audit,
        iam,
        content,
        inquiries,
        media,
        models3d,
        residents,
    });

    let listener = TcpListener::bind(addr).await?;
    tracing::info!(%addr, "Taman Kopo Indah API berjalan");
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await?;

    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        if let Err(err) = tokio::signal::ctrl_c().await {
            tracing::warn!(error = %err, "gagal memasang handler Ctrl+C");
        }
    };

    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            let _ = sig.recv().await;
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        () = ctrl_c => {},
        () = terminate => {},
    }
    tracing::info!("sinyal berhenti diterima, menutup server dengan aman");
}
