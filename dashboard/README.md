<div align="center">

<img src="public/images/tki-mark.webp" width="60" alt="Taman Kopo Indah V">

# `dashboard-tki`

Konsol Admin Taman Kopo Indah V

<p>
  <img alt="React 19" src="https://img.shields.io/badge/React-19.1-173026?style=flat-square&amp;logo=react&amp;logoColor=61DAFB&amp;labelColor=0D1B16">
  <img alt="Vite 6.3" src="https://img.shields.io/badge/Vite-6.3-173026?style=flat-square&amp;logo=vite&amp;logoColor=BD34FE&amp;labelColor=0D1B16">
  <img alt="Tailwind CSS 4.1" src="https://img.shields.io/badge/Tailwind-4.1-173026?style=flat-square&amp;logo=tailwindcss&amp;logoColor=38BDF8&amp;labelColor=0D1B16">
  <img alt="TypeScript 5.8" src="https://img.shields.io/badge/TypeScript-5.8-274E6E?style=flat-square&amp;logo=typescript&amp;logoColor=white&amp;labelColor=0D1B16">
  <img alt="Caddy" src="https://img.shields.io/badge/Runtime-Caddy%202%20Alpine-3B6E4A?style=flat-square&amp;labelColor=0D1B16">
</p>

<p>
  <a href="#nyalakan-lokal">Lokal</a> &#183;
  <a href="#sesi--cookie-httponly">Auth</a> &#183;
  <a href="#rute-hash--guard-rbac">RBAC</a> &#183;
  <a href="#alur-upload-media--publish">Upload &amp; Publish</a> &#183;
  <a href="#check-build-dan-docker-caddy">Docker</a>
</p>

</div>

Konsol internal buat tim Taman Kopo Indah V mengelola klaster & unit, artikel, fasilitas, materi penjualan, media, tur 3D, pesan calon pembeli, dan audit log. Stack: React 19, Vite 6, Tailwind CSS 4, TypeScript 5, Recharts 2. Font dibundle lokal (`@fontsource-variable/bricolage-grotesque` dan `@fontsource-variable/plus-jakarta-sans`).

<img src="docs/screenshots/login.webp" alt="Halaman Login Dashboard Admin Taman Kopo Indah V" width="100%">

## Nyalakan Lokal

Pastikan backend `tki-api` sudah jalan di `http://127.0.0.1:3000` dan `/api/ready` membalas `ready`. Dashboard punya `package-lock.json` sendiri (tidak masuk npm workspace root), jadi jalankan `npm ci` langsung di folder ini atau pakai `--prefix dashboard`:

```powershell
npm ci
npm run dev
```

Vite jalan di `http://127.0.0.1:5173` dan mem-proxy `/api` + `/api-docs` ke `http://127.0.0.1:3000` ([vite.config.ts](vite.config.ts)). Biarkan `VITE_API_BASE_URL` kosong saat pengembangan supaya browser tetap satu origin dengan cookie sesi.

## Sesi & Cookie HttpOnly

- [src/lib/api.ts](src/lib/api.ts) selalu memakai `credentials: 'include'` dan mengandalkan cookie HttpOnly (`tki_access`, `tki_refresh`) dari backend. Token autentikasi **tidak pernah** disimpan di `localStorage` atau `sessionStorage` (`localStorage` cuma menyimpan preferensi tema `tki_dash_theme`).
- Saat app terbuka, [src/lib/admin-context.tsx](src/lib/admin-context.tsx) memverifikasi sesi lewat `GET /api/v1/auth/me`.
- Kalau beberapa request kena `401` barengan, klien menggabungkannya ke satu promise `POST /api/v1/auth/refresh` (single-flight) dan retry sekali. Respons `409` pada refresh (grace window tab paralel) tetap diperlakukan aman untuk retry.
- Di produksi, taruh dashboard dan API di domain same-site / reverse proxy `/api/*` yang sama dan atur `FRONTEND_ORIGIN` dengan lengkap (skema + host + port) agar cookie `SameSite=Lax` dan proteksi CSRF origin backend tidak menolak request.

## Rute Hash & Guard RBAC

Diatur di [src/App.tsx](src/App.tsx). Kalau akun tidak punya izin baca suatu rute, router membalikkannya ke Ringkasan (penegakan akhir tetap di backend):

| Hash | Halaman | Izin baca |
| :--- | :--- | :--- |
| `#/` | [OverviewPage.tsx](src/pages/OverviewPage.tsx) | Akun login |
| `#/clusters` | [ClustersPage.tsx](src/pages/ClustersPage.tsx) | `content:read` |
| `#/facilities` | [FacilitiesPage.tsx](src/pages/FacilitiesPage.tsx) | `content:read` |
| `#/articles` | [ArticlesPage.tsx](src/pages/ArticlesPage.tsx) | `content:read` |
| `#/resources` | [ResourcesPage.tsx](src/pages/ResourcesPage.tsx) | `content:read` |
| `#/site-content` | [SiteContentPage.tsx](src/pages/SiteContentPage.tsx) | `content:read` |
| `#/media` | [MediaPage.tsx](src/pages/MediaPage.tsx) | `media:read` |
| `#/models3d` | [Models3dPage.tsx](src/pages/Models3dPage.tsx) | `models3d:read` |
| `#/inquiries` | [InquiriesPage.tsx](src/pages/InquiriesPage.tsx) | `inquiries:read` |
| `#/audit` | [AuditPage.tsx](src/pages/AuditPage.tsx) | `audit:read` |
| `#/settings` | [SettingsPage.tsx](src/pages/SettingsPage.tsx) | Akun login |

Mutasi data butuh izin tulis di backend (mis. `content:write` untuk `POST /api/v1/admin/sync/publish`, `inquiries:write` untuk ubah status/PIC/catatan pesan).

## Alur Upload Media & Publish

**Upload di [MediaPage.tsx](src/pages/MediaPage.tsx) (3 tahap):**

```mermaid
flowchart LR
    A["1. POST /media/presign-upload"] --> B["2. PUT langsung ke upload_url"]
    B --> C["3. POST /media/{id}/complete"]
```

1. **Presign:** cek izin `media:write`, tipe berkas (parameter `;charset` di-strip otomatis), dan ukuran (`0 < size <= MAX_UPLOAD_BYTES`).
2. **PUT biner:** browser harus bisa menjangkau storage (disk lokal atau S3/MinIO/R2), CORS mengizinkan `PUT`, dan header `Content-Type` cocok.
3. **Complete:** server memvalidasi ukuran objek aktual, magic bytes, dan header mesh `tki_bin_v1` sebelum status berubah ke `active`. Kalau `PUT` sudah sukses tapi tahap 3 gagal jaringan, ulangi verifikasi dari daftar media.

**Publish (`POST /api/v1/admin/sync/publish`):** di produksi dinamis Railway (Astro SSR `ASTRO_OUTPUT=server`), backend memanggil `refresh_cache()` sehingga perubahan katalog langsung terbaca situs dalam hitungan detik (TTL `middleware.ts` 3 detik), lalu memicu redeploy Railway jika `RAILWAY_DEPLOY_TOKEN` diset (perlu bila data tur 3D build-time berubah). Status HTTP `200` tetap bisa membawa `last_publish_status: "error"`, jadi selalu cek field `last_publish_error` kalau redeploy bermasalah.

## Variabel Lingkungan

| Variabel | Lokasi | Catatan |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Vite (dev/build) | Kosongkan saat memakai proxy Vite/Caddy. Kalau langsung ke origin lain, isi tanpa akhiran `/api`. Jangan taruh rahasia di `VITE_*`. |
| `API_PROXY_TARGET` | Caddy (runtime) | Tujuan `reverse_proxy /api/*` di [Caddyfile](Caddyfile) (default alamat Railway di `Caddyfile`). |
| `PORT` | Caddy (runtime) | Port HTTP container (default `8080`). |
| `FRONTEND_ORIGIN` | Backend | Origin dashboard lengkap agar CORS & CSRF origin lolos. |

## Check, Build, dan Docker Caddy

```powershell
npm run check     # tsc --noEmit
npm run build     # tsc -b && vite build -> dist/
npm run preview
```

Di dalam monorepo, jalankan `npm run check:contracts` dari root setiap kali mengubah [src/lib/types.ts](src/lib/types.ts) (memeriksa paritas enum terhadap `shared/contracts.schema.json`, karakter em-dash, serta sink DOM berbahaya `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, `sessionStorage`).

[Dockerfile](Dockerfile) memakai build multi-stage `node:26-alpine` (`VITE_API_BASE_URL=""`) lalu runtime `caddy:2-alpine`:

```powershell
docker build -t dashboard-tki .
docker run --rm -p 127.0.0.1:8080:8080 -e API_PROXY_TARGET=http://host.docker.internal:3000 dashboard-tki
```

Tambahkan `http://127.0.0.1:8080` ke `FRONTEND_ORIGIN` di backend saat uji container lokal.

Catatan produksi:
- Pasang terminasi HTTPS di depan Caddy ([Caddyfile](Caddyfile) memakai `auto_https off`).
- `Caddyfile` memasang `X-Robots-Tag: noindex, nofollow`, hanya mem-proxy `/api/*` (bukan `/api-docs/*`), dan saat ini masih memakai `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (berbeda dari backend & root `vercel.json` yang memakai `max-age=31536000`).
- Tautan `/api/docs` di [AdminShell.tsx](src/components/AdminShell.tsx) dan [SettingsPage.tsx](src/pages/SettingsPage.tsx) sudah dibungkus `import.meta.env.DEV`, jadi tidak muncul di build produksi.
- Deploy backend lebih dulu sebelum merilis form baru di dashboard karena endpoint backend memakai `#[serde(deny_unknown_fields)]`.

---

<div align="center">
  <sub>TAMAN KOPO INDAH V &#183; <code>dashboard-tki</code></sub><br>
  <a href="https://github.com/greenlifehouse325-ai/tamankopoindah5">Monorepo</a> &#183;
  <a href="https://github.com/arieffajar2552-code/website-tki">website-tki</a> &#183;
  <strong>dashboard-tki</strong> &#183;
  <a href="https://github.com/arieffajar2552-code/backend-tki">backend-tki</a>
</div>
