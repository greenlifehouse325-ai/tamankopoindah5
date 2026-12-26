//! Idempotent CLI seeder: reads `../shared/catalog.json` and `../frontend/src/data/walkable.json`
//! in READ-ONLY mode and populates PostgreSQL 17 schemas (`content`, `models3d`, and optional admin in `iam`).
//!
//! Default mode is NON-DESTRUCTIVE (`ON CONFLICT DO NOTHING` and skips child tables that already have rows)
//! so operator edits in the dashboard are never overwritten on repeated runs.
//! Pass `--force` to explicitly re-sync catalog records with `ON CONFLICT DO UPDATE`.

use std::collections::HashMap;
use std::fs;
use std::str::FromStr;

use chrono::NaiveDate;
use rust_decimal::Decimal;
use serde::Deserialize;
use serde_json::{json, Value};
use tki_config::AppConfig;
use tki_database::{init_pool, run_migrations, PgPool};
use tki_iam::hash_password;
use uuid::Uuid;

#[derive(Deserialize)]
struct Catalog {
    site: SiteJson,
    clusters: Vec<ClusterJson>,
    articles: Vec<ArticleJson>,
    facilities: Vec<FacilityJson>,
}

#[derive(Deserialize)]
struct SiteJson {
    name: String,
    tagline: String,
    phone: String,
    #[serde(rename = "phoneHref")]
    phone_href: String,
    email: String,
    address: String,
    hours: Vec<String>,
    instagram: String,
    maps: String,
    marketing: Vec<MarketingJson>,
}

#[derive(Deserialize)]
struct MarketingJson {
    name: String,
    phone: String,
}

#[derive(Deserialize)]
struct ClusterJson {
    slug: String,
    name: String,
    category: String,
    tagline: String,
    description: String,
    hero: String,
    gallery: Vec<String>,
    captions: Vec<String>,
    siteplan: Option<String>,
    features: Vec<String>,
    units: Vec<UnitJson>,
    source: Option<String>,
    label: Option<String>,
    availability: Option<String>,
    #[serde(rename = "soldUnits", default)]
    sold_units: Vec<String>,
    video: Option<String>,
}

#[derive(Deserialize)]
struct UnitJson {
    slug: String,
    name: String,
    building: Value,
    land: Value,
    bedrooms: Value,
    bathrooms: Value,
    carports: Value,
    floors: Value,
    image: String,
    floorplan: Option<String>,
    #[serde(default)]
    note: Option<String>,
    #[serde(rename = "priceLabel", default)]
    price_label: Option<String>,
}

fn parse_decimal_with_label(val: &Value, field: &str, slug: &str) -> (Decimal, Option<String>) {
    match val {
        Value::Number(n) => (
            Decimal::from_str(&n.to_string()).unwrap_or(Decimal::ZERO),
            None,
        ),
        Value::String(s) => {
            let trimmed = s.trim();
            let head = trimmed
                .split(['/', '+', '-', ' '])
                .next()
                .unwrap_or("")
                .trim();
            let label = if head != trimmed && !trimmed.is_empty() {
                tracing::warn!(
                    unit = slug,
                    field,
                    raw = trimmed,
                    parsed = head,
                    "nilai rentang/komposit disimpan di kolom label dan angka utama"
                );
                Some(trimmed.to_owned())
            } else {
                None
            };
            (Decimal::from_str(head).unwrap_or(Decimal::ZERO), label)
        }
        _ => (Decimal::ZERO, None),
    }
}

fn parse_i32_with_label(val: &Value, field: &str, slug: &str) -> (i32, Option<String>) {
    match val {
        Value::Number(n) => (
            n.as_i64().and_then(|v| i32::try_from(v).ok()).unwrap_or(0),
            None,
        ),
        Value::String(s) => {
            let trimmed = s.trim();
            let head = trimmed
                .split(['/', '+', '-', ' '])
                .next()
                .unwrap_or("")
                .trim();
            let label = if head != trimmed && !trimmed.is_empty() {
                tracing::warn!(
                    unit = slug,
                    field,
                    raw = trimmed,
                    parsed = head,
                    "nilai komposit disimpan di kolom label dan angka utama"
                );
                Some(trimmed.to_owned())
            } else {
                None
            };
            (head.parse::<i32>().unwrap_or(0), label)
        }
        _ => (0, None),
    }
}

#[derive(Deserialize)]
struct ArticleJson {
    slug: String,
    title: String,
    date: NaiveDate,
    category: String,
    image: String,
    excerpt: String,
    blocks: Vec<BlockJson>,
    source: Option<String>,
    #[serde(rename = "readingMinutes")]
    reading_minutes: i32,
    #[serde(rename = "externalSourceUrl", default)]
    external_source_url: Option<String>,
    #[serde(rename = "focalPosition", default)]
    focal_position: Option<String>,
    #[serde(rename = "editorialSlot", default)]
    editorial_slot: Option<String>,
}

#[derive(Deserialize)]
struct BlockJson {
    #[serde(rename = "type")]
    block_type: String,
    text: String,
}

#[derive(Deserialize)]
struct FacilityJson {
    slug: String,
    name: String,
    label: String,
    description: String,
    image: String,
    items: Vec<String>,
}

#[derive(Deserialize)]
struct WalkableFloorJson {
    width: i32,
    height: i32,
    depth: f64,
    rows: Value,
    walls: Value,
}

struct RoomPoseSpec {
    label: &'static str,
    x: f64,
    y: f64,
    u: f64,
    v: f64,
    pitch: f64,
}

struct FloorPlanSpec {
    key: &'static str,
    width: f64,
    depth: f64,
    rooms: &'static [RoomPoseSpec],
}

const INTERIOR_PLANS: &[FloorPlanSpec] = &[
    FloorPlanSpec {
        key: "floor1",
        width: 7.0,
        depth: 7.12,
        rooms: &[
            RoomPoseSpec {
                label: "Keluarga",
                x: 3.33,
                y: 1.89,
                u: 0.87,
                v: 2.07,
                pitch: 0.185,
            },
            RoomPoseSpec {
                label: "Makan",
                x: 3.62,
                y: 3.47,
                u: 1.37,
                v: 4.67,
                pitch: 0.2,
            },
            RoomPoseSpec {
                label: "Dapur",
                x: 2.31,
                y: 4.92,
                u: 0.82,
                v: 6.62,
                pitch: 0.18,
            },
            RoomPoseSpec {
                label: "Kamar",
                x: 4.39,
                y: 2.62,
                u: 6.1,
                v: 1.14,
                pitch: 0.29,
            },
        ],
    },
    FloorPlanSpec {
        key: "floor2",
        width: 7.0,
        depth: 8.0,
        rooms: &[
            RoomPoseSpec {
                label: "Utama",
                x: 3.39,
                y: 3.27,
                u: 1.13,
                v: 1.82,
                pitch: 0.27,
            },
            RoomPoseSpec {
                label: "Anak",
                x: 4.57,
                y: 3.24,
                u: 6.16,
                v: 1.68,
                pitch: 0.31,
            },
            RoomPoseSpec {
                label: "Meja belajar",
                x: 5.38,
                y: 2.94,
                u: 4.27,
                v: 1.33,
                pitch: 0.21,
            },
        ],
    },
    FloorPlanSpec {
        key: "elara-1",
        width: 6.0,
        depth: 9.0,
        rooms: &[
            RoomPoseSpec {
                label: "Keluarga",
                x: 0.88,
                y: 3.04,
                u: 2.57,
                v: 2.79,
                pitch: 0.26,
            },
            RoomPoseSpec {
                label: "Makan",
                x: 0.93,
                y: 3.38,
                u: 1.64,
                v: 5.17,
                pitch: 0.28,
            },
            RoomPoseSpec {
                label: "Dapur",
                x: 2.57,
                y: 5.68,
                u: 0.97,
                v: 7.07,
                pitch: 0.24,
            },
            RoomPoseSpec {
                label: "Kamar",
                x: 3.46,
                y: 3.34,
                u: 5.02,
                v: 1.43,
                pitch: 0.29,
            },
        ],
    },
    FloorPlanSpec {
        key: "calista-1",
        width: 6.0,
        depth: 6.0,
        rooms: &[
            RoomPoseSpec {
                label: "Keluarga",
                x: 0.92,
                y: 0.52,
                u: 2.41,
                v: 1.92,
                pitch: 0.29,
            },
            RoomPoseSpec {
                label: "Makan",
                x: 2.68,
                y: 2.62,
                u: 0.6,
                v: 3.68,
                pitch: 0.19,
            },
            RoomPoseSpec {
                label: "Dapur",
                x: 2.43,
                y: 3.57,
                u: 1.06,
                v: 5.73,
                pitch: 0.19,
            },
            RoomPoseSpec {
                label: "Kamar",
                x: 3.28,
                y: 3.92,
                u: 5.31,
                v: 4.89,
                pitch: 0.34,
            },
        ],
    },
    FloorPlanSpec {
        key: "calista-2",
        width: 6.0,
        depth: 7.0,
        rooms: &[
            RoomPoseSpec {
                label: "Utama",
                x: 2.65,
                y: 2.814,
                u: 1.11,
                v: 1.33,
                pitch: 0.27,
            },
            RoomPoseSpec {
                label: "Anak",
                x: 3.32,
                y: 4.97,
                u: 5.22,
                v: 5.97,
                pitch: 0.29,
            },
        ],
    },
    FloorPlanSpec {
        key: "peony-1",
        width: 7.0,
        depth: 7.0,
        rooms: &[
            RoomPoseSpec {
                label: "Keluarga",
                x: 3.18,
                y: 2.93,
                u: 0.62,
                v: 1.44,
                pitch: 0.27,
            },
            RoomPoseSpec {
                label: "Makan",
                x: 3.73,
                y: 2.99,
                u: 1.86,
                v: 4.04,
                pitch: 0.24,
            },
            RoomPoseSpec {
                label: "Dapur",
                x: 2.89,
                y: 4.29,
                u: 0.79,
                v: 5.02,
                pitch: 0.15,
            },
            RoomPoseSpec {
                label: "Kamar",
                x: 4.39,
                y: 2.54,
                u: 6.23,
                v: 1.27,
                pitch: 0.32,
            },
        ],
    },
    FloorPlanSpec {
        key: "peony-2",
        width: 7.0,
        depth: 7.5,
        rooms: &[
            RoomPoseSpec {
                label: "Utama",
                x: 3.34,
                y: 2.83,
                u: 1.2,
                v: 1.23,
                pitch: 0.3,
            },
            RoomPoseSpec {
                label: "Anak",
                x: 4.5,
                y: 2.94,
                u: 6.21,
                v: 1.37,
                pitch: 0.31,
            },
        ],
    },
    FloorPlanSpec {
        key: "edelweiss-1",
        width: 5.0,
        depth: 7.0,
        rooms: &[
            RoomPoseSpec {
                label: "Keluarga",
                x: 4.18,
                y: 1.43,
                u: 1.63,
                v: 2.05,
                pitch: 0.30,
            },
            RoomPoseSpec {
                label: "Makan",
                x: 2.12,
                y: 2.89,
                u: 4.11,
                v: 4.38,
                pitch: 0.19,
            },
            RoomPoseSpec {
                label: "Dapur",
                x: 2.66,
                y: 4.82,
                u: 1.1,
                v: 6.58,
                pitch: 0.19,
            },
        ],
    },
    FloorPlanSpec {
        key: "edelweiss-2",
        width: 5.0,
        depth: 8.0,
        rooms: &[
            RoomPoseSpec {
                label: "Utama",
                x: 2.4,
                y: 2.93,
                u: 4.1,
                v: 1.31,
                pitch: 0.29,
            },
            RoomPoseSpec {
                label: "Anak",
                x: 2.51,
                y: 4.34,
                u: 4.34,
                v: 5.28,
                pitch: 0.28,
            },
        ],
    },
];

fn parse_floor_level(key: &str) -> i16 {
    if key.ends_with("-open") {
        return 3;
    }
    if let Some(rest) = key.strip_prefix("floor") {
        if let Ok(level) = rest.parse::<i16>() {
            return level.clamp(0, 10);
        }
    }
    if let Some((_, tail)) = key.rsplit_once('-') {
        if let Ok(level) = tail.parse::<i16>() {
            return level.clamp(0, 10);
        }
    }
    1
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let force = std::env::args().any(|arg| arg == "--force");
    let config = AppConfig::from_env()?;
    tki_telemetry::init(false);

    let pool = init_pool(&config.database).await?;
    if config.database.run_migrations {
        run_migrations(&pool).await?;
    }

    let catalog_raw = fs::read_to_string(&config.seed.catalog_file)?;
    let catalog: Catalog = serde_json::from_str(&catalog_raw)?;

    let mut tx = pool.begin().await?;
    seed_site(&mut tx, &catalog.site, force).await?;
    seed_clusters(&mut tx, &catalog.clusters, force).await?;
    seed_facilities(&mut tx, &catalog.facilities, force).await?;
    seed_articles(&mut tx, &catalog.articles, force).await?;
    seed_brochures(&mut tx, force).await?;
    seed_videos(&mut tx, force).await?;
    seed_destinations(&mut tx, force).await?;
    seed_landmarks(&mut tx, force).await?;
    seed_handover_chapters(&mut tx, force).await?;
    seed_estate_gallery(&mut tx, force).await?;
    seed_page_heroes(&mut tx, force).await?;
    seed_map_pins(&mut tx, force).await?;
    seed_faqs(&mut tx, force).await?;
    seed_page_sections(&mut tx, force).await?;
    seed_redirects(&mut tx, force).await?;

    if config.seed.walkable_json_file.exists() {
        let raw = fs::read_to_string(&config.seed.walkable_json_file)?;
        let floors: HashMap<String, WalkableFloorJson> = serde_json::from_str(&raw)?;
        seed_models3d(&mut tx, &floors, force).await?;
    } else {
        tracing::warn!(
            path = %config.seed.walkable_json_file.display(),
            "walkable.json tidak ditemukan, melewati seed model 3D"
        );
    }
    tx.commit().await?;

    if let (Some(email), Some(password)) = (
        config.seed.bootstrap_admin_email.as_deref(),
        config.seed.bootstrap_admin_password.as_deref(),
    ) {
        seed_bootstrap_admin(&pool, email, &config.seed.bootstrap_admin_name, password).await?;
    } else {
        tracing::info!("BOOTSTRAP_ADMIN_PASSWORD kosong; bootstrap user admin dilewati");
    }

    tracing::info!(force, "seed database selesai dengan sukses");
    Ok(())
}

async fn seed_site(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    site: &SiteJson,
    force: bool,
) -> anyhow::Result<()> {
    let sql = if force {
        "INSERT INTO content.site_settings \
         (id, name, tagline, phone, phone_href, email, address, hours, instagram, maps, office_lat, office_lng, office_maps_url) \
         VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, -6.9696268, 107.5514779, 'https://goo.gl/maps/6FyqhgUseikHqHTV8') \
         ON CONFLICT (id) DO UPDATE SET \
             name=EXCLUDED.name, tagline=EXCLUDED.tagline, phone=EXCLUDED.phone, \
             phone_href=EXCLUDED.phone_href, email=EXCLUDED.email, address=EXCLUDED.address, \
             hours=EXCLUDED.hours, instagram=EXCLUDED.instagram, maps=EXCLUDED.maps, \
             office_lat=EXCLUDED.office_lat, office_lng=EXCLUDED.office_lng, office_maps_url=EXCLUDED.office_maps_url"
    } else {
        "INSERT INTO content.site_settings \
         (id, name, tagline, phone, phone_href, email, address, hours, instagram, maps, office_lat, office_lng, office_maps_url) \
         VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, -6.9696268, 107.5514779, 'https://goo.gl/maps/6FyqhgUseikHqHTV8') \
         ON CONFLICT (id) DO NOTHING"
    };
    sqlx::query(sql)
        .bind(&site.name)
        .bind(&site.tagline)
        .bind(&site.phone)
        .bind(&site.phone_href)
        .bind(&site.email)
        .bind(&site.address)
        .bind(&site.hours)
        .bind(&site.instagram)
        .bind(&site.maps)
        .execute(&mut **tx)
        .await?;

    if !force {
        sqlx::query(
            "UPDATE content.site_settings SET \
             office_lat = COALESCE(office_lat, -6.9696268), \
             office_lng = COALESCE(office_lng, 107.5514779), \
             office_maps_url = COALESCE(office_maps_url, 'https://goo.gl/maps/6FyqhgUseikHqHTV8') \
             WHERE id = 1",
        )
        .execute(&mut **tx)
        .await?;
    }

    let existing_marketing: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM content.marketing_contacts")
            .fetch_one(&mut **tx)
            .await?;
    if force || existing_marketing == 0 {
        if force {
            sqlx::query("DELETE FROM content.marketing_contacts")
                .execute(&mut **tx)
                .await?;
        }
        for (idx, person) in site.marketing.iter().enumerate() {
            sqlx::query(
                "INSERT INTO content.marketing_contacts (id, name, phone, sort_order, is_active) \
                 VALUES ($1, $2, $3, $4, TRUE)",
            )
            .bind(Uuid::new_v4())
            .bind(&person.name)
            .bind(&person.phone)
            .bind(i32::try_from(idx).unwrap_or(0))
            .execute(&mut **tx)
            .await?;
        }
    }
    tracing::info!(marketing = site.marketing.len(), "site settings di-seed");
    Ok(())
}

async fn seed_clusters(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    clusters: &[ClusterJson],
    force: bool,
) -> anyhow::Result<()> {
    for (c_idx, c) in clusters.iter().enumerate() {
        let cluster_id: Uuid = if force {
            sqlx::query_scalar(
                "INSERT INTO content.clusters \
                 (id, slug, name, category, tagline, description, hero, siteplan, features, \
                  source, label, availability, video, is_published, is_featured, sort_order) \
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,TRUE,TRUE,$14) \
                 ON CONFLICT (slug) DO UPDATE SET \
                     name=EXCLUDED.name, category=EXCLUDED.category, tagline=EXCLUDED.tagline, \
                     description=EXCLUDED.description, hero=EXCLUDED.hero, siteplan=EXCLUDED.siteplan, \
                     features=EXCLUDED.features, source=EXCLUDED.source, label=EXCLUDED.label, \
                     availability=EXCLUDED.availability, video=EXCLUDED.video, sort_order=EXCLUDED.sort_order \
                 RETURNING id",
            )
            .bind(Uuid::new_v4())
            .bind(&c.slug)
            .bind(&c.name)
            .bind(&c.category)
            .bind(&c.tagline)
            .bind(&c.description)
            .bind(&c.hero)
            .bind(&c.siteplan)
            .bind(&c.features)
            .bind(&c.source)
            .bind(&c.label)
            .bind(&c.availability)
            .bind(&c.video)
            .bind(i32::try_from(c_idx).unwrap_or(0))
            .fetch_one(&mut **tx)
            .await?
        } else {
            sqlx::query(
                "INSERT INTO content.clusters \
                 (id, slug, name, category, tagline, description, hero, siteplan, features, \
                  source, label, availability, video, is_published, is_featured, sort_order) \
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,TRUE,TRUE,$14) \
                 ON CONFLICT (slug) DO NOTHING",
            )
            .bind(Uuid::new_v4())
            .bind(&c.slug)
            .bind(&c.name)
            .bind(&c.category)
            .bind(&c.tagline)
            .bind(&c.description)
            .bind(&c.hero)
            .bind(&c.siteplan)
            .bind(&c.features)
            .bind(&c.source)
            .bind(&c.label)
            .bind(&c.availability)
            .bind(&c.video)
            .bind(i32::try_from(c_idx).unwrap_or(0))
            .execute(&mut **tx)
            .await?;

            sqlx::query_scalar("SELECT id FROM content.clusters WHERE slug = $1")
                .bind(&c.slug)
                .fetch_one(&mut **tx)
                .await?
        };

        let existing_gallery: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM content.cluster_gallery WHERE cluster_id = $1",
        )
        .bind(cluster_id)
        .fetch_one(&mut **tx)
        .await?;
        if force || existing_gallery == 0 {
            if force {
                sqlx::query("DELETE FROM content.cluster_gallery WHERE cluster_id = $1")
                    .bind(cluster_id)
                    .execute(&mut **tx)
                    .await?;
            }
            for (g_idx, key) in c.gallery.iter().enumerate() {
                let caption = c.captions.get(g_idx).map(String::as_str).unwrap_or("");
                sqlx::query(
                    "INSERT INTO content.cluster_gallery (id, cluster_id, image_key, caption, sort_order) \
                     VALUES ($1, $2, $3, $4, $5)",
                )
                .bind(Uuid::new_v4())
                .bind(cluster_id)
                .bind(key)
                .bind(caption)
                .bind(i32::try_from(g_idx).unwrap_or(0))
                .execute(&mut **tx)
                .await?;
            }
        }

        for (u_idx, u) in c.units.iter().enumerate() {
            let is_sold = c.sold_units.iter().any(|s| s == &u.slug);
            let (building, building_label) =
                parse_decimal_with_label(&u.building, "building", &u.slug);
            let (land, land_label) = parse_decimal_with_label(&u.land, "land", &u.slug);
            let (bedrooms, bedrooms_label) = parse_i32_with_label(&u.bedrooms, "bedrooms", &u.slug);
            let (bathrooms, bathrooms_label) =
                parse_i32_with_label(&u.bathrooms, "bathrooms", &u.slug);
            let (carports, _) = parse_i32_with_label(&u.carports, "carports", &u.slug);
            let (floors, _) = parse_i32_with_label(&u.floors, "floors", &u.slug);
            let floors = floors.max(1);

            let sql = if force {
                "INSERT INTO content.units \
                 (id, cluster_id, slug, name, building_sqm, land_sqm, building_label, land_label, \
                  bedrooms, bathrooms, bedrooms_label, bathrooms_label, carports, floors, \
                  note, price_label, image, floorplan, is_sold, sort_order) \
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) \
                 ON CONFLICT (cluster_id, slug) DO UPDATE SET \
                     name=EXCLUDED.name, building_sqm=EXCLUDED.building_sqm, land_sqm=EXCLUDED.land_sqm, \
                     building_label=EXCLUDED.building_label, land_label=EXCLUDED.land_label, \
                     bedrooms=EXCLUDED.bedrooms, bathrooms=EXCLUDED.bathrooms, \
                     bedrooms_label=EXCLUDED.bedrooms_label, bathrooms_label=EXCLUDED.bathrooms_label, \
                     carports=EXCLUDED.carports, floors=EXCLUDED.floors, \
                     note=EXCLUDED.note, price_label=EXCLUDED.price_label, \
                     image=EXCLUDED.image, floorplan=EXCLUDED.floorplan, \
                     is_sold=EXCLUDED.is_sold, sort_order=EXCLUDED.sort_order"
            } else {
                "INSERT INTO content.units \
                 (id, cluster_id, slug, name, building_sqm, land_sqm, building_label, land_label, \
                  bedrooms, bathrooms, bedrooms_label, bathrooms_label, carports, floors, \
                  note, price_label, image, floorplan, is_sold, sort_order) \
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) \
                 ON CONFLICT (cluster_id, slug) DO UPDATE SET \
                     building_label=COALESCE(content.units.building_label, EXCLUDED.building_label), \
                     land_label=COALESCE(content.units.land_label, EXCLUDED.land_label), \
                     bedrooms_label=COALESCE(content.units.bedrooms_label, EXCLUDED.bedrooms_label), \
                     bathrooms_label=COALESCE(content.units.bathrooms_label, EXCLUDED.bathrooms_label)"
            };
            sqlx::query(sql)
                .bind(Uuid::new_v4())
                .bind(cluster_id)
                .bind(&u.slug)
                .bind(&u.name)
                .bind(building)
                .bind(land)
                .bind(&building_label)
                .bind(&land_label)
                .bind(bedrooms)
                .bind(bathrooms)
                .bind(&bedrooms_label)
                .bind(&bathrooms_label)
                .bind(carports)
                .bind(floors)
                .bind(&u.note)
                .bind(&u.price_label)
                .bind(&u.image)
                .bind(&u.floorplan)
                .bind(is_sold)
                .bind(i32::try_from(u_idx).unwrap_or(0))
                .execute(&mut **tx)
                .await?;
        }
    }
    tracing::info!(count = clusters.len(), "clusters & units di-seed");
    Ok(())
}

async fn seed_facilities(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    facilities: &[FacilityJson],
    force: bool,
) -> anyhow::Result<()> {
    let sql = if force {
        "INSERT INTO content.facilities \
         (id, slug, name, label, description, image, items, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE) \
         ON CONFLICT (slug) DO UPDATE SET \
             name=EXCLUDED.name, label=EXCLUDED.label, description=EXCLUDED.description, \
             image=EXCLUDED.image, items=EXCLUDED.items, sort_order=EXCLUDED.sort_order"
    } else {
        "INSERT INTO content.facilities \
         (id, slug, name, label, description, image, items, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE) \
         ON CONFLICT (slug) DO NOTHING"
    };
    for (idx, f) in facilities.iter().enumerate() {
        sqlx::query(sql)
            .bind(Uuid::new_v4())
            .bind(&f.slug)
            .bind(&f.name)
            .bind(&f.label)
            .bind(&f.description)
            .bind(&f.image)
            .bind(&f.items)
            .bind(i32::try_from(idx).unwrap_or(0))
            .execute(&mut **tx)
            .await?;
    }
    tracing::info!(count = facilities.len(), "facilities di-seed");
    Ok(())
}

async fn seed_articles(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    articles: &[ArticleJson],
    force: bool,
) -> anyhow::Result<()> {
    for a in articles {
        let article_id: Uuid = if force {
            sqlx::query_scalar(
                "INSERT INTO content.articles \
                 (id, slug, title, published_date, category, image, excerpt, source, \
                  external_source_url, focal_position, editorial_slot, reading_minutes, is_published) \
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE) \
                 ON CONFLICT (slug) DO UPDATE SET \
                     title=EXCLUDED.title, published_date=EXCLUDED.published_date, category=EXCLUDED.category, \
                     image=EXCLUDED.image, excerpt=EXCLUDED.excerpt, source=EXCLUDED.source, \
                     external_source_url=EXCLUDED.external_source_url, focal_position=EXCLUDED.focal_position, \
                     editorial_slot=EXCLUDED.editorial_slot, reading_minutes=EXCLUDED.reading_minutes \
                 RETURNING id",
            )
            .bind(Uuid::new_v4())
            .bind(&a.slug)
            .bind(&a.title)
            .bind(a.date)
            .bind(&a.category)
            .bind(&a.image)
            .bind(&a.excerpt)
            .bind(&a.source)
            .bind(&a.external_source_url)
            .bind(&a.focal_position)
            .bind(&a.editorial_slot)
            .bind(a.reading_minutes)
            .fetch_one(&mut **tx)
            .await?
        } else {
            sqlx::query(
                "INSERT INTO content.articles \
                 (id, slug, title, published_date, category, image, excerpt, source, \
                  external_source_url, focal_position, editorial_slot, reading_minutes, is_published) \
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE) \
                 ON CONFLICT (slug) DO NOTHING",
            )
            .bind(Uuid::new_v4())
            .bind(&a.slug)
            .bind(&a.title)
            .bind(a.date)
            .bind(&a.category)
            .bind(&a.image)
            .bind(&a.excerpt)
            .bind(&a.source)
            .bind(&a.external_source_url)
            .bind(&a.focal_position)
            .bind(&a.editorial_slot)
            .bind(a.reading_minutes)
            .execute(&mut **tx)
            .await?;

            sqlx::query_scalar("SELECT id FROM content.articles WHERE slug = $1")
                .bind(&a.slug)
                .fetch_one(&mut **tx)
                .await?
        };

        let existing_blocks: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM content.article_blocks WHERE article_id = $1")
                .bind(article_id)
                .fetch_one(&mut **tx)
                .await?;
        if force || existing_blocks == 0 {
            if force {
                sqlx::query("DELETE FROM content.article_blocks WHERE article_id = $1")
                    .bind(article_id)
                    .execute(&mut **tx)
                    .await?;
            }
            for (idx, b) in a.blocks.iter().enumerate() {
                sqlx::query(
                    "INSERT INTO content.article_blocks (id, article_id, block_type, text, sort_order) \
                     VALUES ($1, $2, $3, $4, $5)",
                )
                .bind(Uuid::new_v4())
                .bind(article_id)
                .bind(&b.block_type)
                .bind(&b.text)
                .bind(i32::try_from(idx).unwrap_or(0))
                .execute(&mut **tx)
                .await?;
            }
        }
    }
    tracing::info!(count = articles.len(), "articles di-seed");
    Ok(())
}

async fn seed_brochures(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    force: bool,
) -> anyhow::Result<()> {
    type BrochureSeed<'a> = (
        &'a str,
        Option<&'a str>,
        &'a str,
        Option<&'a str>,
        &'a str,
        i32,
        &'a str,
        &'a str,
        Value,
    );
    let items: [BrochureSeed<'_>; 6] = [
        (
            "gardenville",
            Some("gardenville"),
            "Gardenville",
            Some("Elara, Edelweiss A dan B, Peony C, Calista, serta Flora."),
            "/media/brosur/gardenville.pdf",
            13,
            "6,8 MB",
            "main",
            json!({"elara": 9, "edelweiss": 4, "calista": 7, "flora": 8, "peony-c": 6}),
        ),
        (
            "verona",
            Some("grand-sommerville"),
            "Verona",
            Some("Denah dan spesifikasi Verona di Grand Sommerville."),
            "/media/brosur/verona.pdf",
            2,
            "11,3 MB",
            "main",
            json!({}),
        ),
        (
            "pinewood",
            Some("pinewood-soho"),
            "S.O.H.O. Pinewood",
            Some("Denah tipe Standard dan Hook serta peta kavling."),
            "/media/brosur/pinewood.pdf",
            9,
            "7,8 MB",
            "main",
            json!({"office-showroom-house": 4}),
        ),
        (
            "peta-kawasan",
            None,
            "Peta kawasan",
            None,
            "/media/brosur/peta-kawasan.pdf",
            1,
            "16,1 MB",
            "map",
            json!({}),
        ),
        (
            "gardenville-ringkas",
            Some("gardenville"),
            "Gardenville satu lembar",
            None,
            "/media/brosur/gardenville-ringkas.pdf",
            2,
            "1,3 MB",
            "print",
            json!({}),
        ),
        (
            "gardenville-lipat",
            Some("gardenville"),
            "Gardenville lipat",
            None,
            "/media/brosur/gardenville-lipat.pdf",
            2,
            "3,9 MB",
            "print",
            json!({}),
        ),
    ];

    let sql = if force {
        "INSERT INTO content.brochures \
         (id, slug, cluster_slug, title, subtitle, file_path, pages, size_label, edition, unit_page_map, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE) \
         ON CONFLICT (slug) DO UPDATE SET \
             cluster_slug=EXCLUDED.cluster_slug, title=EXCLUDED.title, subtitle=EXCLUDED.subtitle, \
             file_path=EXCLUDED.file_path, pages=EXCLUDED.pages, size_label=EXCLUDED.size_label, \
             edition=EXCLUDED.edition, unit_page_map=EXCLUDED.unit_page_map, sort_order=EXCLUDED.sort_order"
    } else {
        "INSERT INTO content.brochures \
         (id, slug, cluster_slug, title, subtitle, file_path, pages, size_label, edition, unit_page_map, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE) \
         ON CONFLICT (slug) DO NOTHING"
    };

    let brochure_count = items.len();
    for (
        idx,
        (slug, cluster_slug, title, subtitle, file_path, pages, size_label, edition, unit_map),
    ) in items.into_iter().enumerate()
    {
        sqlx::query(sql)
            .bind(Uuid::new_v4())
            .bind(slug)
            .bind(cluster_slug)
            .bind(title)
            .bind(subtitle)
            .bind(file_path)
            .bind(pages)
            .bind(size_label)
            .bind(edition)
            .bind(unit_map)
            .bind(i32::try_from(idx).unwrap_or(0))
            .execute(&mut **tx)
            .await?;
    }
    tracing::info!(count = brochure_count, "brochures di-seed");
    Ok(())
}

async fn seed_videos(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    force: bool,
) -> anyhow::Result<()> {
    let items: [(&str, &str, &str, &str, &str); 6] = [
        (
            "kawasan",
            "Tur kawasan",
            "02:21",
            "/media/kawasan.webp",
            "/media/kawasan.mp4",
        ),
        (
            "akses",
            "Akses jalan",
            "00:30",
            "/media/akses.webp",
            "/media/akses.mp4",
        ),
        (
            "hunian",
            "Hunian",
            "00:36",
            "/media/hunian.webp",
            "/media/hunian.mp4",
        ),
        (
            "taman",
            "Taman",
            "00:30",
            "/media/taman.webp",
            "/media/taman.mp4",
        ),
        (
            "lingkungan",
            "Lingkungan",
            "00:36",
            "/media/lingkungan.webp",
            "/media/lingkungan.mp4",
        ),
        (
            "tradepoint",
            "Serah terima Tradepoint",
            "00:20",
            "/media/tradepoint-unit.webp",
            "/media/tradepoint.mp4",
        ),
    ];
    let sql = if force {
        "INSERT INTO content.videos \
         (id, slug, title, duration, poster_path, video_path, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE) \
         ON CONFLICT (slug) DO UPDATE SET \
             title=EXCLUDED.title, duration=EXCLUDED.duration, poster_path=EXCLUDED.poster_path, \
             video_path=EXCLUDED.video_path, sort_order=EXCLUDED.sort_order"
    } else {
        "INSERT INTO content.videos \
         (id, slug, title, duration, poster_path, video_path, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE) \
         ON CONFLICT (slug) DO NOTHING"
    };
    for (idx, (slug, title, duration, poster, video)) in items.into_iter().enumerate() {
        sqlx::query(sql)
            .bind(Uuid::new_v4())
            .bind(slug)
            .bind(title)
            .bind(duration)
            .bind(poster)
            .bind(video)
            .bind(i32::try_from(idx).unwrap_or(0))
            .execute(&mut **tx)
            .await?;
    }
    tracing::info!(count = items.len(), "videos di-seed");
    Ok(())
}

async fn seed_destinations(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    force: bool,
) -> anyhow::Result<()> {
    let existing: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM content.destinations")
        .fetch_one(&mut **tx)
        .await?;
    if !force && existing > 0 {
        return Ok(());
    }
    if force {
        sqlx::query("DELETE FROM content.destinations")
            .execute(&mut **tx)
            .await?;
    }
    type DestSeed<'a> = (
        &'a str,
        &'a str,
        &'a str,
        &'a str,
        Option<&'a str>,
        &'a str,
        &'a str,
        Option<&'a str>,
        bool,
    );
    let items: [DestSeed<'_>; 7] = [
        (
            "akses-tol",
            "Gerbang Tol Margaasih Timur",
            "Jl. Akses Soroja, Margaasih",
            "Gerbang Tol Margaasih Timur",
            Some("ChIJa3WsClfvaC4RQUmgCT5CqsI"),
            "udara-127",
            "Gerbang Tol Margaasih Timur di samping kawasan Taman Kopo Indah",
            Some("20% 50%"),
            false,
        ),
        (
            "kesehatan-pendidikan",
            "RS Maranatha",
            "Dahulu RS Unggul Karsa Medika · Taman Kopo Indah III Blok H-1",
            "RS Maranatha Taman Kopo Indah III",
            Some("ChIJmWUO6R_vaC4REVS7Id74X5Y"),
            "/images/fasilitas/rs-maranatha.webp",
            "Gedung perawatan RS Maranatha",
            None,
            false,
        ),
        (
            "kesehatan-pendidikan",
            "Talenta School",
            "Taman Kopo Indah III Blok F-1",
            "Talenta School Taman Kopo Indah III",
            None,
            "/images/fasilitas/talenta-school.webp",
            "Gedung dan pintu masuk Talenta School",
            Some("0% 50%"),
            true,
        ),
        (
            "kebutuhan-harian",
            "Borma",
            "Jl. Taman Kopo Indah II, Rahayu, Margaasih",
            "Borma Toserba Taman Kopo Indah",
            Some("ChIJsacMS2PvaC4Rr5moi1y1l1A"),
            "/images/fasilitas/borma.webp",
            "Area belanja di Borma Toserba Taman Kopo Indah",
            None,
            false,
        ),
        (
            "kebutuhan-harian",
            "Griya",
            "Jl. Taman Kopo Indah II, Rahayu, Margaasih",
            "Toserba Griya Taman Kopo Indah",
            Some("ChIJWQRPajrvaC4Ri4LSM7JGDY8"),
            "/images/fasilitas/griya.webp",
            "Tampak depan Toserba Griya Taman Kopo Indah",
            Some("50% 17%"),
            false,
        ),
        (
            "kebutuhan-harian",
            "Samsat Outlet",
            "Bank BJB KCP Kopo, Taman Kopo Indah II Blok A1",
            "Samsat Outlet Margaasih Taman Kopo Indah",
            Some("ChIJtYK0YTrvaC4RLbo79pAdrMQ"),
            "/images/fasilitas/samsat-margaasih.webp",
            "Pintu masuk Samsat Outlet Margaasih",
            None,
            false,
        ),
        (
            "kebutuhan-harian",
            "Kantor Pos",
            "Ruko Taman Kopo Indah III Blok E No. 25",
            "Kantor Pos Taman Kopo Indah 3",
            Some("ChIJHx8FviPvaC4Rj2niAl0bix4"),
            "/images/fasilitas/kantor-pos.webp",
            "Papan nama Kantor Pos Taman Kopo Indah III",
            Some("50% 68%"),
            false,
        ),
    ];

    for (idx, (facility_slug, label, address, query, place_id, image, alt, position, is_wide)) in
        items.into_iter().enumerate()
    {
        sqlx::query(
            "INSERT INTO content.destinations \
             (id, facility_slug, label, address, query, place_id, image, alt, position, is_wide, sort_order) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        )
        .bind(Uuid::new_v4())
        .bind(facility_slug)
        .bind(label)
        .bind(address)
        .bind(query)
        .bind(place_id)
        .bind(image)
        .bind(alt)
        .bind(position)
        .bind(is_wide)
        .bind(i32::try_from(idx).unwrap_or(0))
        .execute(&mut **tx)
        .await?;
    }
    tracing::info!(count = items.len(), "destinations di-seed");
    Ok(())
}

async fn seed_landmarks(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    force: bool,
) -> anyhow::Result<()> {
    let items: [(&str, Value, &str, &str); 3] = [
        (
            "ruang-hijau",
            json!([["Gardenville", "Gardenville Taman Kopo Indah V"]]),
            "bermain",
            "Taman bermain anak",
        ),
        (
            "olahraga",
            json!([
                ["Kolam renang", "Kolam renang Taman Kopo Indah"],
                ["Gardenville", "Gardenville Taman Kopo Indah V"]
            ]),
            "jalur",
            "Jogging track di Gardenville",
        ),
        (
            "kuliner",
            json!([
                ["Cari kafe", "Kafe Taman Kopo Indah"],
                ["Cari restoran", "Restoran Taman Kopo Indah"]
            ]),
            "soho-makan",
            "Contoh ruang makan S.O.H.O. Pinewood",
        ),
    ];
    let sql = if force {
        "INSERT INTO content.landmarks (id, facility_slug, nearby, extra, caption) \
         VALUES ($1,$2,$3,$4,$5) \
         ON CONFLICT (facility_slug) DO UPDATE SET \
             nearby=EXCLUDED.nearby, extra=EXCLUDED.extra, caption=EXCLUDED.caption"
    } else {
        "INSERT INTO content.landmarks (id, facility_slug, nearby, extra, caption) \
         VALUES ($1,$2,$3,$4,$5) \
         ON CONFLICT (facility_slug) DO NOTHING"
    };
    let landmark_count = items.len();
    for (slug, nearby, extra, caption) in items {
        sqlx::query(sql)
            .bind(Uuid::new_v4())
            .bind(slug)
            .bind(nearby)
            .bind(extra)
            .bind(caption)
            .execute(&mut **tx)
            .await?;
    }
    tracing::info!(count = landmark_count, "landmarks di-seed");
    Ok(())
}

async fn seed_handover_chapters(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    force: bool,
) -> anyhow::Result<()> {
    let items: [(&str, &str, &str, Option<&str>, i32); 6] = [
        (
            "pemeriksaan-unit",
            "Pemeriksaan unit",
            "/media/tradepoint-unit.webp",
            Some("tradepoint"),
            0,
        ),
        (
            "penandatanganan-dokumen",
            "Penandatanganan dokumen",
            "beranda/galeri-kegiatan/pengunjung-mengisi-formulir",
            Some("tradepoint"),
            9,
        ),
        (
            "penyerahan-kunci",
            "Penyerahan kunci",
            "beranda/galeri-kegiatan/konsultasi-pengunjung",
            Some("tradepoint"),
            13,
        ),
        (
            "kunjungan-rumah-contoh",
            "Kunjungan rumah contoh",
            "beranda/galeri-kegiatan/acara-pengunjung-02",
            None,
            0,
        ),
        (
            "konsultasi-tim-pemasaran",
            "Konsultasi dengan tim pemasaran",
            "beranda/galeri-kegiatan/konsultasi-marketing",
            None,
            0,
        ),
        (
            "pertemuan-pengunjung",
            "Pertemuan dengan pengunjung",
            "beranda/galeri-kegiatan/acara-pengunjung-01",
            None,
            0,
        ),
    ];
    let sql = if force {
        "INSERT INTO content.handover_chapters \
         (id, slug, title, image_key, video_slug, start_seconds, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE) \
         ON CONFLICT (slug) DO UPDATE SET \
             title=EXCLUDED.title, image_key=EXCLUDED.image_key, video_slug=EXCLUDED.video_slug, \
             start_seconds=EXCLUDED.start_seconds, sort_order=EXCLUDED.sort_order"
    } else {
        "INSERT INTO content.handover_chapters \
         (id, slug, title, image_key, video_slug, start_seconds, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE) \
         ON CONFLICT (slug) DO NOTHING"
    };
    for (idx, (slug, title, image_key, video_slug, start_seconds)) in items.into_iter().enumerate()
    {
        sqlx::query(sql)
            .bind(Uuid::new_v4())
            .bind(slug)
            .bind(title)
            .bind(image_key)
            .bind(video_slug)
            .bind(start_seconds)
            .bind(i32::try_from(idx).unwrap_or(0))
            .execute(&mut **tx)
            .await?;
    }
    tracing::info!(count = items.len(), "handover chapters di-seed");
    Ok(())
}

async fn seed_estate_gallery(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    force: bool,
) -> anyhow::Result<()> {
    let groups: [(&str, &[i32]); 5] = [
        (
            "Lingkungan hunian",
            &[143, 144, 142, 145, 146, 147, 150, 149, 148],
        ),
        ("Jalan utama", &[186, 185, 187, 191]),
        ("Akses kawasan", &[125, 126, 127, 128, 129]),
        (
            "Panorama kawasan",
            &[120, 121, 122, 123, 124, 130, 131, 132, 133],
        ),
        ("Perkembangan kawasan", &[190, 188, 189, 139, 140, 141]),
    ];
    let mut rows: Vec<(String, String, i32)> = Vec::new();
    for (label, ids) in groups {
        for (i, id) in ids.iter().enumerate() {
            rows.push((
                label.to_owned(),
                format!("udara-{id}"),
                i32::try_from(i).unwrap_or(0),
            ));
        }
    }
    rows.sort_by_key(|(_, _, idx)| *idx);

    let sql = if force {
        "INSERT INTO content.estate_gallery \
         (id, group_label, image_key, caption, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,TRUE) \
         ON CONFLICT (image_key) DO UPDATE SET \
             group_label=EXCLUDED.group_label, caption=EXCLUDED.caption, sort_order=EXCLUDED.sort_order"
    } else {
        "INSERT INTO content.estate_gallery \
         (id, group_label, image_key, caption, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,TRUE) \
         ON CONFLICT (image_key) DO NOTHING"
    };
    for (order, (group_label, image_key, _)) in rows.iter().enumerate() {
        sqlx::query(sql)
            .bind(Uuid::new_v4())
            .bind(group_label)
            .bind(image_key)
            .bind(group_label)
            .bind(i32::try_from(order).unwrap_or(0))
            .execute(&mut **tx)
            .await?;
    }
    tracing::info!(count = rows.len(), "estate gallery di-seed");
    Ok(())
}

async fn seed_page_heroes(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    force: bool,
) -> anyhow::Result<()> {
    let items: [(&str, &str, &str); 6] = [
        (
            "beranda",
            "/heroes/beranda.1920.webp",
            "Panorama Taman Kopo Indah dengan pegunungan Bandung Selatan di kejauhan",
        ),
        (
            "hunian",
            "/heroes/hunian.1920.webp",
            "Deretan rumah Elara di Gardenville",
        ),
        (
            "komersial",
            "/heroes/komersial.1920.webp",
            "Tampak depan S.O.H.O. Pinewood",
        ),
        (
            "pengelolaan",
            "/heroes/pengelolaan.1920.webp",
            "Jalan lingkungan di antara deretan rumah",
        ),
        (
            "berita",
            "/heroes/berita.1920.webp",
            "Pemandangan udara Taman Kopo Indah",
        ),
        (
            "kontak",
            "/heroes/kontak.1920.webp",
            "Akses jalan menuju Taman Kopo Indah",
        ),
    ];
    let sql = if force {
        "INSERT INTO content.page_heroes (page_key, image_key, alt_text) \
         VALUES ($1,$2,$3) \
         ON CONFLICT (page_key) DO UPDATE SET image_key=EXCLUDED.image_key, alt_text=EXCLUDED.alt_text"
    } else {
        "INSERT INTO content.page_heroes (page_key, image_key, alt_text) \
         VALUES ($1,$2,$3) \
         ON CONFLICT (page_key) DO NOTHING"
    };
    for (page_key, image_key, alt_text) in items {
        sqlx::query(sql)
            .bind(page_key)
            .bind(image_key)
            .bind(alt_text)
            .execute(&mut **tx)
            .await?;
    }
    tracing::info!(count = items.len(), "page heroes di-seed");
    Ok(())
}

async fn seed_map_pins(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    force: bool,
) -> anyhow::Result<()> {
    type MapPinSeed<'a> = (
        &'a str,
        &'a str,
        f64,
        f64,
        &'a str,
        Option<&'a str>,
        Option<&'a str>,
        bool,
    );
    let items: [MapPinSeed<'_>; 10] = [
        (
            "gardenville",
            "Gardenville",
            415.0,
            101.0,
            "Elara, Edelweiss, Calista, Flora, dan Peony C.",
            Some("/cluster/gardenville/"),
            Some("Tipe rumah"),
            true,
        ),
        (
            "sherwood",
            "Sherwood",
            499.0,
            254.0,
            "Di antara Gardenville dan jalur hijau yang mengarah ke Walnut.",
            None,
            None,
            false,
        ),
        (
            "sommerville",
            "Sommerville",
            353.0,
            320.0,
            "Di sisi barat kawasan, di seberang jalur hijau dari Gardenville.",
            Some("/cluster/grand-sommerville/"),
            Some("Grand Sommerville"),
            false,
        ),
        (
            "walnut",
            "Walnut",
            664.0,
            373.0,
            "Di sisi timur kawasan, di sebelah utara Springville.",
            None,
            None,
            false,
        ),
        (
            "blossomville",
            "Blossomville",
            524.0,
            418.0,
            "Di tengah kawasan, di antara Sommerville dan Springville.",
            None,
            None,
            false,
        ),
        (
            "springville",
            "Springville",
            830.0,
            468.0,
            "Di sebelah timur Blossomville, dekat Springville Avenue.",
            None,
            None,
            false,
        ),
        (
            "redwood",
            "Redwood",
            517.0,
            525.0,
            "Di sisi selatan Blossomville, dekat Amanta.",
            None,
            None,
            false,
        ),
        (
            "amanta",
            "Amanta",
            385.0,
            475.0,
            "Di sisi barat daya kawasan, dekat akses Tol Soroja.",
            None,
            None,
            false,
        ),
        (
            "springville-avenue",
            "Springville Avenue",
            785.0,
            523.0,
            "Di sisi tenggara kawasan, di antara Springville dan Pinewood.",
            None,
            None,
            false,
        ),
        (
            "pinewood",
            "Pinewood",
            660.0,
            590.0,
            "Di sisi selatan kawasan, dekat kantor pemasaran Taman Kopo Indah V.",
            Some("/cluster/pinewood-soho/"),
            Some("S.O.H.O. Pinewood"),
            false,
        ),
    ];
    let sql = if force {
        "INSERT INTO content.map_pins \
         (id, slug, name, pos_x, pos_y, info, target_url, target_label, is_3d_entry, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE) \
         ON CONFLICT (slug) DO UPDATE SET \
             name=EXCLUDED.name, pos_x=EXCLUDED.pos_x, pos_y=EXCLUDED.pos_y, info=EXCLUDED.info, \
             target_url=EXCLUDED.target_url, target_label=EXCLUDED.target_label, \
             is_3d_entry=EXCLUDED.is_3d_entry, sort_order=EXCLUDED.sort_order"
    } else {
        "INSERT INTO content.map_pins \
         (id, slug, name, pos_x, pos_y, info, target_url, target_label, is_3d_entry, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE) \
         ON CONFLICT (slug) DO NOTHING"
    };
    for (idx, (slug, name, x, y, info, target_url, target_label, is_3d_entry)) in
        items.into_iter().enumerate()
    {
        sqlx::query(sql)
            .bind(Uuid::new_v4())
            .bind(slug)
            .bind(name)
            .bind(x)
            .bind(y)
            .bind(info)
            .bind(target_url)
            .bind(target_label)
            .bind(is_3d_entry)
            .bind(i32::try_from(idx).unwrap_or(0))
            .execute(&mut **tx)
            .await?;
    }
    tracing::info!(count = items.len(), "map pins di-seed");
    Ok(())
}

async fn seed_faqs(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    force: bool,
) -> anyhow::Result<()> {
    let items: [(&str, &str, Option<&str>, Option<&str>); 7] = [
        (
            "Bagaimana cara menjadwalkan kunjungan ke rumah contoh?",
            "Anda dapat menghubungi Novi, Ella, atau Neli melalui WhatsApp atau telepon kantor di 022 85449079 untuk menentukan jadwal yang sesuai. Kantor pemasaran berlokasi di Taman Kopo Indah III, Blok G1 No. 2A, dengan jam layanan Senin-Jumat pukul 08.30-16.00 dan Sabtu pukul 08.30-14.00.",
            Some("Lihat lokasi kantor"),
            Some("/kontak/#lokasi"),
        ),
        (
            "Apa saja tahapan dalam proses serah terima unit?",
            "Proses serah terima meliputi pemeriksaan kondisi unit bersama, penandatanganan dokumen, serta penyerahan kunci. Untuk kepastian jadwal dan kelengkapan dokumen sesuai tipe unit Anda, silakan mengonfirmasi langsung kepada tim pemasaran.",
            Some("Lihat dokumentasi di atas"),
            Some("#pertemuan"),
        ),
        (
            "Apakah brosur dan gambaran unit dapat dilihat sebelum berkunjung?",
            "Ya. Brosur setiap klaster dan peta kawasan tersedia di halaman brosur. Khusus tipe rumah di Gardenville, tersedia pula tampilan 3D yang dapat diakses melalui ponsel maupun komputer.",
            Some("Buka brosur dan peta"),
            Some("/brosur/"),
        ),
        (
            "Pilihan hunian dan ruang usaha apa saja yang tersedia?",
            "Untuk hunian, tersedia klaster Gardenville dengan lima tipe rumah satu dan dua lantai (Elara, Edelweiss, Calista, Flora, dan Peony C) serta Grand Sommerville tipe Alpine. Untuk kebutuhan usaha sekaligus tempat tinggal, tersedia S.O.H.O. Pinewood.",
            Some("Lihat pilihan hunian"),
            Some("/hunian/"),
        ),
        (
            "Bagaimana cara mengetahui ketersediaan unit dan informasi harga terbaru?",
            "Ketersediaan unit dan ketentuan penawaran dapat berubah sewaktu-waktu. Silakan menghubungi tim pemasaran melalui WhatsApp atau halaman kontak untuk memperoleh informasi terbaru sesuai tipe yang Anda minati.",
            Some("Hubungi tim pemasaran"),
            Some("#tim"),
        ),
        (
            "Fasilitas apa saja yang tersedia di dalam dan sekitar kawasan?",
            "Di dalam klaster tersedia taman bermain, lapangan basket, jogging track, sistem satu gerbang, serta keamanan 24 jam. Di sekitar kawasan terdapat akses tol, sekolah, fasilitas kesehatan, pusat kuliner, dan sarana kebutuhan harian.",
            Some("Jelajahi fasilitas sekitar"),
            Some("/pengelolaan/"),
        ),
        (
            "Sudah berapa lama kawasan Taman Kopo Indah dikembangkan?",
            "Taman Kopo Indah mulai dikembangkan sejak 1987 di lahan seluas 40 hektare di Bandung Selatan. Akses jalan utama, klaster hunian, dan area komersial telah saling terhubung serta aktif digunakan penghuni.",
            Some("Buka peta kawasan"),
            Some("/peta/"),
        ),
    ];
    let sql = if force {
        "INSERT INTO content.faqs (id, question, answer, link_label, link_href, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,TRUE) \
         ON CONFLICT (question) DO UPDATE SET \
             answer=EXCLUDED.answer, link_label=EXCLUDED.link_label, link_href=EXCLUDED.link_href, sort_order=EXCLUDED.sort_order"
    } else {
        "INSERT INTO content.faqs (id, question, answer, link_label, link_href, sort_order, is_published) \
         VALUES ($1,$2,$3,$4,$5,$6,TRUE) \
         ON CONFLICT (question) DO NOTHING"
    };
    for (idx, (question, answer, link_label, link_href)) in items.into_iter().enumerate() {
        sqlx::query(sql)
            .bind(Uuid::new_v4())
            .bind(question)
            .bind(answer)
            .bind(link_label)
            .bind(link_href)
            .bind(i32::try_from(idx).unwrap_or(0))
            .execute(&mut **tx)
            .await?;
    }
    tracing::info!(count = items.len(), "faqs di-seed");
    Ok(())
}

async fn seed_page_sections(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    force: bool,
) -> anyhow::Result<()> {
    let park_walk = json!([
        {
            "title": "Taman bermain anak",
            "file": "bermain",
            "label": "Taman bermain",
            "text": "Anak-anak bisa bermain bersama teman sebaya tanpa harus keluar dari Gardenville."
        },
        {
            "title": "Lapangan basket",
            "file": "lapangan",
            "label": "Lapangan dan taman",
            "text": "Ajak keluarga atau tetangga bermain basket di lapangan dekat taman."
        },
        {
            "title": "Jogging track",
            "file": "taman",
            "label": "Jalan di tepi taman",
            "text": "Nikmati udara pagi sambil berolahraga di sepanjang taman Gardenville."
        }
    ]);
    let sql = if force {
        "INSERT INTO content.page_sections (section_key, items) VALUES ($1,$2) \
         ON CONFLICT (section_key) DO UPDATE SET items=EXCLUDED.items"
    } else {
        "INSERT INTO content.page_sections (section_key, items) VALUES ($1,$2) \
         ON CONFLICT (section_key) DO NOTHING"
    };
    sqlx::query(sql)
        .bind("park_walk")
        .bind(park_walk)
        .execute(&mut **tx)
        .await?;
    tracing::info!("page sections di-seed");
    Ok(())
}

async fn seed_redirects(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    force: bool,
) -> anyhow::Result<()> {
    let items: [(&str, &str, bool); 6] = [
        ("/cluster/blossomville-townhouse/", "/hunian/", false),
        ("/cluster/sherwood/", "/hunian/", false),
        ("/cluster/pinewood-redwood/", "/hunian/", false),
        ("/cluster/sommerville/", "/hunian/", false),
        ("/cluster/springville/", "/hunian/", false),
        ("/cluster/tradepoint/", "/komersial/", false),
    ];
    let sql = if force {
        "INSERT INTO content.redirects (source_path, destination_path, permanent) \
         VALUES ($1,$2,$3) \
         ON CONFLICT (source_path) DO UPDATE SET destination_path=EXCLUDED.destination_path, permanent=EXCLUDED.permanent"
    } else {
        "INSERT INTO content.redirects (source_path, destination_path, permanent) \
         VALUES ($1,$2,$3) \
         ON CONFLICT (source_path) DO NOTHING"
    };
    for (src, dst, perm) in items {
        sqlx::query(sql)
            .bind(src)
            .bind(dst)
            .bind(perm)
            .execute(&mut **tx)
            .await?;
    }
    tracing::info!(count = items.len(), "redirects di-seed");
    Ok(())
}

async fn seed_models3d(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    floors: &HashMap<String, WalkableFloorJson>,
    force: bool,
) -> anyhow::Result<()> {
    for (key, floor) in floors {
        let plan = INTERIOR_PLANS.iter().find(|p| p.key == key.as_str());
        let width_m = plan.and_then(|p| Decimal::from_str(&format!("{:.2}", p.width)).ok());
        let depth_m = plan.and_then(|p| Decimal::from_str(&format!("{:.2}", p.depth)).ok());
        let unit_slug = if key.starts_with("floor") {
            "flora"
        } else {
            key.split('-').next().unwrap_or("flora")
        };
        let floor_level = parse_floor_level(key);

        let model_id: Uuid = if force {
            sqlx::query_scalar(
                "INSERT INTO models3d.models \
                 (id, slug, title, cluster_slug, unit_slug, kind, floor_level, format, version, width_m, depth_m, is_published) \
                 VALUES ($1,$2,$3,'gardenville',$4,'floor',$5,'tki_bin_v1',1,$6,$7,TRUE) \
                 ON CONFLICT (slug) DO UPDATE SET \
                     title=EXCLUDED.title, floor_level=EXCLUDED.floor_level, \
                     width_m=COALESCE(EXCLUDED.width_m, models3d.models.width_m), \
                     depth_m=COALESCE(EXCLUDED.depth_m, models3d.models.depth_m) \
                 RETURNING id",
            )
            .bind(Uuid::new_v4())
            .bind(key)
            .bind(format!("Denah 3D {key}"))
            .bind(unit_slug)
            .bind(floor_level)
            .bind(width_m)
            .bind(depth_m)
            .fetch_one(&mut **tx)
            .await?
        } else {
            sqlx::query(
                "INSERT INTO models3d.models \
                 (id, slug, title, cluster_slug, unit_slug, kind, floor_level, format, version, width_m, depth_m, is_published) \
                 VALUES ($1,$2,$3,'gardenville',$4,'floor',$5,'tki_bin_v1',1,$6,$7,TRUE) \
                 ON CONFLICT (slug) DO UPDATE SET \
                     width_m=COALESCE(models3d.models.width_m, EXCLUDED.width_m), \
                     depth_m=COALESCE(models3d.models.depth_m, EXCLUDED.depth_m)",
            )
            .bind(Uuid::new_v4())
            .bind(key)
            .bind(format!("Denah 3D {key}"))
            .bind(unit_slug)
            .bind(floor_level)
            .bind(width_m)
            .bind(depth_m)
            .execute(&mut **tx)
            .await?;

            sqlx::query_scalar("SELECT id FROM models3d.models WHERE slug = $1")
                .bind(key)
                .fetch_one(&mut **tx)
                .await?
        };

        let walkable_sql = if force {
            "INSERT INTO models3d.model_walkable_grids \
             (model_id, grid_width, grid_height, depth_m, cells_per_metre, rle_rows, walls) \
             VALUES ($1,$2,$3,$4,40.0,$5,$6) \
             ON CONFLICT (model_id) DO UPDATE SET \
                 grid_width=EXCLUDED.grid_width, grid_height=EXCLUDED.grid_height, \
                 depth_m=EXCLUDED.depth_m, rle_rows=EXCLUDED.rle_rows, walls=EXCLUDED.walls"
        } else {
            "INSERT INTO models3d.model_walkable_grids \
             (model_id, grid_width, grid_height, depth_m, cells_per_metre, rle_rows, walls) \
             VALUES ($1,$2,$3,$4,40.0,$5,$6) \
             ON CONFLICT (model_id) DO NOTHING"
        };
        sqlx::query(walkable_sql)
            .bind(model_id)
            .bind(floor.width)
            .bind(floor.height)
            .bind(floor.depth)
            .bind(&floor.rows)
            .bind(&floor.walls)
            .execute(&mut **tx)
            .await?;

        if let Some(spec) = plan {
            let existing_rooms: i64 =
                sqlx::query_scalar("SELECT COUNT(*) FROM models3d.model_rooms WHERE model_id = $1")
                    .bind(model_id)
                    .fetch_one(&mut **tx)
                    .await?;
            if force || existing_rooms == 0 {
                if force {
                    sqlx::query("DELETE FROM models3d.model_rooms WHERE model_id = $1")
                        .bind(model_id)
                        .execute(&mut **tx)
                        .await?;
                }
                for (r_idx, room) in spec.rooms.iter().enumerate() {
                    sqlx::query(
                        "INSERT INTO models3d.model_rooms \
                         (id, model_id, label, pose_x, pose_y, target_x, target_y, pitch, sort_order) \
                         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
                    )
                    .bind(Uuid::new_v4())
                    .bind(model_id)
                    .bind(room.label)
                    .bind(room.x - spec.width / 2.0)
                    .bind(room.y - spec.depth / 2.0)
                    .bind(room.u - spec.width / 2.0)
                    .bind(room.v - spec.depth / 2.0)
                    .bind(room.pitch)
                    .bind(i32::try_from(r_idx).unwrap_or(0))
                    .execute(&mut **tx)
                    .await?;
                }
            }
        }
    }
    tracing::info!(
        count = floors.len(),
        "models3d walkable grids & rooms di-seed"
    );
    Ok(())
}

async fn seed_bootstrap_admin(
    pool: &PgPool,
    email: &str,
    full_name: &str,
    password: &str,
) -> anyhow::Result<()> {
    if password.len() < 12 || password.len() > 256 {
        anyhow::bail!("BOOTSTRAP_ADMIN_PASSWORD wajib antara 12 dan 256 karakter.");
    }
    let normalized = email.trim().to_ascii_lowercase();
    let existing: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM iam.users WHERE LOWER(email) = $1")
            .bind(&normalized)
            .fetch_optional(pool)
            .await?;
    if existing.is_some() {
        tracing::info!("user bootstrap admin sudah ada; password live tidak ditimpa");
        return Ok(());
    }
    let pw_hash = hash_password(password).map_err(|e| anyhow::anyhow!(e))?;
    let inserted: Option<Uuid> = sqlx::query_scalar(
        "INSERT INTO iam.users (id, email, full_name, password_hash, is_active) \
         VALUES ($1, $2, $3, $4, TRUE) \
         ON CONFLICT (email) DO NOTHING \
         RETURNING id",
    )
    .bind(Uuid::new_v4())
    .bind(&normalized)
    .bind(full_name)
    .bind(&pw_hash)
    .fetch_optional(pool)
    .await?;

    let Some(user_id) = inserted else {
        tracing::info!("bootstrap user admin dibuat bersamaan oleh proses lain; dilewati");
        return Ok(());
    };

    sqlx::query(
        "INSERT INTO iam.user_roles (user_id, role_id) \
         SELECT $1, id FROM iam.roles WHERE slug = 'super_admin' \
         ON CONFLICT DO NOTHING",
    )
    .bind(user_id)
    .execute(pool)
    .await?;
    tracing::info!("bootstrap user super_admin siap");
    Ok(())
}
