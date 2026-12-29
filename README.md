<div align="center">

<img src="frontend/public/brand/tki-mark.webp" width="84" alt="Logo Taman Kopo Indah V">

# Taman Kopo Indah V

**Bandung Selatan &#183; Monorepo `tamankopoindah5`**

Referensi teknis, peta arsitektur, inventaris aset, log audit akar masalah, dan status clearance repositori apa adanya.

<p>
  <img alt="Astro 7.5" src="https://img.shields.io/badge/Astro-7.5-173026?style=flat-square&amp;logo=astro&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-173026?style=flat-square&amp;logo=react&amp;logoColor=61DAFB&amp;labelColor=0D1B16">
  <img alt="Vite 6.3" src="https://img.shields.io/badge/Vite-6.3-173026?style=flat-square&amp;logo=vite&amp;logoColor=BD34FE&amp;labelColor=0D1B16">
  <img alt="Tailwind CSS 4.1" src="https://img.shields.io/badge/Tailwind-4.1-173026?style=flat-square&amp;logo=tailwindcss&amp;logoColor=38BDF8&amp;labelColor=0D1B16">
  <img alt="Rust 1.89+" src="https://img.shields.io/badge/Rust-1.89%2B-8E5528?style=flat-square&amp;logo=rust&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="Axum 0.8" src="https://img.shields.io/badge/Axum-0.8-1F4A36?style=flat-square&amp;labelColor=0D1B16">
  <img alt="PostgreSQL 17" src="https://img.shields.io/badge/PostgreSQL-17-274E6E?style=flat-square&amp;logo=postgresql&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="SQLx 0.8" src="https://img.shields.io/badge/SQLx-0.8-274E6E?style=flat-square&amp;labelColor=0D1B16">
  <img alt="Docker Compose" src="https://img.shields.io/badge/Docker-Compose-274E6E?style=flat-square&amp;logo=docker&amp;logoColor=2496ED&amp;labelColor=0D1B16">
  <img alt="UNLICENSED" src="https://img.shields.io/badge/License-UNLICENSED-5E2B2B?style=flat-square&amp;labelColor=0D1B16">
</p>

<p>
  <img alt="Backend Tests" src="https://img.shields.io/badge/Tests-32%2F32%20Passed-2E7D4F?style=flat-square&amp;labelColor=13221C">
  <img alt="Clippy" src="https://img.shields.io/badge/Clippy-0%20Warnings-2E7D4F?style=flat-square&amp;labelColor=13221C">
  <img alt="Unsafe Code" src="https://img.shields.io/badge/unsafe__code-forbid-2E7D4F?style=flat-square&amp;labelColor=13221C">
  <img alt="Security Audit" src="https://img.shields.io/badge/Code%20Security%20Fixes-33%2F33-2E7D4F?style=flat-square&amp;labelColor=13221C">
  <img alt="OPS Backlog" src="https://img.shields.io/badge/OPS%20%26%20UU%20PDP-6%20Open-B57A42?style=flat-square&amp;labelColor=13221C">
  <img alt="Node" src="https://img.shields.io/badge/Node-26.15.0-3B6E4A?style=flat-square&amp;labelColor=13221C">
</p>

<p>
  <a href="#1-ringkasan-eksekutif-dan-tujuan-clearance">Clearance</a> &#183;
  <a href="#2-galeri-visual-proyek">Galeri</a> &#183;
  <a href="#3-peta-arsitektur-dan-aliran-data">Arsitektur</a> &#183;
  <a href="#4-status-audit-dan-penjelasan-akar-masalah">Audit &amp; Akar Masalah</a> &#183;
  <a href="#5-inventaris-katalog-dan-aset">Katalog &amp; Aset</a> &#183;
  <a href="#6-backend-rust-tki-api-dan-tki-seed">Backend</a> &#183;
  <a href="#7-skema-database-postgresql-17">Database</a> &#183;
  <a href="#8-permukaan-api-lengkap-dan-rate-limit">API</a> &#183;
  <a href="#9-website-publik-frontend-astro-dan-tur-3d">Frontend</a> &#183;
  <a href="#10-dashboard-admin-react-vite">Dashboard</a> &#183;
  <a href="#11-pipeline-skrip-dan-aset-3d">Skrip &amp; 3D</a> &#183;
  <a href="#12-konfigurasi-env-dan-deployment">Env &amp; Deploy</a> &#183;
  <a href="#13-panduan-menjalankan-verifikasi-dan-troubleshooting">Runbook</a> &#183;
  <a href="#14-kondisi-git-dan-drift-terbuka">Status Git</a>
</p>

<img src="frontend/public/heroes/beranda.1920.webp" alt="Kawasan Taman Kopo Indah V Bandung Selatan" width="100%">

</div>

---

## Daftar Isi

- [1. Ringkasan Eksekutif dan Tujuan Clearance](#1-ringkasan-eksekutif-dan-tujuan-clearance)
- [2. Galeri Visual Proyek](#2-galeri-visual-proyek)
- [3. Peta Arsitektur dan Aliran Data](#3-peta-arsitektur-dan-aliran-data)
- [4. Status Audit dan Penjelasan Akar Masalah](#4-status-audit-dan-penjelasan-akar-masalah)
- [5. Inventaris Katalog dan Aset](#5-inventaris-katalog-dan-aset)
- [6. Backend Rust (`tki-api` dan `tki-seed`)](#6-backend-rust-tki-api-dan-tki-seed)
- [7. Skema Database PostgreSQL 17](#7-skema-database-postgresql-17)
- [8. Permukaan API Lengkap dan Rate Limit](#8-permukaan-api-lengkap-dan-rate-limit)
- [9. Website Publik (`frontend/` Astro dan Tur 3D)](#9-website-publik-frontend-astro-dan-tur-3d)
- [10. Dashboard Admin (`dashboard/` React Vite)](#10-dashboard-admin-dashboard-react-vite)
- [11. Pipeline Skrip dan Aset 3D](#11-pipeline-skrip-dan-aset-3d)
- [12. Konfigurasi Env dan Deployment](#12-konfigurasi-env-dan-deployment)
- [13. Panduan Menjalankan, Verifikasi, dan Troubleshooting](#13-panduan-menjalankan-verifikasi-dan-troubleshooting)
- [14. Kondisi Git dan Drift Terbuka](#14-kondisi-git-dan-drift-terbuka)
- [15. Referensi Berkas dan Repositori Terkait](#15-referensi-berkas-dan-repositori-terkait)

---

## 1. Ringkasan Eksekutif dan Tujuan Clearance

Repositori `tamankopoindah5` (`https://github.com/greenlifehouse325-ai/tamankopoindah5.git`) adalah monorepo penuh untuk ekosistem digital **Taman Kopo Indah V** (Bandung Selatan). Repositori ini menyatukan tiga aplikasi produksi, satu sumber kontrak bersama, skrip otomatisasi media/3D/validasi, dan dokumentasi teknis operasional.

Dokumen ini disusun dengan tujuan **clearance teknis dan transparansi penuh**: siapapun (tim engineering, devops, QA, keamanan, maupun manajemen) dapat langsung melihat **apa saja isi repositori ini, bagaimana semua komponen saling terhubung, masalah apa yang pernah ditemukan, apa penyebab teknisnya, perbaikan apa yang sudah selesai, dan apa yang masih terbuka sebelum/saat produksi penuh**.

### Ringkasan Status Clearance (per 29 Desember 2026)

| Area Clearance | Status | Bukti / Catatan Singkat |
| :--- | :---: | :--- |
| **Audit Keamanan Kode (Putaran 1-5)** | `33 / 33` Selesai | 9 Putaran 1-2, H1-H4 (4), M1-M12 (12), L1-L8 (8), plus 7 perbaikan Boomerang Hardening |
| **Audit Sinkronisasi (`SYNC_BLUEPRINT.md`)** | Fase A-F Selesai | 120 gap lintas Astro, React, Rust, media pipeline, & uji beban 1.012 artikel (build SSG 7,68 s) |
| **Pengujian & Lint Backend Rust** | `32 / 32` Lulus | `api_e2e` 14/14, `clippy --workspace --all-targets --release -- -D warnings` 0 warning |
| **Backlog OPS, Infra & UU PDP** | `1 / 7` Selesai | `O1` selesai (rebuild release + `api_e2e`); tersisa `O2`-`O7` (lihat [4.3](#43-backlog-ops-infrastruktur--kepatuhan-belum-selesai-o2-o7)) |
| **Drift Konfigurasi Terbuka** | `2` Item | `frontend/.env.example` (`/api` ganda) & perbedaan HSTS di `frontend/vercel.json` + `dashboard/Caddyfile` (lihat [14.1](#141-dua-drift-konfigurasi-yang-terdeteksi-saat-audit-dokumentasi)) |

### Peta Identitas Tiga Aplikasi + Monorepo

| Komponen | Direktori | Nama Repo Terpisah | Teknologi Inti | Port Dev | Port Prod | README Khusus |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Monorepo** | `/` | `tamankopoindah5` | npm workspaces (`frontend` saja), `concurrently` | n/a | n/a | Dokumen ini |
| **Website Publik** | `frontend/` | `website-tki` | Astro `^7.5.2`, React `^19.3.1`, `@astrojs/node` `^11.2.3`, WebGL | `127.0.0.1:4321` | Statis CDN (Vercel) / Node SSR | [frontend/README.md](frontend/README.md) |
| **Dashboard Admin** | `dashboard/` | `dashboard-tki` | React `^19.1.0`, Vite `^6.3.5`, Tailwind CSS `^4.1.7`, Recharts `^2.15.3` | `127.0.0.1:5173` | Caddy `0.0.0.0:8080` | [dashboard/README.md](dashboard/README.md) |
| **Backend API & CLI** | `backend/` | `backend-tki` | Rust `1.89+`, Axum `0.8`, Tokio `1`, SQLx `0.8.6`, PostgreSQL `17` | `127.0.0.1:3000` | `0.0.0.0:3000` (bind `127.0.0.1`) | [backend/README.md](backend/README.md) |
| **Kontrak & Fallback** | `shared/` | (termasuk di monorepo) | `catalog.json`, `contracts.schema.json` (9 enum lintas aplikasi) | n/a | Dibundle / dibaca seeder | [shared/contracts.schema.json](shared/contracts.schema.json) |
| **Otomasi & Audit** | `scripts/` | (termasuk di monorepo) | 28 skrip (`.mjs` Node.js dan `.py` Blender/Embree/Python) | n/a | Build/asset time | [docs/FLORA.md](docs/FLORA.md) |

> **Catatan workspace npm:** hanya `frontend` yang terdaftar di array `"workspaces"` pada [package.json](package.json). `dashboard/` memiliki `package-lock.json` mandiri dan selalu diinstal/dijalankan dengan `--prefix dashboard` (atau dari dalam folder `dashboard/`).

### Fakta Kuantitatif Repositori (Terukur Langsung)

```mermaid
xychart-beta
    title "Distribusi Baris Kode Terukur (LOC, 158 Berkas = 39.946 LOC)"
    x-axis ["frontend/src", "dashboard/src", "content", "backend/bins", "platform", "media", "models3d", "iam", "inquiries+audit+SQL"]
    y-axis "Baris Kode (LOC)" 0 --> 10000
    bar [9385, 8934, 6420, 6306, 2361, 1742, 1457, 1336, 2005]
```

| Metrik | Nilai Terukur | Sumber Pengukuran |
| :--- | :---: | :--- |
| Commit Git pada `HEAD` (`main`) | `23` | `git rev-list --count HEAD` |
| Commit terakhir | `ca9bba4` | `Validate Gardenville 3D assets, sync Rust tour data and reduce mobile page work` |
| Berkas `backend/` (`.rs`, `.sql`, `.toml`, non-`target/`) | `70` | Inventaris filesystem |
| Baris kode `backend/crates/` (40 berkas `.rs`) | `14.568` LOC | Pengukuran langsung |
| Baris kode `backend/bins/` (6 berkas `.rs` termasuk seed, e2e, bench) | `6.306` LOC | Pengukuran langsung |
| Baris SQL `backend/migrations/` (9 berkas) | `753` LOC | Pengukuran langsung |
| Baris kode `frontend/src/` (79 berkas) | `9.385` LOC | Pengukuran `-LiteralPath` |
| Baris kode `dashboard/src/` (24 berkas) | `8.934` LOC | Pengukuran langsung |
| Total kode utama + seed + e2e + SQL | `39.946` LOC | Penjumlahan 158 berkas |
| Skrip otomasi & 3D di `scripts/` | `28` berkas | `Get-ChildItem scripts -File` |
| Berkas gambar responsif di `frontend/public/images/` | `288` berkas | Inventaris langsung |
| Berkas hero di `frontend/public/heroes/` | `20` berkas | Inventaris langsung |
| Berkas tur 3D di `frontend/public/media/flora/` | `83` berkas (`19` file `.bin` = `10,62 MB`) | Inventaris langsung |
| Brosur PDF di `frontend/public/media/brosur/` | `6` PDF (`44,95 MB`) | Inventaris langsung |
| Video kawasan MP4 di `frontend/public/media/` | `6` MP4 (`59,48 MB`) | Inventaris langsung |
| Foto fasilitas (`images/fasilitas/`) & kegiatan (`beranda/galeri-kegiatan/`) | `6` & `10` berkas | Inventaris langsung |
| Lisensi proyek | `UNLICENSED` (privat) | `backend/Cargo.toml` (`LICENSE` tidak ada) |

---

## 2. Galeri Visual Proyek

Seluruh gambar di bawah ini diambil langsung dari berkas aset terverifikasi di dalam repositori (`frontend/public/` dan `dashboard/public/`).

### Hero Halaman Lain & Tampilan Kawasan

| Hero Hunian | Hero Komersial |
| :---: | :---: |
| <img src="frontend/public/heroes/hunian.1920.webp" alt="Hero Hunian Taman Kopo Indah V" width="100%"> | <img src="frontend/public/heroes/komersial.1920.webp" alt="Hero Komersial S.O.H.O. Pinewood" width="100%"> |

| Udara Kawasan (`udara-127`) | Boulevard Taman Kopo Indah | Site Plan Gardenville |
| :---: | :---: | :---: |
| <img src="frontend/public/images/udara-127.960.webp" alt="Foto Udara Akses Tol Taman Kopo Indah" width="100%"> | <img src="frontend/public/images/boulevard.960.webp" alt="Boulevard Taman Kopo Indah V" width="100%"> | <img src="frontend/public/images/peta-gardenville.960.webp" alt="Site Plan Gardenville" width="100%"> |

### Klaster Gardenville (5 Tipe Hunian)

| Elara (LB 46 / LT 78, 1 Lantai) | Edelweiss (LB 68 / LT 60, 2 Lantai) | Calista (LB 72/83 / LT 66/72, 2 Lantai) |
| :---: | :---: | :---: |
| <img src="frontend/public/images/elara-jalan.960.webp" alt="Deretan Rumah Elara di Gardenville" width="100%"> | <img src="frontend/public/images/edelweiss.960.webp" alt="Tipe Edelweiss Gardenville" width="100%"> | <img src="frontend/public/images/calista.960.webp" alt="Tipe Calista Gardenville" width="100%"> |

| Flora (LB 98 / LT 84, Tur 3D) | Peony C (LB 95 / LT 84, 2 Lantai) |
| :---: | :---: |
| <img src="frontend/public/images/flora.960.webp" alt="Tipe Flora Gardenville" width="100%"> | <img src="frontend/public/images/peony.960.webp" alt="Tipe Peony C Gardenville" width="100%"> |

### Grand Sommerville & S.O.H.O. Pinewood

| Grand Sommerville (Eksterior) | Grand Sommerville (Ruang Keluarga) | S.O.H.O. Pinewood (Fasad) | S.O.H.O. Pinewood (Kafe) |
| :---: | :---: | :---: | :---: |
| <img src="frontend/public/images/grand-sudut.960.webp" alt="Fasad Grand Sommerville" width="100%"> | <img src="frontend/public/images/grand-keluarga.960.webp" alt="Ruang Keluarga Alpine Grand Sommerville" width="100%"> | <img src="frontend/public/images/soho-depan.960.webp" alt="Fasad S.O.H.O. Pinewood" width="100%"> | <img src="frontend/public/images/soho-kafe.960.webp" alt="Kafe S.O.H.O. Pinewood" width="100%"> |

### Aset Visual Dashboard Admin

| Background Login / Overview Dashboard | Pratinjau Hunian Dashboard |
| :---: | :---: |
| <img src="dashboard/public/images/hero-tki.webp" alt="Hero Dashboard Admin TKI" width="100%"> | <img src="dashboard/public/images/hunian-preview.webp" alt="Pratinjau Hunian Dashboard Admin" width="100%"> |

---

## 3. Peta Arsitektur dan Aliran Data

### 3.1 Topology & Trust Boundary (Mermaid)

```mermaid
flowchart LR
    subgraph Z1["Zone 1: Browser / Client"]
        PUB["Pengunjung Publik"]
        ADM["Admin / Tim TKI (Cookie HttpOnly)"]
        FUT["Ekspansi: CCTV MediaMTX / Mobile"]
    end

    subgraph Z2["Zone 2: Edge & UI Apps"]
        FE["frontend/ (Astro 7 + React 19, dev :4321, Vercel / Node SSR)"]
        DA["dashboard/ (React 19 + Vite 6, dev :5173, Caddy :8080)"]
        SH["shared/ (catalog.json + contracts.schema.json)"]
    end

    subgraph Z3["Zone 3: Backend Trust Boundary (127.0.0.1:3000)"]
        MW["Middleware: ReqID, Trace(no-query), CORS, CSRF, 64-Shard Limiter, gzip/br, HSTS"]
        M1["content (6.420 LOC)"]
        M2["media (1.742 LOC)"]
        M3["models3d (1.457 LOC)"]
        M4["iam (1.336 LOC)"]
        M5["inquiries (966 LOC)"]
        M6["audit (286 LOC)"]
        PL["platform: config, database, storage, telemetry, http_common"]
    end

    subgraph Z4["Zone 4: Data & Publish Hooks"]
        PG[("PostgreSQL 17 (:5432, 6 schema, 9 migrasi)")]
        ST[("Storage: local HMAC ./data/objects atau s3 MinIO :9000 / R2")]
        HK["Publish: Webhook -> Railway -> Local Shell"]
    end

    PUB --> FE
    ADM --> DA
    FE -->|"GET katalog / POST inquiries"| MW
    DA -->|"REST admin + CSRF Origin"| MW
    FUT -.->|"iam.api_keys (device_cctv)"| MW
    SH -.->|"fallback / check-contracts"| FE
    SH -.->|"enum parity"| DA
    MW --> M1 & M2 & M3 & M4 & M5 & M6
    M1 & M2 & M3 & M4 & M5 & M6 --> PL
    M1 & M3 & M4 & M5 & M6 --> PG
    M2 --> PG
    M2 --> ST
    DA -.->|"PUT presigned URL"| ST
    M1 -.->|"sync/publish"| HK
```

### 3.2 Diagram Aliran Build, Runtime & Publikasi (Mermaid)

```mermaid
flowchart TB
    subgraph DEV["Sumber Kebenaran Lokal & Build"]
        CAT["shared/catalog.json"]
        SCH["shared/contracts.schema.json"]
        WALK["frontend/src/data/walkable.json"]
        CHK["scripts/check-contracts.mjs"]
    end

    subgraph API_CORE["Backend Rust (tki-api :3000)"]
        SEED["tki-seed (non-destruktif default)"]
        CACHE["ArcSwap CatalogCache (Bytes RAM)"]
        MODS["6 Modul: content, iam, media, models3d, inquiries, audit"]
        SYNC["POST /api/v1/admin/sync/publish"]
    end

    subgraph STORAGE["Persistensi"]
        PG[("PostgreSQL 17 (6 schema terisolasi)")]
        OBJ[("Disk Lokal HMAC / S3 MinIO / R2")]
    end

    subgraph WEB["Website Publik (Astro 7)"]
        ASTRO_B["Build / SSR Loader (source.ts)"]
        TOUR_B["Tur 3D Snapshot (tour-data.mjs)"]
        BROWSER["Browser Pengunjung (live-sync.ts + ContactForm.tsx)"]
    end

    subgraph ADMIN["Dashboard Admin (React 19 + Vite 6)"]
        DASH["12 Halaman SPA + Hash Router"]
    end

    subgraph HOOKS["Urutan Pemicu Rebuild Eksternal"]
        H1["1. DEPLOY_WEBHOOK_URL (POST JSON, 10s)"]
        H2["2. Railway GraphQL serviceInstanceRedeploy (15s)"]
        H3["3. LOCAL_BUILD_COMMAND (pwsh / sh -c)"]
    end

    SCH --> CHK
    CAT --> SEED
    WALK --> SEED
    SEED --> PG
    PG --> MODS
    MODS --> CACHE
    MODS --> OBJ

    CACHE -->|"GET /api/v1/export/catalog (timeout 3s)"| ASTRO_B
    CAT -.->|"Fallback otomatis jika API offline"| ASTRO_B
    MODS -->|"GET /api/v1/models3d/{slug}"| TOUR_B
    WALK -.->|"Fallback grid lokal"| TOUR_B

    BROWSER -->|"GET /api/site"| CACHE
    BROWSER -->|"POST /api/inquiries (5 req/menit/IP)"| MODS
    DASH -->|"Cookie HttpOnly + CSRF Origin"| MODS
    DASH -.->|"PUT presigned URL"| OBJ
    DASH -->|"Terbitkan ke Website"| SYNC
    SYNC --> CACHE
    SYNC --> H1
    SYNC --> H2
    SYNC --> H3
```

### 3.3 Sequence Diagram: Autentikasi Cookie HttpOnly & Single-Flight Refresh

```mermaid
sequenceDiagram
    autonumber
    participant UI as "Dashboard (React)"
    participant API as "apiFetch (src/lib/api.ts)"
    participant BE as "tki-api (/api/v1/auth)"
    participant DB as "PostgreSQL (iam)"

    UI->>API: Request paralel A & B
    API->>BE: GET /api/v1/admin/* (cookie tki_access kedaluwarsa)
    BE-->>API: 401 Unauthorized (A & B)
    Note over API: Kedua request berbagi 1 promise refreshPromise
    API->>BE: POST /api/v1/auth/refresh (cookie tki_refresh)
    BE->>DB: Cek hash token, family_id, & token_version
    alt Rotasi valid atau grace window 5 detik
        DB-->>BE: OK (token lama di-revoke, token baru diterbitkan)
        BE-->>API: 200 OK + Set-Cookie tki_access & tki_refresh (HttpOnly)
        API->>BE: Retry otomatis A & B (1x saja)
        BE-->>API: 200 OK Data Admin
        API-->>UI: Render normal
    else Reuse token di luar grace window
        DB-->>BE: Revoke seluruh family_id (mundur 60s)
        BE-->>API: 401 Unauthorized
        API-->>UI: unauthorizedHandler() -> LoginPage + reset hash
    end
```

### 3.4 Sequence Diagram: Unggah Media Presigned 3 Tahap & Validasi Biner

```mermaid
sequenceDiagram
    autonumber
    participant UI as "MediaPage.tsx"
    participant API as "tki-media (Rust)"
    participant DB as "PostgreSQL (media.assets)"
    participant ST as "Local Disk HMAC / S3"

    UI->>API: 1. POST /api/v1/admin/media/presign-upload (kind, filename, mime, size)
    Note over API: Strip ;charset, cek whitelist MIME, size > 0 dan <= MAX_UPLOAD_BYTES
    API->>DB: Insert status='pending' + expected_size_bytes
    API-->>UI: asset.id + upload_url (TTL 900s, sig HMAC + sz=) + expires_at

    UI->>ST: 2. PUT upload_url (Content-Type cocok, stream biner)
    Note over ST: local_put_handler verifikasi HMAC + sz= sebelum baca body (cegah OOM)
    Note over ST: Anti-replay: tolak 409 jika status bukan pending
    ST-->>UI: 200 / 201 OK

    UI->>API: 3. POST /api/v1/admin/media/{id}/complete
    API->>ST: HEAD size == expected + cek magic bytes (64B range untuk >32 MiB)
    Note over API: Cek header tki_bin_v1 (<65536 vertex, panjang tepat, segitiga valid)
    API->>DB: UPDATE status='active' WHERE id=$1 AND status='pending'
    API->>DB: Insert audit.logs (append-only)
    API-->>UI: 200 OK (aset aktif siap dipakai)
```

### 3.5 State Machine: Alur Prospek (`inquiries.inquiries`) & Status Aset (`media.assets`)

```mermaid
stateDiagram-v2
    direction LR
    [*] --> new: "POST /api/inquiries (consent=true, honeypot kosong)"
    new --> contacted: "PATCH status + PIC valid"
    contacted --> scheduled: "PATCH jadwal kunjungan + catatan"
    scheduled --> closed: "PATCH selesai"
    contacted --> closed
    new --> closed

    state "Lifecycle Aset Media" as Media {
        [*] --> pending: "presign-upload"
        pending --> active: "complete (HEAD + magic bytes OK)"
        active --> archived: "soft delete (status tidak lagi publik)"
        pending --> [*]: "gagal / perlu pembersihan berkala (O5)"
    }
```

### 3.6 Arsitektur Ekspansi Masa Depan (Control Plane vs Media Plane CCTV)

Berdasarkan [backend/docs/ARCHITECTURE.md](backend/docs/ARCHITECTURE.md), repositori sudah menyiapkan schema `iam.api_keys` dan role `device_cctv` untuk ekspansi kantor/mobile/CCTV tanpa membongkar kode yang ada:

- **Larangan desain:** jangan pernah men-transcode RTSP/H.264/H.265 di dalam proses `tki-api`.
- **Media plane terpisah:** gunakan **MediaMTX** sebagai container/sidecar (RTSP -> WebRTC/WHEP sub-500ms & LL-HLS playback).
- **Control plane Rust (`crates/modules/cctv` masa depan):** autentikasi webhook stream (`POST /api/v1/auth/mediamtx`), sinkronisasi path kamera, kontrol PTZ ONVIF, event gerak bulanan terpartisi, dan penyimpanan klip di `media.assets` (`kind = 'cctv_clip'`).

---

## 4. Status Audit dan Penjelasan Akar Masalah

Bagian ini menjawab pertanyaan **"apa penyebab masalah yang pernah ada, mana yang sudah ditutup, dan mana yang masih terbuka"** berdasarkan dua audit nyata di proyek ini:

1. **Audit Sinkronisasi 120 Gap** ([docs/SYNC_BLUEPRINT.md](docs/SYNC_BLUEPRINT.md)): gap integrasi frontend Astro, dashboard React, backend Rust, pipeline media, dan skala 1.000+ item. Seluruh **Fase A sampai F** sudah selesai dan terverifikasi.
2. **Audit Keamanan & Keandalan Putaran 1-5** (`security_audit_backlog.md`): **33/33 item kode** selesai diperbaiki (9 Putaran 1-2, 4 HIGH, 12 MEDIUM, 8 LOW) + **7 item Boomerang Hardening** + **O1** (`api_e2e` 14/14 + rebuild release). Tersisa **6 item OPS/kepatuhan (`O2`-`O7`)**.

### 4.1 Akar Masalah Teknis Utama yang Pernah Terjadi & Solusinya

| Kategori | Masalah / Gejala | Penyebab Teknis (Root Cause) | Solusi Terpasang di Repositori |
| :--- | :--- | :--- | :--- |
| **Kontrak JSON** | Luas bangunan/tanah tampil string `"46.00"` bukan angka `46` | `backend/Cargo.toml` memakai feature `rust_decimal` `serde-with-float` (opt-in per field), bukan global `serde-float` | Serialisasi float dipasang + divalidasi otomatis di [scripts/check-contracts.mjs](scripts/check-contracts.mjs) |
| **Keamanan Upload** | Potensi OOM pada `local_put_handler` dan overwrite aset aktif | Body dibaca sebelum verifikasi penuh; presigned PUT tidak mengecek `status = 'pending'` | Signature HMAC + `sz=` dicek sebelum baca body; replay setelah aktif ditolak (`409`); upload `0 byte` mengembalikan `400` |
| **Validasi File Besar** | File `.bin`/video `> 32 MiB` rawan melewati pengecekan header | Validasi lama memotong jalur file besar tanpa inspeksi byte awal | Range read 64 byte magic-byte untuk file `> 32 MiB` (lokal & S3) + cek `actual_size == expected_size` |
| **Timeout Upload** | Upload file besar (`250 MiB`) putus HTTP `408` | `TimeoutLayer(30s)` membungkus router storage lokal | Router `/api/v1/storage/local` dipisah: timeout `600s`, rate limit `600/menit`, CSP `sandbox` |
| **Auth / Sesi** | Logout massal antar tab saat token habis bersamaan | Dua tab memanggil `/auth/refresh` paralel; tab kedua dianggap reuse dan mencabut seluruh `family_id` | Grace window 5 detik + single-flight `refreshPromise` di `dashboard/src/lib/api.ts`; reuse asli memundurkan `revoked_at` 60 detik agar langsung `401` |
| **Auth / Enumerasi** | Potensi tebak email terdaftar & lockout permanen | Cek `is_active` / rate limit mendahului Argon2id; `failed_login_count` tidak reset pasca-lockout | Cek `is_active` setelah verifikasi password; batas panjang password `<= 256` & email `<= 254` sebelum Argon2id; `refresh`/`logout` punya limiter sendiri (`30/menit`) |
| **Log Bocor** | Signature `?sig=...` presigned URL berisiko masuk log | `TraceLayer` default mencatat URI penuh termasuk query string | Custom `make_span_with` hanya mencatat `method` dan `uri.path()` (tanpa query) |
| **Audit Spoofing** | Nilai `X-Request-ID` sembarang bisa masuk `audit.logs` | Header klien dipakai mentah tanpa sanitasi | `sanitize_request_id_mw` + validasi di `request_id_from` |
| **Data Wipe Admin** | `tki-seed` & simpan form menghapus data dashboard | Seeder lama menjalankan `DELETE` & overwrite; form edit tidak mengirim semua field opsional | `tki-seed` default non-destruktif (`ON CONFLICT DO NOTHING`, `--force` opt-in); form dashboard mengirim seluruh field & `assigned_to: null` memakai double-option deserializer |
| **Build Crash / Drift** | `check-site.mjs` gagal bila 1 unit terjual; `.packed.bin` > 16 MiB gagal | Asersi hardcoded `!place.soldUnits?.length`; batas dekompresi WebGL belum selaras | Kontrak, `check-site.mjs`, dan guard `<12 byte` + batas gzip aman di `flora.ts` diselaraskan |
| **Rate Limit Bypass** | Spoofing `CF-Connecting-IP`/`X-Real-IP` di balik Nginx/Caddy | Header proxy dipercaya tanpa mencocokkan konfigurasi topologi | `TRUST_PROXY_HEADER` konsisten di semua limiter (`x-forwarded-for` default, hanya terima 3 nama header sah) |
| **Stale Cache** | Race overwrite cache katalog saat mutasi paralel | `refresh_cache()` lama tidak memakai penanda generasi | Lock-free generation stamp (`AtomicU64` + `std::sync::Mutex<u64>`) + `ArcSwap` |
| **Skala Paginasi** | Duplikasi/loncat baris saat paginasi timestamp sama | Cursor hanya memakai `created_at` tanpa tie-breaker | Tuple cursor `(created_at, id)` di `audit`, `media`, dan `inquiries` (kompatibel mundur) |
| **JSON Tak Dikenal** | Field typo pada request admin diam-diam diabaikan | DTO request tidak menolak field ekstra | `#[serde(deny_unknown_fields)]` dipasang pada DTO mutasi admin & auth/inquiries |

### 4.2 Ringkasan Status Keamanan Kode (33/33 Selesai + 7 Boomerang)

| Kelompok | Item | Status | Lokasi Bukti Kode |
| :--- | :--- | :---: | :--- |
| **Putaran 1-2 (9 item)** | 64-shard `RateLimiter` (cap 65.536), `/api/docs` off di prod, tolak secret placeholder (`change-this`, `change-me`, `dev-only`), normalisasi error JSON `400/408/413/415/422`, pool Postgres timeout, Docker `no-new-privileges` + `cap_drop: ALL`, `local_put` HMAC+`sz=`, HEAD+magic bytes 64B, audit SQLi/XSS/RBAC/git secret | Selesai | `http_common/rate_limit.rs`, `config/lib.rs`, `bins/api/src/lib.rs`, `compose.prod.yaml`, `media/*` |
| **HIGH (H1-H4)** | H1 batas panjang password/email pra-Argon2id · H2 tolak `\0` di semua teks · H3 redaksi `?sig=` di `TraceLayer` · H4 sanitasi `X-Request-ID` | Selesai | `iam/application.rs`, `http_common/validation.rs`, `bins/api/src/lib.rs` |
| **MEDIUM (M1-M12)** | M1 validasi URL/teks `content` · M2 strip `;charset` + perketat `Other` · M3 `is_finite` & cap `rooms <= 64` · M4 `tki-seed` tak timpa admin & sandi 12-256 byte · M5 limiter 30/mnt `refresh`/`logout` · M6 batas `raw_key` & throttle `touch_api_key` · M7 header keamanan `vercel.json` · M8 cursor `(created_at, id)` · M9 generation stamp `refresh_cache` · M10 anti-race `complete_upload` · M11 cek `asset.kind` di `models3d` · M12 `deny_unknown_fields` + cap JSONB `512 KiB`/`64 KiB` | Selesai | `content/*`, `media/*`, `models3d/*`, `iam/*`, `audit/*`, `inquiries/*`, `bins/seed/src/main.rs`, `vercel.json` |
| **LOW (L1-L8)** | L1 `is_active` pasca-Argon2id · L2 sembunyikan `/api/docs` di build prod (`import.meta.env.DEV`) · L3 perketat `is_valid_email` · L4 `guess_mime` case-insensitive · L5 validasi skema URL upload · L6 `noreferrer` + catatan `DEMO.md` · L7 batas dekompresi `flora.ts` · L8 `COUNT(*)` asli di stats & komentar `native-tls` | Selesai | `iam`, `dashboard`, `http_common`, `media`, `frontend`, `bins/api`, `storage/s3.rs` |
| **Boomerang (7 item)** | Konsistensi `TRUST_PROXY_HEADER`, limiter storage `600/min` + timeout `600s` + `gzip`/`br`, HSTS aman `max-age=31536000` (tanpa preload), `MediaPage` strip `;charset`, panjang URL `1024` byte, `0 byte -> 400`, catatan `chown -R 10001:10001` & `DB_STATEMENT_TIMEOUT_MS=0` | Selesai | `iam`, `inquiries`, `bins/api`, `MediaPage.tsx`, `validation.rs`, `content`, `compose.prod.yaml`, `.env.example` |

### 4.3 Backlog OPS, Infrastruktur & Kepatuhan (Belum Selesai: `O2`-`O7`)

| ID | Prioritas | Item Terbuka | Dampak Jika Dilewatkan | Tindakan yang Dibutuhkan |
| :---: | :---: | :--- | :--- | :--- |
| **O1** | Selesai | Rebuild `tki-api.exe` release + `api_e2e` 14/14 lolos | n/a | Sudah selesai diverifikasi |
| **O2** | Tinggi | Domain **same-site** untuk cookie `SameSite=Lax` | Login dashboard gagal menyimpan cookie bila `*.vercel.app` memanggil `*.up.railway.app` langsung | Gunakan custom domain satu situs atau reverse proxy same-origin (`/api/*`) |
| **O3** | Tinggi | Cloudflare WAF / reverse proxy + terminasi TLS | API terpapar langsung tanpa mitigasi DDoS/bot layer-7 | Pasang WAF/Nginx/Caddy di depan `127.0.0.1:3000` |
| **O4** | Tinggi | Role PostgreSQL non-superuser di produksi | Meski trigger `trg_audit_logs_immutable` aktif, superuser masih bisa menonaktifkannya | Cabut hak `UPDATE`/`DELETE` pada `audit.logs` & hak DDL pada role runtime |
| **O5** | Sedang | Job retensi & pembersihan berkala | Pembengkakan tabel `iam.refresh_tokens`, `audit.logs`, `pending` media, dan PII lama | Buat cron/worker cleanup berkala |
| **O6** | Tinggi (Legal) | Kepatuhan **UU PDP Indonesia** | Risiko hukum penyimpanan data prospek (nama, HP, email) | Tambah endpoint hapus/anonimisasi PII `inquiries`, sanitasi CSV formula injection (`=`, `+`, `-`, `@`) jika ada export, & enkripsi backup Postgres |
| **O7** | Sedang | CI otomatis + `cargo-audit` / `npm audit` | Kerentanan dependensi (`libssl3`, `native-tls`, crate/npm) tidak terdeteksi dini | Pasang workflow CI + rebuild Docker berkala |

### 4.4 Ringkasan Load Test Sintetik (Dari `docs/SYNC_BLUEPRINT.md`, 2026-12-26)

| Pengujian | Kondisi Dataset | Hasil Terukur |
| :--- | :--- | :--- |
| `EXPLAIN (ANALYZE, BUFFERS)` `content.articles` | `1.012` artikel, `103` klaster, `107` unit, `1.000` aset | `Index Scan idx_content_articles_published_date`: **0,065 ms** (`shared hit=14`) |
| `EXPLAIN (ANALYZE, BUFFERS)` `inquiries.inquiries` | Index `idx_inquiries_created_desc` | `Index Only Scan`: **0,086 ms** (`shared hit=1`) |
| API debug `/api/articles?limit=12&offset=0` | `tki-api` debug build | **33,4 ms** (`4.780 B`) |
| API debug `/api/articles?limit=12&offset=984` | `tki-api` debug build | **36,4 ms** (`4.771 B`) |
| API debug `/api/clusters?limit=24&offset=0` | `tki-api` debug build | **56,5 ms** (`31.189 B`) |
| API debug `/api/v1/export/catalog` (cold) | `tki-api` debug build | **824,6 ms** (`737.512 B`) |
| Build Astro SSG penuh | `1.012` artikel + `103` klaster | **7,68 s** build (**10,80 s** wall) untuk **1.130 halaman HTML** |

---

## 5. Inventaris Katalog dan Aset

### 5.1 Klaster & Tipe Unit (`shared/catalog.json`)

| Klaster | Slug | Kategori | Hero | Siteplan | Galeri | Tipe Unit | LB (m2) | LT (m2) | KT | KM | Carport | Lt | Denah |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Gardenville** | `gardenville` | `residential` | `edelweiss` | `peta-gardenville` | 21 | Elara (`elara`) | 46 | 78 | 2 | 1 | 1 | 1 | `elara-denah` |
| **Gardenville** | `gardenville` | `residential` | `edelweiss` | `peta-gardenville` | 21 | Edelweiss (`edelweiss`) | 68 | 60 | 2 | 2 | 1 | 2 | `edelweiss-denah` |
| **Gardenville** | `gardenville` | `residential` | `edelweiss` | `peta-gardenville` | 21 | Calista (`calista`) | `72/83` | `66/72` | 3 | 2 | 1 | 2 | `calista-denah` |
| **Gardenville** | `gardenville` | `residential` | `edelweiss` | `peta-gardenville` | 21 | Flora (`flora`) | 98 | 84 | 3 | 2 | 2 | 2 | `flora-denah` |
| **Gardenville** | `gardenville` | `residential` | `edelweiss` | `peta-gardenville` | 21 | Peony C (`peony-c`) | 95 | 84 | 3 | 2 | 2 | 2 | `peony-denah` |
| **Grand Sommerville** | `grand-sommerville` | `residential` | `grand-sudut` | `-` | 7 | Alpine (`alpine`) | 265 | 264 | `4+1` | `3+1` | 2 | 2 | `-` |
| **S.O.H.O. Pinewood** | `pinewood-soho` | `commercial` | `soho-depan` | `-` | 6 | Small Office Home Office (`office-showroom-house`) | 142 | 82.5 | 2 | 2 | 1 | 2 | `-` |

> Nilai non-angka seperti `72/83`, `66/72`, `4+1`, dan `3+1` disimpan sebagai nilai numerik kepala di kolom `NUMERIC`/`INT` sekaligus teks utuh pada kolom `*_label` di tabel `content.units` (lihat `parse_decimal_with_label` di [backend/bins/seed/src/main.rs](backend/bins/seed/src/main.rs)).

### 5.2 Fasilitas Kawasan (6 Kategori)

| Slug | Nama | Jumlah Item | Sumber / Catatan Foto ([docs/FASILITAS.md](docs/FASILITAS.md)) |
| :--- | :--- | :---: | :--- |
| `akses-tol` | Akses tol | 2 | Gerbang Tol Margaasih Timur (`DJI_0127.jpg`) |
| `ruang-hijau` | Taman & ruang terbuka | 2 | Arsip TKI |
| `olahraga` | Olahraga & rekreasi | 3 | Arsip TKI |
| `kesehatan-pendidikan` | Kesehatan & pendidikan | 2 | RS Maranatha (eks RS UKM), Talenta School (pihak ketiga, pratinjau lokal) |
| `kuliner` | Kuliner & gaya hidup | 2 | Arsip TKI / S.O.H.O. |
| `kebutuhan-harian` | Belanja & layanan publik | 3 | Borma Toserba, Toserba Griya, Samsat Outlet, Kantor Pos (pihak ketiga, pratinjau lokal) |

> **Clearance hak cipta foto fasilitas:** [docs/FASILITAS.md](docs/FASILITAS.md) mencatat bahwa 6 foto pihak ketiga di `frontend/public/images/fasilitas/` (`borma.webp`, `griya.webp`, `kantor-pos.webp`, `rs-maranatha.webp`, `samsat-margaasih.webp`, `talenta-school.webp`) **belum terkonfirmasi izin komersialnya** untuk semua foto. Verifikasi izin atau ganti dengan dokumentasi internal TKI sebelum publikasi penuh.

### 5.3 Artikel Katalog Awal (12 Artikel)

| Tanggal | Kategori | Slug | Judul | Waktu Baca |
| :--- | :--- | :--- | :--- | :---: |
| `2025-02-17` | Kabar kawasan | `kirab-budaya-cap-go-meh-di-kabupaten-bandung-disambut-meriah` | Kirab Budaya Cap Go Meh di Kabupaten Bandung Disambut Meriah | 2 mnt |
| `2024-10-29` | Kabar kawasan | `sampurasun-wargi-margaasih` | Sampurasun wargi Margaasih! | 2 mnt |
| `2024-10-23` | Panduan hunian | `alasan-pentingnya-sertifikat-hak-milik` | Alasan Pentingnya Sertifikat Hak Milik | 2 mnt |
| `2024-10-23` | Inspirasi | `ciptakan-rumah-impian-dalam-gaya-hidup-modern` | Ciptakan Rumah Impian dalam Gaya Hidup Modern | 2 mnt |
| `2024-10-23` | Inspirasi | `desain-interior-perumahan-taman-kopo-indah` | Desain Interior Perumahan Taman Kopo Indah | 2 mnt |
| `2024-10-23` | Panduan hunian | `kriteria-perumahan-ideal` | Kriteria Perumahan Ideal | 2 mnt |
| `2024-10-23` | Inspirasi | `merawat-rumah-sebagai-investasi-jangka-panjang` | Merawat Rumah sebagai Investasi Jangka Panjang | 3 mnt |
| `2024-10-23` | Panduan hunian | `miliki-hunian-yang-tepat-panduan-memilih-rumah-impian` | Miliki Hunian yang Tepat: Panduan Memilih Rumah Impian | 5 mnt |
| `2024-10-23` | Panduan hunian | `pilih-mana-sewa-vs-beli-rumah` | Pilih Mana, Sewa vs Beli Rumah? | 3 mnt |
| `2024-10-23` | Inspirasi | `tips-renovasi-rumah-untuk-hemat-anggaran` | Tips Renovasi Rumah untuk Hemat Anggaran | 3 mnt |
| `2024-10-23` | Panduan hunian | `tren-perumahan-saluran-kabel-bawah-tanah` | Tren Perumahan Saluran Kabel Bawah Tanah | 2 mnt |
| `2024-10-23` | Panduan hunian | `waktunya-beralih-ke-hunian-terbaik-di-taman-kopo-indah` | Waktunya Beralih ke Hunian Terbaik di Taman Kopo Indah | 2 mnt |

### 5.4 Video & Brosur PDF (`frontend/public/media/`)

| Jenis | Berkas | Ukuran | Keterangan |
| :--- | :--- | :---: | :--- |
| Video | `kawasan.mp4` | `33,78 MB` | Tur kawasan (02:21, audio asli `Drone TKI Preview.mov`) |
| Video | `lingkungan.mp4` | `6,58 MB` | Kompilasi 12 klip drone (00:36, tanpa suara) |
| Video | `taman.mp4` | `6,18 MB` | Kompilasi 10 klip drone (00:30, tanpa suara) |
| Video | `hunian.mp4` | `5,76 MB` | Kompilasi 12 klip drone (00:36, tanpa suara) |
| Video | `akses.mp4` | `4,16 MB` | Kompilasi 10 klip drone (00:30, tanpa suara) |
| Video | `tradepoint.mp4` | `3,02 MB` | Dokumentasi serah terima Tradepoint (17 dtk; chapter 0, 9, 13 dtk) |
| Brosur PDF | `peta-kawasan.pdf` | `15,32 MB` | Peta kawasan |
| Brosur PDF | `verona.pdf` | `10,74 MB` | Catatan: nama berkas `verona.pdf` berbeda dari slug unit `alpine` di katalog |
| Brosur PDF | `pinewood.pdf` | `7,43 MB` | Brosur S.O.H.O. Pinewood |
| Brosur PDF | `gardenville.pdf` | `6,46 MB` | Brosur utama Gardenville |
| Brosur PDF | `gardenville-lipat.pdf` | `3,75 MB` | Edisi cetak lipat Gardenville |
| Brosur PDF | `gardenville-ringkas.pdf` | `1,25 MB` | Edisi ringkas Gardenville |

### 5.5 Kontrak Enum Lintas Aplikasi (`shared/contracts.schema.json`)

Diverifikasi otomatis oleh `node scripts/check-contracts.mjs` terhadap `dashboard/src/lib/types.ts` dan `backend/crates/modules/media/src/domain.rs`:

| Enum | Nilai yang Sah |
| :--- | :--- |
| `clusterCategory` | `residential`, `commercial` |
| `inquiryRequest` | `visit`, `brochure`, `general` |
| `inquiryStatus` | `new`, `contacted`, `scheduled`, `closed` |
| `articleBlockType` | `paragraph`, `heading` |
| `brochureEdition` | `main`, `print`, `map` |
| `assetKind` | `image`, `hero`, `floorplan`, `video`, `pdf`, `model3d_mesh`, `model3d_packed`, `model3d_texture`, `cctv_clip`, `other` |
| `assetStatus` | `pending`, `active`, `archived` |
| `model3dKind` | `house`, `floor`, `open_house`, `street` |
| `model3dFormat` | `tki_bin_v1`, `glb`, `gltf` |

---

## 6. Backend Rust (`tki-api` dan `tki-seed`)

Workspace Cargo ([backend/Cargo.toml](backend/Cargo.toml)) menetapkan `edition = "2021"`, `rust-version = "1.89"`, `unsafe_code = "forbid"`, serta Clippy lint `deny`: `all`, `unwrap_used`, `expect_used`, `panic`, `clone_on_ref_ptr`, `inefficient_to_string`, dan `let_underscore_must_use`.

### 6.1 Peta Crate & Binary

| Path | Tipe | Berkas | LOC | Tanggung Jawab |
| :--- | :--- | :---: | :---: | :--- |
| `backend/bins/api/src/main.rs` | bin (`tki-api`) | 1 | 142 | Bootstrap tracing, config, PG pool, migrasi, storage, graceful shutdown |
| `backend/bins/api/src/lib.rs` | lib | 1 | 914 | Perakitan router Axum, CORS, CSRF origin guard, rate limiter, HSTS/CSP, sync publish, auto-publish watcher |
| `backend/bins/api/src/openapi.rs` | mod | 1 | 108 | Perakitan spesifikasi `utoipa` OpenAPI + Scalar UI |
| `backend/bins/api/tests/api_e2e.rs` | test | 1 | 2.365 | 14 skenario e2e in-memory (tanpa PG live) |
| `backend/bins/api/examples/local_bench.rs` | example | 1 | 790 | Benchmark lokal backend |
| `backend/bins/seed/src/main.rs` | bin (`tki-seed`) | 1 | 1.987 | Seeder idempoten non-destruktif (`--force` opt-in), parse label unit, bootstrap admin |
| `backend/crates/modules/content/` | crate | 5 | 6.420 | CRUD penuh 15+ entitas konten, cache `ArcSwap` + generation stamp, export katalog, `sync_state` |
| `backend/crates/modules/media/` | crate | 5 | 1.742 | Presign upload, anti-replay `PUT`, Range `206`, validasi magic byte 64B & `tki_bin_v1`, local HMAC router |
| `backend/crates/modules/models3d/` | crate | 5 | 1.457 | Model 3D, room pose (`<= 64`), walkable RLE grid (`<= 512 KiB`), metadata (`<= 64 KiB`), `publish`/`unpublish` |
| `backend/crates/modules/iam/` | crate | 5 | 1.336 | Argon2id, JWT HS256 (`token_version`), rotasi refresh token ber-`family_id` + grace 5 dtk, RBAC, API keys |
| `backend/crates/modules/inquiries/` | crate | 5 | 966 | Submit publik (`honeypot`, `consent`), validasi PIC aktif, double-option unassign, analytics WIB |
| `backend/crates/modules/audit/` | crate | 4 | 286 | Pencatatan & pencarian log aktivitas admin dengan cursor `(created_at, id)` |
| `backend/crates/platform/storage/` | crate | 3 | 962 | Trait `ObjectStorage`: adapter `local` (atomic temp file, HMAC+`sz=`) dan `s3` (`rusty-s3`, `reqwest` `native-tls`) |
| `backend/crates/platform/http_common/` | crate | 5 | 708 | `RateLimiter` 64-shard (cap 65.536), `AppError`, cursor pagination, validasi URL/email/null-byte |
| `backend/crates/platform/config/` | crate | 1 | 591 | Parsing & validasi ketat seluruh 39 variabel env, blokir placeholder secret di produksi |
| `backend/crates/platform/database/` | crate | 1 | 75 | Pool SQLx PostgreSQL 17, `statement_timeout`, `statement_cache_capacity`, auto-migrasi |
| `backend/crates/platform/telemetry/` | crate | 1 | 25 | Setup `tracing-subscriber` |

### 6.2 Kontrol Keamanan HTTP & Middleware (`bins/api/src/lib.rs`)

- **Request ID:** `sanitize_request_id_mw` + `SetRequestIdLayer` (`MakeRequestUuid`) + `PropagateRequestIdLayer`.
- **Logging teredaksi:** `TraceLayer` hanya menyimpan `method` dan `path` (`uri.path()`), membuang query string (`?sig=...`).
- **CSRF Guard:** `cookie_csrf_origin_mw` memvalidasi header `Origin` terhadap daftar `FRONTEND_ORIGIN` pada mutasi berbasis cookie.
- **Header Keamanan:** `Strict-Transport-Security: max-age=31536000` (tanpa `includeSubDomains; preload`), `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (ditambah `; sandbox` di storage lokal), `Cache-Control: no-store` untuk `/api/v1/admin/*`.
- **Kompresi & Error Envelope:** `CompressionLayer` (gzip + brotli), `normalize_json_error_mw` (`400/408/413/415/422`), `normalize_timeout_mw`.
- **Pembatasan Request:** `MAX_JSON_BODY_BYTES` default `2 MiB` (rentang valid `1024..=52428800`), `MAX_UPLOAD_BYTES` default `250 MiB`.
- **Dokumentasi API:** Scalar UI `/api/docs` & `/api-docs/openapi.json` hanya di-mount saat `ENABLE_API_DOCS=true` (default `true` dev, `false` prod).

### 6.3 Role & Permission RBAC (`0002_iam.sql`)

| Role Slug | Nama | Permissions |
| :--- | :--- | :--- |
| `super_admin` | Super Administrator | `*` |
| `editor` | Editor Konten | `content:read`, `content:write`, `media:read`, `media:write`, `models3d:read` |
| `media_manager` | Pengelola Media & 3D | `media:read`, `media:write`, `models3d:read`, `models3d:write` |
| `sales` | Tim Pemasaran | `content:read`, `inquiries:read`, `inquiries:write` |
| `viewer` | Pengamat | `content:read`, `media:read`, `models3d:read`, `audit:read` |
| `device_cctv` | Perangkat CCTV | `cctv:ingest`, `media:write` (dibatasi `kind` pada layer aplikasi) |

---

## 7. Skema Database PostgreSQL 17

Isolasi dilakukan per domain dengan **6 schema terpisah** dan aturan ketat **zero cross-schema JOIN** (referensi lintas modul memakai `UUID` logis yang divalidasi pada layer aplikasi).

### 7.1 Diagram Relasi Ringkas (Mermaid ER)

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
    MODELS3D_MODELS ||--o{ MODELS3D_MODEL_ROOMS : "camera poses"
    MODELS3D_MODELS ||--|| MODELS3D_MODEL_WALKABLE_GRIDS : "RLE grid"
```

### 7.2 Inventaris 9 Migrasi SQL (`backend/migrations/`)

| Berkas Migrasi | Schema / Objek yang Dibuat atau Diubah |
| :--- | :--- |
| `0001_init_schemas.sql` | Membuat 6 schema: `iam`, `media`, `models3d`, `content`, `inquiries`, `audit` (plus helper `tki_set_updated_at()`) |
| `0002_iam.sql` | `iam.users`, `iam.roles` (+6 seed role), `iam.user_roles`, `iam.refresh_tokens` (+2 index), `iam.api_keys` |
| `0003_media.sql` | `media.assets` (+2 index: `kind_status`, `created_desc`) |
| `0004_models3d.sql` | `models3d.models` (+1 index), `models3d.model_rooms` (+1 index), `models3d.model_walkable_grids` |
| `0005_content.sql` | `site_settings`, `marketing_contacts`, `clusters`, `cluster_gallery`, `units`, `facilities`, `destinations`, `landmarks`, `articles`, `article_blocks`, `brochures`, `videos` |
| `0006_inquiries.sql` | `inquiries.inquiries` (+index `status_created`) |
| `0007_audit.sql` | `audit.logs` (+index `created_desc`, `resource`) |
| `0008_security_hardening.sql` | Index `idx_iam_refresh_tokens_family_id`, kolom lockout & `family_id` |
| `0009_sync_and_hardening.sql` | `iam.users.token_version` + `LOWER(email)` unique + `CHECK`; `media.assets.variants` + `chk_media_active_has_size`; `CHECK` positif `models3d`; perluasan `site_settings`/`clusters`/`units`/`articles`/`brochures`/`landmarks`; tabel baru `handover_chapters`, `estate_gallery`, `page_heroes`, `map_pins`, `faqs`, `page_sections`, `redirects`, `sync_state`; index `idx_content_articles_published_date` & `idx_inquiries_created_desc`; trigger `trg_audit_logs_immutable` |

---

## 8. Permukaan API Lengkap dan Rate Limit

### 8.1 Rate Limiter 64-Shard & Timeout

| Cakupan | Batas | Window | Timeout | Header IP (`TRUST_PROXY=true`) |
| :--- | :---: | :---: | :---: | :--- |
| Global `/api/*` (JSON) | `120` req/IP | `60` dtk | `30` dtk | `TRUST_PROXY_HEADER` (`x-forwarded-for`, `x-real-ip`, `cf-connecting-ip`) |
| Storage lokal `/api/v1/storage/local/*` | `600` req/IP | `60` dtk | `600` dtk | Sama |
| `POST /api/inquiries` | `5` req/IP | `60` dtk | `30` dtk | Sama |
| `POST /api/v1/auth/login` | `10` req/IP | `60` dtk | `30` dtk | Sama |
| `POST /api/v1/auth/refresh` & `/logout` | `30` req/IP | `60` dtk | `30` dtk | Sama |
| `/api/docs` & `/api-docs/openapi.json` (dev) | `120` req/IP | `60` dtk | n/a | Sama |

### 8.2 Tabel Endpoint Publik

| Method | Path | Modul / Keterangan |
| :---: | :--- | :--- |
| `GET` | `/api/`, `/api/health`, `/api/ready` | Info server, liveness HTTP, readiness (`database`, `storage`, `cache`, `storageBackend`) |
| `GET` | `/api/site`, `/api/facilities`, `/api/clusters`, `/api/clusters/{slug}`, `/api/clusters/{slug}/units/{unit}` | Katalog publik dari cache `ArcSwap` |
| `GET` | `/api/articles`, `/api/articles/{slug}`, `/api/brochures`, `/api/videos` | Publikasi & materi penjualan |
| `GET` | `/api/destinations`, `/api/landmarks`, `/api/faqs`, `/api/redirects` | Lokasi sekitar, FAQ, & redirect SEO |
| `GET` | `/api/handover-chapters`, `/api/estate-gallery`, `/api/page-heroes`, `/api/map-pins`, `/api/page-sections` | Bagian halaman dinamis |
| `GET` | `/api/v1/export/catalog` | Snapshot penuh katalog untuk Astro build/SSR |
| `GET` | `/api/v1/models3d`, `/api/v1/models3d/{slug}` | Daftar & detail model 3D berstatus published |
| `POST` | `/api/inquiries` | Kirim pesan calon pembeli (`201`, validasi `consent` + honeypot `website`) |
| `PUT`/`GET` | `/api/v1/storage/local/object/{*key}` | Signed HMAC upload/download (aktif saat `STORAGE_BACKEND=local`) |
| `GET` | `/api/v1/storage/local/public/{*key}` | Unduhan publik aset aktif (`Range/206`, `inline` PDF, CSP `sandbox`) |
| `GET` | `/api/docs`, `/api-docs/openapi.json` | Scalar OpenAPI UI & JSON (mati default di `APP_ENV=production`) |

### 8.3 Tabel Endpoint Auth & Admin (`/api/v1/...`, `Cache-Control: no-store`)

| Kelompok | Method & Path | Izin |
| :--- | :--- | :--- |
| **Auth** | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` | Publik / Cookie HttpOnly |
| **Konten & Sync** | `PUT /admin/site`, `POST /admin/cache/refresh`, `GET /admin/sync/state`, `POST /admin/sync/publish` | `content:read` / `content:write` |
| **Marketing** | `POST /admin/marketing-contacts`, `DELETE /admin/marketing-contacts/{id}` | `content:write` |
| **Klaster & Unit** | `CRUD /admin/clusters`, `/admin/clusters/{id}`, `PUT /admin/clusters/{id}/gallery`, `POST/DELETE .../gallery/items`, `CRUD /admin/clusters/{cluster_id}/units` | `content:read` / `content:write` |
| **Artikel & Fasilitas** | `CRUD /admin/articles`, `CRUD /admin/facilities` | `content:read` / `content:write` |
| **Materi & Dinamis** | `CRUD /admin/faqs`, `brochures`, `videos`, `destinations`, `landmarks`, `handover-chapters`, `estate-gallery`, `page-heroes`, `map-pins`, `page-sections`, `redirects` | `content:read` / `content:write` |
| **Media** | `GET /admin/media`, `POST /admin/media/presign-upload`, `GET/DELETE /admin/media/{id}`, `POST /admin/media/{id}/complete`, `GET /admin/media/{id}/download-url` | `media:read` / `media:write` |
| **Tur 3D** | `GET/POST /admin/models3d`, `GET/PATCH/DELETE /admin/models3d/{id}`, `POST .../publish`, `.../unpublish`, `PUT .../rooms`, `PUT .../walkable` | `models3d:read` / `models3d:write` |
| **Pesan & User** | `GET /admin/inquiries`, `PATCH /admin/inquiries/{id}`, `GET /admin/users` | `inquiries:read` / `inquiries:write` |
| **Statistik & Audit** | `GET /admin/dashboard/stats`, `GET /admin/audit-logs` | Per izin modul / `audit:read` |

### 8.4 Logika `POST /api/v1/admin/sync/publish`

1. Selalu menjalankan `state.content.refresh_cache().await?` lebih dulu.
2. Mengeksekusi **opsi pertama yang terkonfigurasi**:
   - `DEPLOY_WEBHOOK_URL`: `POST` JSON `{"source":"tki-dashboard"}` (timeout `10s`).
   - `RAILWAY_DEPLOY_TOKEN` + `RAILWAY_WEBSITE_SERVICE_ID` + `RAILWAY_WEBSITE_ENV_ID`: GraphQL `serviceInstanceRedeploy` ke `https://backboard.railway.com/graphql/v2` (timeout `15s`).
   - `LOCAL_BUILD_COMMAND`: menjalankan `powershell -NoProfile -Command` (Windows) atau `sh -c` (Linux/macOS).
3. Watcher otomatis (`AUTO_PUBLISH_DEBOUNCE_SECS > 0`, maks `3600`) **hanya aktif** bila `DEPLOY_WEBHOOK_URL` atau konfigurasi Railway lengkap terisi (`LOCAL_BUILD_COMMAND` tidak memicu watcher otomatis).
4. HTTP `200` tetap bisa membawa `last_publish_status: "error"` beserta rincian di `last_publish_error`.

---

## 9. Website Publik (`frontend/` Astro dan Tur 3D)

### 9.1 Konfigurasi & Mode Build (`frontend/astro.config.mjs`)

- `output`: `'static'` (default) atau `'server'` (`@astrojs/node` mode `standalone`) saat `ASTRO_OUTPUT=server`.
- `trailingSlash`: `'always'`; `build.inlineStylesheets`: `'always'` (CSS tetap melekat per dokumen HTML saat deployment berganti).
- Dev server: `127.0.0.1:4321` dengan middleware `localApiProxy()` yang mem-proxy `/api` ke `DEV_API_ORIGIN` (default `http://127.0.0.1:3000`).
- Hook `astro:build:done`: menjalankan `buildPackedMeshes` (mode `server`) atau `versionMedia` (mode `static`).

### 9.2 Seluruh Berkas Halaman (`frontend/src/pages/`, 19 Berkas)

| Rute | Berkas | Catatan |
| :--- | :--- | :--- |
| `/` | `index.astro` | Beranda, pencarian properti, album udara, video, pilihan unit, berita |
| `/hunian/`, `/komersial/`, `/katalog/` | `hunian/index.astro`, `komersial/index.astro`, `katalog/index.astro` | Daftar & filter properti |
| `/cluster/[slug]/` | `cluster/[slug].astro` | Detail Gardenville, Grand Sommerville, S.O.H.O. Pinewood |
| `/berita/`, `/berita/hal/[page]/`, `/berita/kategori/[slug]/`, `/berita/[slug]/` | `berita/**` | Arsip berita, paginasi, filter kategori, artikel |
| `/pengelolaan/`, `/pengelolaan/[slug]/` | `pengelolaan/**` | Fasilitas sekitar & pengelolaan kawasan |
| `/galeri/`, `/galeri/hal/[page]/` | `galeri/**` | Galeri foto udara berpaginasi |
| `/brosur/`, `/peta/`, `/faq/`, `/kontak/` | `brosur.astro`, `peta.astro`, `faq/index.astro`, `kontak/index.astro` | Brosur PDF, peta 10 pin interaktif, FAQ dinamis, form kontak |
| `/sitemap.xml`, `/404/` | `sitemap.xml.ts`, `404.astro` | Sitemap & halaman galat |

### 9.3 Sinkronisasi Data & Perilaku Runtime

- **`source.ts`**: fetch `GET {API_URL}/api/v1/export/catalog` (timeout `3s`, fallback ke `PUBLIC_API_URL` lalu `shared/catalog.json`). Validasi schema minimal sebelum mengganti snapshot.
- **`middleware.ts` (SSR)**: refresh katalog dengan TTL `3` detik (single-flight, stale-while-revalidate), eksekusi `redirects` dinamis (hanya path relatif atau `http`/`https`), set `Cache-Control`.
- **`live-sync.ts`**: sinkronisasi kontak kantor, jam operasional, dan marketing terbaru di browser.
- **`ContactForm.tsx`**: validasi WhatsApp `8-22` karakter, kirim ke `POST /api/inquiries`, lalu tetap menyediakan tombol draf WhatsApp dan `mailto:` jika API tidak terjangkau.
- **`tour-data.mjs` (Tur 3D WebGL)**: hanya meminta slug lantai yang sudah ada di `src/data/walkable.json` lewat `/api/v1/models3d/{slug}`. Memvalidasi `is_published`, `cluster_slug === 'gardenville'`, `format === 'tki_bin_v1'`, `cells_per_metre === 40`, batas RLE/walls, serta rentang kamera `pose_x`/`pose_y`/`pitch`.

---

## 10. Dashboard Admin (`dashboard/` React Vite)

### 10.1 Rute Hash SPA & Guard RBAC (`dashboard/src/App.tsx`)

| Hash | Komponen Halaman | Izin Baca | Fungsi Utama |
| :--- | :--- | :--- | :--- |
| `#/` | `OverviewPage.tsx` | Login | Statistik ringkas, analitik pesan 7 hari WIB, status sync, tombol Terbitkan ke Website |
| `#/clusters` | `ClustersPage.tsx` | `content:read` | CRUD klaster, unit, status terjual, galeri klaster |
| `#/facilities` | `FacilitiesPage.tsx` | `content:read` | CRUD fasilitas & poin fasilitas |
| `#/articles` | `ArticlesPage.tsx` | `content:read` | CRUD berita/promo, blok artikel, kategori, editorial slot |
| `#/resources` | `ResourcesPage.tsx` | `content:read` | CRUD brosur PDF, video kawasan, FAQ |
| `#/site-content` | `SiteContentPage.tsx` | `content:read` | 8 tab dinamis (destinasi, landmark, handover, galeri udara, heroes, pin peta, sections, redirects) |
| `#/media` | `MediaPage.tsx` | `media:read` | Unggah 3 tahap, pagination cursor, retry `/complete`, preview, hapus |
| `#/models3d` | `Models3dPage.tsx` | `models3d:read` | CRUD model 3D, room camera pose, publish/unpublish |
| `#/inquiries` | `InquiriesPage.tsx` | `inquiries:read` | Tindak lanjut pesan, filter status, pencarian server, assign/unassign PIC |
| `#/audit` | `AuditPage.tsx` | `audit:read` | Penelusuran audit log append-only & detail ringkasan |
| `#/settings` | `SettingsPage.tsx` | Login | Profil kantor, koordinat peta, kontak marketing |
| (Unauth) | `LoginPage.tsx` | Publik | Login cookie HttpOnly (tanpa token di `localStorage`) |

### 10.2 Catatan Operasional Dashboard

- `localStorage` hanya dipakai untuk preferensi tema (`tki_dash_theme`).
- `dashboard/vite.config.ts` mem-proxy `/api` dan `/api-docs` ke `http://127.0.0.1:3000`.
- `dashboard/Caddyfile` (produksi, `auto_https off`, port `8080`) **hanya** mem-proxy `/api/*` ke `API_PROXY_TARGET` (default Railway), **bukan** `/api-docs/*`, dan memasang `X-Robots-Tag: noindex, nofollow`.
- Font dibundle offline via `@fontsource-variable/bricolage-grotesque` dan `@fontsource-variable/plus-jakarta-sans`.

---

## 11. Pipeline Skrip dan Aset 3D

Seluruh 28 berkas di `scripts/`:

| Kategori | Skrip | Fungsi |
| :--- | :--- | :--- |
| **Validasi & Kontrak** | `check-contracts.mjs`, `check-site.mjs`, `check-tour.mjs`, `audit-assets.mjs` | Cek enum/float/XSS/em-dash lintas repo; cek HTML build & tautan; cek model/walkable tur 3D; audit aset |
| **Foto & Video** | `photos.json`, `prepare-photos.mjs`, `prepare-videos.mjs`, `prepare-covers.mjs`, `build-responsive-images.mjs` | Konversi foto/video sumber (`FFmpeg` untuk video), pembuatan sampul, resize WebP `480`/`960`/`1600` + `portrait` |
| **3D Gardenville (Blender / Python)** | `prepare-flora.py`, `read-gardenville.py`, `prepare-gardenville.py`, `gardenville-props.py`, `gardenville-street.py`, `gardenville-materials.py`, `gardenville-sky.py`, `garden_plans.py`, `garden_trees.py`, `flora_interiors.py`, `interior_details.py`, `cloth_normals.py`, `bake-flora.py`, `open-house.py`, `walkable.py` | Pipeline Blender 5.1 + Embree + SketchUp Importer untuk 5 tipe rumah, 9 lantai interior, grid walkable `2,5 cm` (40 sel/m), pencahayaan, pohon, dan normal kain oktahedral |
| **Tekstur 3D (Node)** | `flora-textures.mjs`, `gardenville-detail.mjs`, `gardenville-foliage.mjs`, `gardenville-sky.mjs` | Pembuatan `surface.webp`, `relief.webp`, atlas `daun.webp` (Poly Haven CC0), dan tekstur langit |

Format biner mesh `tki_bin_v1` (little-endian): 3 x `uint32` (jumlah verteks, indeks padat, indeks kaca) -> verteks (`XYZ int16` mm, `UV uint16`, `RGB uint8`, `1 byte` tipe permukaan) -> indeks `uint16` -> convex hull `XYZ int16` (kecuali `jalan.bin`). Saat build, `version-media.mjs` menghasilkan versi gzip `.packed.bin` untuk browser dengan `DecompressionStream`.

---

## 12. Konfigurasi Env dan Deployment

### 12.1 Seluruh 39 Variabel Lingkungan Backend (`backend/crates/platform/config/src/lib.rs`)

| Variabel | Default | Catatan Kritis |
| :--- | :--- | :--- |
| `APP_ENV` | `development` | `development` atau `production` |
| `HOST` / `PORT` | `127.0.0.1` / `3000` | Gunakan `0.0.0.0` di dalam container |
| `FRONTEND_ORIGIN` | `localhost:4321,127.0.0.1:4321,localhost:5173,127.0.0.1:5173` | Origin tanpa path, dipisah koma |
| `TRUST_PROXY` | `false` | Set `true` **hanya** di belakang reverse proxy tepercaya |
| `TRUST_PROXY_HEADER` | `x-forwarded-for` | Hanya terima `x-forwarded-for`, `x-real-ip`, `cf-connecting-ip` |
| `ENABLE_API_DOCS` | `!is_production()` | `false` otomatis di `production` |
| `MAX_JSON_BODY_BYTES` | `2097152` (2 MiB) | Rentang `1024..=52428800` |
| `DEPLOY_WEBHOOK_URL` | (kosong) | Opsi 1 pemicu publish (HTTP/HTTPS tervalidasi) |
| `RAILWAY_DEPLOY_TOKEN` | (kosong) | Opsi 2 pemicu publish (wajib bersama 2 var di bawah) |
| `RAILWAY_WEBSITE_SERVICE_ID` / `RAILWAY_WEBSITE_ENV_ID` | (kosong) | Target redeploy GraphQL Railway |
| `LOCAL_BUILD_COMMAND` | (kosong) | Opsi 3 pemicu publish (shell lokal; tidak memicu watcher) |
| `AUTO_PUBLISH_DEBOUNCE_SECS` | `0` (mati) | Maks `3600`; hanya aktif untuk webhook/Railway |
| `DATABASE_URL` | `postgres://tki:tki_local_dev_password@127.0.0.1:5432/tki` | Wajib diganti di produksi |
| `DB_MAX_CONNECTIONS` / `DB_MIN_CONNECTIONS` | `10` / `1` | `min <= max`, `max >= 1` |
| `DB_ACQUIRE_TIMEOUT_SECS` | `10` | Timeout koneksi pool |
| `DB_IDLE_TIMEOUT_SECS` / `DB_MAX_LIFETIME_SECS` | `300` / `1800` | Rotasi koneksi pool |
| `DB_STATEMENT_TIMEOUT_MS` | `15000` | Set `0` sementara saat migrasi berat |
| `DB_STATEMENT_CACHE_CAPACITY` | `100` | Set `0` untuk Supavisor transaction pooler (port `6543`); melewati `statement_timeout` sesi |
| `DB_RUN_MIGRATIONS` | `true` | Auto-run SQLx migration saat startup |
| `STORAGE_BACKEND` | `local` | `local` atau `s3` |
| `LOCAL_STORAGE_DIR` | `./data/objects` | Bind mount Linux wajib `chown -R 10001:10001` |
| `LOCAL_STORAGE_SIGNING_SECRET` | dev default | Wajib acak >= 32 byte di produksi |
| `PUBLIC_BASE_URL` | `http://127.0.0.1:{PORT}` | Origin yang dapat dijangkau browser |
| `S3_BUCKET` / `S3_REGION` / `S3_FORCE_PATH_STYLE` | `tki-assets` / `us-east-1` / `true` | Cloudflare R2: region `auto`, path-style `false` |
| `S3_ENDPOINT` / `S3_PUBLIC_URL` | (kosong) | Wajib isi `S3_ENDPOINT` jika `STORAGE_BACKEND=s3` |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | (kosong) | Kredensial S3/MinIO/R2 |
| `PRESIGN_UPLOAD_TTL_SECS` / `PRESIGN_DOWNLOAD_TTL_SECS` | `900` / `900` | 15 menit |
| `MAX_UPLOAD_BYTES` | `262144000` (250 MiB) | Batas ukuran objek media |
| `JWT_SECRET` / `JWT_ISSUER` | dev default / `tki-backend` | Wajib acak >= 32 byte di produksi |
| `JWT_ACCESS_TTL_SECS` / `REFRESH_TOKEN_TTL_DAYS` | `900` / `30` | 15 menit / 30 hari |
| `CATALOG_FILE` | `../shared/catalog.json` | Path relatif dari CWD `tki-seed` |
| `FRONTEND_PUBLIC_DIR` / `INTERIOR_TS_FILE` | `../frontend/public` / `../frontend/src/data/interior.ts` | Konfigurasi path opsional |
| `WALKABLE_JSON_FILE` | `../frontend/src/data/walkable.json` | Opsional; jika hilang, seed tur 3D dilewati |
| `BOOTSTRAP_ADMIN_EMAIL` / `NAME` / `PASSWORD` | (kosong) | Sandi 12-256 byte; kosongkan kembali setelah seed pertama |

### 12.2 Variabel Lingkungan Frontend & Dashboard

| Aplikasi | Variabel | Fungsi & Catatan |
| :--- | :--- | :--- |
| `frontend` | `API_URL` | Origin API **tanpa `/api`** (loader menambahkan `/api/v1/export/catalog`). Fallback: `PUBLIC_API_URL`, lalu `shared/catalog.json`. |
| `frontend` | `DEV_API_ORIGIN` | Target proxy `/api` saat dev (default `http://127.0.0.1:3000`). |
| `frontend` | `SITE_URL` | Canonical URL (default `https://tamankopoindah.co.id`). |
| `frontend` | `ASTRO_OUTPUT` | `static` (default) atau `server`. |
| `dashboard` | `VITE_API_BASE_URL` | Kosongkan saat memakai proxy Vite/Caddy. Jika langsung, isi tanpa `/api`. Jangan taruh rahasia. |
| `dashboard` | `API_PROXY_TARGET` | Target `/api/*` di Caddy (default Railway di `dashboard/Caddyfile`). |
| `dashboard` | `PORT` | Port Caddy (default `8080`). |

### 12.3 Topologi Deployment Produksi

- **Website ([vercel.json](vercel.json)):** Root Directory = root monorepo, output `frontend/dist`, rewrite `/api/:path*` ke Railway, redirect 6 slug klaster lama (`blossomville-townhouse`, `sherwood`, `pinewood-redwood`, `sommerville`, `springville` -> `/hunian/`, `tradepoint` -> `/komersial/`), HSTS `max-age=31536000`, `CSP`, `X-Frame-Options: DENY`.
- **Dashboard ([dashboard/Dockerfile](dashboard/Dockerfile), [dashboard/Caddyfile](dashboard/Caddyfile)):** Build multi-stage `node:26-alpine` (`VITE_API_BASE_URL=""`) -> runtime `caddy:2-alpine`. Wajib pasang HTTPS di depan Caddy.
- **Backend ([backend/Dockerfile](backend/Dockerfile), [backend/compose.prod.yaml](backend/compose.prod.yaml)):** Build multi-stage `rust:1-bookworm` + `cargo-chef` -> runtime `debian:bookworm-slim`, user sistem `tki` (UID `10001`), `cap_drop: [ALL]`, `no-new-privileges:true`, bind `127.0.0.1:3000` (`BIND_HOST`), MinIO ter-pin tag `RELEASE.2025-04-22T22-12-26Z` + `minio-init`, healthcheck `/api/ready`.
- **Urutan rolling deploy:** selalu deploy **backend terlebih dahulu** sebelum dashboard baru karena backend menolak field JSON tak dikenal (`#[serde(deny_unknown_fields)]`).

---

## 13. Panduan Menjalankan, Verifikasi, dan Troubleshooting

### 13.1 Quickstart Lokal (PowerShell)

```powershell
# 1. Dependensi Node (frontend adalah workspace root; dashboard terpisah)
npm ci
npm ci --prefix dashboard

# 2. Database & env backend
Copy-Item backend\.env.example backend\.env
docker compose -f backend\compose.yaml up -d --wait postgres

# 3. Seed & API (Windows tanpa MSVC: tambah +stable-x86_64-pc-windows-gnu setelah cargo)
cargo run --manifest-path backend\Cargo.toml --locked --bin tki-seed
cargo run --manifest-path backend\Cargo.toml --locked --bin tki-api

# 4. Jalankan website (dengan API lokal) & dashboard di terminal lain
$env:API_URL = 'http://127.0.0.1:3000'
npm run dev:frontend
npm run dev:dashboard
```

### 13.2 Perintah Pemeriksaan Penuh

```powershell
npm run check:contracts     # Enum, float serialization, XSS sinks, em-dash, fallback estate
npm run check               # contracts + astro check + tsc --noEmit + clippy -D warnings
npm run test                # cargo test --workspace (backend)
npm run build               # Build frontend + dashboard + binary rilis Rust
node scripts/check-site.mjs # Validasi HTML & tautan frontend/dist
node scripts/check-tour.mjs # Validasi model & walkable tur 3D
```

### 13.3 Backup & Restore (On-Premise)

```bash
# Backup PostgreSQL harian
docker exec tki-postgres pg_dump -U tki -d tki -Fc > /mnt/data/tki/backups/tki-$(date +%F).dump

# Restore PostgreSQL
docker exec -i tki-postgres pg_restore -U tki -d tki --clean --if-exists < /mnt/data/tki/backups/tki-YYYY-MM-DD.dump

# Backup Object Storage (local vs MinIO)
rsync -av /mnt/data/tki/objects/ /mnt/data/tki/backups/objects/
mc mirror --overwrite local/tki-assets /mnt/data/tki/backups/objects
```

### 13.4 Matriks Troubleshooting Cepat

| Gejala | Penyebab Umum | Tindakan |
| :--- | :--- | :--- |
| `/api/ready` mengembalikan `503` | `database=error`, `storage=error`, atau `cache=warming` | Cek `DATABASE_URL`/PG, akses direktori/bucket S3, dan jalankan `tki-seed` |
| Astro tetap menampilkan katalog lokal | `API_URL` berakhir `/api` (`/api/api/v1/export/catalog`) atau API belum siap | Set `API_URL=http://127.0.0.1:3000` (tanpa `/api`) |
| `EACCES` di volume disk lokal Docker Linux | Folder host dibuat Docker sebagai `root:root`, container berjalan UID `10001` | `sudo chown -R 10001:10001 /mnt/data/tki/objects` |
| Link `link.exe not found` saat `cargo build` di Windows | Toolchain default MSVC tanpa Build Tools | Gunakan `cargo +stable-x86_64-pc-windows-gnu ...` |
| `tki-api.exe` Access denied (os error 5) | Proses `tki-api.exe` lama masih berjalan dan mengunci binary | Hentikan proses lama sebelum rebuild/test |
| Login dashboard tidak menyimpan sesi di prod | Cross-site cookie `*.vercel.app` vs `*.up.railway.app` | Pasang reverse proxy same-origin (`/api/*`) + cek `FRONTEND_ORIGIN` |
| Form kontak hanya membuka draf WA/email | `POST /api/inquiries` gagal atau terkena limit `5/menit/IP` | Cek rewrite `/api/*`, respons API, dan log proxy |
| Tombol Terbitkan sukses tetapi situs belum berubah | Tidak ada webhook/Railway/local cmd, atau `last_publish_status: "error"` | Periksa `last_publish_error` pada respons `/api/v1/admin/sync/publish` |

---

## 14. Kondisi Git dan Drift Terbuka

Transparansi kondisi working tree per **29 Desember 2026** (tidak disembunyikan):

### 14.1 Dua Drift Konfigurasi yang Terdeteksi Saat Audit Dokumentasi

| # | Lokasi | Temuan Apa Adanya | Dampak |
| :---: | :--- | :--- | :--- |
| 1 | [frontend/.env.example](frontend/.env.example) | Masih tertulis `API_URL=http://127.0.0.1:3000/api` | Memicu permintaan ganda `/api/api/v1/export/catalog` bila disalin mentah |
| 2 | [frontend/vercel.json](frontend/vercel.json) & [dashboard/Caddyfile](dashboard/Caddyfile) | HSTS masih `max-age=63072000; includeSubDomains; preload`, berbeda dari [vercel.json](vercel.json) root & `backend/bins/api/src/lib.rs` (`max-age=31536000`) | Berisiko preload HSTS terlalu dini pada subdomain bila deploy standalone dipakai |

> Catatan verifikasi tautan `/api/docs` di dashboard: [dashboard/src/components/AdminShell.tsx](dashboard/src/components/AdminShell.tsx) (baris 310) dan [dashboard/src/pages/SettingsPage.tsx](dashboard/src/pages/SettingsPage.tsx) (baris 250) **sudah** dibungkus kondisi `import.meta.env.DEV`, sehingga tautan tersebut tidak dirender pada build produksi (sejalan dengan temuan `L2`).

### 14.2 Catatan Lainnya di Repositori

- **Perubahan lokal belum di-commit:** working tree lokal memuat serangkaian perbaikan keamanan, pembaruan frontend SSR/middleware/halaman, `dashboard/Dockerfile` & `Caddyfile`, serta pembaruan skrip yang belum seluruhnya di-push ke `origin/main` saat dokumen ini dibuat. Commit dokumentasi ini hanya menyertakan keempat berkas README (`README.md`, `frontend/README.md`, `dashboard/README.md`, `backend/README.md`) agar tidak menyeret berkas kode/konfigurasi lain tanpa tinjauan eksplisit.
- **`backend/Dockerfile`:** menggunakan tag floating `rust:1-bookworm` (sebelumnya pin minor `1.89`).
- **Foto fasilitas pihak ketiga:** lihat catatan clearance pada [5.2 Fasilitas Kawasan](#52-fasilitas-kawasan-6-kategori).
- **`backend/.env`:** dipastikan terabaikan oleh `.gitignore` (`git check-ignore backend/.env` -> terkonfirmasi).

---

## 15. Referensi Berkas dan Repositori Terkait

| Dokumen | Isi |
| :--- | :--- |
| [frontend/README.md](frontend/README.md) | Panduan teknis website Astro, tur 3D, build statis/SSR, Vercel |
| [dashboard/README.md](dashboard/README.md) | Panduan teknis dashboard React/Vite, RBAC, upload 3 tahap, Caddy |
| [backend/README.md](backend/README.md) | Panduan teknis backend Rust, endpoint, rate limit, produksi |
| [docs/SYNC_BLUEPRINT.md](docs/SYNC_BLUEPRINT.md) | Audit historis 120 gap & hasil load test Fase A-F |
| [docs/FLORA.md](docs/FLORA.md) | Pipeline lengkap model 3D Gardenville (Blender, SketchUp, WebGL) |
| [docs/ASET.md](docs/ASET.md) | Inventaris 82+ foto/denah sumber dan pemetaan halaman |
| [docs/FASILITAS.md](docs/FASILITAS.md) | Sumber foto & lokasi fasilitas sekitar |
| [docs/VIDEO.md](docs/VIDEO.md) | Spesifikasi 6 video kawasan & serah terima |
| [backend/docs/ARCHITECTURE.md](backend/docs/ARCHITECTURE.md) | Arsitektur modular monolith & desain ekspansi CCTV/MediaMTX |
| [backend/docs/DEMO.md](backend/docs/DEMO.md) | Skenario demo PoC 10 menit via Scalar UI |
| [backend/docs/LOCAL_AND_ONPREM.md](backend/docs/LOCAL_AND_ONPREM.md) | Panduan lokal bare-metal, Docker, backup, dan on-premise |

---

<div align="center">
  <sub>TAMAN KOPO INDAH V &#183; MONOREPO <code>tamankopoindah5</code> &#183; UNLICENSED</sub><br>
  <a href="https://github.com/greenlifehouse325-ai/website-tki">website-tki</a> &#183;
  <a href="https://github.com/greenlifehouse325-ai/dashboard-tki">dashboard-tki</a> &#183;
  <a href="https://github.com/greenlifehouse325-ai/backend-tki">backend-tki</a>
</div>
