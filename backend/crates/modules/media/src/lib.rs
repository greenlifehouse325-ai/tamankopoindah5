//! Media & binary asset registry backed by S3-compatible storage (MinIO/R2) or local disk.
//! Includes 3D binary format validation (`tki_bin_v1` and `glTF`/`.glb`).

pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod presentation;

pub use application::{validate_tki_bin_mesh, MediaService};
pub use domain::{AssetKind, AssetRecord, AssetRepository, NewPendingAsset};
pub use infrastructure::PgAssetRepository;
pub use presentation::{
    admin_router, local_storage_router, CompleteUploadResponse, MediaState, PresignUploadRequest,
    PresignUploadResponse,
};
