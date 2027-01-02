# Catatan Progres Backend Rust (Living Document)

> File ini **wajib diperbarui** setiap selesai mengerjakan fitur atau fase agar konteks tidak hilang lintas sesi.
> Lihat juga blueprint sinkronisasi Frontend ↔ Backend & skala 1.000+ item: [`../docs/SYNC_BLUEPRINT.md`](../docs/SYNC_BLUEPRINT.md).

## Status Fase

| Fase | Ruang Lingkup | Status | Catatan |
|---|---|---|---|
| Fase 0 | Cargo Workspace, `AGENTS.md`, Docker Compose (lokal & prod), `Dockerfile`, platform crates (`config`, `database`, `storage`, `telemetry`, `http_common`) | Done & Verified | `rusty-s3` + `reqwest` (`native-tls`) terkompilasi bersih |
| Fase 1 | 8 migrasi SQLx (`iam`, `media`, `models3d`, `content`, `inquiries`, `audit`, + `0008_security_hardening`) + CLI `tki-seed` | **Done & Verified Live** | Teruji di PostgreSQL 17.12 portable (idempoten 2× + bootstrap `super_admin`) |
| Fase 2 | Modul `iam` (Argon2id, JWT, refresh token family rotation & reuse detection, lockout 5× gagal, HttpOnly cookie, RBAC, API keys) + modul `audit` | Done & Tested | 3/3 unit test `tki-iam` + e2e lockout & replay revocation lulus |
| Fase 3 | Modul `content` & `inquiries` + paritas `/api/*` + pre-serialized `Bytes` RAM cache + `GET /api/v1/admin/dashboard/stats` | Done & Tested | E2E parity lulus termasuk `GET /api/inquiries -> 404` & `429` |
| Fase 4 | Modul `media` (S3 presign + LocalFs HMAC signed upload + magic-byte validation) & `models3d` (validasi biner `.bin`/`.glb`) | Done & Tested | E2E & live upload `calista-1.bin` (`553 KB`, `tki_bin_v1`) → `active` → `audit.logs` lulus |
| Fase 5 | Composition root `bins/api` (OWASP headers, CSRF Origin guard, body limit terpisah) + OpenAPI Scalar (`/api/docs`) + e2e mock tests | Done & Tested | 4/4 e2e test `tki-api` lulus |
| Fase 6 | Verifikasi (`fmt`, `clippy -D warnings`, `test`, `build --release --bins`) | **PASS** | 0 warning, 18/18 test lulus, binary release siap |
| Fase 7 | Dashboard Admin standalone (`dashboard/`, Vite + React 19 + Tailwind CSS 4 + Recharts) selaras desain Marhas dengan palet TKI V | **PASS** | `tsc --noEmit` & `vite build` lulus (9 halaman, HttpOnly cookies, 0 token di `localStorage`) |
| Fase 8 | Uji live PostgreSQL 17.12 portable + `tki-seed` + `tki-api.exe` smoke test end-to-end | **PASS** | Migrasi 0001–0008, seed idempoten, login cookie, CSRF `403`, CRUD, upload 3D, replay `401`, audit log |

## Keputusan Arsitektur yang Sudah Dikunci
- **Bahasa/Framework**: Rust (`1.89+` / `1.100.1` GNU), Axum `0.8`, Tokio, Tower-HTTP.
- **Database**: PostgreSQL 17 dengan isolasi 1 schema per modul (`iam`, `media`, `models3d`, `content`, `inquiries`, `audit`). Runtime parameterized `sqlx::query` / `query_as` agar dapat dikompilasi tanpa DB hidup.
- **TLS**: `tls-native-tls` (`schannel` bawaan Windows, `libssl3` di Linux Docker) agar tidak menarik C/ASM build `ring` / `aws-lc-sys`.
- **Object Storage**: Dual adapter melalui trait `ObjectStorage`:
  - `s3` → `rusty-s3` (pure-Rust SigV4) + `reqwest` untuk MinIO (lokal / on-premise disk sendiri) & Cloudflare R2 (cloud).
  - `local` → Direktori disk lokal (`LOCAL_STORAGE_DIR`) dengan URL upload/download bertanda tangan HMAC sementara (`/api/v1/storage/local/...`).
- **Frontend**: `frontend/`, `shared/catalog.json`, `scripts/`, dan `vercel.json` **tidak disentuh**.
- **Legacy Data**: `backend/data/inquiries.sqlite` dari NestJS lama tetap dipertahankan di disk (tidak dihapus).
- **Root Cleanup**: `npm install` telah menghapus 250 paket NestJS dari `node_modules` root; `"@types/node": "^24.0.0"` ditambahkan ke `devDependencies` root `package.json` agar `astro check` di `frontend/astro.config.mjs` tetap lulus (**0 errors, 0 warnings, 0 hints**) tanpa menyentuh `frontend/`.
  - *Catatan Vercel*: `vercel.json` menjalankan `npm ci --workspace frontend --include=dev`. Pastikan di build Vercel berikutnya `@types/node` ikut terpasang dari root `devDependencies`; jika Vercel mengabaikannya saat `--workspace frontend`, tambahkan `"@types/node"` langsung ke `frontend/package.json` (saat ini `frontend/` dibiarkan 100% tidak berubah).
- **CCTV Masa Depan**: Dipisahkan ke **MediaMTX** (Media Plane) sedangkan backend Rust menjadi **Control Plane** (auth hook, registrasi kamera, PTZ, event log terpartisi bulanan).

## Status Lingkungan Lokal (Terverifikasi 2026-12-25)
1. **WinLibs MinGW-w64 (`BrechtSanders.WinLibs.POSIX.UCRT`)** sudah terpasang via `winget`, bersama `rustfmt` dan `clippy` pada toolchain `stable-x86_64-pc-windows-gnu` (`rustc 1.100.1`).
2. **PostgreSQL 17.12 portable** (user-space, tanpa perlu hak admin/UAC/Docker) terpasang di `C:\Users\arief\.local\pg17\pgsql\bin`, dengan data cluster di `backend/data/postgres` (gitignored) dan file konfigurasi rahasia lokal di `backend/.env` (gitignored; kredensial acak dibuat lokal).
3. **Bug nyata yang ditemukan & diperbaiki saat uji live PostgreSQL 17**:
   - `tki-seed` (`bins/seed/src/main.rs`): `shared/catalog.json` memiliki nilai string rentang/komposit (`calista`: `"72/83"`, `"66/72"`; `alpine`: `"4+1"`, `"3+1"`). Ditambahkan parser `parse_leading_decimal` / `parse_leading_i32` disertai `tracing::warn!` tanpa menyentuh `shared/catalog.json`.
   - `backend/.env.example`: `BOOTSTRAP_ADMIN_NAME` sebelumnya tanpa tanda kutip sehingga `dotenvy` berhenti membaca baris berikutnya (`BOOTSTRAP_ADMIN_PASSWORD`) secara diam-diam. Diperbaiki menjadi `BOOTSTRAP_ADMIN_NAME="Admin Taman Kopo Indah"`.
   - `crates/platform/config/src/lib.rs`: default `FRONTEND_ORIGIN` diperluas mencakup `http://localhost:5173,http://127.0.0.1:5173` untuk dashboard admin.
4. **Quality gate yang sudah lulus (100% hijau)**:
   - `cargo +stable-x86_64-pc-windows-gnu fmt --all`
   - `cargo +stable-x86_64-pc-windows-gnu clippy --workspace --all-targets -- -D warnings` (0 warnings, 0 errors)
   - `cargo +stable-x86_64-pc-windows-gnu test --workspace` (**20/20 tests passed**, termasuk `account_locks_after_five_failed_logins`, `caps_bucket_map_under_unique_key_flood`, dan `defensive_security_regression_checks`)
   - Audit kode keamanan lanjutan menemukan & menambal **4 celah nyata**:
     1. `media/src/presentation.rs`: `local_public_get_handler` dibatasi ketat ke prefix publik (`images/`, `heroes/`, `floorplans/`, `brochures/`, `videos/`, `models3d/` — memblokir akses anonim ke `cctv/` & `other/`), ditambah `nosniff` & `Content-Disposition: attachment` untuk non-gambar/non-video.
     2. `media/src/domain.rs`: `AssetKind::Other` memblokir MIME web aktif (`text/html`, `image/svg+xml`, JS, XML, CSS) untuk mencegah stored XSS.
     3. `iam/src/{domain,infrastructure,application}.rs`: `revoke_refresh_token` atomik (`WHERE id = $1 AND revoked_at IS NULL`) menutup race condition `TOCTOU` pada rotasi refresh token konkuren; jika kalah race, seluruh `family_id` langsung dicabut.
     4. `http_common/src/rate_limit.rs`: hard cap `MAX_BUCKETS = 16_384` (prune expired → fail closed bila penuh) mencegah pertumbuhan memori tak terbatas saat flood IP acak; ditambah penghapusan otomatis objek di storage bila validasi magic-byte/biner gagal (`media/src/application.rs`).
   - `cargo +stable-x86_64-pc-windows-gnu build --release --bins`
   - `cargo +stable-x86_64-pc-windows-gnu clippy -p tki-seed --all-targets -- -D warnings` & rebuild release `tki-seed`
   - `dashboard/`: `npm install`, `tsc --noEmit` (0 errors), `vite build` (`dist/assets/index-*.js` 741.96 kB, CSS 48.15 kB)
   - `npm run check --workspace frontend` (59 files: 0 errors, 0 warnings, 0 hints) — `frontend/`, `shared/`, `scripts/`, `vercel.json` 0 perubahan.
5. **Hardening Keamanan Aktif (Migrasi `0008_security_hardening.sql` + Middleware)**:
   - Rate limit global `120 req/mnt` & submit inquiry `5 req/mnt` (default `TRUST_PROXY=false`).
   - Argon2id + dummy timing shield + progressive account lockout (`5×` gagal → kunci `15` menit).
   - Refresh token rotation dengan `family_id` & deteksi replay (`auth.refresh_reuse_detected` → cabut seluruh keluarga token).
   - HttpOnly `SameSite=Lax` cookie (`tki_access`, `tki_refresh` di-scope ke `/api/v1/auth`, `+ Secure` saat `APP_ENV=production`) + CSRF Origin guard untuk semua request mutasi berbasis cookie.
   - `#[serde(deny_unknown_fields)]` pada DTO auth & presign upload, magic-byte validation (`PNG`/`JPEG`/`WebP`/`AVIF`/`MP4`/`MOV`/`WebM`/`PDF`/gzip/`.glb`/`.gltf`/`tki_bin_v1`).
   - Body limit ketat `2 MiB` pada `/api/*` (terpisah dari upload route), security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `X-XSS-Protection: 0`, `Permissions-Policy`, `CSP: default-src 'none'; frame-ancestors 'none'`, `Cache-Control: no-store` pada `/api/v1/admin/*`, `HSTS` saat production).
6. **Catatan**: Virtualisasi BIOS/firmware masih nonaktif sehingga WSL2 / Docker Desktop belum bisa menyala; gunakan PostgreSQL 17.12 portable (`C:\Users\arief\.local\pg17\pgsql\bin\postgres.exe -D backend\data\postgres`) atau aktifkan virtualisasi BIOS untuk `docker compose up -d`.
7. **Catatan `rustup` default**: `stable-x86_64-pc-windows-msvc` masih menjadi default global (tidak memiliki `link.exe`). Jalankan dengan `+stable-x86_64-pc-windows-gnu` atau jalankan `rustup default stable-x86_64-pc-windows-gnu` di terminal baru agar `npm run dev:backend`/`check`/`test`/`build` langsung memakainya.

## Hasil Benchmark Lokal (`--release`, TCP HTTP/1.1 `Connection: close`, 16 konkurensi)
Dijalankan lewat `bins/api/examples/local_bench.rs` dengan data asli `shared/catalog.json` & 19 file `.bin` Flora (`10.13 MB`, *read-only*):
- **Boot + bind** (termasuk 1× Argon2id hash): **65,3 ms**
- **`GET /api/health`**: **10.886 req/s**, avg **0,946 ms**, p50 **0,940 ms**, p95 **1,276 ms**, p99 **1,503 ms**
- **`GET /api/site` (RAM `Bytes`)**: **11.326 req/s**, avg **0,897 ms**, p50 **0,906 ms**, p95 **1,202 ms**, p99 **1,326 ms**
- **`GET /api/clusters` (JSON)**: **9.273 req/s**, avg **0,846 ms**, p50 **0,890 ms**, p95 **1,255 ms**, p99 **1,428 ms**
- **`GET /api/articles` (strip blocks)**: **9.017 req/s**, avg **0,932 ms**, p50 **0,910 ms**, p95 **1,643 ms**, p99 **2,151 ms**
- **`POST /api/inquiries` (no-DB, validasi penuh)**: **7.229 req/s**, avg **0,976 ms**, p50 **0,968 ms**, p95 **1,608 ms**, p99 **1,971 ms**
- **`POST /api/v1/auth/login` (Argon2id + JWT)**: **103 req/s**, avg **37,202 ms**, p99 **43,573 ms** *(sengaja mahal untuk keamanan brute-force; berjalan di `spawn_blocking`)*
- **Validasi biner 3D `tki_bin_v1`**: **19/19 file asli (`10,13 MB`) lolos dalam `0,64 ms` total (`0,034 ms/file`)**
- **Uji Live PostgreSQL 17.12 Portable (`tki-api.exe` release + `STORAGE_BACKEND=local`)**:
  - Migrasi `0001`–`0008`: **~97 ms** (fresh) / **~12 ms** (idempoten).
  - Seed idempoten 2×: `3` klaster, `7` unit, `6` fasilitas, `12` artikel, `3` kontak marketing, `9` model & grid walkable 3D, `6` role IAM, `1` bootstrap `super_admin`.
  - `POST /api/inquiries` (`INSERT` live PG17 + audit log, incl. overhead klien PowerShell): **18,51 ms** (cold), **11,29 ms**, **9,68 ms** (warm).
  - Login HttpOnly cookie (`tki_access` + `tki_refresh` scoped ke `/api/v1/auth`), `GET /api/v1/admin/dashboard/stats` (`Cache-Control: no-store`), blokir CSRF Origin asing (**`403`**), CRUD fasilitas (`201` → `204`), upload real `calista-1.bin` (`553.318 B`, `PUT 200` → `complete` validasi header + SHA-256 → `DELETE 204`), rotasi & deteksi replay refresh token (**`401`**), serta `8` entri tercatat di `audit.logs`.
- *(Belum diukur: latensi jaringan internet publik Indonesia ↔ Railway Singapore.)*


## Pembaruan 2026-12-26 (Implementasi Fase A sampai F Selesai)
- Migrasi `0009_sync_and_hardening.sql` aktif di database lokal PostgreSQL 17.
- Seluruh perbaikan keamanan, integritas tipe data (`rust_decimal` float JSON), `Range/206`, `tki-seed` non-destruktif (`--force`), dan `export/catalog` selesai serta lulus `cargo fmt`, `clippy --all-targets -- -D warnings`, dan `cargo test --workspace` (8/8 e2e).
- Dashboard (`dashboard/`) dan Frontend Astro Hybrid SSG (`frontend/`) sudah tersambung penuh dan lulus check/build/audit.
- Uji beban sintetik terisolasi (1.012 artikel, 1.000 media, 103 klaster) selesai dengan `EXPLAIN` 0.065 ms (artikel) dan 0.086 ms (inquiries), serta build Astro 1.130 halaman dalam 7.68 s.
- `frontend/dist` telah dikembalikan ke build produksi katalog asli (30 halaman).


## Pembaruan Akhir (2026-12-26)
- Admin CRUD lengkap untuk 8 tabel Migration `0009` (`destinations`, `landmarks`, `handover_chapters`, `estate_gallery`, `page_heroes`, `map_pins`, `page_sections`, `redirects`).
- `revoke_refresh_family` langsung memutus grace window 5 detik agar token dalam keluarga yang dicabut langsung mengembalikan `401`.
- `cargo fmt --all`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace` (14/14 `api_e2e`), dan `cargo build --release --bins` lulus.
- `dashboard` menambah `SiteContentPage.tsx`, self-hosted `@fontsource-variable` (tanpa Google Fonts CDN), dan menghapus `<AdminProvider>` ganda di `main.tsx`.
- `frontend` memperbaiki enum `ContactForm.tsx` (`'info'` ke `'general'`), menambahkan penjaga enum di `scripts/check-contracts.mjs`, dan memasang `localApiProxy()` post-hook di `astro.config.mjs` untuk Astro 7 `trailingSlash: 'always'`.
- Uji langsung browser + PG17 + `target/release/tki-api.exe` lulus (`POST /api/inquiries` `201 Created`, baris uji `Uji Browser E2E` dihapus bersih, `sync_state` direset).

## Integrasi penghuni MyTKI

- Pisahkan koneksi Supabase dari database website. Tambahkan migrasi kuota asisten dan peninjauan akun pending, dashboard persetujuan serta audit admin.
- Terapkan pemeriksaan perangkat saat akses dan refresh, OTP, sesi pemulihan, preferensi, FCM HTTP v1, serta chat Responses API dengan lampiran dan kuota.
- Uji otomatis meliputi penolakan akun sebelum persetujuan, tinjauan ulang, JWT, perangkat, aliran SSE dan filter token FCM. SMTP, respons model asli dan penerimaan perangkat memerlukan kredensial operasional terpisah.

### Penyempurnaan alur otentikasi

Tambahkan pemeriksaan undangan, langkah khusus verifikasi OTP pemulihan enam digit, tiket sekali pakai selama lima menit yang terikat perangkat, serta batas permintaan kode. Perbarui kontrak reset-password agar hanya menerima recovery_ticket bersama email dan new_password. Aplikasi lama yang masih mengirim OTP dan kata sandi sekaligus perlu diperbarui.

### Asisten penghuni dan panduan MyTKI

Migrasi residents 0007 menambah indeks GIN untuk pencarian teks lengkap, khusus materi terbit tanpa identitas penghuni. GET /api/v1/resident/ai/status memuat kuota, dengan batas per akun 50 permintaan per bulan dan batas global tetap berlaku. POST /api/v1/resident/ai/chat menerima web_search opsional. Pertanyaan aktual publik dapat memicu satu pencarian web. Lampiran, riwayat, jumlah unit serta referensi internal dipisahkan dari pencarian. SSE membawa searching, delta, source dan done dengan output_tokens. Uji dengan pertanyaan publik terkini, lalu buka tautan sumber dan periksa jawaban terpisah tentang cara verifikasi unit.
