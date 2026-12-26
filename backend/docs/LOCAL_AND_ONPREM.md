# Panduan Menjalankan Lokal, Disk Sendiri, & Server Kantor (On-Premise)

Arsitektur backend dirancang agar **100% bisa berjalan lokal di komputer sendiri maupun server fisik kantor**, tanpa ketergantungan wajib pada layanan cloud mana pun. Opsi S3-compatible (MinIO lokal) atau webhook opsional hanya aktif bila Anda mengisinya di `.env`.

## 1. Menyiapkan Penyimpanan di Disk Sendiri

Atur path host di `backend/.env` agar database dan object storage tersimpan di partisi/disk dedicated Anda:

- **Windows (contoh drive `E:`):**
  ```env
  POSTGRES_DATA_DIR=E:/tki-data/postgres
  MINIO_DATA_DIR=E:/tki-data/minio
  LOCAL_STORAGE_DIR=E:/tki-data/objects
  BACKUP_DIR=E:/tki-data/backups
  ```
- **Linux / Server Kantor (contoh mount `/mnt/data`):**
  ```env
  POSTGRES_DATA_DIR=/mnt/data/tki/postgres
  MINIO_DATA_DIR=/mnt/data/tki/minio
  LOCAL_STORAGE_DIR=/mnt/data/tki/objects
  BACKUP_DIR=/mnt/data/tki/backups
  ```

Pastikan direktori target sudah dibuat dan punya ruang disk cukup serta hak akses tulis.

## 2. Mode Pengembangan Lokal (Portable PG17 atau Docker Compose)

### Opsi A: Tanpa Docker (PostgreSQL 17 Portable + `STORAGE_BACKEND=local`)
```powershell
cd backend
Copy-Item .env.example .env
# Edit .env: pastikan STORAGE_BACKEND=local dan isi JWT_SECRET & LOCAL_STORAGE_SIGNING_SECRET

# Jalankan PostgreSQL 17 portable
& "C:\Users\arief\.local\pg17\pgsql\bin\pg_ctl.exe" -D ".\data\postgres" start

# Seed data awal secara aman (non-destruktif; gunakan --force bila ingin menimpa ulang)
cargo +stable-x86_64-pc-windows-gnu run --bin tki-seed

# Jalankan API Rust
cargo +stable-x86_64-pc-windows-gnu run --bin tki-api
```

### Opsi B: Dengan Docker Compose (PostgreSQL 17 + MinIO)
```powershell
cd backend
Copy-Item .env.example .env
docker compose up -d
docker compose ps
```

- PostgreSQL 17: `127.0.0.1:5432`
- MinIO S3 API: `http://127.0.0.1:9000`
- MinIO Console Web: `http://127.0.0.1:9001`

### Mengisi Data Awal (Idempoten & Aman)
Secara default, `tki-seed` memakai `ON CONFLICT DO NOTHING` sehingga tidak menimpa perubahan admin yang sudah tersimpan di database. Gunakan `--force` hanya bila ingin menyinkronkan ulang data katalog bawaan secara penuh.

```powershell
cargo run --bin tki-seed
# Atau overwrite eksplisit:
cargo run --bin tki-seed -- --force
```

### Menjalankan Server API
```powershell
cargo run --bin tki-api
```
Buka `http://127.0.0.1:3000/api/docs` (hanya aktif saat `APP_ENV=development` atau `ENABLE_API_DOCS=true`).

## 3. Mode Bare-Metal Tanpa MinIO (`STORAGE_BACKEND=local`)
Jika server kantor atau mesin lokal belum menjalankan MinIO, cukup atur di `.env`:
```env
STORAGE_BACKEND=local
LOCAL_STORAGE_DIR=/mnt/data/tki/objects
LOCAL_STORAGE_SIGNING_SECRET=<min-32-karakter-acak>
PUBLIC_BASE_URL=http://127.0.0.1:3000
```
File foto, PDF, video, dan model 3D akan disimpan langsung ke `LOCAL_STORAGE_DIR` dengan URL upload/download bertanda tangan HMAC sementara (`/api/v1/storage/local/...`) serta endpoint publik khusus aset aktif (`/api/v1/storage/local/public/...`).

## 4. Pipeline Rebuild Website Lokal (Hybrid SSG)
Frontend Astro membaca data katalog saat build dari `API_URL` (misalnya `http://127.0.0.1:3000/api/v1/export/catalog`) dan otomatis fallback ke `../shared/catalog.json` bila API sedang offline.
Saat operator mengedit konten lewat dashboard, status `sync_state` berubah menjadi ada perubahan tertunda. Klik tombol **Terbitkan ke Website** di dashboard untuk memanggil `POST /api/v1/admin/sync/publish`, yang akan:
1. Menjalankan `LOCAL_BUILD_COMMAND` jika diisi (mis. `npm run build --workspace frontend`), atau
2. Mengirim POST kecil ke `DEPLOY_WEBHOOK_URL` jika Anda memakai server rebuild internal/opsional.

## 5. Deploy Server Kantor (On-Premise Production)
Saat perusahaan sudah menyediakan server fisik (Linux + Docker):
```bash
cd backend
cp .env.example .env
# Isi password kuat untuk POSTGRES_PASSWORD, MINIO_ROOT_PASSWORD, JWT_SECRET, LOCAL_STORAGE_SIGNING_SECRET
# Isi PUBLIC_BASE_URL dan FRONTEND_ORIGIN sesuai domain kantor/reverse proxy Nginx/Caddy
# Arahkan POSTGRES_DATA_DIR, MINIO_DATA_DIR, LOCAL_STORAGE_DIR ke disk RAID / backup server
docker compose -f compose.prod.yaml up -d --build
```
Migrasi database SQLx berjalan otomatis saat container `api` startup (`DB_RUN_MIGRATIONS=true`), dan `compose.prod.yaml` mengecek `/api/ready` sebagai healthcheck.

## 6. Backup & Restore (Wajib untuk Disk Sendiri)

### Backup PostgreSQL Harian
```bash
docker exec tki-postgres pg_dump -U tki -d tki -Fc > /mnt/data/tki/backups/tki-$(date +%F).dump
```
### Restore PostgreSQL
```bash
docker exec -i tki-postgres pg_restore -U tki -d tki --clean --if-exists < /mnt/data/tki/backups/tki-YYYY-MM-DD.dump
```
### Backup Object Storage
- Mode `local`: salin/rsync folder `LOCAL_STORAGE_DIR` ke disk backup / NAS.
- Mode `s3` (MinIO): gunakan `mc mirror --overwrite local/tki-assets /mnt/data/tki/backups/objects`.

## 7. Strategi Update yang Aman & Scalable
1. Selalu jalankan migrasi baru dengan nomor urut berikutnya (`0010_...sql`, **jangan** mengedit migrasi yang sudah dijalankan di produksi).
2. Jalankan `node scripts/check-contracts.mjs`, `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings`, dan `cargo test --workspace` sebelum deploy.
3. Simpan backup DB sebelum melakukan update skema besar.
4. Gunakan `docker compose -f compose.prod.yaml up -d --build api`. Container melakukan *graceful shutdown* saat menerima `SIGTERM`.
