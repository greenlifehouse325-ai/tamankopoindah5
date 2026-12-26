# Blueprint Sinkronisasi Frontend Astro ↔ Backend Rust (Audit Final Lengkap: 120 Temuan)

> **Dokumen hidup (anti-lupa).** Wajib dibaca sebelum mengubah migrasi DB, DTO Rust, tipe dashboard, atau loader `frontend/`.
> Status saat ini: **Tahap Perencanaan (belum mengubah kode `frontend/` maupun mengaktifkan webhook)**.

## 1. Pola Arsitektur Target (100% Lokal / Disk Sendiri)
- **Hybrid SSG + Penyimpanan Lokal + Trigger Rebuild Kecil** (tanpa Cloudflare, tanpa Railway, tanpa layanan cloud; cloud seperti Cloudflare R2 / Vercel / Railway hanya **opsi masa depan** lewat `.env`):
  - `frontend/` (Astro) tetap build statis agar super cepat dan tetap hidup walau backend restart (dilayani lokal lewat Nginx/Caddy atau Astro preview; opsi cloud: CDN Vercel).
  - Gambar (`480w`/`960w`/`1600w` + `portrait` WebP), PDF, video, dan `.bin`/`.packed.bin` 3D dilayani dari disk lokal `STORAGE_BACKEND=local` (atau MinIO server kantor; opsi cloud: Cloudflare R2). Jika beda domain/port, **wajib aktifkan CORS `GET/HEAD` untuk WebGL** + `Cache-Control: public, max-age=31536000, immutable`.
  - Perubahan di dashboard menandai `content.sync_state` (debounce 45 dtk + minimal jeda 2 menit) atau tombol manual *"Terbitkan ke Website"*, lalu memicu rebuild Astro lokal (atau opsional 1 POST kecil ke deploy hook bila nanti pakai cloud).
  - `ContactForm.tsx` mengirim langsung ke `POST /api/inquiries` (dengan fallback draf WhatsApp/email bila gagal).

## 2. Checklist Lengkap 120 Gap & Bug Terverifikasi

### A. Kontrak Data & Bug Kritis Frontend
- [ ] **#1 Form Kontak** (`ContactForm.tsx`): tambah `phone`, `consent`, honeypot `website`, mapping `selected[]` -> `request` (`visit` | `brochure` | `general`); naikkan batas `email` backend `160` -> `254`.
- [ ] **#2 Varian Unit & Catatan** (`content.units`): tambah `building_label`, `land_label`, `bedrooms_label`, `bathrooms_label`, `note`, `price_label` (`"72/83"`, `"66/72"`, `"4+1"`, `"3+1"`, harga komersial).
- [ ] **#3 Sumber Artikel `null`** (`berita/[slug].astro`): sembunyikan link bila `source` `null`; tambah `external_source_url` & `focal_position`.
- [ ] **#4 Crash Fatal Build** (`picks`, `CompareHomes`, `marketing[0]`): tambah `editorial_slot` + fallback terbaru; `CompareHomes` fallback 2 unit pertama; larang hapus kontak marketing terakhir + fallback `site.phoneHref`.
- [ ] **#5 Footer & Booking** (`SiteFooter.astro`, `navigation.ts`): ganti `site.hours[0]/[1]` ke `.map()`; tarik nomor WA `booking` dari `site.marketing[0]?.phone`.

### B. Konten Frontend Belum Ada Model/CRUD Backend
- [ ] **#6 Brosur** (`brochures.ts`): tabel `content.brochures` sudah ada (`edition`, `size_label`); tambah `cover_path`/`cover_asset_id`, `unit_page_map JSONB`, seed, CRUD, UI.
- [ ] **#7 Video + `tradepoint.mp4` + Serah Terima** (`films.ts`, `CommunityPhotos.astro`): seed 6 video (termasuk `tradepoint.mp4`), tambah `content.handover_chapters` (`start_seconds`), CRUD, UI.
- [ ] **#8 Destinasi & Landmarks** (`places.ts`): kedua tabel sudah ada di `0005_content.sql`; tambah `extra_asset_id` di `content.landmarks`, seed keduanya, CRUD, UI.
- [ ] **#9 Galeri Foto Udara** (`AreaGallery.astro`): tambah `content.estate_gallery` (33 foto `udara-*` + label grup).
- [ ] **#10 Hero Desktop + `.portrait.webp`** (`heroes.ts`): tambah `content.page_heroes` dengan `portrait_asset_id`.
- [ ] **#11 10 Pin Peta Interaktif** (`AreaMap.astro`): tambah `content.map_pins` (`pos_x`, `pos_y`, `info`, `target_url`, `is_3d_entry`).
- [ ] **#12 FAQ Beranda** (`FaqSection.astro`): tambah `content.faqs` + hindari hardcode nama marketing/telepon/jam buka.
- [ ] **#13 ParkWalk & Topik Pengelolaan** (`ParkWalk.astro`, `pengelolaan/index.astro`): tabel `content.page_sections` (`section_key`, `items JSONB`).
- [ ] **#14 Redirect SEO** (`vercel.json`): tambah `content.redirects` (6 redirect eksisting + auto-redirect saat ubah slug aktif).

### C. Media, 3D & Infrastruktur Build
- [ ] **#15 Pipeline Gambar Responsif** (`Photo.astro`): generate WebP `480`, `960`, `1600` + `portrait` (hero) otomatis saat `complete_upload`.
- [ ] **#16 CORS WebGL & Header Cache Storage Beda Origin** (`flora.ts`, `vercel.json`): CORS `GET/HEAD` + header cache immutable di Nginx/MinIO lokal (atau di R2 bila nanti pakai cloud) + kompatibilitas `.packed.bin`.
- [ ] **#17 `version-media.mjs` & `scripts/check-site.mjs`**: skip `?v=` untuk URL eksternal `https://` ter-hash; baca snapshot sumber & hilangkan asersi hardcoded yang rapuh.
- [ ] **#18 Tur 3D Flora** (`FloraTour.astro`, `interior.ts`): seed `model_rooms`, dimensi `width_m`/`depth_m`, `floors_supported`, URL eksplisit tanpa trik `flora -> light.webp`.
- [ ] **#19 SEO** (`SiteLayout.astro`): tambah `@astrojs/sitemap` (index), `robots.txt`, meta `og:image`/`og:title`/`twitter:card`.
- [ ] **#20 Workspace `@types/node` (Khusus Bila Deploy Vercel)** (`vercel.json`): pastikan `@types/node` terpasang saat `npm ci --workspace frontend --include=dev`.

### D. Bug & Kekurangan Backend / Dashboard
- [ ] **#21 Counter `dashboard_stats` & Grafik 100 Baris**: `inquiries` & `media` sudah pakai `COUNT(*)`; ganti `.len()` klaster/fasilitas/artikel/model3d ke SQL `COUNT(*)` dan sediakan agregasi status + tren 7 hari WIB dari server (jangan hitung di `OverviewPage.tsx` dari `limit=100`).
- [ ] **#22 Bug Zona Waktu WIB** (`OverviewPage.tsx`): ganti `d.toISOString().slice(0,10)` setelah `setHours(0,0,0,0)` lokal ke formatter tanggal lokal `YYYY-MM-DD`.
- [ ] **#23 Pencarian Dropdown** (`Models3dPage.tsx`): tambah `?q=` server-side di `GET /api/v1/admin/media`.
- [ ] **#24 `AssetPickerModal` Visual**: ganti input teks raw `image key` di `ClustersPage`/`FacilitiesPage`/`ArticlesPage` dengan pemilih thumbnail.
- [ ] **#25 Cache Refresh & Webhook**: tambah `POST /api/v1/admin/cache/refresh`, `GET /api/v1/export/catalog`, dan `content.sync_state` + tombol *"Terbitkan ke Website"*.

### E. Temuan Baru Audit Putaran 3 (#26-#33)
- [ ] **#26 Batas Keras `MAX_GALLERY_ITEMS = 64`** (`content/src/application.rs`): galeri klaster ditolak > 64 foto dan hanya ada `PUT` replace penuh; tambah CRUD per item + paginasi.
- [ ] **#27 `room-walk.ts` Membaca `walkable.json` Statis**: ganti lookup nama file mesh lokal ke `/api/v1/models3d/{slug}` atau `/3d/{slug}.walkable.json`.
- [ ] **#28 `PlanViewer.astro` Deteksi Peta dari URL**: ganti `pathname.includes(...)` dengan `data-flora-map="area|block"`.
- [ ] **#29 `OfficeMap.astro` Hardcode Koordinat & Judul**: pindahkan `office_lat`, `office_lng`, `office_maps_url` ke `content.site_settings` + `SettingsPage.tsx`.
- [ ] **#30 `FilmRoom.astro` Hardcode 5 Kolom & `/media/{id}.mp4`**: grid dinamis + pakai URL video dari katalog.
- [ ] **#31 Hardcode di `komersial`, `hunian`, `404`, `FacilityDirectory`, `pengelolaan/[slug]`**: guard `shops[0]` kosong, pindahkan `PhotoPanels`/`udara-187`/`elara`/`picks` ke data dinamis + fallback aman.
- [ ] **#32 Streaming Lokal `local_public_get_handler`** (`media/src/presentation.rs`): tambah dukungan `Range/206` untuk video `#t=`, izinkan PDF `inline` agar tombol "Buka PDF" tidak memaksa unduh, kenali `.bin`/`.packed.bin` di `guess_mime`, dan pisahkan aset statis dari rate limit global `120/mnt/IP`.
- [ ] **#33 Edit Kontak, Search Audit Server, & Paginasi List**: tombol edit kontak di `SettingsPage`, `?q=` server-side di `AuditPage`, serta `?limit=&cursor=&q=` di list `clusters`/`articles` publik & admin.

### F. Blocker Kritis Baru Audit Putaran 4 (#34-#42) - WAJIB DIBERESKAN SEBELUM INTEGRASI
- [ ] **#34 Silent Data Wipe Saat Edit di Dashboard**:
  - `ClustersPage.tsx` (`saveCluster` L123-133) tidak mengirim `siteplan`, `source`, `label`, `video`, `sort_order` -> backend mereset ke `None`/`0` (menghapus `peta-gardenville` & `Hunian`!).
  - `ClustersPage.tsx` (`saveUnit` L196-207) tidak mengirim `image_asset_id`, `floorplan_asset_id`, `sort_order` -> reset `NULL`/`0`.
  - `ArticlesPage.tsx` (`save` L91-101) tidak mengirim `source`, `image_asset_id` -> reset `NULL`.
  - `FacilitiesPage.tsx` (`save` L64-73) tidak mengirim `image_asset_id`, `sort_order` -> reset `NULL`/`0`.
  - `Models3dPage.tsx` (`openRooms` L219-236) hanya memuat ruangan bila `is_published === true` -> simpan ulang ruangan model draf menghapus semua pose lama! (Butuh `GET /api/v1/admin/models3d/{id}`.)
- [ ] **#35 `building` & `land` Terkirim sebagai String (`"46.00"`)**: live `/api/clusters` mengirim string dari `rust_decimal` default, padahal `types.ts` (L52-53) bertipe `number` dan `estate.ts` (`area()` L36-37) melewati `toLocaleString('id-ID')` sehingga tampil `46.00 m²`. Plus `calista` terpotong `72.00`/`66.00`.
- [ ] **#36 Upload `model3d_packed`/`hero` Hilang & Dropdown 3D Salah Filter (HTTP 400)**: `MediaPage.tsx` (L28-35) tidak punya opsi `model3d_packed` dan `hero`. `Models3dPage.tsx` (L105-108) mencampur `model3d_mesh` + `model3d_packed` di satu dropdown untuk dua kolom berbeda, padahal backend (`models3d/src/application.rs` L314-319) menolak silang jenis dengan HTTP `400`.
- [ ] **#37 Model 3D Kosong Bisa Tayang & `.bin` > 32 MiB Lolos Validasi**: `models3d/src/application.rs` (`set_published` L146-175) mengizinkan publish tanpa aset (live `elara-1`: `is_published: true` dengan 5 `*_asset_id: null` & `rooms=0`). `media/src/application.rs` (L193-204, L376-384) meloloskan `model3d_mesh` > 32 MiB tanpa cek valid, mengisi `sha256` dengan `"large-object"` bila tanpa ETag, dan L397 mengunci nama persis `"jalan.bin"`.
- [ ] **#38 Validasi FK & Struktur JSONB Kurang (HTTP 500)**: `replace_cluster_gallery` (`content/src/application.rs` L365-391) & `upsert_walkable` (`models3d/src/application.rs` L259-310) tidak mengecek keberadaan `cluster_id`/`model_id` (FK error jadi 500), `create/update` konten tidak mengecek `image_asset_id`/`floorplan_asset_id` aktif di `media.assets`, dan `upsert_walkable` hanya mengecek `is_array()` tanpa memvalidasi isi `rle_rows`/`walls`.
- [ ] **#39 Casing JSON Campur Aduk**: `phoneHref`, `soldUnits`, `readingMinutes` (camelCase) bercampur dengan `image_asset_id`, `is_sold`, `sort_order`, `is_published`, `updated_at` (snake_case) dalam objek yang sama (`content/src/domain.rs` L18-174). Wajib disatukan di `shared/contracts.schema.json`.
- [ ] **#40 Kategori Artikel & Tanggal UTC di `ArticlesPage.tsx`**: L9 hanya menyediakan tombol `['berita','promo','panduan','kegiatan']` tanpa input bebas (data live memakai `'Kabar kawasan'`), dan L24/L64 memakai `new Date().toISOString().slice(0,10)` (UTC, salah hari pukul `00:00-06:59 WIB`).
- [ ] **#41 `SettingsPage` `marketing` Diabaikan & `estate.ts` `whatsapp()` Crash**: `PUT /api/v1/admin/site` menerima field `marketing` namun `upsert_site` (`content/src/infrastructure.rs` L297-318) mengabaikannya. `estate.ts` (L39-40) `whatsapp()` crash bila `site.marketing` kosong. Juga `Models3dPage.tsx` (L167) belum menyediakan input `version`, dan `MediaPage.tsx` meninggalkan baris `pending` bila `PUT` gagal.
- [ ] **#42 Perubahan `frontend/` Belum Di-commit & Charset Header**: `git status` menunjukkan perubahan lokal pada `BrochureActions.astro`, `ContactForm.tsx`, `index.astro`, `flora.ts`, `footer.css`, `FaqSection.astro`, `package.json`, `vercel.json` (amankan/cek sebelum Fase E). Header Rust sebaiknya eksplisit `application/json; charset=utf-8` (isi UTF-8 `/api/site` terverifikasi valid).

### G. Temuan Baru Verifikasi Putaran 5 (#43-#46)
- [ ] **#43 `tki-seed` Merusak Data Admin Saat Dijalankan Ulang** (`backend/bins/seed/src/main.rs`):
  - `seed_site` (L239) menjalankan `DELETE FROM content.marketing_contacts` (menghapus kontak baru & mengganti UUID lama!).
  - `seed_clusters` (L284) & `seed_articles` (L383) menghapus ulang `cluster_gallery` (termasuk link `asset_id`) & `article_blocks` **di luar transaksi DB** serta menimpa editan admin.
  - `seed_models3d` (L412, L424) menimpa `title` dan `walkable_grids` admin.
  - Perbaikan: seed hanya `ON CONFLICT DO NOTHING` (kecuali flag eksplisit `--force`).
- [ ] **#44 `media.count_active()` Menghitung Baris `pending`** (`media/src/infrastructure.rs` L170): query hanya `WHERE deleted_at IS NULL` tanpa `AND status = 'active'`, sehingga upload gagal/`pending` menggelembungkan angka `assetsCount` di dashboard.
- [ ] **#45 Bug Template `cluster/[slug].astro`, `AreaMap.astro`, `UnitDirectory.astro`, `AreaGallery.astro`, `CommunityPhotos.astro`, `NewsArchive.astro`**:
  - `cluster/[slug].astro`: L100 hardcode **"Peta Gardenville"** & **"Peta edisi Desember 2026"** untuk semua klaster bersiteplan; L87 `0{i+1}` mencetak `010` jika fitur >= 10; L32/59/86/102/106 hardcode `gardenville`/`grand-sommerville`/`calista`.
  - `AreaMap.astro`: L29/L47/L115 mengunci `is_3d_entry` & skip marker pada index `0` saja + hardcode rasio `2688/1899` & `70.647cqw`.
  - `UnitDirectory.astro`: L47 hardcode tombol 3D hanya untuk `gardenville/flora` (seharusnya cek model 3D publik tersedia).
  - `AreaGallery.astro`: L18 `album[0]` crash bila kosong; L54 mengasumsikan `960w` & `1600w` selalu ada.
  - `CommunityPhotos.astro`: L6/L21 memakai path terpisah `/media/tradepoint-unit.webp` (tanpa `srcset`).
  - `NewsArchive.astro`: L20 filter kategori peka huruf besar/kecil (bisa duplikasi chip bila inkonsisten).
- [ ] **#46 Tidak Ada `GET /api/v1/admin/models3d/{id}`** (`models3d/src/presentation.rs` L161-333): melengkapi #34 agar dashboard dapat memuat pose ruangan & grid walkable untuk model 3D yang masih berstatus draf.

### H. Temuan Final Sweep 100% File (#47-#53)
- [ ] **#47 Auto-Refresh Sesi Mati di `/api/v1/auth/me`** (`dashboard/src/lib/api.ts` L51, `admin-context.tsx` L108): kondisi `!path.startsWith('/api/v1/auth/')` mencegah refresh otomatis saat `access_token` (15 mnt) habis padahal `refresh_token` (30 hari) masih berlaku. Kecualikan hanya `login`, `refresh`, dan `logout`.
- [ ] **#48 Guard RBAC & Status Mentah di Dashboard** (`OverviewPage.tsx` L268/L276/L660, `App.tsx`): tombol cepat "Upload File" & "Atur Klaster" tampil bagi `sales`/`viewer` dan `App.tsx` tidak memblokir rute tanpa izin (HTTP `403`); tabel pesan menampilkan enum Inggris mentah (`new`/`contacted`/`scheduled`/`closed`) dan donut melupakan `brochuresCount` & `videosCount`.
- [ ] **#49 `kontak/index.astro` Memotong Jalur `estate.ts`** (`kontak/index.astro` L7): mengimpor `shared/catalog.json` langsung; bila Fase E hanya mengganti `estate.ts`, `/kontak/` tetap basi dan tetap crash di `marketing[0].phone`.
- [ ] **#50 Bug `hours.split(' · ')` & Hardcode Teks Halaman** (`pengelolaan/index.astro` L91/L12-13/L61-63, `brosur.astro` L19-44, `berita/index.astro` L11-56): jam buka tanpa `' · '` mencetak `undefined`; `brosur.astro` mengunci sampul, ukuran, dan `printEditions` hanya untuk `gardenville`; `berita/index.astro` mengunci judul/deskripsi sorotan & 4 `guides`.
- [ ] **#51 Crash `FloraTour`, `.replace('.1920.webp')`, `.replace('.bin')`, & `ParkWalk`** (`FloraTour.astro` L2/L36/L119/L218, `flora.ts` L849, `PageHero.astro` L15, `PropertyHero.astro` L10, `ClusterRail.astro` L27, `ParkWalk.astro` L34): `gardenville!` crash build bila slug berubah; `flora`/`elara` `findIndex` mengembalikan `-1` -> crash runtime; kamera jalan hardcoded; `flora.ts` L849 mengasumsikan `.packed.bin` berada di path yang sama hasil `replace('.bin', '.packed.bin')` (404 setiap load bila beda UUID key); `replace('.1920.webp', '.portrait.webp')` rapuh; `ParkWalk` kunci `310svh` untuk 3 stop.
- [ ] **#52 `version-media.mjs` `.packed.bin` & `check-site.mjs` Tolak Unit Terjual** (`version-media.mjs` L22, `scripts/check-site.mjs` L121-254): `.packed.bin` hanya dibuat saat build file lokal (backend wajib generate saat upload); `check-site.mjs` L245 `assert(!place.soldUnits?.length)` **menggagalkan build** begitu 1 unit ditandai "Terjual", plus mengunci jumlah fasilitas (`7/1/2/4`), `tradepoint.mp4`, dan `gardenville/verona/pinewood`.
- [ ] **#53 Edge-Case Backend & Storage (`iam`, `s3`, `rate_limit`, `brochures`)**: `iam/src/application.rs` L106-112 mengembalikan `429` sebelum verifikasi password (bisa deteksi email terdaftar & lockout target); `storage/src/s3.rs` L138 `content_length.unwrap_or(0)` berisiko menolak file jika HEAD tanpa header; `rate_limit.rs` L60 fail-open jika mutex poison; `verona.pdf` berbeda dari unit `alpine` di katalog.

### I. Temuan Final Konfigurasi, OpenAPI & Skema Galeri (#54-#57)
- [ ] **#54 `compose.prod.yaml` Tanpa `minio-init` & Password DB Mentah** (`backend/compose.prod.yaml`): berbeda dari `compose.yaml` (dev), produksi tidak memiliki container `minio-init` pembuat bucket `tki-assets` (`/api/ready` akan langsung `503` di server baru); `DATABASE_URL` menyisipkan `${POSTGRES_PASSWORD}` mentah (gagal bila memuat `@`/`#`/`/`/`:`/`?`); `TRUST_PROXY: true` tanpa service reverse proxy Nginx/Caddy.
- [ ] **#55 `openapi.rs` Kurang 2 Route & Penyebab Pasti `rust_decimal`** (`backend/bins/api/src/openapi.rs`, `backend/Cargo.toml` L55): `upsert_marketing_handler` dan `delete_marketing_handler` belum terdaftar di `openapi.rs` meski aktif di `content::admin_router`. `Cargo.toml` memakai feature `serde-with-float` (opt-in per field), bukan `serde-float` atau `#[serde(with = ...)]` sehingga `#35` mengirim `"46.00"` string.
- [ ] **#56 Drift Dua `vercel.json` & `dashboard/` di Luar Root Workspace** (`vercel.json`, `frontend/vercel.json`, `package.json`, `dashboard/vite.config.ts`): `frontend/vercel.json` kehilangan 6 `redirects` dan header keamanan (`CSP`, `HSTS`, `X-Frame-Options`, `Permissions-Policy`) yang ada di root `vercel.json`; root `package.json` hanya memuat workspace `frontend` sehingga `npm run check/build` melewati `dashboard/`; `vite.config.ts` hanya mem-proxy `/api` di mode dev.
- [ ] **#57 `ClusterDetail` Menghilangkan `id` & `asset_id` Galeri** (`content/src/infrastructure.rs` L378-383, `content/src/domain.rs`): API hanya mengembalikan dua array paralel `gallery: Vec<String>` & `captions: Vec<String>`, sehingga dashboard tidak dapat membaca/mempertahankan `asset_id` atau `id` item galeri (melengkapi `#26` & `#34`).

### J. Temuan Tambahan Timeout, Normalisasi Nomor & CSS (#58-#61)
- [ ] **#58 `TimeoutLayer` 30 dtk Memutus Upload 250 MB** (`backend/bins/api/src/lib.rs` L268, `MediaPage.tsx`): `TimeoutLayer(30s)` membungkus seluruh router termasuk `PUT /api/v1/storage/local/object/{*key}`, sehingga upload video/3D besar (> 30 dtk di Wi-Fi/LAN) terputus HTTP `408` dan menyisakan baris `pending`. `MediaPage.tsx` juga belum menolak `file.size === 0` sebelum presign.
- [ ] **#59 Risiko `tel:tel:...` & `wa.me/0812-...` Rusak** (`content/src/application.rs` L699, `SettingsPage.tsx` L130/L239, `SiteFooter.astro` L37, `estate.ts` L40): backend mengizinkan `phoneHref` berawalan `tel:` padahal frontend menambahkan `tel:` lagi (`tel:tel:...`); `marketing_contacts.phone` tidak dinormalkan (`0812-...`/`+62 812...` merusak tautan `https://wa.me/...`).
- [ ] **#60 Koreksi Warna `base.css` Mengandalkan Substring Path** (`frontend/src/styles/base.css` L28-29): selector `img[src*="/images/udara-"]`, `/heroes/beranda.`, `/images/fasilitas/` kehilangan filter warna bila nama file berubah menjadi UUID storage key.
- [ ] **#61 Prospek Tertolak Saat Klaster Baru Diubah/Didraf** (`inquiries/src/application.rs` L64): `has_cluster(&interest)` hanya memeriksa klaster terbit di `ArcSwap`; pengunjung yang membuka tab lama bisa gagal kirim pesan (HTTP `400`). Simpan tetap dengan catatan atau cek juga tabel redirect.

### K. Temuan Tambahan Validasi UI, Paginasi Media, Index DB & Docs (#62-#65)
- [ ] **#62 Validasi Angka Kosong/Koma di Form Dashboard** (`ClustersPage.tsx` L266, `Models3dPage.tsx` L165): `Number("")` bernilai `0` sehingga luas bangunan/tanah kosong tersimpan `0 m²`; koma desimal `"46,5"` menjadi `NaN` tanpa pesan jelas; `floor_level` membiarkan `< 0` atau `> 10` di UI.
- [ ] **#63 Index DB Kurang untuk Paginasi 1.000+ Baris** (`0005_content.sql`, `0006_inquiries.sql`): belum ada index `content.articles(is_published, published_date DESC, id DESC)` untuk berita terbaru, maupun `inquiries.inquiries(created_at DESC, id DESC)` untuk list prospek tanpa filter `status`.
- [ ] **#64 `MediaPage.tsx` Terpotong di 50 File (Tanpa Paginasi UI)** (`MediaPage.tsx` L57): selalu memanggil `?limit=50` tanpa tombol *"Muat lebih banyak"* maupun `next_cursor`; file ke-51+ tidak pernah tampil di tabel `Foto & File`!
- [ ] **#65 Dokumentasi `LOCAL_AND_ONPREM.md` Basi** (`backend/docs/LOCAL_AND_ONPREM.md` L45/L106): L45 mengklaim `tki-seed` membaca `interior.ts` & `frontend/public/` (faktanya tidak), dan L106 masih mencontohkan `0008_...sql` sebagai migrasi berikutnya (sudah dipakai `0008_security_hardening.sql`).

### L. Audit Mendalam Putaran 10: Keamanan, Auth, Validasi & Penyimpanan Lokal (#66-#80)
- [ ] **#66 Token Akses JWT Tanpa `jti`, `aud`, `nbf`, & Cek `is_active`** (`iam/src/application.rs` L286, `iam/src/domain.rs` L41-50): `verify_access_token` hanya mengecek HS256 + `iss`. Admin yang dinonaktifkan, diturunkan perannya, atau baru logout tetap memegang akses penuh selama `JWT_ACCESS_TTL_SECS` (15 menit).
- [ ] **#67 Lockout Login Tidak Reset Setelah 15 Menit Lewat** (`iam/src/infrastructure.rs` L212-229, `iam/src/application.rs` L105-148): setelah `locked_until` kedaluwarsa, 1 kali salah sandi menaikkan `failed_login_count` dari `5` menjadi `6 >= 5` dan langsung mengunci akun lagi 15 menit selamanya hingga login berhasil.
- [ ] **#68 Balapan Refresh Token Paralel Mencabut Seluruh Sesi** (`iam/src/application.rs` L221-244): dua tab yang memanggil `/api/v1/auth/refresh` bersamaan saat access token habis membuat permintaan kedua gagal `revoke_refresh_token` lalu memanggil `revoke_refresh_family`, mengeluarkan admin dari semua tab sekaligus.
- [ ] **#69 Respons `login` dan `refresh` Mengirim Token Mentah di JSON Body** (`iam/src/presentation.rs` L222-292): meski dashboard memakai HttpOnly cookie, `access_token` dan `refresh_token` (30 hari) tetap ikut dikembalikan di JSON body (ringan/hardening: pisahkan mode cookie vs bearer API).
- [ ] **#70 `client_ip_key` Percaya `CF-Connecting-IP`/`X-Real-IP` Non-CF & Luput IPv4-Mapped IPv6** (`http_common/src/rate_limit.rs` L132-188): saat `TRUST_PROXY=true` di balik Nginx/Caddy lokal, penyerang bisa memalsukan `CF-Connecting-IP` untuk menembus rate limit. `is_internal_ip` tidak mengenali `::ffff:10.0.0.1`/`::ffff:127.0.0.1`.
- [ ] **#71 `local_put_handler` Rentan Replay/Overwrite Setelah File Aktif** (`media/src/presentation.rs` L242-308): presigned PUT URL berlaku 15 menit dan tidak mengecek apakah aset masih berstatus `pending`. Pemilik URL yang sama bisa menimpa file terverifikasi dengan byte lain berukuran sama.
- [ ] **#72 File `soft_delete` Tetap Bisa Diunduh Publik & Byte Tidak Dibersihkan** (`media/src/application.rs` L318, `media/src/presentation.rs` L362-400): `soft_delete` tidak mengecek referensi konten, tidak menghapus byte di disk/S3, dan `local_public_get_handler` membaca disk langsung tanpa memeriksa `status`/`deleted_at` di DB.
- [ ] **#73 `presign_download` Melayani Aset `pending` (Belum Divalidasi)** (`media/src/application.rs` L310): tautan unduhan sudah bisa dibuat untuk aset yang belum lolos validasi magic bytes maupun SHA-256.
- [ ] **#74 Validasi `image/avif` & `video/mp4` Hanya Cek `ftyp` + `.bin` > 32 MiB Lolos** (`media/src/application.rs` L359, L417, L424): file `.mp4` bisa lolos sebagai `.avif` (dan sebaliknya) karena brand `ftyp` tidak diperiksa. Melengkapi `#37`: `model3d_mesh` `application/octet-stream` > 32 MiB langsung `return None`.
- [ ] **#75 Role `device_cctv` Memegang `media:write` Tanpa Batas `kind`** (`0002_iam.sql` L65, `media/src/presentation.rs` L101-127, L228-238): API key CCTV dapat mengunggah `hero`/`pdf`/`model3d_mesh` dan menghapus seluruh aset website.
- [ ] **#76 `validate_media_ref` & `is_safe_href` Kurang Ketat** (`content/src/application.rs` L747, `http_common/src/validation.rs` L46-69): `is_safe_href` meloloskan `/\evil.example` (dinormalisasi browser menjadi `//evil.example`), `https://` tanpa host, dan menolak anchor `#bagian`; `validate_media_ref` tidak menolak `..` atau `\`.
- [ ] **#77 `is_valid_email` Meloloskan Karakter Kontrol & `<script>` di Local-Part** (`http_common/src/validation.rs` L71-93): domain berawalan/berakhiran `-`, karakter `\x01`-`\x1f`/`\x7f`, `..` di local-part, serta `<script>@a.com` lolos cek email.
- [ ] **#78 `validate_object_key` Meloloskan `?`, `#`, `%`, Spasi & Nama Windows** (`storage/src/lib.rs` L131-147): `?`/`#` merusak URL publik dan tanda tangan S3; `CON`/`NUL`/`COM1` dan trailing `.`/spasi bermasalah di NTFS Windows.
- [ ] **#79 `local.rs` `put_bytes` Bentrok Temp File Lintas Ekstensi & Restart** (`storage/src/local.rs` L196-204): `with_extension("tki_tmp_{seq}")` memetakan `foto.webp` dan `foto.png` ke temp path yang sama (`foto.tki_tmp_0`), sementara `TEMP_FILE_SEQ` reset ke `0` tiap restart.
- [ ] **#80 Buffer Penuh 250 MiB di RAM & Header CSP Hilang di Storage Lokal** (`media/src/presentation.rs` L293, L311, L362, `bins/api/src/lib.rs` L244-252): 4 upload atau unduhan video paralel bisa menyedot 1 GB RAM; `local_storage_api` tanpa CSP sandbox; `local_get_handler` tidak mengecek `backend_name() == "local"`.

### M. Audit Mendalam Putaran 10: Bug Logika, Integritas DB, & Kontrak API (#81-#97)
- [ ] **#81 Unassign Prospek (`assigned_to: null`) Diam-Diam Gagal** (`inquiries/src/presentation.rs` L38, L141, `infrastructure.rs` L135): `Option<Option<Uuid>>` tanpa double-option deserializer membaca JSON `null` sebagai `None` (`set_assigned = false`), sehingga PIC tidak pernah bisa dilepas.
- [ ] **#82 `assigned_to` Tidak Diverifikasi & Audit Tidak Mencatat PIC** (`inquiries/src/application.rs` L169-209, `0006_inquiries.sql` L16): UUID acak apa pun tersimpan karena tidak ada validasi eksistensi user di `iam.users`.
- [ ] **#83 `POST /api/inquiries` Menolak Payload Tanpa Key Opsional `email`/`interest`** (`inquiries/src/application.rs` L214-227): `read_field` mewajibkan kedua key bertipe string di JSON, gagal `400` jika tidak dikirim (`undefined`/`null`).
- [ ] **#84 `dashboard_stats_handler` Menyembunyikan Outage DB sebagai `0` & Blokir `media_manager` (`403`)** (`bins/api/src/lib.rs` L537-580, `0002_iam.sql` L62): semua error DB ditelan `.unwrap_or(0)`, `brochures`/`videos` dibaca dari `ArcSwap` bukan DB, dan role `media_manager` tidak punya `content:read` sehingga ringkasan gagal `403`.
- [ ] **#85 `refresh_cache()` Gagal Pasca-Commit & Startup Katalog Kosong Lolos `/api/ready`** (`content/src/application.rs` L76-152, `bins/api/src/main.rs` L64-66): mutasi DB sukses dapat membalas `500` bila `refresh_cache()` gagal (retry terkena `409`); startup gagal memuat cache tetap meloloskan `/api/ready` `200 ready` dengan `[]`.
- [ ] **#86 Validasi `unit`/`models3d` Tanpa Batas Atas & Angka Negatif Picu HTTP `500`** (`content/src/application.rs` L868, `models3d/src/application.rs` L346-411, `0004_models3d.sql` L16-17): `bedrooms`/`bathrooms`/`carports` negatif kena `CHECK` (`23514`) jadi `500`; `building`/`land`/`width_m`/`depth_m` meluapkan `NUMERIC` jadi `500`; `models3d` meloloskan `unit_slug` tanpa `cluster_slug`, slug tak terdaftar, dan `metadata` non-object.
- [ ] **#87 `UpsertClusterRequest` Menghilangkan `hero_asset_id`, `siteplan_asset_id`, `video_asset_id`** (`content/src/presentation.rs` L51-65, `0005_content.sql` L43-45): ketiga kolom DB sudah ada tetapi API admin belum menerima/mengembalikannya.
- [ ] **#88 `models3d` `width_m`/`depth_m` String & Endpoint `/unpublish` Belum Ada** (`models3d/src/domain.rs` L21-24, `presentation.rs` L119-128): melengkapi `#35`/`#55` (`Decimal` dikirim `"7.00"`/`"12.00"`); tidak ada `POST /models3d/{id}/unpublish`.
- [ ] **#89 `validate_site` Terima `tel:abc<script>` & Marketing Terima Nomor Tanpa Digit** (`content/src/application.rs` L285, L773): melengkapi `#59`.
- [ ] **#90 Query Cache Publik Ikut Memuat Galeri, Unit, & Blok Artikel Draf** (`content/src/infrastructure.rs` L350-367, L747-754): walau `only_published = true`, query anak tidak memfilter induk yang terbit.
- [ ] **#91 `presign_upload` Bocorkan `pending` Saat Gagal Presign & Filter List Media Tak Divalidasi** (`media/src/application.rs` L48-103, L277-281): salah ketik `?status=actve` diam-diam mengembalikan `[]`; belum ada job cleanup untuk `refresh_tokens` kedaluwarsa dan `pending` media lama.
- [ ] **#92 Constraint DB Kurang (`email`, `audit.logs`, `failed_login_count`, `actual_size_bytes`)** (`0002_iam.sql` L6, `0003_media.sql`, `0007_audit.sql`, `0008_security_hardening.sql` L5): belum ada unique index `LOWER(email)`, belum ada trigger/REVOKE append-only `audit.logs`, `failed_login_count` tanpa `CHECK >= 0`, `status='active'` tanpa `CHECK (actual_size_bytes IS NOT NULL)`.
- [ ] **#93 `AppConfig` Terima Config Rusak & IPv6 `HOST` Gagal Parse** (`platform/config/src/lib.rs` L141-294, `bins/api/src/main.rs` L88): `min_connections > max_connections`, TTL `0`/`-5`, `FRONTEND_ORIGIN` huruf besar (gagal cocok dengan `Origin` browser), `S3_ENDPOINT` tanpa skema `http(s)://`, serta `HOST=::1` gagal di `format!("{}:{}", host, port).parse()`.
- [ ] **#94 Kompresi `gzip`/`br` Mati & CORS Blokir `Range`/`ETag`/`X-Request-Id`** (`backend/Cargo.toml` L42, `bins/api/src/lib.rs` L323, `content/src/presentation.rs` L254): JSON 1.000 artikel (~1,5 MB) dikirim tanpa kompresi; CORS tidak mengizinkan `Range`/`If-None-Match` dan tidak mengekspos `Accept-Ranges`/`Content-Range`/`ETag`/`X-Request-Id`; hanya `/api/clusters` yang memasang `Cache-Control`.
- [ ] **#95 `openapi.rs` `/api/inquiries` Tanpa Skema & `statement_timeout` Mati Saat Cache `0`** (`bins/api/src/openapi.rs` L51, `platform/database/src/lib.rs` L39): request body form publik masih `Value`; `DB_STATEMENT_CACHE_CAPACITY=0` ikut mematikan `statement_timeout` (ringan/preventif).
- [ ] **#96 `tki-seed`: Race `.fetch_one`, `floor_level` Hanya `1`/`2`, & Paksa `gardenville`/`floor`** (`bins/seed/src/main.rs` L424, L436, L461): dua eksekusi paralel bisa gagal `RowNotFound`; `floor3`/`floor0` salah masuk lantai `1` (melengkapi `#43`).
- [ ] **#97 `compose.prod.yaml`: Tanpa `PUBLIC_BASE_URL`, Izin `USER tki` Bind-Mount, Healthcheck Liveness, & MinIO `:latest`** (`compose.prod.yaml` L22, L36-78, `compose.yaml` L24, L53, `Dockerfile` L29-31): mode `local` di produksi membentuk URL `127.0.0.1:3000`; folder host buatan Docker (`root:root`) memicu `EACCES` bagi uid `10001`; healthcheck `/api/health` tidak cek DB/MinIO; `minio-init` tanpa CORS/policy baca publik & raw `${MINIO_ROOT_PASSWORD}` di `/bin/sh -c` (melengkapi `#54`).

### N. Audit Mendalam Putaran 10: Bug State, UX, Dark Mode & Aksesibilitas Dashboard (#98-#108)
- [ ] **#98 Logout Tidak Mereset `route` & Tidak Ada Sinkronisasi URL** (`dashboard/src/App.tsx` L18, `admin-context.tsx` L160): user baru dengan role lebih rendah bisa langsung mendarat di halaman terlarang bekas user sebelumnya; refresh `F5` selalu balik ke `overview`.
- [ ] **#99 Sesi Habis di Tengah Kerja Tidak Mengarahkan ke `LoginPage`** (`dashboard/src/lib/api.ts` L51-56): saat refresh token gagal (`false`), `user` tidak dikosongkan sehingga admin terjebak error toast berulang.
- [ ] **#100 `confirmAction` Menimpa Promise Lama & `refreshStats` Telan `403`** (`dashboard/src/lib/admin-context.tsx` L88, L101): konfirmasi berurutan menggantung promise pertama selamanya; gagal `403` pada `media_manager` dibiarkan `stats = null`.
- [ ] **#101 `MediaPage`: MIME Fallback Kurang, Drop Tanpa Cek `accept`, Filter Tak Lengkap, & Tanpa Retry/Thumbnail** (`dashboard/src/pages/MediaPage.tsx` L100-103, L120-128, L226, L274, L332, L368-375): file `.mp4`/`.webm`/`.avif` tanpa `file.type` gagal `400`; tab filter melewatkan 6 jenis aset; tidak ada tombol retry `/complete` untuk `pending`, tidak ada thumbnail, dan status berbahasa Inggris mentah.
- [ ] **#102 `Models3dPage`: `openRooms` Telan Error (Hapus Pose DB!), `optNum("abc")` Jadi `null`, & Asset > 100 Hilang** (`dashboard/src/pages/Models3dPage.tsx` L105, L152, L225, L489, L496): error jaringan saat membuka model terbit menampilkan form ruangan kosong yang bila disimpan **menghapus semua pose ruangan di DB**; angka tak valid mengirim `null`; belum ada UI `walkable` grid.
- [ ] **#103 `InquiriesPage`: Cari Hanya 25 Baris, `request` Inggris, & Tanpa Pilih PIC** (`dashboard/src/pages/InquiriesPage.tsx` L58-70, L135, L177-180): pesan di luar 25 baris awal tak ditemukan kotak cari; `visit`/`brochure`/`general` tidak diterjemahkan; `assigned_to` tidak terekspos.
- [ ] **#104 `OverviewPage`: Bucket WIB Salah di `00:00-06:59`, Chart Tak Dibatasi, & Tab `"Riwayat"` Tanpa Izin** (`dashboard/src/pages/OverviewPage.tsx` L105, L112, L189, L557): membandingkan `created_at.slice(0,10)` (UTC) dengan tanggal lokal sehingga pesan jam `02:00 WIB` salah hari (melengkapi `#22`); error fetch ditelan diam-diam; tab `"Riwayat"` tetap tampil tanpa `audit:read`.
- [ ] **#105 `ClustersPage`/`ArticlesPage`/`FacilitiesPage`: Default Key Hardcoded, Tanpa Validasi Slug, Stepper Terbatas, & Editor Kurang** (`ClustersPage.tsx` L104, L191, L250, L582-585, `ArticlesPage.tsx` L26, L66, L91, L157, `FacilitiesPage.tsx` L48, L56-62): default `'edelweiss'`/`'elara'`/`'udara-127'` rawan rusak; stepper lantai/carport mentok `6`; `ArticlesPage` menimpa `reading_minutes` kustom dan tanpa filter kategori; belum ada UI galeri klaster maupun edit/urut poin fasilitas.
- [ ] **#106 `AuditPage` Tanpa Modal Detail `summary` & `SettingsPage` `/api/docs` Salah Origin** (`AuditPage.tsx` L120-131, `SettingsPage.tsx` L50-94, L180): JSON `summary` terpotong tanpa detail; `actor_type` Inggris mentah; kontak tanpa validasi/urut/`is_active`; tautan `/api/docs` tidak memakai `VITE_API_BASE_URL`.
- [ ] **#107 Modal, Drawer, Toast, Kontras Gelap & Font Eksternal** (`GuidedFlowModal.tsx` L110-112, `AdminModal.tsx` L31, `AdminShell.tsx` L218, L252, L359, L480, L523, L579, `AdminPrimitives.tsx` L86, `dashboard/index.html` L9-14): backdrop menutup modal walau sedang `submitting`; drawer mobile tanpa `Escape`/focus trap; badge pesan hilang saat sidebar diciutkan; `cmdQuery` tak direset; tombol `PageHeader`, toast & `confirmDialog` kurang kontras mode gelap; `index.html` memuat Google Fonts eksternal (tidak 100% offline).
- [ ] **#108 Tidak Ada Test Suite UI `dashboard/` & Risiko Peer Recharts 2 vs React 19** (`dashboard/package.json`): ringan/maintainability, belum ada `vitest`/`playwright` untuk regresi 10 halaman.

### O. Audit Mendalam Putaran 10: Bug Runtime, Aset, SEO, A11y & Deploy Frontend (#109-#120)
- [ ] **#109 `flora.ts`: Batas Dekompresi 16 MiB, `< 12` Byte `RangeError`, & Tanpa `webglcontextlost`** (`frontend/src/scripts/flora.ts` L852, L907, L1549, L1571): `.bin` 16-32 MiB selalu gagal gzip client; buffer pendek melempar `RangeError`; kehilangan konteks WebGL pasca-buka membuat layar hitam permanen tanpa pemulihan; hull kosong ditolak.
- [ ] **#110 `version-media.mjs`: `.packed.bin` Buang `?v=` & Lewatkan Ekstensi Upload Baru** (`frontend/version-media.mjs` L12-23, `flora.ts` L749): regex melewatkan `.jpg`/`.jpeg`/`.avif`/`.webm`/`.glb`/`.gltf`, tidak cek `existsSync`, dan `.replace('.bin','.packed.bin')` menghilangkan `?v=`.
- [ ] **#111 `estate.ts` `photo()` Rusak untuk URL Penuh & `area()` Hanya Ganti `/` Pertama** (`frontend/src/data/estate.ts` L35-36): URL `https://...` berubah menjadi `'/images/https://....960.webp'`; `replace('/',' atau ')` tidak mengganti semua slash.
- [ ] **#112 `BrochureActions.astro` `download` Diabaikan Lintas Origin** (`frontend/src/components/BrochureActions.astro` L9): bila PDF pindah ke origin storage/API berbeda, browser membuka PDF alih-alih mengunduh (butuh dukungan `?download=1` dengan `Content-Disposition: attachment`).
- [ ] **#113 `ContactForm.tsx`: Celah 10 Spasi Prefill, Duplicate Key `hours`, & `maxLength` Tak Sinkron** (`frontend/src/components/ContactForm.tsx` L96, L101, L114-118): `minLength={10}` lolos 10 spasi bila `onChange` belum terpanggil; `key={hour}` duplikat bila jam identik; `maxLength` (`80`/`1500`) berbeda dari backend (`100`/`2000`); link `instagram` kosong tetap dirender.
- [ ] **#114 `SiteFooter.astro` & `WhatsApp.astro` Kosong/Broken Saat Data Kosong** (`SiteFooter.astro` L15, L34, L44, `WhatsApp.astro` L23): `marketing` kosong menyisakan heading/popup kosong; `maps`/`instagram` kosong merender `<a href="">`.
- [ ] **#115 `SiteLayout.astro` Tanpa Skip-Link & `astro.config.mjs` Tanpa `trailingSlash: 'always'`** (`SiteLayout.astro` L16, L25, L35, `astro.config.mjs`): berisiko duplikasi URL canonical `/berita` vs `/berita/` dan navigasi keyboard kurang aksesibel.
- [ ] **#116 `scripts/audit-assets.mjs` Mengunci Jumlah File Lokal (82/6/5/6)** (`scripts/audit-assets.mjs` L21-38): gagal saat 1 foto/kegiatan/fasilitas/video baru ditambah atau pindah storage (melengkapi `#52`).
- [ ] **#117 `vercel.json`: CSP Longgar, Cache Prefix Kurang, & `frontend/vercel.json` Path Rusak** (`vercel.json` L21, L71, `frontend/vercel.json` L4-5): CSP belum mengatur `script-src`/`connect-src`/`img-src`/`media-src`/`form-action`; cache header melewatkan `floorplans/`/`brochures/`/`videos/`/`models3d/`; `../scripts/check-site.mjs` gagal bila Root Dir diset ke `frontend/`.
- [ ] **#118 `gallery-gestures.ts` Crash `< 2` Tombol / `NaN` & `scroll-reveal.ts` Tersembunyi Saat `Ctrl+F`** (`gallery-gestures.ts` L3-4, L28, `scroll-reveal.ts` L39-44): `loop(n, 0)` menghasilkan `NaN`; elemen `.page-hero` tertahan tersembunyi sebelum event scroll.
- [ ] **#119 `HomeNavigation.astro` `data-scenic` Hanya Cek `navigation[]`** (`HomeNavigation.astro` L6): halaman ber-hero gelap di luar navigasi utama berkontras rendah sebelum JS berjalan (ringan).
- [ ] **#120 Belum Ada CI Otomatis & `cargo-audit`/`deny.toml`/`npm audit`** (root & `backend/`): preventif/DevSecOps, belum ada workflow pengecekan kerentanan dependensi dan kontrak otomatis.

### Hasil Audit Data Nyata (`shared/catalog.json`, `walkable.json`, `frontend/public/`)
- **Bersih**: 0 gambar klaster/unit/denah/fasilitas/artikel hilang; `gallery.length === captions.length`; 0 duplikat slug; `excerpt <= 1000`; `readingMinutes` 2..5; `source` semua `https://`; `walkable.json` max `3862` byte (jauh di bawah batas 512 KB); `flora/` 83 file (0 file > 5 MB).
- **Konfirmasi spesifik**: kategori artikel asli `['Kabar kawasan', 'Panduan hunian', 'Inspirasi']` (bukan preset `ArticlesPage`); 4 field unit non-angka (`calista` `72/83`, `66/72`; `alpine` `4+1`, `3+1`); 1 artikel memuat `Baca Selengkapnya di:` + tautan `bandung.kompas.com` (`kirab-budaya-cap-go-meh-di-kabupaten-bandung-disambut-meriah`); total aset `heroes/` 18, `images/` 261 + `fasilitas/` 6 + `brosur/` 6 + `beranda/galeri-kegiatan/` 10, `media/brosur/` 6 PDF, `media/` 6 MP4 + 6 poster + `tradepoint-unit.webp`.

## 3. Aturan Skala 1.000+ Item
- Beranda: maks **6 klaster unggulan** (`is_featured`), **3 berita terbaru**, **12 foto udara** awal; dropdown `PropertyHero` lazy-load dari `/search-index/clusters.json`.
- Arsip Berita: paginasi statis **12/halaman** + `/search-index/articles.json` on-demand.
- `UnitDirectory`: filter lantai dinamis dari data + paginasi **12-20/halaman**; `CompareHomes` lazy-load `/search-index/units.json`.
- Galeri Klaster & Udara: render awal **12 foto**, batch berikutnya dari `/gallery/<slug>.json`.
- API: `?limit=&cursor=&q=` (maks `100/hal`).
- Sitemap: chunked sitemap index.
- Webhook: debounce 45 dtk + minimal jeda 2 menit.

## 4. Urutan Eksekusi
- **Fase A**: `shared/contracts.schema.json` + `scripts/check-contracts.mjs`
- **Fase B**: Migrasi `0009` + CRUD konten kurang + `COUNT(*)` + cache refresh + export + webhook `sync_state` + seed lengkap
- **Fase C**: Pipeline resize WebP `480/960/1600` & `portrait` + migrasi 401 file aset
- **Fase D**: Halaman dashboard tambahan + `AssetPickerModal` + search dropdown + fix bug WIB `OverviewPage` + tombol *"Terbitkan ke Website"*
- **Fase E**: Integrasi Hybrid `frontend/` + `ContactForm.tsx` + SEO + paginasi 1.000+ + update `version-media.mjs` & `check-site.mjs`
- **Fase F**: Uji beban sintetis 1.000 artikel, 1.000 foto, 100 klaster


## Status Implementasi Fase A sampai F (Terverifikasi 2026-12-26)

Seluruh implementasi sinkronisasi Backend Rust, Dashboard Admin, Pipeline Media, dan Frontend Astro Hybrid SSG selesai dan terverifikasi secara lokal (100% tanpa dependensi wajib layanan cloud).

### Ringkasan Perubahan Utama
- **Fase A (Kontrak & Skrip):** `shared/contracts.schema.json`, `scripts/check-contracts.mjs`, skrip root `package.json` (`check:dashboard`, `build:dashboard`, `check:contracts`).
- **Fase B (Database & Backend Rust):** Migrasi `0009_sync_and_hardening.sql` (idempoten, index `idx_content_articles_published_date` & `idx_inquiries_created_desc`, `token_version`, tabel konten dinamis & `sync_state`, trigger append-only `audit.logs`), hardening `iam`, `storage`, `media` (`Range/206`, `device_cctv`, anti-replay PUT), `models3d` (`unpublish`, `GET /admin/models3d/{id}`), `inquiries` (`analytics` WIB, PIC validation, `assigned_to: null`), `content` (`rust_decimal` float serialization, `Cache-Control: public, max-age=60`, `export/catalog`), `tki-seed` non-destruktif default (`--force` untuk overwrite, `COALESCE` backfill dimensi model 3D), serta `compose.yaml` / `compose.prod.yaml` (pinned MinIO tags, `minio-init`, `/api/ready`).
- **Fase C (Media Pipeline):** `scripts/build-responsive-images.mjs` menggunakan `sharp` untuk membuat varian WebP `480/960/1600` dan crop `portrait`.
- **Fase D (Dashboard Admin):** Perbaikan auto-refresh `/auth/me`, sinkronisasi URL hash & RBAC route guard, lock backdrop saat menyimpan, kontras dark-mode, `OverviewPage` memakai `inquiryAnalytics` & `syncState` + tombol **Terbitkan ke Website**, preservasi penuh field edit di `ClustersPage`/`ArticlesPage`/`FacilitiesPage`/`Models3dPage`, `AssetPickerModal` visual, editor galeri klaster, `ResourcesPage` baru (Brosur PDF, Video, FAQ), `InquiriesPage` PIC dropdown + pencarian server `?q=`, `AuditPage` pencarian server + modal detail, `SettingsPage` koordinat kantor + reorder/edit kontak marketing, dan `MediaPage` lengkap (`model3d_packed`, `hero`, pagination, retry verifikasi, thumbnail).
- **Fase E (Frontend Astro Hybrid SSG):** `frontend/src/data/source.ts` fetch build-time dari `API_URL/api/v1/export/catalog` dengan fallback otomatis ke `shared/catalog.json`, `estate.ts` bebas fatal `throw`, `ContactForm.tsx` terhubung ke `POST /api/inquiries` (nomor WA, consent, honeypot, fallback WA/email), `FaqSection.astro` dinamis, `OfficeMap.astro` dinamis, `NewsArchive.astro` filter case-insensitive + muat bertahap 12 artikel, `UnitDirectory.astro` filter lantai dinamis, `flora.ts` batas gzip 32 MiB + guard header `<12` byte, `SiteLayout.astro` OpenGraph/canonical trailing slash, `robots.txt`, serta sinkronisasi `frontend/vercel.json`.
- **Fase F (Load Test Sintetik 1.000 Item):**
  - Cluster PG17 terisolasi (`initdb --auth=trust`, dihapus otomatis setelah selesai): **1.012 artikel**, **1.000 aset media**, **103 klaster**, **107 unit**.
  - `EXPLAIN (ANALYZE, BUFFERS)` `content.articles`: `Index Scan using idx_content_articles_published_date`, **0.065 ms** (`shared hit=14`).
  - `EXPLAIN (ANALYZE, BUFFERS)` `inquiries.inquiries`: `Index Only Scan using idx_inquiries_created_desc`, **0.086 ms** (`shared hit=1`).
  - API debug (`tki-api`): `/api/articles?limit=12&offset=0` **33.4 ms** (4.780 B), `/api/articles?limit=12&offset=984` **36.4 ms** (4.771 B), `/api/clusters?limit=24&offset=0` **56.5 ms** (31.189 B), `/api/v1/export/catalog` cold debug **824.6 ms** (737.512 B).
  - Build Astro SSG (`1.012` artikel + `103` klaster): **7.68 s** (**10.80 s** total wall), **1.130 halaman HTML**.

### Catatan Cakupan & Verifikasi
- `cargo +stable-x86_64-pc-windows-gnu fmt --all`: bersih.
- `cargo +stable-x86_64-pc-windows-gnu clippy --workspace --all-targets -- -D warnings`: lulus (exit code 0).
- `cargo +stable-x86_64-pc-windows-gnu test --workspace`: seluruh unit test & 8/8 e2e test lulus (exit code 0).
- `tki-seed` (2x beruntun pada PG17 lokal): idempoten non-destruktif; `/api/ready`, `/api/site`, `/api/clusters` (`"building": 46` numerik), `/api/v1/export/catalog`, dan `/api/v1/models3d/elara-1` terverifikasi.
- `npm run check --prefix dashboard` & `build --prefix dashboard`: lulus (exit code 0).
- `npm run check --workspace frontend` (`0 errors, 0 warnings, 0 hints`), `build --workspace frontend` (30 halaman), `node scripts/check-site.mjs` (30 halaman, 839 tautan internal, 382 aset), `node scripts/audit-assets.mjs`, `node scripts/check-contracts.mjs`: seluruhnya lulus (exit code 0).
- Catatan item opsional/eksternal yang tidak termasuk perubahan runtime lokal: skrip generator Blender Python (`scripts/*.py`) tidak diubah karena dijalankan terpisah oleh aset 3D, dan webhook rebuild eksternal bersifat opsional (mati secara default).


## Penutupan Sisa Gap (Verifikasi Final 2026-12-26)
- **Backend Admin CRUD (8 tabel tersisa Migration `0009`)**: endpoint `/api/v1/admin/{destinations,landmarks,handover-chapters,estate-gallery,page-heroes,map-pins,page-sections,redirects}` selesai dengan validasi, audit log, dan refresh cache `ArcSwap`. `DELETE /api/v1/admin/redirects` memakai query `?source_path=` agar path bergaris miring aman.
- **Perbaikan Keamanan Refresh Token Family**: `revoke_refresh_family` memundurkan `revoked_at` 60 detik (`LEAST(COALESCE(revoked_at, NOW()), NOW() - INTERVAL '60 seconds')`) sehingga seluruh token dalam keluarga yang dicabut karena reuse langsung mengembalikan `401 Unauthorized` (bukan `409 Conflict`).
- **Regression Test Backend (`api_e2e.rs`)**: 14/14 lulus, mencakup `assigned_to: null`, penolakan replay `local_put_handler` (`409`), `soft_delete` pada endpoint publik (`404`), pembatasan API key `device_cctv`, scoping `dashboard_stats` untuk `media_manager`, float JSON (`building`/`land`/`width_m`/`depth_m`), dan pencabutan keluarga refresh token di luar grace window 5 detik.
- **Dashboard Offline & CMS Lengkap**: halaman `SiteContentPage.tsx` (8 tab CRUD terhubung ke `AssetPickerModal`) dan penghapusan CDN Google Fonts (`@fontsource-variable/plus-jakarta-sans` dan `@fontsource-variable/bricolage-grotesque` ter-bundle lokal di `dashboard/dist/assets/`). Duplikat `<AdminProvider>` di `dashboard/src/main.tsx` dihapus.
- **Frontend & Integrasi Langsung**:
  - `sitemap.xml.ts`, `/berita/hal/[page]/`, paginasi `UnitDirectory` (16/halaman), serta `--strict` opsional di `scripts/check-site.mjs` dan `scripts/audit-assets.mjs`.
  - **Bug nyata tertangkap uji browser**: `ContactForm.tsx` mengirim `request: 'info'` padahal kontrak dan backend menerima `'visit' | 'brochure' | 'general'` (`400 Bad Request`). Sudah diperbaiki ke `'general'` dan dijaga di `scripts/check-contracts.mjs`.
  - **Proxy Dev Astro 7**: `frontend/astro.config.mjs` dilengkapi plugin `localApiProxy()` pada post-hook `configureServer` agar `/api/*` lolos sebelum middleware `trailingSlash: 'always'`.
- **Rilis & Uji Langsung**: binary release `backend/target/release/tki-api.exe` dan `tki-seed.exe` dibangun ulang, seed idempoten sukses (`force=false`), uji CRUD 8 endpoint admin di PG17 lulus, dan kirim form `/kontak/` lewat browser menghasilkan `HTTP 201 Created`, tersimpan di PG17 (`inquiries.inquiries`), lalu baris uji dihapus bersih.
- **Tetap Ditunda / Opsional (di luar runtime web)**: skrip Blender Python offline (`scripts/*.py`), `LOCAL_BUILD_COMMAND` (tetap opt-in di `.env`), dan migrasi opsional file statis `frontend/public/` ke `backend/data/objects/`.
