<div align="center">

<img src="frontend/public/brand/tki-mark.webp" width="76" alt="Taman Kopo Indah V">

# Taman Kopo Indah V

**Monorepo resmi untuk Website Publik, Dashboard Admin, dan Backend API Taman Kopo Indah V, Bandung Selatan.**

<p>
  <img alt="Astro" src="https://img.shields.io/badge/Astro-7-0f2447?style=flat-square&amp;logo=astro&amp;logoColor=white&amp;labelColor=0b0f16">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-2563eb?style=flat-square&amp;logo=react&amp;logoColor=61DAFB&amp;labelColor=0b0f16">
  <img alt="Tailwind CSS v4" src="https://img.shields.io/badge/Tailwind-v4-0ea5e9?style=flat-square&amp;logo=tailwindcss&amp;logoColor=white&amp;labelColor=0b0f16">
  <img alt="Rust 1.89+" src="https://img.shields.io/badge/Rust-1.89%2B-8E5528?style=flat-square&amp;logo=rust&amp;logoColor=white&amp;labelColor=0b0f16">
  <img alt="PostgreSQL 17" src="https://img.shields.io/badge/PostgreSQL-17-274E6E?style=flat-square&amp;logo=postgresql&amp;logoColor=white&amp;labelColor=0b0f16">
  <img alt="Private" src="https://img.shields.io/badge/License-UNLICENSED-475569?style=flat-square&amp;labelColor=0b0f16">
</p>

<p>
  <a href="#ringkasan-layanan">Layanan</a> &#183;
  <a href="#quickstart-lokal">Quickstart</a> &#183;
  <a href="#galeri-dan-tangkapan-layar">Galeri</a> &#183;
  <a href="#arsitektur-sistem">Arsitektur</a> &#183;
  <a href="#fitur-unggulan-dan-keamanan">Keamanan</a> &#183;
  <a href="#atlas-teknis">Atlas Teknis</a> &#183;
  <a href="#deployment-dan-perintah-utama">Deployment</a>
</p>

</div>

<img src="frontend/docs/screenshots/home.webp" alt="Beranda Website Publik Taman Kopo Indah V" width="100%">

<p align="center"><sub>Beranda publik Taman Kopo Indah V &#183; Arsitektur terpadu dengan 3 aplikasi dalam satu repositori (<code>frontend/</code>, <code>dashboard/</code>, dan <code>backend/</code>).</sub></p>

---

## Ringkasan Layanan

| Aplikasi | Direktori | Stack | Peran Utama | URL Production |
| :--- | :--- | :--- | :--- | :--- |
| **Website Publik** | [`frontend/`](frontend/) | Astro 7, React 19, TypeScript | Katalog klaster & hunian, halaman komersial, berita, brosur PDF, video kawasan, galeri, peta interaktif, tur 3D, FAQ, formulir kontak | `https://website-tki-production.up.railway.app` |
| **Dashboard Admin** | [`dashboard/`](dashboard/) | React 19, Vite 6, Tailwind v4, Recharts, Caddy | CMS operasional penuh, pustaka media bergaya Drive, tur 3D, pesan masuk, riwayat aktivitas, cache undo 7 hari, rollback snapshot, dokumentasi API | `https://dashboard-tki-production.up.railway.app` |
| **Backend API** | [`backend/`](backend/) | Rust 1.89+, Axum 0.8, SQLx 0.8, PostgreSQL 17 | Modular monolith 6 schema terisolasi, autentikasi HttpOnly cookie, presigned upload, cache RAM `ArcSwap`, publish snapshot, audit append-only | `https://backend-tki-production.up.railway.app` |

### Angka Kunci Repositori

| Komponen | Nilai |
| :--- | :--- |
| Halaman Website Publik (`frontend/src/pages/`) | `21` berkas rute (`trailingSlash: always`) |
| Halaman Dashboard Admin (`dashboard/src/pages/`) | `13` modul SPA dengan hash router & RBAC guard |
| Migrasi Database (`backend/migrations/`) | `11` berkas SQL (`0001` s.d. `0011`) across `6` schema terisolasi |
| Crate Workspace Backend | `6` modul domain + `5` crate platform + `2` binary (`tki-api`, `tki-seed`) |
| Kontrak Bersama (`shared/`) | `catalog.json` (fallback & seed) + `contracts.schema.json` |
| Dokumentasi Teknis (`docs/`) | [`ASET.md`](docs/ASET.md), [`FASILITAS.md`](docs/FASILITAS.md), [`FLORA.md`](docs/FLORA.md), [`VIDEO.md`](docs/VIDEO.md), [`SYNC_BLUEPRINT.md`](docs/SYNC_BLUEPRINT.md) |

---

## Quickstart Lokal

**Prasyarat:** Node.js `>=22.23.4` (disarankan sesuai [`.node-version`](.node-version)), Rust `1.89+`, dan PostgreSQL 17 (lokal atau melalui Docker Compose).

> Hanya `frontend` yang terdaftar pada `workspaces` di [`package.json`](package.json). `dashboard/` menggunakan `package-lock.json` terpisah.

```powershell
# 1. Pasang dependensi Node
npm ci
npm ci --prefix dashboard

# 2. Siapkan konfigurasi backend dan PostgreSQL 17
Copy-Item backend\.env.example backend\.env
docker compose -f backend\compose.yaml up -d --wait postgres

# 3. Seed data awal (non-destruktif) dan jalankan Backend API (:3000)
cargo run --manifest-path backend\Cargo.toml --locked --bin tki-seed
cargo run --manifest-path backend\Cargo.toml --locked --bin tki-api

# 4. Terminal terpisah: Website Publik (:4321) dan Dashboard Admin (:5173)
$env:API_URL = 'http://127.0.0.1:3000'
npm run dev:frontend
npm run dev:dashboard
```

### Catatan Konfigurasi Lokal

- **`API_URL` tanpa `/api`:** loader Astro menambahkan `/api/v1/export/catalog` secara otomatis. Gunakan `http://127.0.0.1:3000`, bukan `http://127.0.0.1:3000/api`.
- **Windows tanpa MSVC Build Tools:** tambahkan toolchain GNU:
  ```powershell
  cargo +stable-x86_64-pc-windows-gnu run --manifest-path backend\Cargo.toml --bin tki-api
  ```
- **Dokumentasi API lokal (Scalar):** aktif di `http://127.0.0.1:3000/api/docs` saat `APP_ENV=development` dan otomatis dimatikan (`404`) di production.

### Port Layanan Lokal

| Layanan | Alamat | Keterangan |
| :--- | :--- | :--- |
| Backend API (`tki-api`) | `http://127.0.0.1:3000` | Liveness `/api/health`, readiness `/api/ready` |
| Scalar API Docs (dev) | `http://127.0.0.1:3000/api/docs` | OpenAPI JSON di `/api-docs/openapi.json` |
| Website Publik (`frontend`) | `http://127.0.0.1:4321` | Proxy `/api` ke `DEV_API_ORIGIN` |
| Dashboard Admin (`dashboard`) | `http://127.0.0.1:5173` | Proxy `/api` dan `/api-docs` ke `:3000` |
| PostgreSQL 17 | `127.0.0.1:5432` | Auto-migrasi `0001` s.d. `0011` saat startup |
| MinIO S3 / Console (opsional) | `127.0.0.1:9000` / `:9001` | Aktif saat `STORAGE_BACKEND=s3` |

### Verifikasi Kesiapan (`GET /api/ready`)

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

---

## Galeri dan Tangkapan Layar

### Pratinjau Aplikasi

| Gardenville (`/cluster/gardenville/`) | Peta Kawasan (`/peta/`) |
| :---: | :---: |
| <img src="frontend/docs/screenshots/gardenville.webp" alt="Halaman Klaster Gardenville" width="100%"> | <img src="frontend/docs/screenshots/peta.webp" alt="Halaman Peta Kawasan" width="100%"> |

| Katalog (`/katalog/`) | Kontak (`/kontak/`) | Login Dashboard Admin |
| :---: | :---: | :---: |
| <img src="frontend/docs/screenshots/katalog.webp" alt="Halaman Katalog Hunian" width="100%"> | <img src="frontend/docs/screenshots/kontak.webp" alt="Halaman Kontak" width="100%"> | <img src="dashboard/docs/screenshots/login.webp" alt="Halaman Login Dashboard Admin" width="100%"> |

### Kawasan & Site Plan

| Akses Tol (`udara-127`) | Udara Kawasan (`udara-125`) | Boulevard Utama | Site Plan Gardenville |
| :---: | :---: | :---: | :---: |
| <img src="frontend/public/images/udara-127.960.webp" alt="Akses Tol Taman Kopo Indah" width="100%"> | <img src="frontend/public/images/udara-125.960.webp" alt="Foto Udara Kawasan" width="100%"> | <img src="frontend/public/images/boulevard.960.webp" alt="Boulevard Taman Kopo Indah V" width="100%"> | <img src="frontend/public/images/peta-gardenville.960.webp" alt="Site Plan Gardenville" width="100%"> |

### Klaster Gardenville: Fasad & Denah

| Tipe | Spesifikasi | Fasad | Denah |
| :--- | :--- | :---: | :---: |
| **Elara** | `LB 46` / `LT 78` m2 &#183; `2 KT` &#183; `1 KM` &#183; `1 Carport` &#183; `1 Lantai` | <img src="frontend/public/images/elara-jalan.960.webp" width="300" alt="Fasad Elara"> | <img src="frontend/public/images/elara-denah.960.webp" width="210" alt="Denah Elara"> |
| **Edelweiss** | `LB 68` / `LT 60` m2 &#183; `2 KT` &#183; `2 KM` &#183; `1 Carport` &#183; `2 Lantai` | <img src="frontend/public/images/edelweiss.960.webp" width="300" alt="Fasad Edelweiss"> | <img src="frontend/public/images/edelweiss-denah.960.webp" width="210" alt="Denah Edelweiss"> |
| **Calista** | `LB 72/83` / `LT 66/72` m2 &#183; `3 KT` &#183; `2 KM` &#183; `1 Carport` &#183; `2 Lantai` | <img src="frontend/public/images/calista.960.webp" width="300" alt="Fasad Calista"> | <img src="frontend/public/images/calista-denah.960.webp" width="210" alt="Denah Calista"> |
| **Flora** *(Tur 3D)* | `LB 98` / `LT 84` m2 &#183; `3 KT` &#183; `2 KM` &#183; `2 Carport` &#183; `2 Lantai` | <img src="frontend/public/images/flora.960.webp" width="300" alt="Fasad Flora"> | <img src="frontend/public/images/flora-denah.960.webp" width="210" alt="Denah Flora"> |
| **Peony C** | `LB 95` / `LT 84` m2 &#183; `3 KT` &#183; `2 KM` &#183; `2 Carport` &#183; `2 Lantai` | <img src="frontend/public/images/peony.960.webp" width="300" alt="Fasad Peony C"> | <img src="frontend/public/images/peony-denah.960.webp" width="210" alt="Denah Peony C"> |

### Grand Sommerville & S.O.H.O. Pinewood

| Grand Sommerville (Eksterior) | Alpine (Ruang Keluarga) | S.O.H.O. Pinewood (Fasad) | S.O.H.O. Pinewood (Ruang Kerja) |
| :---: | :---: | :---: | :---: |
| <img src="frontend/public/images/grand-sudut.960.webp" width="100%" alt="Grand Sommerville"> | <img src="frontend/public/images/grand-keluarga.960.webp" width="100%" alt="Ruang Keluarga Alpine"> | <img src="frontend/public/images/soho-depan.960.webp" width="100%" alt="Fasad S.O.H.O. Pinewood"> | <img src="frontend/public/images/soho-kantor.960.webp" width="100%" alt="Ruang Kerja S.O.H.O. Pinewood"> |

---

## Arsitektur Sistem

### Struktur Monorepo

```text
tamankopoindah5/
├── frontend/                   # Website publik (Astro 7 + React 19)
│   ├── src/pages/              # 21 berkas rute publik & sitemap XML
│   ├── src/components/         # Komponen Astro & React (termasuk tur 3D & modal privasi)
│   ├── src/scripts/            # Loader 3D biner (tki_bin_v1), room-walk, live-sync, animasi
│   ├── src/data/               # Sumber data runtime/build (source.ts, estate.ts, dll.)
│   └── public/                 # Foto WebP responsif, heroes, mesh 3D, PDF brosur, video MP4
├── dashboard/                  # Dashboard admin (React 19 + Vite 6 + Tailwind v4)
│   ├── src/pages/              # 13 halaman SPA (Ringkasan, Klaster, Fasilitas, Berita, Sumber Daya,
│   │                           #   Konten Halaman, Foto & File, Tur 3D, Pesan, Riwayat, Pengaturan, Panduan, Login)
│   ├── src/components/         # AdminShell, AdminModal, AdminPrimitives, AssetPickerModal, DraftBanner, GuidedFlowModal
│   ├── src/lib/                # api.ts (cache & single-flight refresh), admin-context.tsx, media-ref.ts, use-countdown.ts
│   ├── Dockerfile              # Multi-stage node -> caddy:2-alpine (:8080)
│   └── Caddyfile               # Proxy /api/*, X-Robots-Tag: noindex, cache asset
├── backend/                    # Modular monolith (Rust 1.89+ + Axum 0.8 + SQLx 0.8)
│   ├── bins/api/               # Binary tki-api, router, OpenAPI, dan suite e2e
│   ├── bins/seed/              # Binary tki-seed (non-destruktif default, --force opt-in)
│   ├── crates/modules/         # content, media, models3d, iam, inquiries, audit
│   ├── crates/platform/        # config, database (build.rs migration watcher), storage, http_common, telemetry
│   ├── migrations/             # 11 berkas SQL (0001 s.d. 0011)
│   ├── compose.yaml            # Stack lokal (PostgreSQL 17 + MinIO)
│   ├── compose.prod.yaml       # Stack Docker produksi hardened (UID 10001, cap_drop ALL)
│   └── Dockerfile              # Multi-stage cargo-chef -> debian:bookworm-slim
├── shared/                     # catalog.json & contracts.schema.json
├── scripts/                    # Validasi kontrak, optimasi media, dan pipeline Blender/3D
├── docs/                       # Dokumentasi aset, fasilitas, tur Flora 3D, video, sinkronisasi
├── package.json                # Script orkestrasi monorepo & check:contracts
└── vercel.json                 # Konfigurasi rewrite & security headers untuk root monorepo
```

### Topologi Aliran Data

```mermaid
flowchart LR
    subgraph Client["Klien / Browser"]
        PUB["Pengunjung Publik"]
        ADM["Tim Admin (HttpOnly Cookie)"]
    end

    subgraph Apps["Aplikasi Web"]
        FE["frontend/ Astro 7"]
        DA["dashboard/ React 19 + Caddy"]
        SH["shared/ catalog + schema"]
    end

    subgraph API["backend/ tki-api"]
        MW["Trace (no-query), CORS, CSRF Origin, Rate Limiter 64-Shard, gzip/br, HSTS"]
        MOD["content · media · models3d · iam · inquiries · audit"]
        PLT["config · database · storage · http_common · telemetry"]
    end

    subgraph Data["Persistensi & Publikasi"]
        PG[("PostgreSQL 17 (6 schema, 11 migrasi)")]
        ST[("Object Storage: Local HMAC / S3 R2 / MinIO")]
        HK["Publish: Webhook / Railway GraphQL / Local Build"]
    end

    PUB --> FE
    ADM --> DA
    FE -->|"GET katalog / POST inquiries"| MW
    DA -->|"REST admin + credentials include"| MW
    SH -.->|"fallback & kontrak"| FE & DA
    MW --> MOD --> PLT
    MOD --> PG
    MOD --> ST
    DA -.->|"PUT presigned URL"| ST
    MOD -.->|"sync/publish + snapshot"| HK
```

### Autentikasi Cookie HttpOnly & Single-Flight Refresh

```mermaid
sequenceDiagram
    autonumber
    participant UI as "Dashboard React"
    participant API as "apiFetch (api.ts)"
    participant BE as "tki-api (/api/v1/auth)"
    participant DB as "PostgreSQL (iam)"

    UI->>API: Request paralel A & B
    API->>BE: GET /api/v1/admin/* (cookie akses kedaluwarsa)
    BE-->>API: 401 Unauthorized
    Note over API: Request A & B berbagi satu refreshPromise (single-flight)
    API->>BE: POST /api/v1/auth/refresh (cookie tki_refresh)
    BE->>DB: Verifikasi SHA-256 token, family_id, dan token_version
    alt Rotasi valid / grace window 5 detik
        DB-->>BE: Cabut token lama, terbitkan pasangan cookie baru
        BE-->>API: 200 OK + Set-Cookie HttpOnly
        API->>BE: Ulangi A & B (1x)
        BE-->>API: 200 OK
    else Reuse di luar grace window
        DB-->>BE: Cabut seluruh family_id
        BE-->>API: 401 Unauthorized
        API-->>UI: Arahkan ke halaman Login
    end
```

### Unggah Media 3 Tahap & Validasi Biner

```mermaid
sequenceDiagram
    autonumber
    participant UI as "MediaPage.tsx"
    participant BE as "tki-media"
    participant DB as "media.assets"
    participant ST as "Local HMAC / S3"

    UI->>BE: 1. POST /api/v1/admin/media/presign-upload
    BE->>DB: INSERT status='pending', expected_size_bytes (maks 250 MiB)
    BE-->>UI: asset.id + upload_url (TTL 900s, HMAC + sz=)
    UI->>ST: 2. PUT upload_url (stream biner + Content-Type)
    Note over ST: Validasi HMAC & sz= pra-body (anti-OOM), tolak 409 jika bukan pending
    ST-->>UI: 200 / 201 OK
    UI->>BE: 3. POST /api/v1/admin/media/{id}/complete
    BE->>ST: Verifikasi ukuran aktual + magic byte 64B + header tki_bin_v1
    BE->>DB: UPDATE status='active'
    BE->>DB: INSERT audit.logs (append-only)
    BE-->>UI: 200 OK
```

### Skema Relasional PostgreSQL 17 (6 Schema Terisolasi)

```mermaid
erDiagram
    IAM_USERS ||--o{ IAM_USER_ROLES : "memiliki"
    IAM_ROLES ||--o{ IAM_USER_ROLES : "ditugaskan"
    IAM_USERS ||--o{ IAM_REFRESH_TOKENS : "sesi"
    CONTENT_SITE_SETTINGS ||--o{ CONTENT_MARKETING_CONTACTS : "tim"
    CONTENT_CLUSTERS ||--o{ CONTENT_CLUSTER_GALLERY : "galeri"
    CONTENT_CLUSTERS ||--o{ CONTENT_UNITS : "tipe"
    CONTENT_FACILITIES ||--o{ CONTENT_DESTINATIONS : "sekitar"
    CONTENT_FACILITIES ||--o{ CONTENT_LANDMARKS : "landmark"
    CONTENT_ARTICLES ||--o{ CONTENT_ARTICLE_BLOCKS : "blok"
    MODELS3D_MODELS ||--o{ MODELS3D_MODEL_ROOMS : "kamera"
    MODELS3D_MODELS ||--|| MODELS3D_MODEL_WALKABLE_GRIDS : "grid"
```

---

## Fitur Unggulan dan Keamanan

### Dashboard Admin (`dashboard/`)
- **Tema Dual-Palette & Clay Soft 3D:** pilihan palet warna langsung di menu **Pengaturan** (`Biru Modern` default dengan latar awan 3D, atau `Hijau Taman` selaras palet website publik) lengkap dengan mode gelap obsidian, animasi perpindahan tema, dan elevasi lembut `tki-clay`.
- **Ringkasan Eksekutif Satu Layar:** hero interaktif, speedometer **Kesiapan Website** teranimasi, 4 pintasan KPI, grafik batang `Status Rumah` (tab `Rumah` / `Data` / `Luas`), serta donut `Komposisi Isi` yang dapat diklik ke modul terkait.
- **Pustaka Media Bergaya Drive (`Foto & File`):** mengindeks file unggahan server sekaligus seluruh media bawaan website (klaster, unit, denah, fasilitas, artikel, brosur PDF, video, galeri, hero, tur 3D) dengan pratinjau langsung di modal (`<iframe>` PDF, pemutar `<video>`, lightbox gambar) dan filter sumber terpisah.
- **Rollback Massal Snapshot (`ROLL-BACK`):** setiap publikasi menyimpan snapshot JSONB seluruh `19` tabel `content.*` (`content.publish_snapshots`, menyimpan 10 snapshot terbaru plus snapshot `baseline` awal). Klik **Tidak jadi** pada **Kesiapan Website** meminta verifikasi ketik persis `ROLL-BACK` sebelum mengembalikan data dalam satu transaksi atomik.
- **Cache Undo Hapus 7 Hari (`Riwayat Aktivitas`):** penghapusan konten (17 entitas termasuk foto galeri klaster, unit beserta klaster, dan blok artikel) memakai dialog ringkas **Ya / Tidak**, otomatis masuk ke `content.trash_items` selama 7 hari, menampilkan toast dengan tombol **Buka Riwayat**, dan dapat dipulihkan dari tab **Pulihkan Data (7 Hari)**.
- **Draf Otomatis & Pintasan:** auto-save draf lokal di formulir, undo/redo editor artikel, dan navigasi cepat `Ctrl + K`.
- **Navigasi & Error UX Profesional:** cache `GET` bersama dengan deduplikasi request mencegah lonjakan `429` saat berpindah menu; hitung mundur `Retry-After` otomatis tampil pada kondisi rate limit; status **Terlalu Banyak Permintaan** (`429`), **Server Belum Terjangkau** (`offline`), dan **Layanan Sedang Memuat Ulang** (`5xx`) dibedakan secara tegas; sidebar desktop (`240ms` + debounce grafik) dan drawer mobile (`translate3d`) berjalan halus.
- **Panduan & Documentation API Terautentikasi:** panduan ramah admin berbahasa sederhana beserta bagian **Documentation API (Developer)** langsung di sidebar dan `#guide-api` tanpa membuka Swagger publik di production.

### Keamanan Berlapis
- **Autentikasi & Sesi:** Argon2id, JWT HS256 berversi (`token_version`), refresh rotation dengan family reuse detection + grace window `5` detik, cookie `HttpOnly` `SameSite`, pembatasan panjang email/password, dan lockout sementara `15` menit.
- **Proteksi Request & Data:** validasi Origin CSRF, `#[serde(deny_unknown_fields)]`, penolakan null byte `\0`, sanitasi `X-Request-ID`, redaksi query `?sig=` di `TraceLayer`, `unsafe_code = "forbid"`, serta trigger PostgreSQL `trg_audit_logs_immutable` (append-only).
- **Rate Limiter 64-Shard:** kuota terpisah untuk global API (`120/mnt`), storage lokal (`600/mnt`, timeout `600s`), login (`10/mnt`), sesi refresh/logout (`30/mnt`), dan pesan publik (`5/mnt`).
- **Validasi Unggahan:** strip parameter MIME `;charset`, whitelist ketat per `AssetKind`, pemblokiran SVG/HTML/JS pada `other`, verifikasi HMAC + `sz=` sebelum membaca body, serta inspeksi magic byte 64 byte & header biner `tki_bin_v1`.
- **Keteraturan Migrasi:** [`backend/crates/platform/database/build.rs`](backend/crates/platform/database/build.rs) memantau folder `migrations/` sehingga build inkremental selalu menyertakan migrasi SQL terbaru.

### Matriks RBAC

| Permission | `super_admin` | `editor` | `media_manager` | `sales` | `viewer` | `device_cctv` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `*` (akses penuh) | Yes | - | - | - | - | - |
| `content:read` | Yes | Yes | - | Yes | Yes | - |
| `content:write` | Yes | Yes | - | - | - | - |
| `media:read` | Yes | Yes | Yes | - | Yes | - |
| `media:write` | Yes | Yes | Yes | - | - | Yes |
| `models3d:read` | Yes | Yes | Yes | - | Yes | - |
| `models3d:write` | Yes | - | Yes | - | - | - |
| `inquiries:read` | Yes | - | - | Yes | - | - |
| `inquiries:write` | Yes | - | - | Yes | - | - |
| `audit:read` | Yes | - | - | - | Yes | - |
| `cctv:ingest` | Yes | - | - | - | - | Yes |

---

## Atlas Teknis

<details>
<summary><strong>1. Inventaris 11 Migrasi PostgreSQL 17</strong></summary>

| Migrasi | Objek Utama |
| :--- | :--- |
| `0001_init_schemas.sql` | 6 schema (`iam`, `media`, `models3d`, `content`, `inquiries`, `audit`) & trigger `tki_set_updated_at()` |
| `0002_iam.sql` | `users`, `roles` (6 role seed), `user_roles`, `refresh_tokens`, `api_keys` |
| `0003_media.sql` | `media.assets` & index `(kind, status)`, `created_at DESC` |
| `0004_models3d.sql` | `models`, `model_rooms`, `model_walkable_grids` |
| `0005_content.sql` | `site_settings`, `marketing_contacts`, `clusters`, `cluster_gallery`, `units`, `facilities`, `destinations`, `landmarks`, `articles`, `article_blocks`, `brochures`, `videos` |
| `0006_inquiries.sql` | `inquiries.inquiries` & index `(status, created_at)` |
| `0007_audit.sql` | `audit.logs` & index `created_desc`, `resource` |
| `0008_security_hardening.sql` | Lockout login, `family_id`, index `refresh_tokens` |
| `0009_sync_and_hardening.sql` | `token_version`, unique `LOWER(email)`, constraint positif, 8 tabel dinamis (`handover_chapters`, `estate_gallery`, `page_heroes`, `map_pins`, `faqs`, `page_sections`, `redirects`, `sync_state`), trigger immutable `trg_audit_logs_immutable` |
| `0010_performance_and_security_indexes.sql` | Index performa & keamanan tambahan (termasuk expiry `refresh_tokens`) |
| `0011_publish_snapshots.sql` | `content.publish_snapshots` (rollback `ROLL-BACK`) & `content.trash_items` (cache undo 7 hari) |

</details>

<details>
<summary><strong>2. Permukaan Endpoint API</strong></summary>

**Publik:**
- `GET /api/`, `/api/health`, `/api/ready`
- `GET /api/site`, `/api/facilities`, `/api/clusters`, `/api/clusters/{slug}`, `/api/clusters/{slug}/units/{unit}`
- `GET /api/articles`, `/api/articles/{slug}`, `/api/brochures`, `/api/videos`
- `GET /api/destinations`, `/api/landmarks`, `/api/faqs`, `/api/redirects`
- `GET /api/handover-chapters`, `/api/estate-gallery`, `/api/page-heroes`, `/api/map-pins`, `/api/page-sections`
- `GET /api/v1/export/catalog`, `/api/v1/models3d`, `/api/v1/models3d/{slug}`
- `POST /api/inquiries` (wajib `consent: true`, honeypot kosong)
- `PUT`/`GET /api/v1/storage/local/object/{*key}`, `GET /api/v1/storage/local/public/{*key}`

**Auth & Admin (`/api/v1/...`, `Cache-Control: no-store`):**
- Auth: `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`
- Konten & Sync: `PUT /admin/site`, `POST /admin/cache/refresh`, `GET /admin/sync/state`, `POST /admin/sync/publish`, `GET /admin/sync/snapshots/latest`, `POST /admin/sync/rollback`
- Cache Undo 7 Hari: `GET /admin/trash`, `POST /admin/trash/{id}/restore`, `DELETE /admin/trash/{id}`
- CRUD Konten: `/admin/marketing-contacts`, `/admin/clusters` (+ `gallery`, `units`), `/admin/articles`, `/admin/facilities`, `/admin/faqs`, `/admin/brochures`, `/admin/videos`, `/admin/destinations`, `/admin/landmarks`, `/admin/handover-chapters`, `/admin/estate-gallery`, `/admin/page-heroes`, `/admin/map-pins`, `/admin/page-sections`, `/admin/redirects`
- Media: `GET /admin/media`, `POST /admin/media/presign-upload`, `POST /admin/media/{id}/complete`, `GET /admin/media/{id}/download-url`, `GET/DELETE /admin/media/{id}`
- Tur 3D: `GET/POST /admin/models3d`, `GET/PATCH/DELETE /admin/models3d/{id}`, `POST .../publish`, `.../unpublish`, `PUT .../rooms`, `.../walkable`
- Operasional: `GET/PATCH /admin/inquiries`, `GET /admin/users`, `GET /admin/dashboard/stats`, `GET /admin/audit-logs`

</details>

<details>
<summary><strong>3. Whitelist Upload MIME</strong></summary>

| `AssetKind` | Prefix Penyimpanan | MIME yang Diizinkan |
| :--- | :--- | :--- |
| `image`, `hero`, `floorplan`, `model3d_texture` | `images/`, `heroes/`, `floorplans/`, `models3d/textures/` | `image/webp`, `image/png`, `image/jpeg`, `image/avif` |
| `video`, `cctv_clip` | `videos/`, `cctv/clips/` | `video/mp4`, `video/webm`, `video/quicktime` |
| `pdf` | `brochures/` | `application/pdf` |
| `model3d_mesh` | `models3d/meshes/` | `application/octet-stream`, `model/gltf-binary`, `model/gltf+json` |
| `model3d_packed` | `models3d/meshes/` | `application/octet-stream`, `application/gzip` |
| `other` | `other/` | MIME valid selain `text/html`, `image/svg*`, `*/javascript`, `application/xhtml*`, `*/xml`, `text/css`, `x-shockwave-flash` |

</details>

<details>
<summary><strong>4. Variabel Lingkungan Utama</strong></summary>

| Kelompok | Variabel | Default / Catatan |
| :--- | :--- | :--- |
| Server | `APP_ENV`, `HOST`, `PORT` | `development`, `127.0.0.1`, `3000` (container pakai `0.0.0.0`) |
| CORS / Proxy | `FRONTEND_ORIGIN`, `TRUST_PROXY`, `TRUST_PROXY_HEADER` | `x-forwarded-for`, `x-real-ip`, atau `cf-connecting-ip` |
| Docs & Body | `ENABLE_API_DOCS`, `MAX_JSON_BODY_BYTES` | `!is_production()`, default `2097152` (2 MiB) |
| Database | `DATABASE_URL`, `DB_MAX_CONNECTIONS`, `DB_MIN_CONNECTIONS`, `DB_STATEMENT_TIMEOUT_MS`, `DB_STATEMENT_CACHE_CAPACITY`, `DB_RUN_MIGRATIONS` | PostgreSQL 17, auto-migrasi aktif default |
| Storage | `STORAGE_BACKEND`, `LOCAL_STORAGE_DIR`, `LOCAL_STORAGE_SIGNING_SECRET`, `PUBLIC_BASE_URL`, `MAX_UPLOAD_BYTES` | `local` atau `s3` (maks upload `262144000` / 250 MiB) |
| S3 / R2 | `S3_BUCKET`, `S3_REGION`, `S3_FORCE_PATH_STYLE`, `S3_ENDPOINT`, `S3_PUBLIC_URL`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Untuk R2: region `auto`, path-style `false` |
| Auth | `JWT_SECRET`, `JWT_ISSUER`, `JWT_ACCESS_TTL_SECS`, `REFRESH_TOKEN_TTL_DAYS` | Wajib secret acak `>= 32` byte di production |
| Publish | `DEPLOY_WEBHOOK_URL`, `RAILWAY_DEPLOY_TOKEN`, `RAILWAY_WEBSITE_SERVICE_ID`, `RAILWAY_WEBSITE_ENV_ID`, `LOCAL_BUILD_COMMAND`, `AUTO_PUBLISH_DEBOUNCE_SECS` | Refresh cache -> webhook -> Railway GraphQL -> build lokal |
| Bootstrap | `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_PASSWORD` | Sandi 12-256 byte untuk seed pertama |
| Frontend | `API_URL`, `DEV_API_ORIGIN`, `SITE_URL`, `ASTRO_OUTPUT` | `API_URL` **tanpa akhiran `/api`** |
| Dashboard | `VITE_API_BASE_URL`, `API_PROXY_TARGET`, `PORT` | Kosongkan `VITE_API_BASE_URL` saat memakai reverse proxy |

</details>

<details>
<summary><strong>5. Format Biner Tur 3D (<code>tki_bin_v1</code>, Little-Endian)</strong></summary>

| Urutan | Ukuran / Tipe | Isi |
| :---: | :--- | :--- |
| 1 | `3 x uint32` (12 byte) | Jumlah verteks (`< 65.536`), indeks padat, indeks kaca |
| 2 | `N x (3x int16 + 2x uint16 + 3x uint8 + uint8)` | `XYZ` milimeter, `UV` ternormalisasi, `RGB`, kode tipe permukaan |
| 3 | `M x uint16` | Indeks segitiga (solid + kaca) |
| 4 | `K x 3x int16` | Selubung cembung (*convex hull*) untuk framing kamera |

Versi terkompresi `.packed.bin` diunduh lebih dulu pada browser yang mendukung `DecompressionStream` dengan guard ukuran dekompresi dan validasi header di `frontend/src/scripts/flora.ts`.

</details>

---

## Deployment dan Perintah Utama

### Script Root (`package.json`)

```powershell
# Development
npm run dev                  # Frontend (:4321) + Backend (:3000)
npm run dev:frontend         # Website publik Astro (:4321)
npm run dev:dashboard        # Dashboard admin Vite (:5173)
npm run dev:backend          # Backend API Rust (:3000)

# Build produksi
npm run build                # Build frontend + dashboard + backend release binaries
npm run build:dashboard      # Build dashboard saja

# Verifikasi & pengujian
npm run check                # Kontrak + Astro/TS + Dashboard TS + Cargo Clippy (-D warnings)
npm run check:contracts      # Validasi shared/catalog.json & kontrak DTO
npm run check:dashboard      # tsc --noEmit untuk dashboard
npm test                     # Test suite Rust workspace
```

### Topologi Production (Railway)

| Service | Dockerfile / Runtime | Catatan |
| :--- | :--- | :--- |
| `backend-tki` | [`backend/Dockerfile`](backend/Dockerfile) (`cargo-chef` -> `debian:bookworm-slim`) | Auto-migrasi `0001`-`0011` dan baseline snapshot saat startup |
| `website-tki` | Astro Node SSR (`ASTRO_OUTPUT=server`) | Konten katalog diperbarui dinamis dari API |
| `dashboard-tki` | [`dashboard/Dockerfile`](dashboard/Dockerfile) (`caddy:2-alpine` `:8080`) | Reverse proxy `/api/*` ke backend, `X-Robots-Tag: noindex, nofollow` |
| `Postgres` | PostgreSQL 17 private service | Tidak diekspos ke TCP publik |

> **Urutan deploy yang aman:** selalu deploy `backend-tki` terlebih dahulu sebelum `dashboard-tki` agar DTO `#[serde(deny_unknown_fields)]` selalu sinkron.

### Mode Docker On-Premise (`backend/compose.prod.yaml`)

Container API berjalan sebagai user non-root (`UID 10001`), `cap_drop: [ALL]`, bind internal `127.0.0.1:3000`, dan healthcheck `/api/ready`. Pastikan folder volume storage memiliki kepemilikan `chown -R 10001:10001` sebelum menyalakan container.

---

## Dokumentasi Lanjutan

- Arsitektur & skema detail backend: [`backend/README.md`](backend/README.md)
- Manajemen aset & foto: [`docs/ASET.md`](docs/ASET.md)
- Direktori fasilitas: [`docs/FASILITAS.md`](docs/FASILITAS.md)
- Pipeline tur 3D Flora: [`docs/FLORA.md`](docs/FLORA.md)
- Video kawasan: [`docs/VIDEO.md`](docs/VIDEO.md)
- Sinkronisasi & uji beban: [`docs/SYNC_BLUEPRINT.md`](docs/SYNC_BLUEPRINT.md)

## Lisensi

`UNLICENSED` (repositori privat milik Taman Kopo Indah V).
