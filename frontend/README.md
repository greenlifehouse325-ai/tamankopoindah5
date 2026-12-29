# Website Taman Kopo Indah V (`frontend`)

Situs publik Taman Kopo Indah V berbasis Astro 7, React 19, dan tur interior WebGL. Mendukung output statis (bawaan, untuk Vercel) maupun server Node.js (`@astrojs/node`).

## Menjalankan Lokal

Gunakan Node.js `>=22.23.4` (`.node-version` di root monorepo memakai `26.15.0`). Di dalam monorepo, jalankan dari direktori root (`npm ci` dilakukan di root karena `frontend` adalah npm workspace):

```powershell
npm ci
npm run dev --workspace frontend
```

Server dev berjalan di `http://127.0.0.1:4321` dan mem-proxy `/api` ke `DEV_API_ORIGIN` (default `http://127.0.0.1:3000`).

Untuk menarik katalog dari backend saat dev/build, set `API_URL` ke **origin tanpa akhiran `/api`**:

```powershell
$env:API_URL = 'http://127.0.0.1:3000'
npm run dev --workspace frontend
```

> Jebakan konfigurasi: berkas [.env.example](.env.example) saat ini mencantumkan `API_URL=http://127.0.0.1:3000/api`. Nilai itu menyebabkan [src/data/source.ts](src/data/source.ts) memanggil `/api/api/v1/export/catalog` karena loader sudah menambahkan `/api/v1/export/catalog` sendiri. Selalu gunakan origin polos seperti `http://127.0.0.1:3000`.

## Variabel Lingkungan

| Variabel | Fungsi | Default |
| --- | --- | --- |
| `API_URL` | Origin API untuk loader katalog ([src/data/source.ts](src/data/source.ts)) dan data tur 3D ([tour-data.mjs](tour-data.mjs)). Jika kosong, Astro membaca `PUBLIC_API_URL` sebelum fallback ke katalog lokal. | Katalog lokal (`shared/catalog.json`) |
| `DEV_API_ORIGIN` | Target proxy HTTP `/api` pada middleware dev Vite di [astro.config.mjs](astro.config.mjs). | `http://127.0.0.1:3000` |
| `SITE_URL` | URL kanonis untuk halaman dan `sitemap.xml.ts`. | `https://tamankopoindah.co.id` |
| `ASTRO_OUTPUT` | `static` atau `server` (adapter `@astrojs/node` mode `standalone`). | `static` |

Hindari prefix `PUBLIC_` untuk variabel server-only agar nilainya tidak ikut masuk ke bundle browser.

## Cara Kerja Data dan Integrasi

- **Katalog ([src/data/source.ts](src/data/source.ts))**: mengambil `GET {API_URL}/api/v1/export/catalog` dengan timeout 3 detik dan memvalidasi bentuk JSON (`site.phoneHref`, `marketing`, `hours`, `facilities`, `clusters`, `articles`). Jika gagal atau `API_URL` kosong, otomatis memakai `shared/catalog.json`.
- **Mode SSR ([src/middleware.ts](src/middleware.ts))**: menyegarkan cache katalog di memori dengan TTL 3 detik (single-flight, stale-while-revalidate), menangani redirect dinamis dari API (hanya target relative path atau `http`/`https`), dan menetapkan header `Cache-Control`.
- **Sinkronisasi browser ([src/scripts/live-sync.ts](src/scripts/live-sync.ts))**: memperbarui kontak kantor dan daftar marketing di halaman langsung dari API saat pengunjung membuka situs.
- **Formulir kontak ([src/components/ContactForm.tsx](src/components/ContactForm.tsx))**: memvalidasi input nomor WhatsApp (8-22 karakter), mengirim data ke `POST /api/inquiries`, lalu tetap menyediakan tautan draf WhatsApp dan `mailto:` jika API sedang tidak terjangkau. Tombol salin memakai Clipboard API dengan fallback manual.
- **Tur 3D ([tour-data.mjs](tour-data.mjs))**: hanya meminta ID lantai yang sudah dikenal di [src/data/walkable.json](src/data/walkable.json) lewat `GET /api/v1/models3d/{slug}`. Grid dari API harus lolos validasi dimensi, `cells_per_metre === 40`, batas dinding, serta `format === 'tki_bin_v1'`; jika tidak cocok atau gagal, build tetap memakai data lokal.

## Struktur Halaman

Semua rute memakai `trailingSlash: 'always'` dan inline stylesheet (`inlineStylesheets: 'always'`).

| Rute | Berkas di [src/pages/](src/pages/) |
| --- | --- |
| `/` | `index.astro` |
| `/hunian/`, `/komersial/`, `/katalog/` | `hunian/index.astro`, `komersial/index.astro`, `katalog/index.astro` |
| `/cluster/[slug]/` | `cluster/[slug].astro` |
| `/berita/`, `/berita/hal/[page]/`, `/berita/kategori/[slug]/`, `/berita/[slug]/` | `berita/` |
| `/pengelolaan/`, `/pengelolaan/[slug]/` | `pengelolaan/` |
| `/galeri/`, `/galeri/hal/[page]/` | `galeri/` |
| `/brosur/`, `/peta/`, `/faq/`, `/kontak/` | `brosur.astro`, `peta.astro`, `faq/index.astro`, `kontak/index.astro` |
| `/sitemap.xml`, `/404/` | `sitemap.xml.ts`, `404.astro` |

Hook `astro:build:done` di [astro.config.mjs](astro.config.mjs) menjalankan `buildPackedMeshes` pada mode `server` atau `versionMedia` ([version-media.mjs](version-media.mjs)) pada mode `static`.

## Build, Pemeriksaan, dan Mode Server

### Build statis

```powershell
$env:ASTRO_OUTPUT = 'static'
npm run check --workspace frontend
npm run build --workspace frontend
```

Jika berada di monorepo, lanjutkan dengan verifikasi halaman dan tur 3D dari root:

```powershell
node scripts/check-site.mjs
node scripts/check-tour.mjs
```

### Build SSR Node.js

```powershell
$env:ASTRO_OUTPUT = 'server'
$env:API_URL = 'http://127.0.0.1:3000'
npm run build --workspace frontend
$env:HOST = '127.0.0.1'
$env:PORT = '4321'
node frontend/dist/server/entry.mjs
```

Sediakan reverse proxy `/api/*` di depan server Node.js agar request browser ke `/api/inquiries` dan endpoint kontak diteruskan ke backend.

### Pengolahan media

Aset publik yang sudah dioptimalkan tersimpan di Git. Jika memperbarui foto atau video mentah dari monorepo (memerlukan susunan folder sesuai `scripts/photos.json`; FFmpeg diperlukan untuk video):

```powershell
node scripts/prepare-photos.mjs D:\Asset_web
node scripts/prepare-videos.mjs D:\Asset_web
```

## Deployment Vercel

- Di monorepo, konfigurasi aktif ada di `vercel.json` root (Root Directory = root repo, output `frontend/dist`, rewrite `/api/:path*` ke Railway, redirect 6 slug klaster lama ke `/hunian/` dan `/komersial/`, HSTS `max-age=31536000`).
- Berkas [vercel.json](vercel.json) di folder ini diperuntukkan bagi skenario deploy direktori `frontend/` secara langsung (output `dist`), namun saat ini masih memuat `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`. Samakan nilainya jika memakai deploy standalone agar tidak memicu preload di luar rencana.

## Pemecahan Masalah

- **Data selalu kembali ke katalog lokal**: cek apakah `API_URL` diakhiri `/api` atau backend belum siap di `/api/ready`.
- **Kontak di browser sudah baru tetapi halaman properti belum**: `live-sync.ts` mengambil kontak secara dinamis di sisi klien, sementara halaman statis baru berubah setelah build ulang.
- **Formulir selalu jatuh ke tautan WhatsApp/email**: cek respons `POST /api/inquiries` (limit 5 req/menit per IP di backend) dan konfigurasi rewrite/proxy `/api/*`.
- **Cek tur gagal saat `API_URL` aktif**: pastikan record model di backend berstatus published, `cluster_slug = 'gardenville'`, `format = 'tki_bin_v1'`, dan grid walkable sesuai dengan [src/data/walkable.json](src/data/walkable.json).

## Berkas Kunci

- Konfigurasi Astro dan proxy dev: [astro.config.mjs](astro.config.mjs)
- Versioning aset statis: [version-media.mjs](version-media.mjs)
- Navigasi dan data properti: [src/data/navigation.ts](src/data/navigation.ts), [src/data/estate.ts](src/data/estate.ts)
- Komponen pembanding unit: [src/components/CompareHomes.astro](src/components/CompareHomes.astro)
