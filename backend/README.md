<div align="center">

# `backend-tki`

Taman Kopo Indah V Unified API (`tki-api` & `tki-seed`)

<p>
  <img alt="Rust 1.89+" src="https://img.shields.io/badge/Rust-1.89%2B-8E5528?style=flat-square&amp;logo=rust&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="Axum 0.8" src="https://img.shields.io/badge/Axum-0.8-1F4A36?style=flat-square&amp;labelColor=0D1B16">
  <img alt="PostgreSQL 17" src="https://img.shields.io/badge/PostgreSQL-17-274E6E?style=flat-square&amp;logo=postgresql&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="SQLx 0.8.6" src="https://img.shields.io/badge/SQLx-0.8.6-274E6E?style=flat-square&amp;labelColor=0D1B16">
  <img alt="Tests 32/32" src="https://img.shields.io/badge/Tests-32%2F32%20Pass-2E7D4F?style=flat-square&amp;labelColor=0D1B16">
  <img alt="Clippy 0" src="https://img.shields.io/badge/Clippy-0%20Warnings-2E7D4F?style=flat-square&amp;labelColor=0D1B16">
  <img alt="unsafe_code forbid" src="https://img.shields.io/badge/unsafe__code-forbid-2E7D4F?style=flat-square&amp;labelColor=0D1B16">
  <img alt="UNLICENSED" src="https://img.shields.io/badge/License-UNLICENSED-5E2B2B?style=flat-square&amp;labelColor=0D1B16">
</p>

<p>
  <a href="#nyalakan-lokal">Lokal</a> &#183;
  <a href="#struktur-workspace">Workspace</a> &#183;
  <a href="#preview-skema-database-postgresql-17">Skema DB</a> &#183;
  <a href="#preview-skema--payload-api">Preview API</a> &#183;
  <a href="#rute-api--rate-limit">Rute &amp; Limit</a> &#183;
  <a href="#deployment-aktif-railway--catatan-on-prem">Railway &amp; Prod</a>
</p>

</div>

Satu binary Rust (`tki-api`) yang melayani katalog properti publik, login/RBAC admin, upload media (`local` disk bertanda tangan HMAC atau S3 MinIO/R2), metadata tur 3D, pesan calon pembeli, dan audit log. Plus satu CLI seeder (`tki-seed`).

Dibangun pakai Axum 0.8, Tokio, SQLx 0.8.6, dan PostgreSQL 17. Workspace [Cargo.toml](Cargo.toml) mewajibkan Rust `1.89+`, `unsafe_code = "forbid"`, dan Clippy menolak `unwrap_used`, `expect_used`, `panic`, `clone_on_ref_ptr`, `inefficient_to_string`, dan `let_underscore_must_use`.

## Nyalakan Lokal

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --wait postgres
```

Kalau sudah punya PostgreSQL sendiri, cukup sesuaikan `DATABASE_URL` di `.env` dan lewati Docker. Default `.env.example` memakai `STORAGE_BACKEND=local` (berkas masuk ke `./data/objects`). Kalau mau tes MinIO lokal, jalankan `docker compose up -d` (S3 `:9000`, console `:9001`) lalu ubah `STORAGE_BACKEND=s3`.

Sebelum menjalankan `tki-seed`, cek dua path relatif ini (relatif terhadap folder `backend/`):

| Variabel | Default | Kalau file tidak ketemu |
| :--- | :--- | :--- |
| `CATALOG_FILE` | `../shared/catalog.json` | Seeder berhenti sebelum membuat admin. |
| `WALKABLE_JSON_FILE` | `../frontend/src/data/walkable.json` | Data tur 3D dilewati, seeding katalog tetap jalan. |

Kalau repo situs ada di sebelah repo ini dengan nama `website-tki`, arahkan ke `../website-tki/shared/catalog.json` dan `../website-tki/frontend/src/data/walkable.json`. Isi `BOOTSTRAP_ADMIN_EMAIL` dan `BOOTSTRAP_ADMIN_PASSWORD` (12-256 byte) kalau ingin bikin akun `super_admin` pertama, lalu kosongkan lagi password-nya setelah selesai.

```powershell
cargo run --locked --bin tki-seed
cargo run --locked --bin tki-api
```

Di Windows tanpa MSVC Build Tools (`link.exe`), selipkan `+stable-x86_64-pc-windows-gnu` setelah `cargo`.

> Mode default `tki-seed` itu **non-destruktif** (`ON CONFLICT DO NOTHING`) supaya editan tim di dashboard tidak hilang. Flag `--force` memakai `ON CONFLICT DO UPDATE` dan bisa menimpa katalog; backup DB dulu sebelum pakai `--force`.

Cek kesiapan:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/ready
```

```json
{
  "status": "ready",
  "database": "ok",
  "storage": "ok",
  "cache": "ok",
  "storageBackend": "local"
}
```

`/api/health` cuma cek proses HTTP hidup. `/api/ready` baru membalas `200` kalau `database`, `storage`, dan `cache` sama-sama beres (selain itu `503` dengan `status: "degraded"`).

---

## Struktur Workspace

| Path | Peran |
| :--- | :--- |
| [bins/api/src/main.rs](bins/api/src/main.rs) | Bootstrap tracing, config, pool PG, auto-migrasi, storage, graceful shutdown |
| [bins/api/src/lib.rs](bins/api/src/lib.rs) | Perakitan router Axum, CORS, CSRF guard, limiter 64-shard, HSTS/CSP, sync publish |
| [bins/api/src/openapi.rs](bins/api/src/openapi.rs) | Definisi `utoipa` OpenAPI + Scalar UI (dev default) |
| [bins/api/tests/api_e2e.rs](bins/api/tests/api_e2e.rs) | 14 tes integrasi router dengan dependency in-memory (tanpa PG aktif) |
| [bins/seed/src/main.rs](bins/seed/src/main.rs) | CLI seeder idempoten (`--force` opt-in) |
| [crates/modules/content/](crates/modules/content/) | Katalog publik/admin, cache `ArcSwap` + generation stamp, export katalog, `sync_state` |
| [crates/modules/iam/](crates/modules/iam/) | Argon2id, JWT HS256 (`token_version`), rotasi refresh ber-`family_id` + grace 5 dtk, RBAC, API keys |
| [crates/modules/media/](crates/modules/media/) | Presign, anti-replay `PUT`, Range `206`, cek magic byte 64B & `tki_bin_v1`, local HMAC router |
| [crates/modules/models3d/](crates/modules/models3d/) | Metadata model 3D, room pose (`<= 64`), walkable RLE grid (`<= 512 KiB`), publish/unpublish |
| [crates/modules/inquiries/](crates/modules/inquiries/) | Form publik (`consent`, honeypot), PIC aktif, double-option unassign, analytics WIB |
| [crates/modules/audit/](crates/modules/audit/) | Audit log append-only (`trg_audit_logs_immutable`), cursor `(created_at, id)` |
| [crates/platform/](crates/platform/) | `config`, `database`, `storage`, `telemetry`, `http_common` |
| [migrations/](migrations/) | 9 migrasi SQL (`0001_init_schemas.sql` s.d. `0009_sync_and_hardening.sql`) |

Catatan arsitektur jangka panjang ada di [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (termasuk rencana pemisahan control plane vs MediaMTX untuk CCTV).

---

## Preview Skema Database PostgreSQL 17

Enam schema terisolasi (`iam`, `media`, `models3d`, `content`, `inquiries`, `audit`). Aturan keras: **zero cross-schema `JOIN`**; referensi antar modul cuma berupa `UUID` logis yang dicek di layer aplikasi.

```mermaid
erDiagram
    IAM_USERS {
        uuid id PK
        text email UK
        text full_name
        text password_hash
        boolean is_active
        int failed_login_count
        timestamptz locked_until
        int token_version
    }
    IAM_ROLES {
        uuid id PK
        text slug UK
        text name
        text_arr permissions
    }
    IAM_USER_ROLES {
        uuid user_id PK,FK
        uuid role_id PK,FK
    }
    IAM_REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        uuid family_id
        text token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
    }
    IAM_API_KEYS {
        uuid id PK
        text key_prefix
        text key_hash UK
        text_arr scopes
        boolean is_active
        timestamptz expires_at
    }

    MEDIA_ASSETS {
        uuid id PK
        text kind
        text object_key UK
        text mime_type
        bigint expected_size_bytes
        bigint actual_size_bytes
        text sha256
        text status
        jsonb variants
        timestamptz deleted_at
    }

    MODELS3D_MODELS {
        uuid id PK
        text slug UK
        text cluster_slug
        text unit_slug
        text kind
        smallint floor_level
        text format
        numeric width_m
        numeric depth_m
        uuid mesh_asset_id
        uuid packed_mesh_asset_id
        boolean is_published
    }
    MODELS3D_MODEL_ROOMS {
        uuid id PK
        uuid model_id FK
        text label
        float pose_x
        float pose_y
        float target_x
        float target_y
        float pitch
        int sort_order
    }
    MODELS3D_MODEL_WALKABLE_GRIDS {
        uuid model_id PK,FK
        int grid_width
        int grid_height
        float depth_m
        float cells_per_metre
        jsonb rle_rows
        jsonb walls
    }

    IAM_USERS ||--o{ IAM_USER_ROLES : "punya"
    IAM_ROLES ||--o{ IAM_USER_ROLES : "diberikan ke"
    IAM_USERS ||--o{ IAM_REFRESH_TOKENS : "rotasi sesi"
    MODELS3D_MODELS ||--o{ MODELS3D_MODEL_ROOMS : "pose kamera"
    MODELS3D_MODELS ||--|| MODELS3D_MODEL_WALKABLE_GRIDS : "grid 40 sel/m"
```

```mermaid
erDiagram
    CONTENT_SITE_SETTINGS {
        smallint id PK
        text name
        text phone_href
        text email
        text_arr hours
        float office_lat
        float office_lng
    }
    CONTENT_MARKETING_CONTACTS {
        uuid id PK
        text name
        text phone
        int sort_order
        boolean is_active
    }
    CONTENT_CLUSTERS {
        uuid id PK
        text slug UK
        text category
        text hero
        text siteplan
        boolean is_featured
        boolean is_published
    }
    CONTENT_CLUSTER_GALLERY {
        uuid id PK
        uuid cluster_id FK
        text image_key
        uuid asset_id
        int sort_order
    }
    CONTENT_UNITS {
        uuid id PK
        uuid cluster_id FK
        text slug
        numeric building_sqm
        numeric land_sqm
        text building_label
        text land_label
        int bedrooms
        int bathrooms
        boolean is_sold
    }
    CONTENT_ARTICLES {
        uuid id PK
        text slug UK
        date published_date
        text category
        text editorial_slot
        int reading_minutes
        boolean is_published
    }
    CONTENT_ARTICLE_BLOCKS {
        uuid id PK
        uuid article_id FK
        text block_type
        text text
        int sort_order
    }
    CONTENT_SYNC_STATE {
        smallint id PK
        boolean dirty
        int pending_changes
        text last_publish_status
        text last_publish_error
    }
    INQUIRIES_INQUIRIES {
        uuid id PK
        text name
        text phone
        text request
        timestamptz consent_at
        text status
        uuid assigned_to
    }
    AUDIT_LOGS {
        uuid id PK
        uuid actor_id
        text actor_type
        text action
        text resource_type
        jsonb summary
        text request_id
        timestamptz created_at
    }

    CONTENT_CLUSTERS ||--o{ CONTENT_CLUSTER_GALLERY : "galeri"
    CONTENT_CLUSTERS ||--o{ CONTENT_UNITS : "unit"
    CONTENT_ARTICLES ||--o{ CONTENT_ARTICLE_BLOCKS : "blok konten"
```

Tabel tambahan `content.*` dari `0005` & `0009`: `facilities`, `destinations`, `landmarks`, `brochures` (`unit_page_map JSONB`), `videos`, `handover_chapters`, `estate_gallery`, `page_heroes`, `map_pins`, `faqs`, `page_sections`, dan `redirects`.

Trigger & constraint penting di DB:
- `idx_iam_users_email_lower` (unique `LOWER(email)`), `chk_iam_users_failed_login_nonneg`, `chk_iam_users_token_version_pos`.
- `chk_media_active_has_size` (`status <> 'active' OR actual_size_bytes IS NOT NULL`).
- `chk_models3d_width_pos`, `chk_models3d_depth_pos`, `floor_level BETWEEN 0 AND 10`.
- `idx_content_articles_published_date` (`is_published, published_date DESC, id DESC`) & `idx_inquiries_created_desc` (`created_at DESC, id DESC`).
- `trg_audit_logs_immutable`: menolak `UPDATE`/`DELETE` pada `audit.logs` (tetap gunakan role DB non-superuser di produksi agar trigger tidak bisa dimatikan).

---

## Preview Skema & Payload API

Saat `ENABLE_API_DOCS=true` (default di dev, mati di prod), Scalar UI aktif di `http://127.0.0.1:3000/api/docs` dan JSON mentahnya di `/api-docs/openapi.json`.

> Catatan jujur soal [bins/api/src/openapi.rs](bins/api/src/openapi.rs): 8 rute tabel baru dari migrasi `0009` (`faqs`, `landmarks`, `handover-chapters`, `estate-gallery`, `page-heroes`, `map-pins`, `page-sections`, `redirects`), serta `sync/state`, `sync/publish`, `cache/refresh`, dan `admin/users` sudah aktif di router Axum tetapi belum seluruhnya didaftarkan ke `ApiDoc`. Gunakan tabel endpoint di bawah sebagai acuan rute aktual.

### Format Error Standar (`ErrorBody`)

Semua error aplikasi maupun penolakan Axum (`400/408/413/415/422`) dinormalisasi ke bentuk ini (`application/json; charset=utf-8`):

```json
{
  "statusCode": 422,
  "error": "Unprocessable Entity",
  "message": "Data permintaan tidak sesuai format yang diharapkan."
}
```

### `POST /api/inquiries` (Publik, limit `5/menit/IP`)

Request (`#[serde(deny_unknown_fields)]`):

```json
{
  "name": "Budi Santoso",
  "phone": "081234567890",
  "email": "budi@example.com",
  "interest": "gardenville",
  "request": "visit",
  "message": "Ingin jadwal lihat unit Elara akhir pekan.",
  "consent": true,
  "website": ""
}
```

Respons `201 Created`:

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "message": "..."
}
```

### `POST /api/v1/auth/login` (limit `10/menit/IP`)

Mengatur cookie HttpOnly (`tki_access`, `tki_refresh`, `Secure` di produksi) sekaligus mengembalikan struktur:

```json
{
  "access_token": "<jwt-hs256>",
  "refresh_token": "<opaque-token>",
  "token_type": "Bearer",
  "expires_in_secs": 900,
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "email": "admin@tamankopoindah.local",
    "full_name": "Admin Taman Kopo Indah",
    "roles": ["super_admin"],
    "permissions": ["*"]
  }
}
```

### `POST /api/v1/admin/media/presign-upload` (izin `media:write`)

Request:

```json
{
  "kind": "model3d_mesh",
  "filename": "flora-demo.bin",
  "mime_type": "application/octet-stream",
  "size_bytes": 247246
}
```

Respons `200`/`201` berisi `asset` (status `pending`), `upload_url` (ber-HMAC + `sz=` jika `local`, atau presigned S3), `method` (`"PUT"`), dan `expires_at` (default +900 detik). Setelah `PUT` selesai, panggil `POST /api/v1/admin/media/{id}/complete` dengan body `{}`.

### `POST /api/v1/admin/sync/publish` (izin `content:write`)

Respons memuat `SyncStateRecord`:

```json
{
  "dirty": false,
  "pending_changes": 0,
  "last_change_at": "2026-12-29T06:00:00Z",
  "last_publish_at": "2026-12-29T06:00:04Z",
  "last_publish_status": "ok",
  "last_publish_error": null
}
```

Urutan pemicu setelah `refresh_cache()`:
1. `DEPLOY_WEBHOOK_URL`: `POST` `{"source":"tki-dashboard"}` (timeout 10 dtk).
2. `RAILWAY_DEPLOY_TOKEN` + `RAILWAY_WEBSITE_SERVICE_ID` + `RAILWAY_WEBSITE_ENV_ID`: GraphQL `serviceInstanceRedeploy` (timeout 15 dtk).
3. `LOCAL_BUILD_COMMAND`: `powershell -NoProfile -Command` (Windows) atau `sh -c` (Linux/macOS).

Watcher otomatis (`AUTO_PUBLISH_DEBOUNCE_SECS > 0`, maks `3600`) **hanya aktif** untuk webhook atau Railway, tidak untuk `LOCAL_BUILD_COMMAND`. Kalau pemicu eksternal gagal, HTTP tetap bisa `200` dengan `last_publish_status: "error"` dan detail di `last_publish_error`.

### Numeric Float di `UnitRecord` & `Model3dRecord`

Field `building`, `land` (di `content`) serta `width_m`, `depth_m` (di `models3d`) diserialisasi sebagai **angka JSON** lewat `rust_decimal::serde::float` / `float_option` (bukan string `"46.00"`). Field seperti `phoneHref`, `soldUnits`, dan `readingMinutes` memakai `camelCase` untuk kompatibilitas langsung dengan frontend Astro.

---

## Rute API & Rate Limit

| Kelompok | Endpoint Utama | Limit / Izin |
| :--- | :--- | :--- |
| Sistem | `GET /api/`, `/api/health`, `/api/ready` | `120/mnt/IP` global |
| Katalog publik | `GET /api/site`, `/clusters`, `/clusters/{slug}`, `/clusters/{slug}/units/{unit}`, `/facilities`, `/articles`, `/articles/{slug}`, `/brochures`, `/videos`, `/destinations`, `/landmarks`, `/faqs`, `/redirects`, `/handover-chapters`, `/estate-gallery`, `/page-heroes`, `/map-pins`, `/page-sections`, `/v1/export/catalog` | Cache `ArcSwap`, `120/mnt/IP` |
| Tur 3D publik | `GET /api/v1/models3d`, `/api/v1/models3d/{slug}` | Published only, `120/mnt/IP` |
| Pesan publik | `POST /api/inquiries` | `5/mnt/IP` |
| Auth | `POST /api/v1/auth/login`, `/refresh`, `/logout`, `GET /me` | `10/mnt` login, `30/mnt` refresh/logout |
| Admin konten | `PUT /api/v1/admin/site`, `POST .../cache/refresh`, `GET .../sync/state`, `POST .../sync/publish`, CRUD klaster/galeri/unit/artikel/fasilitas/faq/brosur/video/destinasi/landmark/handover/estate-gallery/page-heroes/map-pins/page-sections/redirects | `content:read` / `write`, `no-store` |
| Admin media | `GET /media`, `POST /media/presign-upload`, `GET/DELETE /media/{id}`, `POST /media/{id}/complete`, `GET /media/{id}/download-url` | `media:read` / `write` |
| Admin 3D | `GET/POST /models3d`, `GET/PATCH/DELETE /models3d/{id}`, `POST .../publish`, `.../unpublish`, `PUT .../rooms`, `PUT .../walkable` | `models3d:read` / `write` |
| Admin pesan & audit | `GET /inquiries`, `PATCH /inquiries/{id}`, `GET /users`, `GET /dashboard/stats`, `GET /audit-logs` | `inquiries:*` / `audit:read` |
| Storage lokal | `PUT/GET /api/v1/storage/local/object/{*key}`, `GET /public/{*key}` | `600/mnt/IP`, timeout `600s`, CSP `sandbox`, Range `206` |

Kontrol HTTP default di [bins/api/src/lib.rs](bins/api/src/lib.rs):
- Timeout API JSON: `30s`; storage lokal: `600s`.
- Body limit: `MAX_JSON_BODY_BYTES=2097152` (2 MiB); upload media: `MAX_UPLOAD_BYTES=262144000` (250 MiB).
- Header keamanan: `nosniff`, `X-Frame-Options: DENY`, `X-XSS-Protection: 0`, `Permissions-Policy`, `Referrer-Policy`, `CSP`, dan `HSTS: max-age=31536000` (saat `APP_ENV=production`, sengaja tanpa `includeSubDomains; preload`).
- Kompresi respons gzip/brotli, `TraceLayer` tanpa query string (tidak membocorkan `?sig=`), sanitasi `X-Request-ID`, dan guard CSRF `Origin`.

---

## Deployment Aktif (Railway) & Catatan On-Prem

Di produksi saat ini, proyek berjalan **dinamis di Railway** (`https://backend-tki-production.up.railway.app`) bersama layanan `website-tki` (SSR `ASTRO_OUTPUT=server`, TTL `middleware.ts` 3 detik) dan `dashboard-tki` (Caddy `:8080`, proxy `/api/*`). `POST /api/v1/admin/sync/publish` menyegarkan cache `ArcSwap` secara instan untuk SSR, lalu opsional memicu redeploy Railway saat data tur 3D build-time berubah.

Checklist wajib sebelum deploy via [Dockerfile](Dockerfile) (Railway / cloud) maupun [compose.prod.yaml](compose.prod.yaml) (on-premise):
- `APP_ENV=production`, `FRONTEND_ORIGIN` tanpa path, `PUBLIC_BASE_URL` bisa diakses browser (mode `local`).
- `JWT_SECRET` dan `LOCAL_STORAGE_SIGNING_SECRET` acak terpisah minimal 32 byte (placeholder seperti `change-this` ditolak saat startup prod).
- Aktifkan `TRUST_PROXY=true` hanya di balik reverse proxy tepercaya; `TRUST_PROXY_HEADER` hanya menerima `x-forwarded-for`, `x-real-ip`, atau `cf-connecting-ip`.
- Bind mount Linux untuk container UID `10001` (`cap_drop: ALL`):
  ```bash
  sudo mkdir -p /mnt/data/tki/objects && sudo chown -R 10001:10001 /mnt/data/tki/objects
  ```
- Supavisor transaction pooler (port `6543`): set `DB_STATEMENT_CACHE_CAPACITY=0` (`DB_STATEMENT_TIMEOUT_MS` sesi dilewati). Untuk migrasi berat > 15 detik, set sementara `DB_STATEMENT_TIMEOUT_MS=0`.
- Image runtime sudah memuat `tki-api` dan `tki-seed`, tapi tidak membundel `catalog.json` / `walkable.json` (mount manual kalau mau jalankan seeder di dalam container).
- Panduan bare-metal dan backup on-premise ada di [docs/LOCAL_AND_ONPREM.md](docs/LOCAL_AND_ONPREM.md). Skenario demo PoC ada di [docs/DEMO.md](docs/DEMO.md).

Verifikasi kode:

```powershell
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

---

<div align="center">
  <sub>TAMAN KOPO INDAH V &#183; <code>backend-tki</code></sub><br>
  <a href="https://github.com/greenlifehouse325-ai/tamankopoindah5">Monorepo</a> &#183;
  <a href="https://github.com/arieffajar2552-code/website-tki">website-tki</a> &#183;
  <a href="https://github.com/arieffajar2552-code/dashboard-tki">dashboard-tki</a> &#183;
  <strong>backend-tki</strong>
</div>
