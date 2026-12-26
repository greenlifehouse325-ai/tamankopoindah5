# AGENTS.md — Aturan Wajib Backend Rust (Taman Kopo Indah)

Dokumen ini adalah *single source of truth* untuk **semua manusia dan AI coding agent** yang menyentuh folder `backend/`. Baca sebelum membuat perubahan apa pun.

## Batasan Ruang Lingkup
- **JANGAN sentuh `frontend/`**, `shared/catalog.json`, `scripts/`, atau `vercel.json` tanpa permintaan eksplisit dari user.
- Semua pekerjaan backend berada di Cargo Workspace `backend/`.
- Simpan catatan progres setiap selesai mengerjakan fase/fitur di `backend/PROGRESS.md`.

## Peta Workspace (Modular Monolith)
```text
bins/api              -> Composition root Axum 0.8 + OpenAPI Scalar (/api/docs) + graceful shutdown
bins/seed             -> CLI idempoten membaca shared/catalog.json & aset frontend (READ-ONLY)
crates/platform/*     -> config, database, storage (S3 + LocalFs), telemetry, http_common
crates/modules/*      -> audit, iam, media, models3d, content, inquiries
migrations/           -> Migrasi SQLx berurutan (PostgreSQL 17, 1 schema per modul)
```

## Aturan Layer di Setiap Modul
Urutan dependensi **hanya mengarah ke dalam**:
`presentation` (Axum handler, DTO, OpenAPI) → `application` (use case/service, validasi bisnis, audit) → `domain` (entity murni, enum, trait repository, error) ← `infrastructure` (implementasi `sqlx`, adapter eksternal).

- `domain/` **tidak boleh** mengimpor `axum`, `sqlx`, `rusty-s3`, atau `reqwest`.
- Pisahkan struct database (`*Row` dengan `sqlx::FromRow`), entity domain, dan DTO HTTP (`serde` + `utoipa::ToSchema`).
- Ekspos seminimal mungkin dari `lib.rs` tiap modul; gunakan `pub(crate)` untuk detail internal.
- **Dilarang cross-schema SQL JOIN**; gunakan UUID referensi logis dan validasi lewat service/trait Rust.

## Aturan Clean Code & Keamanan (Dilarang Keras)
1. **Dilarang `unwrap()`, `expect()`, atau `panic!()` di kode produksi** (ditegakkan oleh workspace Clippy lint; hanya boleh di `#[cfg(test)]`).
2. **Dilarang `unsafe` code** (`unsafe_code = "forbid"`).
3. **Dilarang string concatenation SQL** — wajib query berparameter `sqlx` (`$1`, `$2`, ...).
4. **Dilarang `SELECT *`** — selalu sebutkan nama kolom eksplisit.
5. **Dilarang menyimpan file biner (foto, video, PDF, 3D, rekaman CCTV) di PostgreSQL** — wajib lewat trait `ObjectStorage` (`tki-storage`).
6. **Dilarang mencatat PII atau secret ke log `tracing`** (email, nomor HP, isi pesan, password, token JWT/refresh, API key).
7. **Dilarang memalsukan atau mem-bypass RBAC** — semua endpoint `/api/v1/admin/*` wajib memeriksa `AuthUser` + permission scope.
8. **Jangan memakai `Arc<Mutex<...>>` atau `.clone()` sembarangan** untuk menghindari borrow checker; pikirkan ownership dan borrowing (`&T`) terlebih dahulu.

## Pola Menambah Modul Baru (Contoh: `office` atau `cctv`)
1. Buat crate baru `crates/modules/<nama>/` dengan `lints.workspace = true`.
2. Tambahkan member ke `backend/Cargo.toml` (`[workspace.members]` & `[workspace.dependencies]`).
3. Tambahkan migrasi baru `migrations/NNNN_<nama>.sql` dengan `CREATE SCHEMA IF NOT EXISTS <nama>;`.
4. Ikuti struktur 4 layer (`domain/`, `application/`, `infrastructure/`, `presentation/`) meniru modul `content` atau `inquiries`.
5. Daftarkan router & skema OpenAPI modul di `bins/api`.
6. Catat perubahan di `backend/PROGRESS.md` dan `backend/docs/ARCHITECTURE.md`.

## Perintah Verifikasi Wajib (Jalankan dari `backend/`)
```powershell
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```
Jika mengubah skema atau endpoint, perbarui pula `docs/ARCHITECTURE.md`, `docs/DEMO.md`, dan `PROGRESS.md`.
