use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tki_http_common::AppError;
use tki_iam::presentation::{request_id_from, require_permission};
use tki_iam::IamService;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::application::Models3dService;
use crate::domain::{
    Model3dRecord, ModelRoomRecord, UpsertModel3d, UpsertRoom, UpsertWalkableGrid,
    WalkableGridRecord,
};

#[derive(Clone)]
pub struct Models3dState {
    pub service: Models3dService,
    pub iam: IamService,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertModel3dRequest {
    pub slug: String,
    pub title: String,
    pub cluster_slug: Option<String>,
    pub unit_slug: Option<String>,
    pub kind: String,
    pub floor_level: Option<i16>,
    pub format: String,
    pub version: Option<i32>,
    #[schema(value_type = Option<f64>)]
    pub width_m: Option<Decimal>,
    #[schema(value_type = Option<f64>)]
    pub depth_m: Option<Decimal>,
    pub mesh_asset_id: Option<Uuid>,
    pub packed_mesh_asset_id: Option<Uuid>,
    pub light_asset_id: Option<Uuid>,
    pub mobile_asset_id: Option<Uuid>,
    pub mood_asset_id: Option<Uuid>,
    pub is_published: Option<bool>,
    pub metadata: Option<Value>,
}

impl From<UpsertModel3dRequest> for UpsertModel3d {
    fn from(req: UpsertModel3dRequest) -> Self {
        Self {
            id: Uuid::nil(),
            slug: req.slug,
            title: req.title,
            cluster_slug: req.cluster_slug,
            unit_slug: req.unit_slug,
            kind: req.kind,
            floor_level: req.floor_level.unwrap_or(0),
            format: req.format,
            version: req.version.unwrap_or(1),
            width_m: req.width_m,
            depth_m: req.depth_m,
            mesh_asset_id: req.mesh_asset_id,
            packed_mesh_asset_id: req.packed_mesh_asset_id,
            light_asset_id: req.light_asset_id,
            mobile_asset_id: req.mobile_asset_id,
            mood_asset_id: req.mood_asset_id,
            is_published: req.is_published.unwrap_or(false),
            metadata: req
                .metadata
                .unwrap_or_else(|| Value::Object(Default::default())),
        }
    }
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RoomPoseInput {
    pub label: String,
    pub pose_x: f64,
    pub pose_y: f64,
    pub target_x: f64,
    pub target_y: f64,
    pub pitch: f64,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertRoomsRequest {
    pub rooms: Vec<RoomPoseInput>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpsertWalkableRequest {
    pub grid_width: i32,
    pub grid_height: i32,
    pub depth_m: f64,
    pub cells_per_metre: Option<f64>,
    pub rle_rows: Value,
    pub walls: Value,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct Model3dDetailResponse {
    pub model: Model3dRecord,
    pub rooms: Vec<ModelRoomRecord>,
    pub walkable: Option<WalkableGridRecord>,
}

pub fn public_router(state: Models3dState) -> Router {
    Router::new()
        .route("/models3d", get(list_public_handler))
        .route("/models3d/{slug}", get(get_public_handler))
        .with_state(state)
}

pub fn admin_router(state: Models3dState) -> Router {
    Router::new()
        .route("/models3d", get(list_admin_handler).post(create_handler))
        .route(
            "/models3d/{id}",
            get(get_admin_handler)
                .put(update_handler)
                .delete(delete_handler),
        )
        .route("/models3d/{id}/publish", post(publish_handler))
        .route("/models3d/{id}/unpublish", post(unpublish_handler))
        .route("/models3d/{id}/rooms", put(replace_rooms_handler))
        .route("/models3d/{id}/walkable", put(upsert_walkable_handler))
        .with_state(state)
}

#[utoipa::path(
    get,
    path = "/api/v1/models3d",
    responses((status = 200, body = Vec<Model3dRecord>)),
    tag = "models3d"
)]
pub async fn list_public_handler(
    State(state): State<Models3dState>,
) -> Result<Json<Vec<Model3dRecord>>, AppError> {
    Ok(Json(state.service.list_public().await?))
}

#[utoipa::path(
    get,
    path = "/api/v1/models3d/{slug}",
    params(("slug" = String, Path, description = "Slug model 3D")),
    responses((status = 200, body = Model3dDetailResponse), (status = 404)),
    tag = "models3d"
)]
pub async fn get_public_handler(
    State(state): State<Models3dState>,
    Path(slug): Path<String>,
) -> Result<Json<Model3dDetailResponse>, AppError> {
    let (model, rooms, walkable) = state.service.get_by_slug_public(&slug).await?;
    Ok(Json(Model3dDetailResponse {
        model,
        rooms,
        walkable,
    }))
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/models3d",
    responses((status = 200, body = Vec<Model3dRecord>)),
    security(("bearer_auth" = [])),
    tag = "admin-models3d"
)]
pub async fn list_admin_handler(
    State(state): State<Models3dState>,
    headers: HeaderMap,
) -> Result<Json<Vec<Model3dRecord>>, AppError> {
    let _ = require_permission(&state.iam, &headers, "models3d:read").await?;
    Ok(Json(state.service.list_admin().await?))
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/models3d",
    request_body = UpsertModel3dRequest,
    responses((status = 201, body = Model3dRecord)),
    security(("bearer_auth" = [])),
    tag = "admin-models3d"
)]
pub async fn create_handler(
    State(state): State<Models3dState>,
    headers: HeaderMap,
    Json(payload): Json<UpsertModel3dRequest>,
) -> Result<(StatusCode, Json<Model3dRecord>), AppError> {
    let principal = require_permission(&state.iam, &headers, "models3d:write").await?;
    let created = state
        .service
        .create(payload.into(), principal.id, request_id_from(&headers))
        .await?;
    Ok((StatusCode::CREATED, Json(created)))
}

#[utoipa::path(
    put,
    path = "/api/v1/admin/models3d/{id}",
    params(("id" = Uuid, Path)),
    request_body = UpsertModel3dRequest,
    responses((status = 200, body = Model3dRecord), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-models3d"
)]
pub async fn update_handler(
    State(state): State<Models3dState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpsertModel3dRequest>,
) -> Result<Json<Model3dRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "models3d:write").await?;
    let updated = state
        .service
        .update(id, payload.into(), principal.id, request_id_from(&headers))
        .await?;
    Ok(Json(updated))
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/models3d/{id}",
    params(("id" = Uuid, Path)),
    responses((status = 200, body = Model3dDetailResponse), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-models3d"
)]
pub async fn get_admin_handler(
    State(state): State<Models3dState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<Json<Model3dDetailResponse>, AppError> {
    let _ = require_permission(&state.iam, &headers, "models3d:read").await?;
    let (model, rooms, walkable) = state.service.get_by_id_admin(id).await?;
    Ok(Json(Model3dDetailResponse {
        model,
        rooms,
        walkable,
    }))
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/models3d/{id}/unpublish",
    params(("id" = Uuid, Path)),
    responses((status = 200, body = Model3dRecord), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-models3d"
)]
pub async fn unpublish_handler(
    State(state): State<Models3dState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<Json<Model3dRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "models3d:write").await?;
    let updated = state
        .service
        .set_published(id, false, principal.id, request_id_from(&headers))
        .await?;
    Ok(Json(updated))
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/models3d/{id}/publish",
    params(("id" = Uuid, Path)),
    responses((status = 200, body = Model3dRecord), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-models3d"
)]
pub async fn publish_handler(
    State(state): State<Models3dState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<Json<Model3dRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "models3d:write").await?;
    let updated = state
        .service
        .set_published(id, true, principal.id, request_id_from(&headers))
        .await?;
    Ok(Json(updated))
}

#[utoipa::path(
    delete,
    path = "/api/v1/admin/models3d/{id}",
    params(("id" = Uuid, Path)),
    responses((status = 204), (status = 404)),
    security(("bearer_auth" = [])),
    tag = "admin-models3d"
)]
pub async fn delete_handler(
    State(state): State<Models3dState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let principal = require_permission(&state.iam, &headers, "models3d:write").await?;
    state
        .service
        .delete(id, principal.id, request_id_from(&headers))
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    put,
    path = "/api/v1/admin/models3d/{id}/rooms",
    params(("id" = Uuid, Path)),
    request_body = UpsertRoomsRequest,
    responses((status = 200, body = Vec<ModelRoomRecord>)),
    security(("bearer_auth" = [])),
    tag = "admin-models3d"
)]
pub async fn replace_rooms_handler(
    State(state): State<Models3dState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpsertRoomsRequest>,
) -> Result<Json<Vec<ModelRoomRecord>>, AppError> {
    let principal = require_permission(&state.iam, &headers, "models3d:write").await?;
    let rooms = payload
        .rooms
        .into_iter()
        .enumerate()
        .map(|(i, r)| UpsertRoom {
            id: Uuid::new_v4(),
            label: r.label,
            pose_x: r.pose_x,
            pose_y: r.pose_y,
            target_x: r.target_x,
            target_y: r.target_y,
            pitch: r.pitch,
            sort_order: i32::try_from(i).unwrap_or(0),
        })
        .collect();
    let saved = state
        .service
        .replace_rooms(id, rooms, principal.id, request_id_from(&headers))
        .await?;
    Ok(Json(saved))
}

#[utoipa::path(
    put,
    path = "/api/v1/admin/models3d/{id}/walkable",
    params(("id" = Uuid, Path)),
    request_body = UpsertWalkableRequest,
    responses((status = 200, body = WalkableGridRecord)),
    security(("bearer_auth" = [])),
    tag = "admin-models3d"
)]
pub async fn upsert_walkable_handler(
    State(state): State<Models3dState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpsertWalkableRequest>,
) -> Result<Json<WalkableGridRecord>, AppError> {
    let principal = require_permission(&state.iam, &headers, "models3d:write").await?;
    let record = state
        .service
        .upsert_walkable(
            UpsertWalkableGrid {
                model_id: id,
                grid_width: payload.grid_width,
                grid_height: payload.grid_height,
                depth_m: payload.depth_m,
                cells_per_metre: payload.cells_per_metre.unwrap_or(40.0),
                rle_rows: payload.rle_rows,
                walls: payload.walls,
            },
            principal.id,
            request_id_from(&headers),
        )
        .await?;
    Ok(Json(record))
}
