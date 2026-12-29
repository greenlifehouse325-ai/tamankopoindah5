<div align="center">

<img src="frontend/public/brand/tki-mark.webp" width="76" alt="Taman Kopo Indah V">

# Taman Kopo Indah V

**Monorepo `tamankopoindah5` &#183; Website Publik, Dashboard Admin, dan Backend API**

<p>
  <img alt="Astro 7.5" src="https://img.shields.io/badge/Astro-7.5-173026?style=flat-square&amp;logo=astro&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-173026?style=flat-square&amp;logo=react&amp;logoColor=61DAFB&amp;labelColor=0D1B16">
  <img alt="Rust 1.89+" src="https://img.shields.io/badge/Rust-1.89%2B-8E5528?style=flat-square&amp;logo=rust&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="PostgreSQL 17" src="https://img.shields.io/badge/PostgreSQL-17-274E6E?style=flat-square&amp;logo=postgresql&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="Tests 32/32" src="https://img.shields.io/badge/Tests-32%2F32%20Pass-2E7D4F?style=flat-square&amp;labelColor=0D1B16">
  <img alt="Clippy 0" src="https://img.shields.io/badge/Clippy-0%20Warnings-2E7D4F?style=flat-square&amp;labelColor=0D1B16">
  <img alt="UNLICENSED" src="https://img.shields.io/badge/License-UNLICENSED-5E2B2B?style=flat-square&amp;labelColor=0D1B16">
</p>

<p>
  <a href="#quickstart-60-detik">Quickstart</a> &#183;
  <a href="#galeri-kawasan-denah-dan-interior">Galeri &amp; Denah</a> &#183;
  <a href="#arsitektur-dan-alur-kritis">Arsitektur</a> &#183;
  <a href="#clearance-keamanan-dan-akar-masalah">Clearance</a> &#183;
  <a href="#matriks-deployment-dan-perbandingan-opsi">Deployment</a> &#183;
  <a href="#referensi-lengkap-atlas-repositori">Atlas Teknis</a> &#183;
  <a href="#runbook-verifikasi-dan-troubleshooting">Runbook</a>
</p>

</div>

<img src="frontend/docs/screenshots/home.webp" alt="Tangkapan Layar Beranda Taman Kopo Indah V" width="100%">

<p align="center"><sub>Tangkapan layar aktual hasil build lokal <code>frontend/dist</code> (1280px WebP) &#183; Seluruh foto, angka LOC, skema SQL, endpoint, header, dan status audit di halaman ini diambil langsung dari berkas repositori.</sub></p>

---

> [!IMPORTANT]
> **Ringkasan Clearance (29 Desember 2026):** Seluruh perbaikan keamanan **kode** (33/33 item + 7 boomerang hardening), implementasi sinkronisasi **Fase A-F** (120 temuan `SYNC_BLUEPRINT.md`), dan suite **32/32 tes Rust** + `clippy -D warnings` sudah **selesai secara lokal**. Repositori ini **belum 100% go-live tanpa tindakan ops**: tersisa **6 item infrastruktur/kepatuhan (`O2`-`O7`)**, **2 drift konfigurasi**, dan **verifikasi izin 6 foto fasilitas pihak ketiga**.

| Aspek | Kondisi Saat Ini | Ringkasan |
| :--- | :---: | :--- |
| **Deployment Aktif** | `Railway (Dinamis)` | Ketiga layanan berjalan dinamis di Railway: `backend-tki` (`https://backend-tki-production.up.railway.app`), `website-tki` (`ASTRO_OUTPUT=server` SSR Node), dan `dashboard-tki` (Caddy `:8080` proxy `/api/*`) |
| **Aplikasi** | `3 apps` | `frontend/` (`website-tki`), `dashboard/` (`dashboard-tki`), `backend/` (`backend-tki`) |
| **Ukuran Kode Terukur** | `39.946 LOC` | 158 berkas utama + seed + e2e + SQL (tidak termasuk `scripts/`, `docs/`, `target/`, `node_modules/`) |
| **Audit Kode Keamanan** | `33 / 33` | Putaran 1-2 (9), H1-H4 (4), M1-M12 (12), L1-L8 (8), + 7 item boomerang |
| **Uji Beban Sintetik** | `1.012 artikel` | PG17 index scan `0,065 ms`; build SSG Astro `7,68 s` (`1.130` HTML) |
| **Blocker Go-Live** | `6 OPS + 2 Drift` | Cookie same-site (`O2`), WAF/TLS (`O3`), role DB non-superuser (`O4`), retensi (`O5`), UU PDP (`O6`), CI audit (`O7`) |
| **Lisensi** | `UNLICENSED` | Repositori privat; tidak ada berkas `LICENSE` |

### Checklist Go-Live (Clearance Tracker)

- [x] `Putaran 1-2` 64-shard `RateLimiter`, blokir placeholder secret, normalisasi error JSON, hardening Compose, OOM guard `local_put`, range 64-byte magic byte
- [x] `H1-H4` Batas input Argon2id, penolakan null byte `\0`, redaksi query `?sig=` di `TraceLayer`, sanitasi `X-Request-ID`
- [x] `M1-M12` Validasi URL/teks, strip MIME `;charset`, `deny_unknown_fields`, cursor `(created_at, id)`, generation stamp `ArcSwap`, anti-race `complete_upload`, `tki-seed` non-destruktif
- [x] `L1-L8` Cek `is_active` pasca-Argon2id, link `/api/docs` dibatasi `import.meta.env.DEV`, batas dekompresi `flora.ts`, `COUNT(*)` asli
- [x] `Boomerang` Konsistensi `TRUST_PROXY_HEADER`, limiter storage `600/mnt` + timeout `600s`, HSTS tanpa preload di backend/root Vercel, `0 byte -> 400`, batas URL `1024 B`
- [x] `O1` Rebuild binary release `tki-api.exe` & `api_e2e` 14/14 lulus
- [ ] `O2` Domain **same-site** atau reverse proxy `/api/*` satu origin untuk cookie `SameSite=Lax`
- [ ] `O3` Pasang Cloudflare WAF / reverse proxy + terminasi HTTPS di depan `127.0.0.1:3000`
- [ ] `O4` Role PostgreSQL non-superuser di produksi (cabut `UPDATE`/`DELETE` pada `audit.logs` & hak DDL)
- [ ] `O5` Job retensi & cleanup berkala (`iam.refresh_tokens`, `audit.logs`, media `pending`, PII lama)
- [ ] `O6` Kepatuhan UU PDP Indonesia (endpoint hapus/anonimisasi `inquiries`, sanitasi CSV formula injection, enkripsi backup DB)
- [ ] `O7` CI otomatis (`cargo-audit` + `npm audit`) & rebuild berkala image Docker untuk patch `libssl3`
- [ ] `Drift 1` Perbaiki `frontend/.env.example` agar `API_URL` tidak berakhiran `/api`
- [ ] `Drift 2` Selaraskan HSTS di `frontend/vercel.json` dan `dashboard/Caddyfile` dengan `max-age=31536000`
- [ ] `OpenAPI` Daftarkan 8 rute tabel baru migrasi `0009` + `sync/*`, `cache/refresh`, dan `admin/users` ke `backend/bins/api/src/openapi.rs`
- [ ] `Mobile QA` Cek ulang sedikit overflow horizontal hero beranda pada viewport `390x844` (ditemukan saat capture Chrome headless)
- [ ] `Legal` Konfirmasi izin komersial 6 foto fasilitas pihak ketiga di `frontend/public/images/fasilitas/`

---

## Quickstart 60 Detik

> [!NOTE]
> **Prasyarat:** Node.js `26.15.0` sesuai [.node-version](.node-version) (`engines` minimum `>=22.23.4`), Rust `1.89+`, dan PostgreSQL 17 atau Docker Compose. Hanya `frontend` yang terdaftar di npm `workspaces` pada [package.json](package.json); `dashboard/` memakai `package-lock.json` mandiri.

```powershell
# 1. Dependensi Node (root workspace = frontend; dashboard terpisah)
npm ci
npm ci --prefix dashboard

# 2. Konfigurasi backend & PostgreSQL 17 lokal
Copy-Item backend\.env.example backend\.env
docker compose -f backend\compose.yaml up -d --wait postgres

# 3. Isi data awal (non-destruktif default) & nyalakan API
cargo run --manifest-path backend\Cargo.toml --locked --bin tki-seed
cargo run --manifest-path backend\Cargo.toml --locked --bin tki-api

# 4. Terminal kedua: Website Publik (:4321) dan Dashboard Admin (:5173)
$env:API_URL = 'http://127.0.0.1:3000'
npm run dev:frontend
npm run dev:dashboard
```

### Dua Jebakan Lokal Paling Sering Terjadi

```diff
# 1. API_URL untuk Astro (loader menambahkan /api/v1/export/catalog sendiri)
- API_URL=http://127.0.0.1:3000/api
+ API_URL=http://127.0.0.1:3000

# 2. Windows tanpa MSVC Build Tools (link.exe tidak ditemukan)
- cargo run --manifest-path backend\Cargo.toml --bin tki-api
+ cargo +stable-x86_64-pc-windows-gnu run --manifest-path backend\Cargo.toml --bin tki-api
```

### Verifikasi Cepat API (`GET /api/ready`)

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

| Layanan Lokal | URL | Keterangan |
| :--- | :--- | :--- |
| Backend API (`tki-api`) | `http://127.0.0.1:3000` | Liveness `/api/health`, readiness `/api/ready` |
| Scalar API Docs (dev saja) | `http://127.0.0.1:3000/api/docs` | Otomatis mati saat `APP_ENV=production` |
| Website Publik (`frontend`) | `http://127.0.0.1:4321` | Proxy `/api` ke `DEV_API_ORIGIN` |
| Dashboard Admin (`dashboard`) | `http://127.0.0.1:5173` | Proxy `/api` dan `/api-docs` ke `:3000` |
| PostgreSQL 17 (`compose.yaml`) | `127.0.0.1:5432` | Auto-migrasi `0001`-`0009` saat startup |
| MinIO S3 / Console (opsional) | `127.0.0.1:9000` / `:9001` | Aktif saat `docker compose up -d` + `STORAGE_BACKEND=s3` |

---

## Galeri Kawasan, Denah, dan Interior

### Tangkapan Layar Aplikasi Aktual

| Website: Gardenville (`/cluster/gardenville/`) | Website: Peta Kawasan (`/peta/`) |
| :---: | :---: |
| <img src="frontend/docs/screenshots/gardenville.webp" alt="Screenshot Halaman Gardenville" width="100%"> | <img src="frontend/docs/screenshots/peta.webp" alt="Screenshot Peta Kawasan" width="100%"> |

| Website: Katalog (`/katalog/`) | Website: Kontak (`/kontak/`) | Dashboard: Login Admin |
| :---: | :---: | :---: |
| <img src="frontend/docs/screenshots/katalog.webp" alt="Screenshot Halaman Katalog" width="100%"> | <img src="frontend/docs/screenshots/kontak.webp" alt="Screenshot Halaman Kontak" width="100%"> | <img src="dashboard/docs/screenshots/login.webp" alt="Screenshot Login Dashboard Admin" width="100%"> |

<sub>Preview skema API lengkap (request/response JSON DTO) dan diagram ER kolom PostgreSQL 17 ada di [backend/README.md](backend/README.md). Seluruh gambar aset di bawah berasal dari <code>frontend/public/</code> dan <code>dashboard/public/</code>.</sub>

### Udara Kawasan, Akses, dan Site Plan

| Udara Akses Tol (`udara-127`) | Udara Kawasan (`udara-125`) | Boulevard Utama | Site Plan Gardenville |
| :---: | :---: | :---: | :---: |
| <img src="frontend/public/images/udara-127.960.webp" alt="Akses Tol Taman Kopo Indah" width="100%"> | <img src="frontend/public/images/udara-125.960.webp" alt="Foto Udara Kawasan TKI" width="100%"> | <img src="frontend/public/images/boulevard.960.webp" alt="Boulevard Taman Kopo Indah V" width="100%"> | <img src="frontend/public/images/peta-gardenville.960.webp" alt="Site Plan Gardenville" width="100%"> |

### Klaster Gardenville: Fasad & Denah Berdampingan

| Tipe | Spesifikasi (`shared/catalog.json`) | Fasad | Denah |
| :--- | :--- | :---: | :---: |
| **Elara** | `LB 46` / `LT 78` m2 &#183; `2 KT` &#183; `1 KM` &#183; `1 Carport` &#183; `1 Lantai` | <img src="frontend/public/images/elara-jalan.960.webp" width="320" alt="Fasad Elara"> | <img src="frontend/public/images/elara-denah.960.webp" width="220" alt="Denah Elara"> |
| **Edelweiss** | `LB 68` / `LT 60` m2 &#183; `2 KT` &#183; `2 KM` &#183; `1 Carport` &#183; `2 Lantai` | <img src="frontend/public/images/edelweiss.960.webp" width="320" alt="Fasad Edelweiss"> | <img src="frontend/public/images/edelweiss-denah.960.webp" width="220" alt="Denah Edelweiss"> |
| **Calista** | `LB 72/83` / `LT 66/72` m2 &#183; `3 KT` &#183; `2 KM` &#183; `1 Carport` &#183; `2 Lantai` | <img src="frontend/public/images/calista.960.webp" width="320" alt="Fasad Calista"> | <img src="frontend/public/images/calista-denah.960.webp" width="220" alt="Denah Calista"> |
| **Flora** *(Tur 3D)* | `LB 98` / `LT 84` m2 &#183; `3 KT` &#183; `2 KM` &#183; `2 Carport` &#183; `2 Lantai` | <img src="frontend/public/images/flora.960.webp" width="320" alt="Fasad Flora"> | <img src="frontend/public/images/flora-denah.960.webp" width="220" alt="Denah Flora"> |
| **Peony C** | `LB 95` / `LT 84` m2 &#183; `3 KT` &#183; `2 KM` &#183; `2 Carport` &#183; `2 Lantai` | <img src="frontend/public/images/peony.960.webp" width="320" alt="Fasad Peony C"> | <img src="frontend/public/images/peony-denah.960.webp" width="220" alt="Denah Peony C"> |

### Interior, Grand Sommerville, dan Komersial S.O.H.O. Pinewood

| Flora (Ruang Tamu) | Elara (Ruang Keluarga) | Calista (Ruang Keluarga) | Grand Sommerville (Eksterior) |
| :---: | :---: | :---: | :---: |
| <img src="frontend/public/images/flora-tamu.960.webp" width="100%" alt="Interior Ruang Tamu Flora"> | <img src="frontend/public/images/elara-keluarga.960.webp" width="100%" alt="Interior Ruang Keluarga Elara"> | <img src="frontend/public/images/calista-keluarga.960.webp" width="100%" alt="Interior Ruang Keluarga Calista"> | <img src="frontend/public/images/grand-sudut.960.webp" width="100%" alt="Fasad Grand Sommerville"> |

| Alpine (Ruang Keluarga) | Alpine (Ruang Makan) | S.O.H.O. Pinewood (Fasad) | S.O.H.O. Pinewood (Ruang Kerja) |
| :---: | :---: | :---: | :---: |
| <img src="frontend/public/images/grand-keluarga.960.webp" width="100%" alt="Ruang Keluarga Alpine"> | <img src="frontend/public/images/grand-makan.960.webp" width="100%" alt="Ruang Makan Alpine"> | <img src="frontend/public/images/soho-depan.960.webp" width="100%" alt="Fasad S.O.H.O. Pinewood"> | <img src="frontend/public/images/soho-kantor.960.webp" width="100%" alt="Ruang Kerja S.O.H.O. Pinewood"> |

### Aset Dashboard Admin & Dokumentasi Pengunjung

| Login / Hero Dashboard | Pratinjau Hunian Dashboard | Konsultasi Pemasaran | Acara Pengunjung |
| :---: | :---: | :---: | :---: |
| <img src="dashboard/public/images/hero-tki.webp" width="100%" alt="Hero Dashboard Admin"> | <img src="dashboard/public/images/hunian-preview.webp" width="100%" alt="Pratinjau Hunian Dashboard"> | <img src="frontend/public/images/beranda/galeri-kegiatan/konsultasi-marketing.960.webp" width="100%" alt="Konsultasi Pemasaran TKI"> | <img src="frontend/public/images/beranda/galeri-kegiatan/acara-pengunjung-01.960.webp" width="100%" alt="Acara Pengunjung TKI"> |

---

## Arsitektur dan Alur Kritis

### Struktur Monorepo Teranotasi

```text
tamankopoindah5/
├── frontend/                   # Website publik (website-tki) · Astro 7.5 + React 19 · 79 file src (9.385 LOC)
│   ├── src/pages/              # 19 file rute (trailingSlash: always, inlineStylesheets: always)
│   ├── src/components/         # 32 komponen Astro & React (termasuk ContactForm.tsx & FloraTour.astro)
│   ├── src/scripts/            # 8 modul klien (flora.ts, mesh.ts, room-walk.ts, live-sync.ts, dll.)
│   ├── src/data/               # 9 modul data (source.ts TTL 3s, estate.ts, walkable.json, dll.)
│   └── public/                 # 288 images + 20 heroes + 83 flora (19 .bin) + 6 PDF + 6 MP4
├── dashboard/                  # Konsol admin (dashboard-tki) · React 19 + Vite 6 + Tailwind v4 · 24 file src (8.934 LOC)
│   ├── src/pages/              # 12 halaman SPA (hash router + RBAC guard)
│   ├── src/components/         # 5 komponen (AdminShell, AdminModal, AssetPickerModal, dll.)
│   ├── src/lib/                # api.ts (single-flight 401), admin-context.tsx, types.ts
│   ├── Dockerfile              # Multi-stage node:26-alpine -> caddy:2-alpine (:8080)
│   └── Caddyfile               # Proxy /api/*, auto_https off, X-Robots-Tag: noindex
├── backend/                    # Modular monolith (backend-tki) · Rust 1.89+ + Axum 0.8 + SQLx 0.8
│   ├── bins/api/               # tki-api (main.rs, lib.rs 914 LOC, openapi.rs, api_e2e.rs 2.365 LOC)
│   ├── bins/seed/              # tki-seed (1.987 LOC, non-destruktif default, --force opt-in)
│   ├── crates/modules/         # 6 domain: content (6.420), media (1.742), models3d (1.457), iam (1.336), inquiries (966), audit (286)
│   ├── crates/platform/        # 5 crate: storage (962), http_common (708), config (591), database (75), telemetry (25)
│   ├── migrations/             # 9 file SQL (753 LOC) · 6 schema terisolasi (zero cross-schema JOIN)
│   ├── compose.yaml            # Dev: PostgreSQL 17 + MinIO (pinned) + minio-init
│   ├── compose.prod.yaml       # On-prem: bind 127.0.0.1:3000, UID 10001, cap_drop ALL, /api/ready
│   └── Dockerfile              # Multi-stage cargo-chef -> debian:bookworm-slim
├── shared/                     # catalog.json (fallback & seed) + contracts.schema.json (9 enum)
├── scripts/                    # 28 skrip (.mjs validasi/media + .py Blender 5.1/Embree/SketchUp 3D)
├── docs/                       # ASET.md, FASILITAS.md, FLORA.md, VIDEO.md, SYNC_BLUEPRINT.md
├── package.json                # npm workspace ("frontend" saja), concurrently, check:contracts
└── vercel.json                 # Config aktif monorepo (Root Dir = /, rewrite /api/* -> Railway)
```

### Komposisi Kode Terukur (`39.946 LOC` across `158` Files)

```mermaid
xychart-beta
    title "Baris Kode per Aplikasi & Modul (tanpa scripts, docs, target, node_modules)"
    x-axis ["frontend/src", "dashboard/src", "content", "backend/bins", "platform", "media", "models3d", "iam", "inquiries+audit+SQL"]
    y-axis "LOC" 0 --> 10000
    bar [9385, 8934, 6420, 6306, 2361, 1742, 1457, 1336, 2005]
```

### Peta Topologi & Trust Boundary

```mermaid
flowchart LR
    subgraph Z1["Zone 1: Klien / Browser"]
        PUB["Pengunjung Publik"]
        ADM["Admin / Tim TKI (HttpOnly Cookie)"]
        FUT["Ekspansi: CCTV MediaMTX / Mobile"]
    end

    subgraph Z2["Zone 2: Edge & UI Apps"]
        FE["frontend/ Astro 7 (:4321 dev, Vercel / Node SSR)"]
        DA["dashboard/ React 19 (:5173 dev, Caddy :8080)"]
        SH["shared/ catalog.json + contracts.schema.json"]
    end

    subgraph Z3["Zone 3: Backend Trust Boundary (127.0.0.1:3000)"]
        MW["ReqID, Trace(no-query), CORS, CSRF, 64-Shard Limiter, gzip/br, HSTS"]
        MODS["content · media · models3d · iam · inquiries · audit"]
        PLT["config · database · storage · telemetry · http_common"]
    end

    subgraph Z4["Zone 4: Persistensi & Trigger"]
        PG[("PostgreSQL 17 (:5432, 6 schema, 9 migrasi)")]
        ST[("Object Storage: local HMAC atau s3 MinIO / R2")]
        HK["Publish: Webhook -> Railway GraphQL -> Local Shell"]
    end

    PUB --> FE
    ADM --> DA
    FE -->|"GET katalog / POST inquiries"| MW
    DA -->|"REST admin + Origin CSRF"| MW
    FUT -.->|"iam.api_keys (device_cctv)"| MW
    SH -.->|"fallback & check-contracts"| FE & DA
    MW --> MODS --> PLT
    MODS --> PG
    MODS --> ST
    DA -.->|"PUT presigned URL"| ST
    MODS -.->|"sync/publish"| HK
```

### Autentikasi Cookie HttpOnly & Single-Flight Refresh

```mermaid
sequenceDiagram
    autonumber
    participant UI as "Dashboard (React)"
    participant API as "apiFetch (api.ts)"
    participant BE as "tki-api (/api/v1/auth)"
    participant DB as "PostgreSQL (iam)"

    UI->>API: Request paralel A & B
    API->>BE: GET /api/v1/admin/* (tki_access kedaluwarsa)
    BE-->>API: 401 Unauthorized (A & B)
    Note over API: Kedua request berbagi 1 refreshPromise (single-flight)
    API->>BE: POST /api/v1/auth/refresh (cookie tki_refresh, limit 30/mnt)
    BE->>DB: Cek SHA-256 token, family_id, dan token_version
    alt Rotasi valid atau grace window 5 detik
        DB-->>BE: Revoke lama, terbitkan token baru
        BE-->>API: 200 OK + Set-Cookie tki_access & tki_refresh
        API->>BE: Retry A & B (1x saja)
        BE-->>API: 200 OK
    else Reuse token di luar grace window
        DB-->>BE: Revoke seluruh family_id (revoked_at mundur 60s)
        BE-->>API: 401 Unauthorized
        API-->>UI: unauthorizedHandler() -> LoginPage + reset hash
    end
```

### Unggah Media 3 Tahap & Validasi Biner

```mermaid
sequenceDiagram
    autonumber
    participant UI as "MediaPage.tsx"
    participant BE as "tki-media"
    participant DB as "media.assets"
    participant ST as "Local Disk HMAC / S3"

    UI->>BE: 1. POST /api/v1/admin/media/presign-upload
    Note over BE: Strip ;charset, cek MIME whitelist, 0 < size <= 250 MiB
    BE->>DB: INSERT status='pending', expected_size_bytes
    BE-->>UI: asset.id + upload_url (TTL 900s, HMAC + sz=)

    UI->>ST: 2. PUT upload_url (Content-Type cocok, stream biner)
    Note over ST: Verifikasi HMAC + sz= sebelum baca body (anti-OOM) · tolak 409 jika bukan pending
    ST-->>UI: 200 / 201 OK

    UI->>BE: 3. POST /api/v1/admin/media/{id}/complete
    BE->>ST: HEAD size == expected + magic byte 64B (>32 MiB) + cek header tki_bin_v1
    BE->>DB: UPDATE status='active' WHERE id=$1 AND status='pending'
    BE->>DB: INSERT audit.logs (append-only)
    BE-->>UI: 200 OK (aset aktif)
```

### Isolasi 6 Schema PostgreSQL 17 & State Lifecycle

```mermaid
erDiagram
    IAM_USERS ||--o{ IAM_USER_ROLES : "has"
    IAM_ROLES ||--o{ IAM_USER_ROLES : "assigned"
    IAM_USERS ||--o{ IAM_REFRESH_TOKENS : "owns"
    CONTENT_SITE_SETTINGS ||--o{ CONTENT_MARKETING_CONTACTS : "lists"
    CONTENT_CLUSTERS ||--o{ CONTENT_CLUSTER_GALLERY : "gallery"
    CONTENT_CLUSTERS ||--o{ CONTENT_UNITS : "contains"
    CONTENT_FACILITIES ||--o{ CONTENT_DESTINATIONS : "nearby"
    CONTENT_FACILITIES ||--o{ CONTENT_LANDMARKS : "landmarks"
    CONTENT_ARTICLES ||--o{ CONTENT_ARTICLE_BLOCKS : "blocks"
    MODELS3D_MODELS ||--o{ MODELS3D_MODEL_ROOMS : "poses"
    MODELS3D_MODELS ||--|| MODELS3D_MODEL_WALKABLE_GRIDS : "RLE grid"
```

```mermaid
stateDiagram-v2
    direction LR
    [*] --> new: "POST /api/inquiries (consent=true, honeypot kosong)"
    new --> contacted: "PATCH status + PIC valid"
    contacted --> scheduled: "PATCH jadwal kunjungan"
    scheduled --> closed: "PATCH selesai"
    contacted --> closed
    new --> closed

    state "Lifecycle Media" as Media {
        [*] --> pending: "presign-upload"
        pending --> active: "complete (HEAD + magic byte OK)"
        active --> archived: "soft delete (sembunyi dari publik)"
    }
```

### Format Biner Tur 3D (`tki_bin_v1`, Little-Endian)

| Urutan | Ukuran / Tipe | Isi |
| :---: | :--- | :--- |
| 1 | `3 x uint32` (12 byte) | Jumlah verteks (`< 65.536`), jumlah indeks bidang padat, jumlah indeks bidang kaca |
| 2 | `N x (3x int16 + 2x uint16 + 3x uint8 + uint8)` | `XYZ` milimeter, `UV` ternormalisasi, `RGB` warna, `1 byte` kode tipe permukaan (`11-13` atas potongan denah, `14-15` kain, `16-19` normal mobil, `20-22` pohon/daun) |
| 3 | `M x uint16` | Indeks segitiga (solid + kaca) |
| 4 | `K x 3x int16` | Titik selubung cembung (*convex hull*) untuk framing kamera (tidak diperlukan untuk `jalan.bin`) |

> Saat build statis, `frontend/version-media.mjs` menghasilkan versi gzip `.packed.bin`. Browser dengan `DecompressionStream` memuat versi terkompresi terlebih dahulu dengan batas dekompresi aman dan guard header `< 12` byte di `frontend/src/scripts/flora.ts`.

---

## Clearance Keamanan dan Akar Masalah

### Akar Masalah Teknis Utama (Before -> Root Cause -> Fix)

| Area | Sebelum (Gejala / Risiko) | Akar Masalah (Root Cause) | Perbaikan yang Terpasang |
| :--- | :--- | :--- | :--- |
| **JSON Numeric** | Luas unit terkirim string `"46.00"` bukan `46` | `Cargo.toml` memakai feature `rust_decimal` `serde-with-float` (opt-in per field) | Serialisasi float per field + penjaga otomatis di [scripts/check-contracts.mjs](scripts/check-contracts.mjs) |
| **OOM & Replay Upload** | Body besar dibaca sebelum auth; URL presign lama bisa menimpa aset aktif | `local_put_handler` tidak memvalidasi `sz=` di awal dan tidak mengecek `status='pending'` | Verifikasi HMAC + `sz=` pra-body; replay ditolak `409`; `0 byte` -> `400` |
| **File > 32 MiB** | Validasi magic byte dilewati untuk video/mesh besar | Jalur `> 32 MiB` sebelumnya langsung mengembalikan tanpa inspeksi byte | Range read 64 byte (lokal & S3) + cek ketat `actual_size == expected_size` |
| **Timeout Upload** | Upload file 250 MiB putus `408` setelah 30 detik | `TimeoutLayer(30s)` membungkus router storage lokal | Router `/api/v1/storage/local` dipisah: timeout `600s`, limiter `600/mnt`, CSP `sandbox` |
| **Auth Multi-Tab** | Buka 2 tab bersamaan memicu logout massal | Request refresh kedua dianggap token reuse dan mencabut `family_id` | Single-flight `refreshPromise` + grace window 5 dtk; reuse asli memundurkan `revoked_at` 60 dtk -> `401` |
| **Enumerasi & Lockout** | Email terdaftar bisa ditebak; akun terkunci permanen pasca-15 mnt | `is_active` dicek sebelum Argon2id; counter gagal tidak reset saat lockout lewat | Cek `is_active` pasca-Argon2id; cap password `<= 256` & email `<= 254`; limiter terpisah `refresh`/`logout` (`30/mnt`) |
| **Bocor Log & Audit** | Signature `?sig=...` tercatat di log; header `X-Request-ID` bebas diinjeksi | `TraceLayer` default log URI penuh; `request_id` tanpa sanitasi | `make_span_with` log `method` + `uri.path()` saja; `sanitize_request_id_mw` |
| **Data Wipe Admin** | `tki-seed` & simpan form menghapus data suntingan dashboard | `seed` menjalankan `DELETE` & overwrite; form edit menghilangkan field opsional | `tki-seed` default `ON CONFLICT DO NOTHING` (`--force` opt-in); double-option `assigned_to: null` |
| **Race Cache** | Mutasi paralel berpotensi menimpa snapshot katalog dengan data lama | `refresh_cache()` tidak memakai stempel generasi | Lock-free `AtomicU64` + `std::sync::Mutex<u64>` generation stamp di atas `ArcSwap` |
| **Paginasi Timestamp** | Baris duplikat / hilang saat `created_at` sama | Cursor hanya memakai timestamp | Tuple cursor `(created_at, id)` di `audit`, `media`, `inquiries` (kompatibel mundur) |
| **Header Proxy Spoof** | Penyerang memalsukan `CF-Connecting-IP`/`X-Real-IP` di belakang Nginx/Caddy | Header IP dipercaya tanpa mencocokkan topologi | `TRUST_PROXY_HEADER` konsisten di semua limiter (`x-forwarded-for` default; hanya 3 nama sah) |
| **DTO Field Typo** | Payload admin dengan key salah diam-diam diabaikan | Struct request tanpa penolakan field ekstra | `#[serde(deny_unknown_fields)]` di mutasi admin, auth, dan inquiries |

### Matriks Security Header Lintas Lapisan (Apa Adanya)

| Header | `tki-api` (`bins/api/src/lib.rs`) | `vercel.json` (Root Monorepo) | `frontend/vercel.json` (Standalone) | `dashboard/Caddyfile` |
| :--- | :--- | :--- | :--- | :--- |
| `X-Content-Type-Options` | `nosniff` | `nosniff` | `nosniff` | `nosniff` |
| `X-Frame-Options` | `DENY` | `DENY` | `DENY` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | `strict-origin-when-cross-origin` | `strict-origin-when-cross-origin` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | `camera=(), microphone=(), geolocation=()` | `camera=(), microphone=(), geolocation=()` | *(belum diset)* |
| `X-XSS-Protection` | `0` | *(default browser)* | *(default browser)* | *(default browser)* |
| `Content-Security-Policy` | `default-src 'none'; frame-ancestors 'none'` (+`; sandbox` storage lokal) | `frame-ancestors 'none'; base-uri 'self'; object-src 'none'` | `frame-ancestors 'none'; base-uri 'self'; object-src 'none'` | *(belum diset)* |
| `Strict-Transport-Security` | `max-age=31536000` (saat `APP_ENV=production`) | `max-age=31536000` | **`max-age=63072000; includeSubDomains; preload`** | **`max-age=63072000; includeSubDomains; preload`** |
| `X-Robots-Tag` | *(tidak diset)* | *(tidak diset)* | *(tidak diset)* | `noindex, nofollow` |
| `Cache-Control` (Admin/Auth) | `no-store` (admin) | `immutable` untuk `/_astro/*` & `?v=hex16` | `immutable` untuk `/_astro/*` & `?v=hex16` | `immutable` `/assets/*`, `max-age=0` HTML |

### Drift Konfigurasi Terbuka (`diff` Perbaikan yang Disarankan)

```diff
# 1. frontend/.env.example (mencegah /api/api/v1/export/catalog)
- API_URL=http://127.0.0.1:3000/api
+ API_URL=http://127.0.0.1:3000

# 2. frontend/vercel.json & dashboard/Caddyfile (samakan dengan root vercel.json & tki-api)
- Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
+ Strict-Transport-Security: max-age=31536000
```

> **Terkonfirmasi sudah aman:** tautan `/api/docs` pada [AdminShell.tsx](dashboard/src/components/AdminShell.tsx) (baris 310) dan [SettingsPage.tsx](dashboard/src/pages/SettingsPage.tsx) (baris 250) sudah dibungkus `import.meta.env.DEV`, sehingga tidak tampil di build produksi.

### Matriks RBAC (`backend/migrations/0002_iam.sql`)

| Permission | `super_admin` | `editor` | `media_manager` | `sales` | `viewer` | `device_cctv` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `*` (semua izin) | Yes | - | - | - | - | - |
| `content:read` | Yes | Yes | - | Yes | Yes | - |
| `content:write` | Yes | Yes | - | - | - | - |
| `media:read` | Yes | Yes | Yes | - | Yes | - |
| `media:write` | Yes | Yes | Yes | - | - | Yes *(dibatasi `kind`)* |
| `models3d:read` | Yes | Yes | Yes | - | Yes | - |
| `models3d:write` | Yes | - | Yes | - | - | - |
| `inquiries:read` | Yes | - | - | Yes | - | - |
| `inquiries:write` | Yes | - | - | Yes | - | - |
| `audit:read` | Yes | - | - | - | Yes | - |
| `cctv:ingest` | Yes | - | - | - | - | Yes |

### Hasil Load Test Sintetik (`docs/SYNC_BLUEPRINT.md`, 2026-12-26)

| Uji | Dataset | Hasil |
| :--- | :--- | :--- |
| PG17 `EXPLAIN ANALYZE` `content.articles` | `1.012` artikel, `103` klaster, `107` unit, `1.000` aset | `Index Scan idx_content_articles_published_date`: **0,065 ms** (`shared hit=14`) |
| PG17 `EXPLAIN ANALYZE` `inquiries.inquiries` | Index `idx_inquiries_created_desc` | `Index Only Scan`: **0,086 ms** (`shared hit=1`) |
| API debug `/api/articles?limit=12&offset=0` | `tki-api` debug build | **33,4 ms** (`4.780 B`) |
| API debug `/api/articles?limit=12&offset=984` | `tki-api` debug build | **36,4 ms** (`4.771 B`) |
| API debug `/api/clusters?limit=24&offset=0` | `tki-api` debug build | **56,5 ms** (`31.189 B`) |
| API debug `/api/v1/export/catalog` (cold) | `tki-api` debug build | **824,6 ms** (`737.512 B`) |
| Build Astro SSG penuh | `1.012` artikel + `103` klaster | **7,68 s** build (**10,80 s** wall) &#183; **1.130 HTML** |

> [!WARNING]
> **Clearance Hak Cipta Foto Fasilitas:** [docs/FASILITAS.md](docs/FASILITAS.md) mencatat bahwa 6 foto pihak ketiga di `frontend/public/images/fasilitas/` (`borma.webp`, `griya.webp`, `kantor-pos.webp`, `rs-maranatha.webp`, `samsat-margaasih.webp`, `talenta-school.webp`) belum terkonfirmasi izin komersialnya untuk semua foto. Verifikasi izin atau ganti dengan dokumentasi internal TKI sebelum publikasi penuh.

---

## Matriks Deployment dan Perbandingan Opsi

| **Deployment Aktif** | **Railway (Dinamis, aktif saat ini)** | Alternatif: On-Prem Docker (`compose.prod.yaml`) | Alternatif: Lokal Bare-Metal / Vercel Statis |
| :--- | :--- | :--- | :--- |
| **Website Publik** | Astro SSR (`ASTRO_OUTPUT=server`, `@astrojs/node` standalone) + `middleware.ts` TTL `3 dtk` (perubahan konten langsung tampil tanpa rebuild statis) | Build statis di Nginx/Caddy atau Node SSR | `astro dev` lokal atau Vercel statis ([vercel.json](vercel.json), rewrite `/api/*` -> Railway) |
| **Dashboard Admin** | `dashboard/Dockerfile` (`caddy:2-alpine` `:8080`, proxy `/api/*` -> `https://backend-tki-production.up.railway.app`) | `dashboard/Dockerfile` dengan HTTPS di depan Caddy | `vite` `:5173` lokal |
| **Backend API** | Railway container (`backend/Dockerfile` + `cargo-chef`) -> `https://backend-tki-production.up.railway.app` | `BIND_HOST=127.0.0.1:3000`, UID `10001`, `cap_drop: [ALL]` | `127.0.0.1:3000` lokal |
| **Database** | Railway PostgreSQL 17 | `postgres:17-alpine` (volume dedicated) | PG17 portable / lokal (Supabase txn pool `6543`: `DB_STATEMENT_CACHE_CAPACITY=0`) |
| **Object Storage** | `STORAGE_BACKEND=local` / S3-compatible (R2) via env | MinIO (`RELEASE.2025-04-22T22-12-26Z`) + `minio-init` atau `local` | `./data/objects` (`local`) |
| **Pemicu Publish** | `refresh_cache()` langsung terasa di SSR; `RAILWAY_DEPLOY_TOKEN` + `SERVICE_ID` + `ENV_ID` untuk redeploy bila perlu (mis. data tur 3D build-time) | `LOCAL_BUILD_COMMAND` / `DEPLOY_WEBHOOK_URL` | `LOCAL_BUILD_COMMAND` (manual) |
| **Risiko Utama** | Pastikan same-site cookie (`O2`) bila domain dashboard & backend berbeda | Wajib `chown -R 10001:10001` & backup disk RAID | Tidak cocok untuk trafik publik (mode lokal) |

> [!TIP]
> **Urutan rolling deploy:** selalu deploy **backend lebih dulu** sebelum dashboard baru, karena DTO request backend memakai `#[serde(deny_unknown_fields)]` dan akan menolak field baru jika backend tertinggal.

---

## Referensi Lengkap (Atlas Repositori)

Seluruh tabel ensiklopedis di bawah ini dirapikan ke dalam `<details>` agar halaman tetap nyaman dipindai sambil menyimpan 100% detail teknis.

<details>
<summary><strong>1. Crate Rust, Binary, Limiter 64-Shard, dan Middleware Backend (11 crate + 6 bin)</strong></summary>

Workspace [backend/Cargo.toml](backend/Cargo.toml): `edition = "2021"`, `rust-version = "1.89"`, `unsafe_code = "forbid"`, Clippy `deny`: `all`, `unwrap_used`, `expect_used`, `panic`, `clone_on_ref_ptr`, `inefficient_to_string`, `let_underscore_must_use`.

| Path | Tipe | Berkas | LOC | Peran |
| :--- | :--- | :---: | :---: | :--- |
| `backend/bins/api/src/main.rs` | bin (`tki-api`) | 1 | 142 | Bootstrap tracing, config, PG pool, migrasi, storage, graceful shutdown |
| `backend/bins/api/src/lib.rs` | lib | 1 | 914 | Router Axum, CORS, CSRF origin guard, rate limiter, HSTS/CSP, sync publish, watcher |
| `backend/bins/api/src/openapi.rs` | mod | 1 | 108 | Spesifikasi `utoipa` OpenAPI + Scalar UI |
| `backend/bins/api/tests/api_e2e.rs` | test | 1 | 2.365 | 14 skenario e2e in-memory tanpa PG live |
| `backend/bins/api/examples/local_bench.rs` | example | 1 | 790 | Benchmark lokal |
| `backend/bins/seed/src/main.rs` | bin (`tki-seed`) | 1 | 1.987 | Seeder non-destruktif (`--force` opt-in), parse label unit, bootstrap admin |
| `backend/crates/modules/content/` | crate | 5 | 6.420 | CRUD 15+ entitas, cache `ArcSwap` + generation stamp, export katalog, `sync_state` |
| `backend/crates/modules/media/` | crate | 5 | 1.742 | Presign, anti-replay `PUT`, Range `206`, magic byte 64B & `tki_bin_v1`, router lokal HMAC |
| `backend/crates/modules/models3d/` | crate | 5 | 1.457 | Model 3D, room pose (`<= 64`), walkable RLE (`<= 512 KiB`), metadata (`<= 64 KiB`), publish/unpublish |
| `backend/crates/modules/iam/` | crate | 5 | 1.336 | Argon2id, JWT HS256 (`token_version`), refresh family + grace 5 dtk, RBAC, API keys |
| `backend/crates/modules/inquiries/` | crate | 5 | 966 | Submit publik (`honeypot`, `consent`), validasi PIC, unassign double-option, analytics WIB |
| `backend/crates/modules/audit/` | crate | 4 | 286 | Log aktivitas admin append-only, cursor `(created_at, id)` |
| `backend/crates/platform/storage/` | crate | 3 | 962 | Trait `ObjectStorage`: `local` (atomic temp file, HMAC+`sz=`) dan `s3` (`rusty-s3`, `native-tls`) |
| `backend/crates/platform/http_common/` | crate | 5 | 708 | `RateLimiter` (`SHARD_COUNT=64`, `SHARD_MAX_BUCKETS=1024`, cap `65.536`, prune `1s`), `AppError`, validator |
| `backend/crates/platform/config/` | crate | 1 | 591 | Parsing & validasi 39 env var, tolak secret placeholder di produksi |
| `backend/crates/platform/database/` | crate | 1 | 75 | Pool SQLx PG17, `statement_timeout`, `statement_cache_capacity`, auto-migrasi |
| `backend/crates/platform/telemetry/` | crate | 1 | 25 | Konfigurasi `tracing-subscriber` |

</details>

<details>
<summary><strong>2. Whitelist Upload MIME & Prefix Penyimpanan (media/src/domain.rs)</strong></summary>

Parameter seperti `; charset=utf-8` di-strip sebelum validasi.

| `AssetKind` | Folder Prefix | MIME yang Diizinkan |
| :--- | :--- | :--- |
| `image`, `hero`, `floorplan`, `model3d_texture` | `images/`, `heroes/`, `floorplans/`, `models3d/textures/` | `image/webp`, `image/png`, `image/jpeg`, `image/avif` |
| `video`, `cctv_clip` | `videos/`, `cctv/clips/` | `video/mp4`, `video/webm`, `video/quicktime` |
| `pdf` | `brochures/` | `application/pdf` |
| `model3d_mesh` | `models3d/meshes/` | `application/octet-stream`, `model/gltf-binary`, `model/gltf+json` |
| `model3d_packed` | `models3d/meshes/` | `application/octet-stream`, `application/gzip` |
| `other` | `other/` | Format `type/subtype` valid (`<= 120` char, tanpa `\0`), **memblokir** `text/html`, `image/svg+xml`, `image/svg`, `application/javascript`, `text/javascript`, `application/xhtml+xml`, `application/xhtml`, `application/xml`, `text/xml`, `text/css`, `application/x-shockwave-flash` |

</details>

<details>
<summary><strong>3. Permukaan API Lengkap, Rate Limit, & Urutan Publish</strong></summary>

**Rate Limiter 64-Shard & Timeout:**

| Cakupan | Kuota | Window | Timeout |
| :--- | :---: | :---: | :---: |
| Global `/api/*` (JSON) | `120` req/IP | `60` dtk | `30` dtk |
| Storage lokal `/api/v1/storage/local/*` | `600` req/IP | `60` dtk | `600` dtk |
| `POST /api/inquiries` | `5` req/IP | `60` dtk | `30` dtk |
| `POST /api/v1/auth/login` | `10` req/IP | `60` dtk | `30` dtk |
| `POST /api/v1/auth/refresh` & `/logout` | `30` req/IP | `60` dtk | `30` dtk |
| `/api/docs` & `/api-docs/openapi.json` (dev) | `120` req/IP | `60` dtk | n/a |

**Endpoint Publik:**

| Method | Path | Keterangan |
| :---: | :--- | :--- |
| `GET` | `/api/`, `/api/health`, `/api/ready` | Info, liveness HTTP, readiness (`database`, `storage`, `cache`, `storageBackend`) |
| `GET` | `/api/site`, `/api/facilities`, `/api/clusters`, `/api/clusters/{slug}`, `/api/clusters/{slug}/units/{unit}` | Katalog publik (`ArcSwap`) |
| `GET` | `/api/articles`, `/api/articles/{slug}`, `/api/brochures`, `/api/videos` | Publikasi & materi |
| `GET` | `/api/destinations`, `/api/landmarks`, `/api/faqs`, `/api/redirects` | Lokasi sekitar, FAQ, redirect |
| `GET` | `/api/handover-chapters`, `/api/estate-gallery`, `/api/page-heroes`, `/api/map-pins`, `/api/page-sections` | Bagian dinamis halaman |
| `GET` | `/api/v1/export/catalog` | Snapshot penuh Astro build/SSR |
| `GET` | `/api/v1/models3d`, `/api/v1/models3d/{slug}` | Model 3D published |
| `POST` | `/api/inquiries` | Kirim prospek (`201`, wajib `consent: true`, honeypot `website` kosong) |
| `PUT`/`GET` | `/api/v1/storage/local/object/{*key}` | Signed HMAC upload/download (`STORAGE_BACKEND=local`) |
| `GET` | `/api/v1/storage/local/public/{*key}` | Aset aktif publik (`Range/206`, PDF `inline`, CSP `sandbox`) |

**Endpoint Auth & Admin (`/api/v1/...`, `Cache-Control: no-store`):**

| Kelompok | Routes | Izin |
| :--- | :--- | :--- |
| Auth | `POST /auth/login`, `/refresh`, `/logout`, `GET /auth/me` | Publik / Cookie |
| Konten & Sync | `PUT /admin/site`, `POST /admin/cache/refresh`, `GET /admin/sync/state`, `POST /admin/sync/publish` | `content:read` / `write` |
| Marketing | `POST /admin/marketing-contacts`, `DELETE /admin/marketing-contacts/{id}` | `content:write` |
| Klaster & Unit | `CRUD /admin/clusters`, `/clusters/{id}`, `PUT .../gallery`, `POST/DELETE .../gallery/items`, `CRUD .../units` | `content:read` / `write` |
| Artikel & Fasilitas | `CRUD /admin/articles`, `CRUD /admin/facilities` | `content:read` / `write` |
| Dinamis | `CRUD /admin/faqs`, `brochures`, `videos`, `destinations`, `landmarks`, `handover-chapters`, `estate-gallery`, `page-heroes`, `map-pins`, `page-sections`, `redirects` | `content:read` / `write` |
| Media | `GET /admin/media`, `POST .../presign-upload`, `GET/DELETE .../{id}`, `POST .../{id}/complete`, `GET .../{id}/download-url` | `media:read` / `write` |
| Tur 3D | `GET/POST /admin/models3d`, `GET/PATCH/DELETE .../{id}`, `POST .../publish`, `.../unpublish`, `PUT .../rooms`, `.../walkable` | `models3d:read` / `write` |
| Pesan & Audit | `GET /admin/inquiries`, `PATCH .../{id}`, `GET /admin/users`, `GET /admin/dashboard/stats`, `GET /admin/audit-logs` | `inquiries:*` / `audit:read` |

**Urutan `POST /api/v1/admin/sync/publish`:** refresh cache `ArcSwap` -> `DEPLOY_WEBHOOK_URL` (`POST`, 10s) -> `RAILWAY_DEPLOY_TOKEN` + `SERVICE_ID` + `ENV_ID` (GraphQL, 15s) -> `LOCAL_BUILD_COMMAND` (`pwsh`/`sh -c`). Watcher otomatis (`AUTO_PUBLISH_DEBOUNCE_SECS > 0`, maks `3600`) **hanya aktif** untuk webhook atau Railway (bukan `LOCAL_BUILD_COMMAND`).

</details>

<details>
<summary><strong>4. Inventaris 9 Migrasi SQL PostgreSQL 17 (753 LOC)</strong></summary>

| Migrasi | Objek Utama |
| :--- | :--- |
| `0001_init_schemas.sql` | 6 schema (`iam`, `media`, `models3d`, `content`, `inquiries`, `audit`) + helper `tki_set_updated_at()` |
| `0002_iam.sql` | `iam.users`, `iam.roles` (+6 seed role), `iam.user_roles`, `iam.refresh_tokens`, `iam.api_keys` |
| `0003_media.sql` | `media.assets` + index `(kind, status)` dan `created_at DESC` |
| `0004_models3d.sql` | `models3d.models`, `models3d.model_rooms`, `models3d.model_walkable_grids` |
| `0005_content.sql` | `site_settings`, `marketing_contacts`, `clusters`, `cluster_gallery`, `units`, `facilities`, `destinations`, `landmarks`, `articles`, `article_blocks`, `brochures`, `videos` |
| `0006_inquiries.sql` | `inquiries.inquiries` + index `(status, created_at)` |
| `0007_audit.sql` | `audit.logs` + index `created_desc` & `resource` |
| `0008_security_hardening.sql` | Index `idx_iam_refresh_tokens_family_id`, kolom lockout & `family_id` |
| `0009_sync_and_hardening.sql` | `token_version`, unique `LOWER(email)`, `CHECK` positif `models3d` & `failed_login_count`, `chk_media_active_has_size`, kolom baru `content.*`, 8 tabel dinamis (`handover_chapters`, `estate_gallery`, `page_heroes`, `map_pins`, `faqs`, `page_sections`, `redirects`, `sync_state`), index `idx_content_articles_published_date` & `idx_inquiries_created_desc`, trigger immutable `trg_audit_logs_immutable` |

</details>

<details>
<summary><strong>5. Seluruh 39 Variabel Lingkungan Backend + 7 Frontend/Dashboard</strong></summary>

| Kelompok | Variabel | Default | Catatan |
| :--- | :--- | :--- | :--- |
| Server | `APP_ENV`, `HOST`, `PORT` | `development`, `127.0.0.1`, `3000` | Di container pakai `HOST=0.0.0.0` |
| CORS / Proxy | `FRONTEND_ORIGIN` | `localhost/127.0.0.1` `:4321,:5173` | Origin tanpa path, pisah koma |
| CORS / Proxy | `TRUST_PROXY`, `TRUST_PROXY_HEADER` | `false`, `x-forwarded-for` | Hanya `x-forwarded-for`, `x-real-ip`, `cf-connecting-ip` |
| Docs / Body | `ENABLE_API_DOCS`, `MAX_JSON_BODY_BYTES` | `!is_production()`, `2097152` | Rentang JSON `1024..=52428800` |
| Publish | `DEPLOY_WEBHOOK_URL` | *(kosong)* | Opsi 1 (HTTP/HTTPS tervalidasi) |
| Publish | `RAILWAY_DEPLOY_TOKEN`, `RAILWAY_WEBSITE_SERVICE_ID`, `RAILWAY_WEBSITE_ENV_ID` | *(kosong)* | Opsi 2 (wajib lengkap bertiga) |
| Publish | `LOCAL_BUILD_COMMAND`, `AUTO_PUBLISH_DEBOUNCE_SECS` | *(kosong)*, `0` | Debounce maks `3600` (webhook/Railway saja) |
| Database | `DATABASE_URL` | `postgres://tki:...@127.0.0.1:5432/tki` | Wajib ganti di produksi |
| Database | `DB_MAX_CONNECTIONS`, `DB_MIN_CONNECTIONS` | `10`, `1` | `min <= max`, `max >= 1` |
| Database | `DB_ACQUIRE_TIMEOUT_SECS`, `DB_IDLE_TIMEOUT_SECS`, `DB_MAX_LIFETIME_SECS` | `10`, `300`, `1800` | Pengaturan pool |
| Database | `DB_STATEMENT_TIMEOUT_MS`, `DB_STATEMENT_CACHE_CAPACITY`, `DB_RUN_MIGRATIONS` | `15000`, `100`, `true` | Cache `0` untuk Supavisor `6543`; timeout `0` untuk migrasi berat |
| Storage | `STORAGE_BACKEND`, `LOCAL_STORAGE_DIR`, `LOCAL_STORAGE_SIGNING_SECRET`, `PUBLIC_BASE_URL` | `local`, `./data/objects`, dev default, `http://127.0.0.1:{PORT}` | Linux Docker wajib `chown -R 10001:10001` |
| Storage S3 | `S3_BUCKET`, `S3_REGION`, `S3_FORCE_PATH_STYLE`, `S3_ENDPOINT`, `S3_PUBLIC_URL`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | `tki-assets`, `us-east-1`, `true`, *(kosong)* | R2: region `auto`, path-style `false` |
| Presign | `PRESIGN_UPLOAD_TTL_SECS`, `PRESIGN_DOWNLOAD_TTL_SECS`, `MAX_UPLOAD_BYTES` | `900`, `900`, `262144000` | 15 mnt / 250 MiB |
| Auth | `JWT_SECRET`, `JWT_ISSUER`, `JWT_ACCESS_TTL_SECS`, `REFRESH_TOKEN_TTL_DAYS` | dev default, `tki-backend`, `900`, `30` | Wajib acak `>= 32` byte di produksi |
| Seeder | `CATALOG_FILE`, `FRONTEND_PUBLIC_DIR`, `INTERIOR_TS_FILE`, `WALKABLE_JSON_FILE` | `../shared/catalog.json`, `../frontend/...` | Relatif dari CWD `tki-seed` |
| Bootstrap | `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_PASSWORD` | *(kosong)* | Sandi 12-256 byte; kosongkan pasca-seed |
| Frontend | `API_URL`, `DEV_API_ORIGIN`, `SITE_URL`, `ASTRO_OUTPUT` | *(kosong)*, `:3000`, `tamankopoindah.co.id`, `static` | `API_URL` **tanpa `/api`** |
| Dashboard | `VITE_API_BASE_URL`, `API_PROXY_TARGET`, `PORT` | *(kosong)*, Railway, `8080` | Kosongkan `VITE_API_BASE_URL` saat pakai proxy |

</details>

<details>
<summary><strong>6. Peta Berkas Frontend (19 halaman, 32 komponen, 8 skrip, 9 data) & Dashboard (12 halaman)</strong></summary>

- **Halaman Astro (`frontend/src/pages/`):** `index.astro`, `404.astro`, `brosur.astro`, `peta.astro`, `sitemap.xml.ts`, `hunian/index.astro`, `komersial/index.astro`, `katalog/index.astro`, `cluster/[slug].astro`, `faq/index.astro`, `kontak/index.astro`, `berita/{index,[slug],hal/[page],kategori/[slug]}.astro`, `galeri/{index,hal/[page]}.astro`, `pengelolaan/{index,[slug]}.astro`.
- **Komponen Astro/React (`frontend/src/components/`):** `AreaGallery`, `AreaMap`, `BrochureActions`, `ChoicePicker`, `ClusterRail`, `CommunityPhotos`, `CompareHomes`, `ContactForm.tsx`, `DeferredSource`, `FacilityDirectory`, `FaqSection`, `FilmRoom`, `FloraButton`, `FloraTour`, `GalleryControls`, `HomeNavigation`, `ImageViewer`, `InkText`, `NewsArchive`, `OfficeMap`, `PageHero`, `ParkWalk`, `Photo`, `PhotoPanels`, `PlanViewer`, `PropertyHero`, `RailControls`, `ReadingList`, `SiteFooter`, `SoldBadge`, `UnitDirectory`, `WhatsApp`.
- **Skrip Klien (`frontend/src/scripts/`):** `flora.ts`, `gallery-gestures.ts`, `inline-video.ts`, `live-sync.ts`, `mesh.ts`, `room-walk.ts`, `scroll-reveal.ts`, `smooth-scroll.ts`.
- **Modul Data (`frontend/src/data/`):** `source.ts`, `estate.ts`, `navigation.ts`, `brochures.ts`, `films.ts`, `heroes.ts`, `places.ts`, `interior.ts`, `walkable.json`.
- **Dashboard (`dashboard/src/`):** Pages (`OverviewPage`, `ClustersPage`, `FacilitiesPage`, `ArticlesPage`, `ResourcesPage`, `SiteContentPage`, `MediaPage`, `Models3dPage`, `InquiriesPage`, `AuditPage`, `SettingsPage`, `LoginPage`), Components (`AdminShell`, `AdminModal`, `AdminPrimitives`, `AssetPickerModal`, `GuidedFlowModal`), Lib (`api.ts`, `admin-context.tsx`, `types.ts`).

</details>

<details>
<summary><strong>7. Katalog Lengkap, Video (59,48 MB), Brosur (44,95 MB), & 9 Enum Kontrak</strong></summary>

**12 Artikel Awal (`shared/catalog.json`):**

| Tanggal | Kategori | Slug | Baca |
| :--- | :--- | :--- | :---: |
| `2025-02-17` | Kabar kawasan | `kirab-budaya-cap-go-meh-di-kabupaten-bandung-disambut-meriah` | 2 mnt |
| `2024-10-29` | Kabar kawasan | `sampurasun-wargi-margaasih` | 2 mnt |
| `2024-10-23` | Panduan hunian | `alasan-pentingnya-sertifikat-hak-milik` | 2 mnt |
| `2024-10-23` | Inspirasi | `ciptakan-rumah-impian-dalam-gaya-hidup-modern` | 2 mnt |
| `2024-10-23` | Inspirasi | `desain-interior-perumahan-taman-kopo-indah` | 2 mnt |
| `2024-10-23` | Panduan hunian | `kriteria-perumahan-ideal` | 2 mnt |
| `2024-10-23` | Inspirasi | `merawat-rumah-sebagai-investasi-jangka-panjang` | 3 mnt |
| `2024-10-23` | Panduan hunian | `miliki-hunian-yang-tepat-panduan-memilih-rumah-impian` | 5 mnt |
| `2024-10-23` | Panduan hunian | `pilih-mana-sewa-vs-beli-rumah` | 3 mnt |
| `2024-10-23` | Inspirasi | `tips-renovasi-rumah-untuk-hemat-anggaran` | 3 mnt |
| `2024-10-23` | Panduan hunian | `tren-perumahan-saluran-kabel-bawah-tanah` | 2 mnt |
| `2024-10-23` | Panduan hunian | `waktunya-beralih-ke-hunian-terbaik-di-taman-kopo-indah` | 2 mnt |

**6 Video MP4 (`59,48 MB`):** `kawasan.mp4` (`33,78 MB`, 02:21 ber-audio), `lingkungan.mp4` (`6,58 MB`), `taman.mp4` (`6,18 MB`), `hunian.mp4` (`5,76 MB`), `akses.mp4` (`4,16 MB`), `tradepoint.mp4` (`3,02 MB`, 17 dtk chapter 0/9/13).

**6 Brosur PDF (`44,95 MB`):** `peta-kawasan.pdf` (`15,32 MB`), `verona.pdf` (`10,74 MB`, catatan: nama berbeda dari unit `alpine`), `pinewood.pdf` (`7,43 MB`), `gardenville.pdf` (`6,46 MB`), `gardenville-lipat.pdf` (`3,75 MB`), `gardenville-ringkas.pdf` (`1,25 MB`).

**9 Enum `shared/contracts.schema.json`:** `clusterCategory` (`residential`, `commercial`), `inquiryRequest` (`visit`, `brochure`, `general`), `inquiryStatus` (`new`, `contacted`, `scheduled`, `closed`), `articleBlockType` (`paragraph`, `heading`), `brochureEdition` (`main`, `print`, `map`), `assetKind` (10 jenis), `assetStatus` (`pending`, `active`, `archived`), `model3dKind` (`house`, `floor`, `open_house`, `street`), `model3dFormat` (`tki_bin_v1`, `glb`, `gltf`).

</details>

<details>
<summary><strong>8. Inventaris 28 Skrip Otomasi & Pipeline 3D (scripts/)</strong></summary>

- **Audit & validasi (4):** `check-contracts.mjs`, `check-site.mjs`, `check-tour.mjs`, `audit-assets.mjs`.
- **Foto & video (5):** `photos.json`, `prepare-photos.mjs`, `prepare-videos.mjs`, `prepare-covers.mjs`, `build-responsive-images.mjs`.
- **Blender 5.1 / Embree / SketchUp 3D (15):** `prepare-flora.py`, `read-gardenville.py`, `prepare-gardenville.py`, `gardenville-props.py`, `gardenville-street.py`, `gardenville-materials.py`, `gardenville-sky.py`, `garden_plans.py`, `garden_trees.py`, `flora_interiors.py`, `interior_details.py`, `cloth_normals.py`, `bake-flora.py`, `open-house.py`, `walkable.py`.
- **Tekstur 3D Node.js (4):** `flora-textures.mjs`, `gardenville-detail.mjs`, `gardenville-foliage.mjs`, `gardenville-sky.mjs`.

</details>

---

## Runbook, Verifikasi, dan Troubleshooting

### Perintah Pemeriksaan Penuh

```powershell
npm run check:contracts      # Paritas enum, serialisasi float, XSS sinks, em-dash, fallback estate
npm run check                # contracts + astro check + tsc --noEmit + clippy -D warnings
npm run test                 # cargo test --workspace (backend)
npm run build                # Build frontend + dashboard + binary rilis Rust
node scripts/check-site.mjs  # Validasi HTML & tautan frontend/dist
node scripts/check-tour.mjs  # Validasi model & walkable tur 3D (uji API jika API_URL diisi)
```

### Backup & Restore On-Premise

```bash
# Backup PostgreSQL harian
docker exec tki-postgres pg_dump -U tki -d tki -Fc > /mnt/data/tki/backups/tki-$(date +%F).dump

# Restore PostgreSQL
docker exec -i tki-postgres pg_restore -U tki -d tki --clean --if-exists < /mnt/data/tki/backups/tki-YYYY-MM-DD.dump

# Backup object storage (local / MinIO)
rsync -av /mnt/data/tki/objects/ /mnt/data/tki/backups/objects/
mc mirror --overwrite local/tki-assets /mnt/data/tki/backups/objects
```

### Matriks Troubleshooting

| Gejala | Penyebab Umum | Tindakan |
| :--- | :--- | :--- |
| `/api/ready` mengembalikan `503` | `database=error`, `storage=error`, atau `cache=warming` | Cek `DATABASE_URL`/PG, akses disk/bucket S3, dan jalankan `tki-seed` |
| Astro menampilkan katalog lama/lokal | `API_URL` berakhiran `/api` atau backend belum siap | Set `API_URL=http://127.0.0.1:3000` (tanpa `/api`) |
| `EACCES` di volume Linux Docker | Folder dibuat sebagai `root:root`, container berjalan UID `10001` | `sudo chown -R 10001:10001 /mnt/data/tki/objects` |
| `link.exe not found` di Windows | Toolchain default MSVC tanpa Build Tools | Tambah `+stable-x86_64-pc-windows-gnu` setelah `cargo` |
| `tki-api.exe` Access denied | Proses lama mengunci binary | Hentikan proses `tki-api.exe` lama sebelum rebuild/test |
| Login dashboard gagal di prod | Cross-site cookie `*.vercel.app` vs `*.up.railway.app` | Pasang proxy `/api/*` satu origin + cek `FRONTEND_ORIGIN` |
| Form kontak hanya buka draf WA/email | `POST /api/inquiries` gagal atau kena limit `5/mnt/IP` | Cek rewrite `/api/*`, respons API, dan log proxy |
| Publish sukses tapi situs tetap lama | Hook belum diisi atau `last_publish_status: "error"` | Periksa `last_publish_error` di respons `/api/v1/admin/sync/publish` |

### Catatan Ekspansi Masa Depan (Control Plane vs Media Plane)

Sesuai [backend/docs/ARCHITECTURE.md](backend/docs/ARCHITECTURE.md), jangan pernah melakukan transcoding RTSP/H.264/H.265 di dalam proses `tki-api`. Gunakan **MediaMTX** sebagai container terpisah (WebRTC/WHEP & LL-HLS) dan tambahkan crate modul `cctv` sebagai control plane (`POST /api/v1/auth/mediamtx`, sinkronisasi kamera, event gerak terpartisi bulanan, dan klip di `media.assets` dengan `kind = 'cctv_clip'`).

---

## Dokumentasi & Status Git

- **README Aplikasi (standalone-ready):** [frontend/README.md](frontend/README.md) (`website-tki`) &#183; [dashboard/README.md](dashboard/README.md) (`dashboard-tki`) &#183; [backend/README.md](backend/README.md) (`backend-tki`, memuat preview skema API & kolom DB PG17)
- **Dokumen Monorepo:** [docs/SYNC_BLUEPRINT.md](docs/SYNC_BLUEPRINT.md) &#183; [docs/FLORA.md](docs/FLORA.md) &#183; [docs/ASET.md](docs/ASET.md) &#183; [docs/FASILITAS.md](docs/FASILITAS.md) &#183; [docs/VIDEO.md](docs/VIDEO.md)
- **Dokumen Backend:** [backend/docs/ARCHITECTURE.md](backend/docs/ARCHITECTURE.md) &#183; [backend/docs/DEMO.md](backend/docs/DEMO.md) &#183; [backend/docs/LOCAL_AND_ONPREM.md](backend/docs/LOCAL_AND_ONPREM.md)
- **Status Git:** commit dokumentasi hanya menyertakan keempat `README.md` beserta 6 tangkapan layar WebP (`frontend/docs/screenshots/*.webp` dan `dashboard/docs/screenshots/login.webp`, total `672 KB`); `backend/.env` terabaikan `.gitignore` dan perubahan kode/config lokal lain belum di-push sampai ditinjau terpisah.

<div align="center">
  <sub>TAMAN KOPO INDAH V &#183; <code>tamankopoindah5</code> &#183; UNLICENSED</sub><br>
  <a href="https://github.com/greenlifehouse325-ai/website-tki">website-tki</a> &#183;
  <a href="https://github.com/greenlifehouse325-ai/dashboard-tki">dashboard-tki</a> &#183;
  <a href="https://github.com/greenlifehouse325-ai/backend-tki">backend-tki</a>
</div>
