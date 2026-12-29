<div align="center">

<img src="public/brand/tki-mark.webp" width="60" alt="Taman Kopo Indah V">

# `website-tki`

Website Publik & Tur 3D Taman Kopo Indah V

<p>
  <img alt="Astro 7.5" src="https://img.shields.io/badge/Astro-7.5-173026?style=flat-square&amp;logo=astro&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="React 19" src="https://img.shields.io/badge/React-19.3-173026?style=flat-square&amp;logo=react&amp;logoColor=61DAFB&amp;labelColor=0D1B16">
  <img alt="TypeScript 6" src="https://img.shields.io/badge/TypeScript-6.0-274E6E?style=flat-square&amp;logo=typescript&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="Node" src="https://img.shields.io/badge/Node-%3E%3D22.23.4-3B6E4A?style=flat-square&amp;logo=nodedotjs&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="WebGL" src="https://img.shields.io/badge/3D%20Tour-WebGL%20tki__bin__v1-8E5528?style=flat-square&amp;labelColor=0D1B16">
</p>

<p>
  <a href="#tampilan-halaman-aktual">Tampilan</a> &#183;
  <a href="#jalankan-lokal">Lokal</a> &#183;
  <a href="#variabel-lingkungan">Env</a> &#183;
  <a href="#gimana-data--tur-3d-bekerja">Data &amp; 3D</a> &#183;
  <a href="#build-cek-dan-ssr">Build &amp; SSR</a> &#183;
  <a href="#deployment-aktif-railway-dinamis--opsi-vercel">Railway &amp; Vercel</a>
</p>

</div>

Website publik Taman Kopo Indah V. Dibangun dengan Astro 7, React 19, dan tur interior 3D WebGL (`tki_bin_v1`). **Di produksi saat ini, proyek sudah berjalan dinamis di Railway** memakai mode SSR Node (`ASTRO_OUTPUT=server`, `@astrojs/node` standalone) yang menarik katalog langsung dari API backend lewat `middleware.ts` (TTL 3 detik). Secara default di config lokal (bila `ASTRO_OUTPUT` tidak diset), `astro.config.mjs` tetap memakai `'static'` untuk kebutuhan build statis/Vercel opsional.

<img src="docs/screenshots/home.webp" alt="Tampilan Beranda Taman Kopo Indah V" width="100%">

## Tampilan Halaman Aktual

Diambil dari hasil build lokal `frontend/dist` (`1280px` WebP):

| Gardenville (`/cluster/gardenville/`) | Peta Kawasan (`/peta/`) |
| :---: | :---: |
| <img src="docs/screenshots/gardenville.webp" alt="Halaman Cluster Gardenville" width="100%"> | <img src="docs/screenshots/peta.webp" alt="Peta Interaktif Kawasan" width="100%"> |

| Katalog Properti (`/katalog/`) | Kontak (`/kontak/`) |
| :---: | :---: |
| <img src="docs/screenshots/katalog.webp" alt="Halaman Katalog Properti" width="100%"> | <img src="docs/screenshots/kontak.webp" alt="Halaman Kontak" width="100%"> |

> Catatan QA visual: tangkapan layar mobile `390x844` di Chrome headless menunjukkan adanya sedikit overflow horizontal pada hero beranda (teks judul dan kotak pencarian melebar melewati tepi kanan 390px), jadi sengaja tidak dipajang dulu di sini dan perlu dicek ulang di stylesheet mobile sebelum rilis berikutnya.

## Jalankan Lokal

Node.js `>=22.23.4` (di monorepo `.node-version` memakai `26.15.0`). Jalankan dari root monorepo karena `frontend` adalah npm workspace:

```powershell
npm ci
npm run dev --workspace frontend
```

Server dev nyala di `http://127.0.0.1:4321` dan mem-proxy `/api` ke `DEV_API_ORIGIN` (default `http://127.0.0.1:3000`). Kalau `API_URL` kosong atau backend mati, Astro otomatis pakai fallback `shared/catalog.json` supaya situs tetap bisa dijelajahi.

Untuk narik katalog asli dari backend Rust saat dev/build:

```powershell
$env:API_URL = 'http://127.0.0.1:3000'
npm run dev --workspace frontend
```

```diff
# Jebakan di .env.example saat ini: source.ts sudah menambahkan /api/v1/export/catalog sendiri
- API_URL=http://127.0.0.1:3000/api
+ API_URL=http://127.0.0.1:3000
```

## Variabel Lingkungan

| Variabel | Dipakai oleh | Default |
| :--- | :--- | :--- |
| `API_URL` | [src/data/source.ts](src/data/source.ts) & [tour-data.mjs](tour-data.mjs) saat build/SSR (baca `PUBLIC_API_URL` jika kosong) | Katalog lokal (`shared/catalog.json`) |
| `DEV_API_ORIGIN` | Proxy HTTP `/api` pada [astro.config.mjs](astro.config.mjs) | `http://127.0.0.1:3000` |
| `SITE_URL` | Canonical URL & `sitemap.xml.ts` | `https://tamankopoindah.co.id` |
| `ASTRO_OUTPUT` | `static` atau `server` | `static` |

Jangan kasih prefix `PUBLIC_` untuk variabel server-only kalau tidak mau ikut masuk ke bundle browser.

## Gimana Data & Tur 3D Bekerja

- **Loader katalog ([src/data/source.ts](src/data/source.ts)):** fetch `GET {API_URL}/api/v1/export/catalog` (timeout 3 dtk), cek bentuk JSON minimal (`site.phoneHref`, `marketing`, `hours`, `facilities`, `clusters`, `articles`), lalu fallback aman ke `shared/catalog.json`.
- **Middleware SSR ([src/middleware.ts](src/middleware.ts)):** refresh katalog di RAM dengan TTL 3 detik (single-flight, stale-while-revalidate), eksekusi redirect dinamis dari API (hanya path relatif atau `http`/`https`), dan set header `Cache-Control`.
- **Sinkronisasi browser ([src/scripts/live-sync.ts](src/scripts/live-sync.ts)):** memperbarui kontak kantor & marketing langsung di sisi klien tanpa tunggu rebuild statis.
- **Formulir kontak ([src/components/ContactForm.tsx](src/components/ContactForm.tsx)):** validasi WhatsApp 8-22 karakter, kirim ke `POST /api/inquiries`, lalu tetap kasih tombol draf WhatsApp dan `mailto:` kalau API sedang offline atau kena rate limit (`5/menit/IP`). Tombol salin pakai Clipboard API dengan fallback manual.
- **Tur 3D ([tour-data.mjs](tour-data.mjs)):** cuma minta slug lantai yang sudah dikenal di [src/data/walkable.json](src/data/walkable.json) lewat `GET /api/v1/models3d/{slug}`. Grid dari API wajib lolos cek dimensi, `cells_per_metre === 40`, batas dinding, `format === 'tki_bin_v1'`, dan batas pose kamera; kalau tidak cocok, tetap pakai data lokal.

## Peta Rute ([src/pages/](src/pages/))

Semua halaman memakai `trailingSlash: 'always'` dan `inlineStylesheets: 'always'`:

- Utama: `index.astro` (`/`), `hunian/index.astro`, `komersial/index.astro`, `katalog/index.astro`, `cluster/[slug].astro`
- Informasi: `peta.astro`, `brosur.astro`, `faq/index.astro`, `kontak/index.astro`, `pengelolaan/{index,[slug]}.astro`
- Arsip: `berita/{index,[slug],hal/[page],kategori/[slug]}.astro`, `galeri/{index,hal/[page]}.astro`
- Utilitas: `sitemap.xml.ts`, `404.astro`

Hook `astro:build:done` menjalankan `buildPackedMeshes` pada mode `server` atau `versionMedia` ([version-media.mjs](version-media.mjs)) pada mode `static` untuk membuat varian gzip `.packed.bin` dan hash `?v=`.

## Build, Cek, dan SSR

Build statis:

```powershell
$env:ASTRO_OUTPUT = 'static'
npm run check --workspace frontend
npm run build --workspace frontend
# Dari root monorepo:
node scripts/check-site.mjs
node scripts/check-tour.mjs
```

Build mode SSR Node:

```powershell
$env:ASTRO_OUTPUT = 'server'
$env:API_URL = 'http://127.0.0.1:3000'
npm run build --workspace frontend
$env:HOST = '127.0.0.1'
$env:PORT = '4321'
node frontend/dist/server/entry.mjs
```

Kalau dijalankan SSR, pasang reverse proxy `/api/*` di depannya agar `POST /api/inquiries` dan sync kontak browser masuk ke backend.

Media mentah (aset yang sudah dioptimalkan sudah ada di Git; butuh `scripts/photos.json`, plus FFmpeg untuk video):

```powershell
node scripts/prepare-photos.mjs D:\Asset_web
node scripts/prepare-videos.mjs D:\Asset_web
```

## Deployment Aktif (Railway Dinamis) & Opsi Vercel

- **Produksi aktif (Railway):** jalankan dengan `ASTRO_OUTPUT=server` dan `API_URL` mengarah ke origin backend Railway (tanpa `/api`, contoh `https://backend-tki-production.up.railway.app`). Perubahan katalog, artikel, fasilitas, dan redirect dari dashboard otomatis tampil lewat `middleware.ts` (TTL 3 detik) tanpa rebuild; data tur 3D tetap di-snapshot saat build sehingga cukup redeploy via `RAILWAY_DEPLOY_TOKEN` bila pose/grid 3D berubah.
- **Opsi statis (Vercel):** saat deploy dari monorepo, konfigurasi ada di `vercel.json` root (output `frontend/dist`, rewrite `/api/:path*` ke Railway, redirect 6 slug klaster lama ke `/hunian/` & `/komersial/`, HSTS `max-age=31536000`). [vercel.json](vercel.json) di dalam folder ini untuk deploy standalone (output `dist`), tapi nilai HSTS-nya masih `max-age=63072000; includeSubDomains; preload` (samakan dulu bila dipakai).

## Troubleshooting Singkat

- **Isi halaman selalu fallback lokal:** pastikan `API_URL` tidak pakai `/api` di ujung dan backend `/api/ready` mengembalikan `200`.
- **Kontak & konten di mode statis vs SSR:** pada produksi dinamis Railway (`ASTRO_OUTPUT=server`), perubahan konten tampil otomatis setelah TTL 3 detik di `middleware.ts`. Jika menjalankan build statis lokal/Vercel, `live-sync.ts` hanya memperbarui kontak langsung di browser, sedangkan halaman statis baru ikut berubah setelah build ulang.
- **Form kontak cuma buka WhatsApp/email:** cek respons `POST /api/inquiries` (rate limit `5/menit/IP`) dan rewrite `/api/*`.
- **Cek tur gagal saat `API_URL` aktif:** pastikan model berstatus published, `cluster_slug = 'gardenville'`, `format = 'tki_bin_v1'`, dan grid walkable cocok dengan [src/data/walkable.json](src/data/walkable.json).

---

<div align="center">
  <sub>TAMAN KOPO INDAH V &#183; <code>website-tki</code></sub><br>
  <a href="https://github.com/greenlifehouse325-ai/tamankopoindah5">Monorepo</a> &#183;
  <strong>website-tki</strong> &#183;
  <a href="https://github.com/arieffajar2552-code/dashboard-tki">dashboard-tki</a> &#183;
  <a href="https://github.com/arieffajar2552-code/backend-tki">backend-tki</a>
</div>
