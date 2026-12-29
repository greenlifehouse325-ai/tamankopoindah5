# Dashboard Admin Taman Kopo Indah V (`dashboard`)

Konsol internal berbasis React 19, Vite 6, Tailwind CSS 4, dan TypeScript 5 untuk mengelola katalog properti, konten halaman, media, tur 3D, pesan calon pembeli, dan log aktivitas.

## Menjalankan Lokal

Pastikan backend (`tki-api`) berjalan di `http://127.0.0.1:3000` dan `http://127.0.0.1:3000/api/ready` mengembalikan status `ready`. Jalankan dari direktori yang memuat [package.json](package.json) ini (bukan npm workspace root monorepo; dashboard punya `package-lock.json` sendiri):

```powershell
npm ci
npm run dev
```

Vite berjalan di `http://127.0.0.1:5173` dan mem-proxy `/api` serta `/api-docs` ke `http://127.0.0.1:3000` ([vite.config.ts](vite.config.ts)). Biarkan `VITE_API_BASE_URL` kosong saat pengembangan agar browser tetap berada di satu origin dengan cookie sesi.

## Autentikasi dan Sesi

- [src/lib/api.ts](src/lib/api.ts) selalu mengirim `credentials: 'include'` dan mengandalkan cookie HttpOnly (`tki_access`, `tki_refresh`) dari backend. Token autentikasi tidak pernah disimpan di `localStorage` atau `sessionStorage` (hanya tema gelap/terang disimpan di `localStorage` dengan key `tki_dash_theme`).
- Saat startup, [src/lib/admin-context.tsx](src/lib/admin-context.tsx) memeriksa sesi lewat `GET /api/v1/auth/me`.
- Jika beberapa request menerima `401` bersamaan, klien memakai satu promise `POST /api/v1/auth/refresh` (single-flight) dan mencoba ulang setiap request satu kali. Status `409` pada refresh juga diperlakukan sebagai aman untuk retry.
- Di produksi, sajikan dashboard dan API melalui reverse proxy di origin/same-site yang sama (atau atur `FRONTEND_ORIGIN` dengan tepat termasuk skema dan port) agar cookie HttpOnly dan proteksi CSRF origin backend bekerja tanpa error.

## Rute dan Hak Akses

Routing memakai hash URL (`#/...`) di [src/App.tsx](src/App.tsx). Jika akun tidak memiliki izin baca rute terkait, router mengarahkan kembali ke Ringkasan; penegakan izin final tetap di backend.

| Hash | Halaman | Izin baca |
| --- | --- | --- |
| `#/` | [src/pages/OverviewPage.tsx](src/pages/OverviewPage.tsx) | Akun login |
| `#/clusters` | [src/pages/ClustersPage.tsx](src/pages/ClustersPage.tsx) | `content:read` |
| `#/facilities` | [src/pages/FacilitiesPage.tsx](src/pages/FacilitiesPage.tsx) | `content:read` |
| `#/articles` | [src/pages/ArticlesPage.tsx](src/pages/ArticlesPage.tsx) | `content:read` |
| `#/resources` | [src/pages/ResourcesPage.tsx](src/pages/ResourcesPage.tsx) | `content:read` |
| `#/site-content` | [src/pages/SiteContentPage.tsx](src/pages/SiteContentPage.tsx) | `content:read` |
| `#/media` | [src/pages/MediaPage.tsx](src/pages/MediaPage.tsx) | `media:read` |
| `#/models3d` | [src/pages/Models3dPage.tsx](src/pages/Models3dPage.tsx) | `models3d:read` |
| `#/inquiries` | [src/pages/InquiriesPage.tsx](src/pages/InquiriesPage.tsx) | `inquiries:read` |
| `#/audit` | [src/pages/AuditPage.tsx](src/pages/AuditPage.tsx) | `audit:read` |
| `#/settings` | [src/pages/SettingsPage.tsx](src/pages/SettingsPage.tsx) | Akun login |

Mutasi data memerlukan izin tulis di backend (misalnya `content:write` untuk publikasi via `POST /api/v1/admin/sync/publish`, dan `inquiries:write` untuk memperbarui status/penanggung jawab/catatan pesan).

## Unggah Media (3 Tahap)

[src/pages/MediaPage.tsx](src/pages/MediaPage.tsx) menjalankan unggahan langsung ke penyimpanan objek:

1. `POST /api/v1/admin/media/presign-upload`: menyiapkan metadata dan URL sementara. Jika gagal, cek izin akun, tipe berkas, dan batas ukuran.
2. `PUT` ke URL dari respons presign: pastikan browser bisa menjangkau endpoint storage (disk lokal atau S3/MinIO/R2), CORS mengizinkan `PUT`, dan header `Content-Type` cocok dengan permintaan awal.
3. `POST /api/v1/admin/media/{id}/complete`: memvalidasi objek yang diunggah di sisi server sebelum ditandai siap pakai.

## Publikasi Konten

Tombol publikasi memanggil `POST /api/v1/admin/sync/publish`. Respons HTTP sukses tetap dapat membawa `last_publish_status: "error"`, jadi selalu periksa field `last_publish_error` bila website publik belum berubah. Urutan pemicu rebuild (webhook, Railway, atau perintah lokal) ditentukan di backend.

## Variabel Lingkungan

| Variabel | Lokasi | Keterangan |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Vite (build/dev) | Biarkan kosong saat memakai proxy Vite/Caddy. Jika koneksi langsung ke origin lain, isi tanpa akhiran `/api`. Jangan taruh rahasia pada variabel `VITE_*` karena nilainya masuk ke bundle klien. |
| `API_PROXY_TARGET` | Caddy (runtime) | Tujuan `reverse_proxy` untuk `/api/*` di [Caddyfile](Caddyfile). Jika kosong, memakai default Railway yang tercantum di `Caddyfile`. |
| `PORT` | Caddy (runtime) | Port HTTP kontainer (default `8080`). |
| `FRONTEND_ORIGIN` | Backend | Origin dashboard lengkap (skema + host + port) agar CORS dan pemeriksaan CSRF origin menerima request. |

## Pemeriksaan dan Build

```powershell
npm run check     # tsc --noEmit
npm run build     # tsc -b && vite build -> dist/
npm run preview
```

Di dalam monorepo, jalankan juga `npm run check:contracts` dari root setelah mengubah [src/lib/types.ts](src/lib/types.ts). Skrip tersebut memverifikasi paritas enum terhadap `shared/contracts.schema.json` dan memastikan tidak ada karakter em-dash atau sink DOM berbahaya (`dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, `sessionStorage`) di `src/`.

## Docker dan Produksi

[Dockerfile](Dockerfile) membangun aplikasi dengan `VITE_API_BASE_URL=""` menggunakan `node:26-alpine`, lalu menyajikannya via `caddy:2-alpine`.

```powershell
docker build -t dashboard-tki .
docker run --rm -p 127.0.0.1:8080:8080 -e API_PROXY_TARGET=http://host.docker.internal:3000 dashboard-tki
```

Tambahkan `http://127.0.0.1:8080` ke `FRONTEND_ORIGIN` di backend saat menguji container secara lokal.

Catatan produksi:

- Pasang terminasi HTTPS di depan Caddy ([Caddyfile](Caddyfile) menonaktifkan `auto_https`).
- `Caddyfile` hanya mem-proxy `/api/*`, bukan `/api-docs/*`, dan memasang `X-Robots-Tag: noindex, nofollow`.
- Tautan `/api/docs` di [src/components/AdminShell.tsx](src/components/AdminShell.tsx) dan [src/pages/SettingsPage.tsx](src/pages/SettingsPage.tsx) sudah dibungkus `import.meta.env.DEV` sehingga tidak muncul di build produksi (selaras dengan `ENABLE_API_DOCS=false` dan `Caddyfile` yang tidak mem-proxy `/api-docs/*`).
- Deploy backend lebih dulu sebelum merilis perubahan form dashboard baru karena endpoint backend menolak field JSON tak dikenal (`#[serde(deny_unknown_fields)]`).
