# Backend API Taman Kopo Indah V (`backend`)

Modular monolith Rust (`tki-api` dan `tki-seed`) berbasis Axum 0.8, Tokio, SQLx 0.8, dan PostgreSQL 17. Menangani katalog publik, autentikasi admin berbasis cookie HttpOnly, RBAC, unggahan media dual-backend (`local` atau `s3`), data tur 3D, pesan calon pembeli, dan audit log.

Workspace menetapkan `rust-version = "1.89"`, `unsafe_code = "forbid"`, serta Clippy lint ketat yang menolak `unwrap_used`, `expect_used`, `panic`, `clone_on_ref_ptr`, `inefficient_to_string`, dan `let_underscore_must_use` ([Cargo.toml](Cargo.toml)).

## Struktur Workspace

| Path | Peran |
| --- | --- |
| [bins/api/](bins/api/) | Server HTTP Axum, router, middleware keamanan, rate limit, OpenAPI/Scalar, dan pemicu publikasi |
| [bins/seed/](bins/seed/) | CLI seeder idempotent untuk katalog, walkable tur 3D, dan bootstrap admin pertama |
| [crates/modules/content/](crates/modules/content/) | Katalog properti, artikel, fasilitas, materi penjualan, cache in-memory (`arc-swap`), status sync |
| [crates/modules/iam/](crates/modules/iam/) | Identitas, sesi JWT + refresh token cookie HttpOnly, peran, dan pemeriksaan izin |
| [crates/modules/media/](crates/modules/media/) | Presign upload, validasi objek, metadata berkas, dan router penyimpanan lokal HMAC |
| [crates/modules/models3d/](crates/modules/models3d/) | Data model 3D publik/admin, room pose, dan grid area jelajah |
| [crates/modules/inquiries/](crates/modules/inquiries/) | Penerimaan pesan publik serta tindak lanjut status, penanggung jawab, dan catatan |
| [crates/modules/audit/](crates/modules/audit/) | Pencatatan dan pembacaan log aktivitas admin |
| [crates/platform/](crates/platform/) | Crate bersama: `config`, `database`, `storage`, `telemetry`, `http_common` |
| [migrations/](migrations/) | Migrasi SQL (`0001_init_schemas.sql` sampai `0009_sync_and_hardening.sql`), otomatis dijalankan saat startup bila `DB_RUN_MIGRATIONS=true` |

Rincian desain ada di [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Menjalankan Lokal

### 1. Konfigurasi dan PostgreSQL

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --wait postgres
```

Jika memakai PostgreSQL yang sudah ada, sesuaikan `DATABASE_URL` di `.env` dan lewati Docker Compose. Secara bawaan `.env.example` memakai `STORAGE_BACKEND=local` (berkas disimpan di `./data/objects`). Untuk menguji MinIO (S3-compatible), jalankan `docker compose up -d` agar `minio` dan `minio-init` ikut berjalan (`127.0.0.1:9000` dan console `127.0.0.1:9001`), lalu ubah `STORAGE_BACKEND=s3`.

### 2. Jalankan seeder dan API

[bins/seed/src/main.rs](bins/seed/src/main.rs) membaca path relatif terhadap direktori kerja (`backend/`):

| Variabel | Default | Perilaku jika berkas hilang |
| --- | --- | --- |
| `CATALOG_FILE` | `../shared/catalog.json` | Seeder berhenti sebelum membuat akun admin. |
| `WALKABLE_JSON_FILE` | `../frontend/src/data/walkable.json` | Data tur 3D dilewati, seeding katalog tetap berlanjut. |

Jika dijalankan di luar monorepo (misalnya repo situs bernama `website-tki` bersebelahan dengan `backend-tki`), arahkan kedua variabel di `.env` ke `../website-tki/shared/catalog.json` dan `../website-tki/frontend/src/data/walkable.json`.

Untuk membuat akun `super_admin` pertama, isi `BOOTSTRAP_ADMIN_EMAIL` dan `BOOTSTRAP_ADMIN_PASSWORD` (unik, 12-256 byte). Jika salah satu kosong, pembuatan admin dilewati; akun yang sudah ada tidak ditimpa password-nya.

```powershell
cargo run --locked --bin tki-seed
cargo run --locked --bin tki-api
```

Di Windows tanpa MSVC Build Tools (`link.exe`), tambahkan `+stable-x86_64-pc-windows-gnu` setelah `cargo`.

> Setelah admin dibuat, kosongkan `BOOTSTRAP_ADMIN_PASSWORD`. Mode default `tki-seed` bersifat non-destruktif (`ON CONFLICT DO NOTHING`); flag `--force` menimpa data katalog dengan `ON CONFLICT DO UPDATE` dan bisa menghapus suntingan dari dashboard. Cadangkan database sebelum memakai `--force`.

### 3. Cek kesiapan

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/ready
```

Respons siap (`200`):

```json
{
  "status": "ready",
  "database": "ok",
  "storage": "ok",
  "cache": "ok",
  "storageBackend": "local"
}
```

- `/api/health` hanya mengecek proses HTTP aktif.
- `/api/ready` mengembalikan `503` bila `database` gagal, `storage` gagal, atau `cache` masih `warming`.

## Permukaan API dan Rate Limit

Saat `ENABLE_API_DOCS=true` (default di `development`, nonaktif di `production`), dokumentasi interaktif tersedia di `GET /api/docs` dan skema mentah di `GET /api-docs/openapi.json`. Skenario uji ada di [docs/DEMO.md](docs/DEMO.md).

| Kelompok | Endpoint utama | Catatan / izin |
| --- | --- | --- |
| Status | `GET /api/`, `GET /api/health`, `GET /api/ready` | Liveness dan readiness check |
| Katalog publik | `GET /api/site`, `/clusters`, `/clusters/{slug}`, `/clusters/{slug}/units/{unit}`, `/facilities`, `/articles`, `/articles/{slug}`, `/brochures`, `/videos`, `/destinations`, `/landmarks`, `/faqs`, `/redirects`, `/handover-chapters`, `/estate-gallery`, `/page-heroes`, `/map-pins`, `/page-sections`, `/v1/export/catalog` | Cache in-memory; dibaca Astro dan klien web |
| Tur 3D publik | `GET /api/v1/models3d`, `GET /api/v1/models3d/{slug}` | Hanya model berstatus published |
| Pesan publik | `POST /api/inquiries` | Mengembalikan `201`; limit `5/menit` per IP |
| Auth | `POST /api/v1/auth/login`, `/refresh`, `/logout`, `GET /api/v1/auth/me` | Cookie HttpOnly; limit `10/menit` login, `30/menit` refresh/logout |
| Admin konten & sync | `PUT /api/v1/admin/site`, CRUD klaster/unit/artikel/fasilitas/resource, `POST /api/v1/admin/cache/refresh`, `GET /api/v1/admin/sync/state`, `POST /api/v1/admin/sync/publish` | `content:read` / `content:write`, `Cache-Control: no-store` |
| Admin media | `GET /api/v1/admin/media`, `POST /api/v1/admin/media/presign-upload`, `GET/DELETE /api/v1/admin/media/{id}`, `POST /api/v1/admin/media/{id}/complete`, `GET /api/v1/admin/media/{id}/download-url` | `media:read` / `media:write` |
| Admin tur 3D | `GET/POST /api/v1/admin/models3d`, `POST .../publish`, `.../unpublish`, `PUT .../rooms`, `.../walkable` | `models3d:read` / `models3d:write` |
| Admin pesan | `GET /api/v1/admin/inquiries`, `PATCH /api/v1/admin/inquiries/{id}`, `GET /api/v1/admin/users` | `inquiries:read` / `inquiries:write` |
| Dashboard & audit | `GET /api/v1/admin/dashboard/stats`, `GET /api/v1/admin/audit-logs` | Sesuai izin masing-masing modul |
| Storage lokal | `PUT/GET /api/v1/storage/local/object/{*key}`, `GET /api/v1/storage/local/public/{*key}` | Aktif saat `STORAGE_BACKEND=local`; URL bertanda tangan HMAC-SHA256 |

Kontrol trafik dan HTTP default di [bins/api/src/lib.rs](bins/api/src/lib.rs):

- Rate limit global API JSON: `120/menit` per IP; router storage lokal: `600/menit` per IP.
- Timeout: `30 detik` untuk API JSON, `600 detik` untuk storage lokal.
- Batas body JSON default: `MAX_JSON_BODY_BYTES=2097152` (2 MiB); batas upload media default: `MAX_UPLOAD_BYTES=262144000` (250 MiB).
- Kompresi respons gzip/brotli, header `X-Request-Id` tersanitasi, `Strict-Transport-Security: max-age=31536000`, `Content-Security-Policy` ketat (`sandbox` pada storage lokal), dan validasi `Origin` untuk mutasi berbasis cookie (CSRF guard).

## Perilaku Publish (`POST /api/v1/admin/sync/publish`)

Handler me-refresh cache katalog lalu mengeksekusi pemicu pertama yang terkonfigurasi:

1. `DEPLOY_WEBHOOK_URL`: kirim `POST` JSON `{"source":"tki-dashboard"}` (timeout 10 detik).
2. `RAILWAY_DEPLOY_TOKEN` + `RAILWAY_WEBSITE_SERVICE_ID` + `RAILWAY_WEBSITE_ENV_ID`: panggil mutasi GraphQL `serviceInstanceRedeploy` ke Railway (timeout 15 detik).
3. `LOCAL_BUILD_COMMAND`: jalankan perintah shell lokal (PowerShell di Windows, `sh -c` di Linux/macOS).

Jika tidak ada satu pun yang diset, API hanya menyegarkan cache dan mencatat status `ok` (situs statis tetap perlu build baru). `AUTO_PUBLISH_DEBOUNCE_SECS` default `0` (nonaktif); watcher otomatis hanya berjalan jika nilainya `> 0` (maksimal `3600`) dan `DEPLOY_WEBHOOK_URL` atau konfigurasi Railway lengkap terisi (`LOCAL_BUILD_COMMAND` tidak memicu watcher otomatis).

Jika pemicu eksternal gagal, respons HTTP masih bisa `200` dengan `last_publish_status: "error"` dan detail pada `last_publish_error`.

## Konfigurasi Produksi dan Keamanan

Validasi ketat berada di [crates/platform/config/src/lib.rs](crates/platform/config/src/lib.rs). Hal yang wajib disiapkan sebelum deploy via [Dockerfile](Dockerfile) atau [compose.prod.yaml](compose.prod.yaml):

- Set `APP_ENV=production`, `FRONTEND_ORIGIN` (daftar origin tanpa path, dipisah koma), dan `PUBLIC_BASE_URL` yang dapat dijangkau browser jika memakai storage lokal.
- Buat `JWT_SECRET` acak minimal 32 byte (contoh: `openssl rand -base64 48`). Jika memakai `STORAGE_BACKEND=local`, buat `LOCAL_STORAGE_SIGNING_SECRET` terpisah minimal 32 byte.
- **Proxy tepercaya**: aktifkan `TRUST_PROXY=true` hanya jika Nginx/Caddy/load balancer mengendalikan header alamat klien. Nilai `TRUST_PROXY_HEADER` yang diizinkan hanya `x-forwarded-for` (default), `x-real-ip`, atau `cf-connecting-ip`. Di [compose.prod.yaml](compose.prod.yaml), port API di-bind ke `BIND_HOST=127.0.0.1` secara default agar tidak bisa di-bypass dari internet.
- **Volume Linux UID 10001**: container menjalankan user sistem non-root `tki` (UID `10001`) dengan `cap_drop: [ALL]`. Sebelum deploy pertama dengan bind mount disk lokal, jalankan:
  ```bash
  sudo mkdir -p /mnt/data/tki/objects && sudo chown -R 10001:10001 /mnt/data/tki/objects
  ```
- **Supavisor / Transaction Pooler**: bila memakai mode transaction pool (mis. Supabase port `6543`), set `DB_STATEMENT_CACHE_CAPACITY=0`. Pada mode tersebut `DB_STATEMENT_TIMEOUT_MS` (default `15000`) dilewati karena tidak kompatibel dengan session-level `SET`.
- **Migrasi berat**: set sementara `DB_STATEMENT_TIMEOUT_MS=0` jika menjalankan migrasi skema yang melampaui 15 detik.
- **Seeder di container**: citra runtime sudah memuat `tki-api` dan `tki-seed`, tetapi tidak menyertakan `catalog.json` atau `walkable.json`; mount keduanya bila ingin menjalankan `tki-seed` dari container.
- **OpenAPI docs**: biarkan `ENABLE_API_DOCS=false` di produksi kecuali dibutuhkan sementara di balik kontrol akses.
- **Backup**: cadangkan database PostgreSQL dan direktori objek (atau bucket S3) secara bersamaan. Panduan on-premise ada di [docs/LOCAL_AND_ONPREM.md](docs/LOCAL_AND_ONPREM.md).

## Verifikasi Kode

```powershell
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

Uji integrasi router di [bins/api/tests/api_e2e.rs](bins/api/tests/api_e2e.rs) berjalan dengan dependensi in-memory tanpa membutuhkan PostgreSQL aktif. Untuk menguji koneksi DB, migrasi, dan storage nyata, jalankan `tki-api` lalu cek `/api/ready` dan `/api/v1/export/catalog`.
