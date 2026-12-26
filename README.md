# Taman Kopo Indah V

Dengan katalog bawaan, Astro menghasilkan 30 halaman publik dan halaman 404. Ada delapan halaman utama, tiga proyek, enam kategori fasilitas, 12 artikel, serta satu halaman arsip. Navigasi menggunakan HTML dan JavaScript. React menangani formulir Kontak saat dibutuhkan. Jika `API_URL` diatur, Astro membaca katalog Rust saat build. Tanpa API, situs memakai `shared/catalog.json`. Frontend statis dapat berjalan sendiri. Backend **Rust Modular Monolith** (`Axum 0.8 + PostgreSQL 17 + Object Storage S3/Local`) berada di `backend/`, dan **Dashboard Admin** (`Vite + React 19 + Tailwind CSS 4`) berada di `dashboard/`.

## Pengembangan

Gunakan Node.js sesuai `.node-version` (serta Rust 1.89+ untuk backend) dan jalankan dari akar repositori.

```powershell
npm ci
npm exec --workspace frontend -- astro dev --background
npm run dev:backend
# Dashboard Admin (opsional, port 5173)
npm --prefix dashboard ci
npm --prefix dashboard run dev
```

Frontend publik tersedia di [localhost port 4321](http://127.0.0.1:4321/), Dashboard Admin di [localhost port 5173](http://127.0.0.1:5173/), dan API lokal di port 3000 (`http://127.0.0.1:3000/api/docs` untuk dokumentasi OpenAPI Scalar). Untuk fokus pada tampilan publik saja, cukup jalankan dua perintah pertama. Lihat [panduan backend](backend/README.md) dan [panduan lokal & server kantor](backend/docs/LOCAL_AND_ONPREM.md).

## Pengujian

```powershell
npm run check
npm run test
npm exec --workspace frontend -- astro dev stop
npm run build
node scripts/check-site.mjs
node scripts/check-tour.mjs
node scripts/audit-assets.mjs
```

Jalankan `node scripts/prepare-covers.mjs` setelah mengganti foto sampul lokal untuk menyiapkan ukuran AVIF. Lihat [alur data tur 3D](docs/FLORA.md) untuk menguji denah dan kamera dari API.

Pemeriksaan hasil build mencakup rute, tautan antarhalaman, anchor, formulir, video, aset, dan 404. Laporan [penggunaan aset](docs/ASET.md) mencatat sumber gambar dan halaman yang memakainya. Semua media untuk publikasi tersedia di `frontend/public`. Berkas asli beresolusi tinggi dan desain lama disimpan lokal di luar repositori.

## Vercel

Impor repositori dengan Root Directory di akar proyek. Konfigurasi [vercel.json](vercel.json) memakai npm workspace frontend dan menerbitkan `frontend/dist`. Preset statis memakai `404.html` untuk alamat yang tidak ditemukan. Jangan tambahkan penulisan ulang semua alamat ke halaman utama.

Atur `SITE_URL` jika domain kanonis berbeda dari `https://tamankopoindah.co.id`. Peta memerlukan koneksi ke Google Maps. MP4 berasal dari server situs dan baru diminta ketika pengunjung memilih putar.

Kontak mengirim formulir melalui `POST /api/inquiries`. Agar pesan tersimpan, arahkan rute itu ke backend Rust pada domain yang sama. Konfigurasi Vercel di repositori hanya menerbitkan frontend statis. Jika API tidak tersedia, pengunjung bisa mengirim draf melalui WhatsApp atau email. Jalankan backend Rust di server lokal/kantor atau cloud dengan PostgreSQL 17 & penyimpanan persisten jika diperlukan. Jangan sertakan direktori data, kredensial, atau berkas .env di Git.

Lihat [panduan frontend](frontend/README.md) dan [sumber video](docs/VIDEO.md).
