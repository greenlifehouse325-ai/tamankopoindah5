# Taman Kopo Indah V

Astro menghasilkan 34 halaman statis yang terdiri dari enam halaman utama, sembilan klaster, enam kategori fasilitas, 12 artikel, dan halaman 404. Navigasi menggunakan HTML dan JavaScript. React menangani galeri desktop dan formulir Kontak saat dibutuhkan. Data halaman berasal dari `shared/catalog.json`. Frontend statis dapat berjalan sendiri. API NestJS di `backend/` memakai server dan penyimpanan terpisah.

## Pengembangan

Gunakan Node.js sesuai `.node-version` dan jalankan dari akar repositori.

```powershell
npm ci
npm exec --workspace frontend -- astro dev --background
npm run dev:backend
```

Frontend tersedia di [localhost port 4321](http://127.0.0.1:4321/). API lokal memakai port 3000. Untuk fokus pada tampilan saja, cukup jalankan dua perintah pertama.

## Pengujian

```powershell
npm run check
npm run test
npm exec --workspace frontend -- astro dev stop
npm run build
node scripts/check-site.mjs
node scripts/audit-assets.mjs
```

Pemeriksaan hasil build mencakup rute, tautan antarhalaman, anchor, formulir, video, aset, dan 404. Laporan [penggunaan aset](docs/ASET.md) mencatat setiap gambar dan video lokal, halaman pemakai, serta alasan penyimpanan file cadangan. Semua media untuk publikasi tersedia di `frontend/public`. Berkas asli beresolusi tinggi dan desain lama disimpan lokal di luar repositori.

## Vercel

Impor repositori dengan Root Directory di akar proyek. Konfigurasi [vercel.json](vercel.json) memakai npm workspace frontend dan menerbitkan `frontend/dist`. Preset statis memakai `404.html` untuk alamat yang tidak ditemukan. Jangan tambahkan penulisan ulang semua alamat ke halaman utama.

Atur `SITE_URL` jika domain kanonis berbeda dari `https://tamankopoindah.co.id`. Peta memerlukan koneksi ke Google Maps. MP4 berasal dari server situs dan baru diminta ketika pengunjung memilih putar.

Kontak menyiapkan draf di perangkat pengunjung untuk dikirim lewat WhatsApp atau email. Situs statis tidak menulis ke database. Jalankan API NestJS di server dengan penyimpanan persisten jika diperlukan. Jangan sertakan direktori data, kredensial, atau berkas .env di Git.

Lihat [panduan frontend](frontend/README.md) dan [sumber video](docs/VIDEO.md).
