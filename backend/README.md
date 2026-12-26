# Backend Taman Kopo Indah (Rust Modular Monolith)

Satu backend Rust terpadu (**Axum 0.8 + Tokio + PostgreSQL 17 + Object Storage S3/Local**) yang dirancang tahan lama untuk:
- Pilot CMS/CRUD website (klaster, unit, galeri, fasilitas, berita, brosur, video, inquiry)
- Upload & validasi aset **3D** (`.bin` `tki_bin_v1` & `.glb`/`.gltf`), foto, PDF, dan video
- Ekspansi masa depan: database kantor (`office`), aplikasi mobile, dan control plane CCTV (`cctv` + MediaMTX)

## Dokumentasi Penting
- [AGENTS.md](AGENTS.md) — aturan clean code & guardrails untuk AI/developer
- [PROGRESS.md](PROGRESS.md) — catatan progres hidup & status verifikasi
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — arsitektur workspace, skema DB, & panduan modul masa depan
- [docs/LOCAL_AND_ONPREM.md](docs/LOCAL_AND_ONPREM.md) — panduan jalan 100% lokal, disk sendiri, server kantor, backup & restore
- [docs/DEMO.md](docs/DEMO.md) — skenario demo PoC ke atasan (CRUD, Auth RBAC, Upload 3D, OpenAPI)

## Quick Start (Lokal)

1. Salin env:
   ```powershell
   Copy-Item .env.example .env
   ```
2. *(Direkomendasikan bila Docker terpasang)* Jalankan PostgreSQL 17 & MinIO:
   ```powershell
   docker compose up -d
   ```
   Untuk mode penyimpanan file lokal tanpa MinIO, biarkan `STORAGE_BACKEND=local` di `.env` (file disimpan ke `LOCAL_STORAGE_DIR`).
3. Jalankan seeder (idempoten, membaca `../shared/catalog.json` secara *read-only*):
   ```powershell
   cargo run --bin tki-seed
   ```
4. Jalankan API server:
   ```powershell
   cargo run --bin tki-api
   ```
   - Info API: `http://127.0.0.1:3000/api`
   - Liveness: `http://127.0.0.1:3000/api/health`
   - Readiness: `http://127.0.0.1:3000/api/ready`
   - Dokumentasi OpenAPI interaktif (Scalar): `http://127.0.0.1:3000/api/docs`
   - Spesifikasi JSON: `http://127.0.0.1:3000/api-docs/openapi.json`

## Quality Gate
```powershell
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```
