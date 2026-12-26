//! 3D model registry, room camera poses, and RLE walkable grid management.

pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod presentation;

pub use application::{AssetExistsLookup, Models3dService};
pub use domain::{
    Model3dRecord, Model3dRepository, ModelRoomRecord, UpsertModel3d, UpsertRoom,
    UpsertWalkableGrid, WalkableGridRecord,
};
pub use infrastructure::PgModel3dRepository;
pub use presentation::{
    admin_router, public_router, Models3dState, UpsertModel3dRequest, UpsertRoomsRequest,
    UpsertWalkableRequest,
};
