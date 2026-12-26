//! PostgreSQL 17 connection pool management and embedded SQLx migration runner.

use std::str::FromStr;
use std::time::Duration;

use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use sqlx::Executor;
pub use sqlx::PgPool;
use thiserror::Error;
use tki_config::DatabaseConfig;

#[derive(Debug, Error)]
pub enum DatabaseError {
    #[error("konfigurasi koneksi database tidak valid: {0}")]
    Connect(#[from] sqlx::Error),
    #[error("gagal menjalankan migrasi database: {0}")]
    Migrate(#[from] sqlx::migrate::MigrateError),
}

/// Build a tuned PostgreSQL pool with idle/lifetime recycling and per-statement timeout.
/// Set `DB_STATEMENT_CACHE_CAPACITY=0` when using Supavisor transaction mode (port 6543);
/// session-level `SET statement_timeout` is skipped in transaction-pooling mode to avoid leaking
/// session state across pooled clients.
pub async fn init_pool(cfg: &DatabaseConfig) -> Result<PgPool, DatabaseError> {
    let options = PgConnectOptions::from_str(&cfg.url)?
        .statement_cache_capacity(cfg.statement_cache_capacity);

    let mut pool_opts = PgPoolOptions::new()
        .max_connections(cfg.max_connections)
        .min_connections(cfg.min_connections)
        .acquire_timeout(Duration::from_secs(cfg.acquire_timeout_secs));

    if cfg.idle_timeout_secs > 0 {
        pool_opts = pool_opts.idle_timeout(Some(Duration::from_secs(cfg.idle_timeout_secs)));
    }
    if cfg.max_lifetime_secs > 0 {
        pool_opts = pool_opts.max_lifetime(Some(Duration::from_secs(cfg.max_lifetime_secs)));
    }
    if cfg.statement_timeout_ms > 0 {
        if cfg.statement_cache_capacity > 0 {
            let timeout_ms = cfg.statement_timeout_ms;
            pool_opts = pool_opts.after_connect(move |conn, _meta| {
                Box::pin(async move {
                    let stmt = format!("SET statement_timeout = {timeout_ms}");
                    conn.execute(stmt.as_str()).await?;
                    Ok(())
                })
            });
        } else {
            tracing::warn!(
                "DB_STATEMENT_CACHE_CAPACITY=0 (mode transaction pool); session-level statement_timeout dilewati"
            );
        }
    }

    let pool = pool_opts.connect_with(options).await?;

    Ok(pool)
}

/// Run idempotent SQLx migrations embedded from `backend/migrations/`.
pub async fn run_migrations(pool: &PgPool) -> Result<(), DatabaseError> {
    tracing::info!("menjalankan migrasi PostgreSQL");
    sqlx::migrate!("../../../migrations").run(pool).await?;
    tracing::info!("migrasi PostgreSQL selesai");
    Ok(())
}

/// Readiness probe used by `/api/ready`.
pub async fn ping(pool: &PgPool) -> Result<(), DatabaseError> {
    sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(pool)
        .await?;
    Ok(())
}
