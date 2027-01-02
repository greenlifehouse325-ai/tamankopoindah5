# Arsitektur Backend Taman Kopo Indah (Rust Modular Monolith)

## 1. Gambaran Besar

Backend ini dirancang sebagai **satu binary Rust terpadu** (`tki-api`) dengan batas modul tegas di tingkat **Cargo Workspace** dan **PostgreSQL Schema**. Tujuannya:
- Tetap ringan dan murah saat dijalankan di satu server/VPS (RAM idle ~15–40 MB)
- Mudah dikembangkan jangka panjang (CMS web, database kantor, aplikasi mobile, kontrol CCTV)
- Mudah diekstrak menjadi service terpisah bila suatu modul kelak membutuhkan skala mandiri

```text
Clients (Website / CMS / Mobile / Kantor / Kamera CCTV)
        │
        ▼
┌──────────────────────────────────────────────────────────┐
│  bins/api (Axum 0.8 + Tokio + Tower + OpenAPI Scalar)    │
│                                                          │
│  crates/modules:                                         │
│    iam · audit · content · inquiries · media · models3d  │
│    (masa depan: office · cctv · mobile)                  │
│                                                          │
│  crates/platform:                                        │
│    config · database · storage · telemetry · http_common │
└───────────┬──────────────────────────┬───────────────────┘
            │                          │
            ▼                          ▼
   PostgreSQL 17              Object Storage (S3 / Local)
   (1 schema per modul)       (MinIO lokal / R2 / Disk lokal)
```

## 2. Isolasi Schema PostgreSQL

| Schema | Modul Pemilik | Fungsi |
|---|---|---|
| `iam` | `tki-iam` | User, role, permission, refresh token (hash), API key perangkat |
| `audit` | `tki-audit` | Audit log append-only untuk semua mutasi CRUD, upload, dan login |
| `content` | `tki-content` | Site settings, marketing, clusters, gallery, units, facilities, destinations, landmarks, articles + blocks, brochures, videos |
| `inquiries` | `tki-inquiries` | Pesan/prospek pengunjung + workflow tindak lanjut admin |
| `media` | `tki-media` | Registry metadata aset (foto, hero, denah, PDF, video, file 3D, clip CCTV) |
| `models3d` | `tki-models3d` | Metadata model 3D, varian file, pose kamera ruangan, walkable grid RLE |

**Aturan lintas modul:** Tidak ada `JOIN` SQL lintas schema. Referensi antar modul disimpan sebagai `UUID` logis dan divalidasi di layer `application`.

## 3. Penyimpanan Publikasi & Cache Baca Cepat
- Endpoint baca publik (`/api/site`, `/api/facilities`, `/api/clusters`, `/api/articles`) menggunakan `CatalogCache` berbasis `ArcSwap` yang menyimpan JSON `Bytes` siap kirim di RAM.
- Setiap mutasi di `/api/v1/admin/*` pada modul `content` otomatis memanggil `cache.invalidate()` agar perubahan langsung tercermin tanpa mengorbankan performa `< 1 ms` CPU per baca.
- Pada mode startup tanpa cache (atau saat DB kosong), endpoint mengembalikan array/objek kosong yang valid (atau `404` untuk slug tidak ditemukan) hingga `tki-seed` dijalankan atau konten dibuat lewat CRUD.

## 4. Arsitektur Upload Media & Model 3D
1. Admin memanggil `POST /api/v1/admin/media/presign-upload` (dengan `kind`, `filename`, `mime_type`, `size_bytes`).
2. Backend memvalidasi whitelist MIME & ukuran maksimum, menyimpan metadata `pending` di `media.assets`, dan mengembalikan URL upload sementara:
   - Pada `STORAGE_BACKEND=s3` (MinIO / Cloudflare R2): Presigned `PUT` URL S3 langsung.
   - Pada `STORAGE_BACKEND=local`: URL `PUT /api/v1/storage/local/upload/{id}?expires=...&sig=...` bertanda tangan HMAC-SHA256 yang streaming langsung ke disk lokal (`LOCAL_STORAGE_DIR`).
3. Klien mengunggah byte langsung ke URL tersebut (tanpa buffering besar di RAM server).
4. Admin memanggil `POST /api/v1/admin/media/{id}/complete`. Backend memeriksa keberadaan & ukuran objek aktual, optional validasi magic bytes / header biner 3D (`tki_bin_v1` atau `glTF`), lalu mengaktifkan aset (`active`) dan mencatat audit log.

## 5. Rencana Ekspansi CCTV (Control Plane vs Media Plane)
- **Jangan pernah men-transcode RTSP/H.264/H.265 di dalam proses `tki-api`.**
- Jalankan **MediaMTX** sebagai container/sidecar terpisah (Media Plane):
  - Kamera CCTV → RTSP → MediaMTX → WebRTC/WHEP (live view sub-500ms) & LL-HLS (playback).
- Backend Rust (`crates/modules/cctv`) bertindak sebagai **Control Plane**:
  - `POST /api/v1/auth/mediamtx` — webhook autentikasi baca/tulis stream menggunakan JWT user atau API key kamera.
  - Sinkronisasi konfigurasi kamera ke MediaMTX REST API (`/v3/config/paths/...`).
  - Perintah PTZ ONVIF dan pencatatan `cctv.motion_events` (dengan **RANGE partitioning bulanan** atau TimescaleDB) serta path clip rekaman di `media.assets` (`kind = 'cctv_clip'`).

## 6. Menambahkan Modul Baru (Contoh: `office`)
1. Duplikasi pola crate `crates/modules/inquiries` ke `crates/modules/office`.
2. Buat migrasi `migrations/0008_office.sql` dengan `CREATE SCHEMA IF NOT EXISTS office;`.
3. Ekspos `router(...)` dan OpenAPI path dari `crates/modules/office/src/lib.rs`.
4. Pasang di `bins/api/src/main.rs` di bawah `/api/v1/office` atau `/api/v1/admin/office`.
5. Catat perubahan di `PROGRESS.md`.

## MyTKI dan Supabase Auth

Gunakan koneksi PostgreSQL terpisah untuk residents, lewat session pooler dengan TLS verify-full dan CA publik Supabase di /app/supabase-prod-ca.crt. Role login khusus mewarisi tki_resident_app tanpa bypass RLS. Jangan jalankan migrasi website pada database ini. Terapkan migrations_residents berurutan dengan role migrasi. Role produksi tidak mengelola DDL.

JWT Supabase wajib cocok dengan perangkat, sesi dan profil aktif. Verifikasi email pendaftar baru menghasilkan pending. Admin website berizin residents:read melihat antrean dan residents:write mengubah pending satu kali menjadi active atau rejected. Catatan audit disimpan dalam transaksi yang sama. Persetujuan akun terpisah dari klaim unit.

Operasi pengguna memakai publishable key dan token sesi. SUPABASE_SECRET_KEY dibutuhkan khusus untuk administrasi Auth seperti aktivasi undangan, perubahan email oleh admin dan pemblokiran. Jika kunci tidak tersedia, operasi administratif tersebut ditolak. Pengubahan kata sandi memakai sesi baru dari autentikasi ulang atau OTP pemulihan.

Asisten memakai OPENAI_API_KEY di server, Responses API dengan store=false, persetujuan eksplisit, aliran SSE dan pencatatan kuota tanpa isi percakapan. FCM memakai FCM_SERVICE_ACCOUNT_JSON atau GOOGLE_APPLICATION_CREDENTIALS khusus backend. Kirim hanya templat tetap ke token aktif sesuai preferensi pengguna.

### Pemulihan dan undangan MyTKI

Aplikasi mengirim OTP enam angka ke POST /api/v1/resident/auth/verify-recovery. Server memverifikasi sesi Supabase bertipe recovery, menyimpan token akses sementara di memori dan hanya mengembalikan tiket acak sekali pakai yang terkait dengan email dan X-Device-Id. Tiket berakhir setelah 300 detik, dibatalkan saat verifikasi baru untuk email tersebut, dan tidak bisa digunakan untuk login. POST /api/v1/resident/auth/reset-password memerlukan tiket tersebut dan kata sandi baru. Kredensial lama dicabut saat pemulihan berhasil. Gunakan satu replika atau routing sesi konsisten untuk dua permintaan ini. Restart mengharuskan permintaan kode baru.

POST /api/v1/resident/auth/check-invitation memeriksa pasangan kode dan email tanpa membuka data penghuni. Aktivasi tetap memeriksa ulang, termasuk bila kode sudah dicabut. Batasi pengiriman OTP per tujuan per email hingga sekali per menit dan empat kali dalam 15 menit per instans, selain batas IP dan layanan Auth.

### Asisten penghuni dan panduan MyTKI

Migrasi residents 0007 menambah indeks GIN untuk pencarian teks lengkap, khusus materi terbit tanpa identitas penghuni. GET /api/v1/resident/ai/status memuat kuota, dengan batas per akun 50 permintaan per bulan dan batas global tetap berlaku. POST /api/v1/resident/ai/chat menerima web_search opsional. Pertanyaan aktual publik dapat memicu satu pencarian web. Lampiran, riwayat, jumlah unit serta referensi internal dipisahkan dari pencarian. SSE membawa searching, delta, source dan done dengan output_tokens. Uji dengan pertanyaan publik terkini, lalu buka tautan sumber dan periksa jawaban terpisah tentang cara verifikasi unit.
