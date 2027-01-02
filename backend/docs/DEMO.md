# Panduan Demo PoC ke Atasan

Dokumen ini memuat alur demo singkat menggunakan **Scalar OpenAPI UI** (`http://127.0.0.1:3000/api/docs` — otomatis nonaktif pada `APP_ENV=production`) atau `curl`/PowerShell untuk mempresentasikan kemampuan backend Rust baru.

## Persiapan Sebelum Demo
1. Pastikan PostgreSQL 17 (dan MinIO bila memakai `STORAGE_BACKEND=s3`) berjalan.
2. Jalankan `cargo run --bin tki-seed` (dengan `BOOTSTRAP_ADMIN_PASSWORD` diisi di `.env`).
3. Jalankan `cargo run --bin tki-api`.
4. Buka `http://127.0.0.1:3000/api/docs`.

## Skenario Demo (10 Menit)

### 1. Kecepatan & Kesehatan Server
- `GET /api/health` — liveness check (`< 1 ms` CPU).
- `GET /api/ready` — mengecek koneksi nyata ke PostgreSQL + Object Storage.
- `GET /api/clusters?category=residential` — respons JSON langsung dari cache RAM (`< 1 ms` CPU).

### 2. Autentikasi RBAC & Keamanan
- Coba `POST /api/v1/admin/clusters` tanpa token → **`401 Unauthorized`**.
- `POST /api/v1/auth/login` dengan email & password admin → dapat `access_token` (JWT pendek) dan `refresh_token` (disimpan sebagai hash di DB).
- Klik **Authorize** di Scalar UI dan masukkan Bearer `access_token`.

### 3. CRUD Konten Properti
- Tambah klaster baru via `POST /api/v1/admin/clusters`.
- Cek `GET /api/clusters` publik → langsung muncul (cache otomatis ter-invalidasi).
- Tambah unit dengan luas tanah desimal (mis. `82.5 m²`) via `POST /api/v1/admin/clusters/{id}/units`.
- Perbarui status atau hapus klaster demo.

### 4. Upload Foto / PDF / Model 3D (Presigned Direct Upload)
1. Minta URL upload:
   ```powershell
   $res = Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:3000/api/v1/admin/media/presign-upload" `
     -Headers @{ Authorization = "Bearer $token" } `
     -ContentType "application/json" `
     -Body '{"kind":"model3d_mesh","filename":"flora-demo.bin","mime_type":"application/octet-stream","size_bytes":247246}'
   ```
2. Upload file biner **langsung** ke `$res.upload_url` (disk lokal / MinIO / Cloudflare R2):
   ```powershell
   Invoke-RestMethod -Method Put -Uri $res.upload_url `
     -ContentType "application/octet-stream" `
     -InFile "../frontend/public/media/flora/flora.bin"
   ```
3. Konfirmasi & validasi integritas biner:
   ```powershell
   Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:3000/api/v1/admin/media/$($res.asset.id)/complete" `
     -Headers @{ Authorization = "Bearer $token" } `
     -ContentType "application/json" -Body '{}'
   ```
   Backend memverifikasi header biner 3D (`tki_bin_v1`: jumlah vertex `< 65536`, panjang file tepat, indeks segitiga valid) sebelum mengaktifkan aset!
4. Daftarkan model 3D ke katalog lewat `POST /api/v1/admin/models3d` dan publish lewat `POST /api/v1/admin/models3d/{id}/publish`.

### 5. Audit Trail & Kesiapan Ekspansi
- `GET /api/v1/admin/audit-logs` → seluruh login, CRUD, dan upload terekam append-only (siap untuk kepatuhan kantor & kontrol CCTV nanti).
- Jelaskan arsitektur Modular Monolith: modul `office`, `mobile`, dan `cctv` (+ MediaMTX) cukup ditambahkan sebagai crate baru tanpa membongkar kode yang sudah berjalan.

## Alur MyTKI

1. Aktifkan RESIDENT_ENABLED dan RESIDENT_ALLOW_SELF_SIGNUP di API. Nyalakan pendaftaran dan konfirmasi email di Supabase. Sediakan SMTP dan templat signup serta recovery dengan {{ .Token }}.
2. Daftar dari aplikasi dan verifikasi email. Login harus ditolak selama pending. Masuk ke dashboard sebagai admin berizin, buka Penghuni, lalu tinjau akun. Periksa bahwa penolakan tetap menutup akses.
3. Setelah disetujui, masuk ulang, buka profil, segarkan sesi, ubah preferensi. Uji POST /api/v1/resident/me/notifications/test pada perangkat terdaftar dan periksa penerimaan fisik.
4. Cek GET /api/v1/resident/ai/status lalu POST /api/v1/resident/ai/chat dari aplikasi dengan persetujuan. Pastikan SSE berisi jawaban dan selesai, lalu keluar. Jangan salin token ke log atau laporan.

### Verifikasi sebelum pengisian data

- Ubah templat konfirmasi dan pemulihan Supabase agar menyertakan {{ .Token }}. Atur panjang OTP enam digit dan masa berlaku sepuluh menit.
- Pilih Lupa kata sandi, kirim kode, lalu uji angka salah, kirim ulang setelah 60 detik, verifikasi kode terbaru, dan simpan kata sandi baru. Periksa bahwa tiket yang dipakai dua kali ditolak dan akun harus masuk kembali.
- Buka Aktivasi akun. Pastikan hanya kode dan email yang tampil. Masukkan pasangan yang valid agar formulir berikutnya tersedia. Kode salah mengurangi jumlah percobaan sedangkan pemeriksaan yang berhasil tidak menghabiskan jatah.

### Asisten penghuni dan panduan MyTKI

Migrasi residents 0007 menambah indeks GIN untuk pencarian teks lengkap, khusus materi terbit tanpa identitas penghuni. GET /api/v1/resident/ai/status memuat kuota, dengan batas per akun 50 permintaan per bulan dan batas global tetap berlaku. POST /api/v1/resident/ai/chat menerima web_search opsional. Pertanyaan aktual publik dapat memicu satu pencarian web. Lampiran, riwayat, jumlah unit serta referensi internal dipisahkan dari pencarian. SSE membawa searching, delta, source dan done dengan output_tokens. Uji dengan pertanyaan publik terkini, lalu buka tautan sumber dan periksa jawaban terpisah tentang cara verifikasi unit.
