-- 0004_models3d.sql
-- Metadata model 3D, varian file, pose kamera ruangan, dan kisi kelayakan jalan (walkable grid).
-- Referensi ke media.assets dan content.clusters/units disimpan sebagai UUID logis (tanpa cross-schema JOIN).

CREATE TABLE IF NOT EXISTS models3d.models (
    id UUID PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    cluster_slug TEXT,
    unit_slug TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('house', 'floor', 'open_house', 'street')),
    floor_level SMALLINT NOT NULL DEFAULT 0 CHECK (floor_level >= 0 AND floor_level <= 10),
    format TEXT NOT NULL CHECK (format IN ('tki_bin_v1', 'glb', 'gltf')),
    version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
    width_m NUMERIC(8,2),
    depth_m NUMERIC(8,2),
    mesh_asset_id UUID,
    packed_mesh_asset_id UUID,
    light_asset_id UUID,
    mobile_asset_id UUID,
    mood_asset_id UUID,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_models3d_cluster_unit
    ON models3d.models(cluster_slug, unit_slug, floor_level);

CREATE TABLE IF NOT EXISTS models3d.model_rooms (
    id UUID PRIMARY KEY,
    model_id UUID NOT NULL REFERENCES models3d.models(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    pose_x DOUBLE PRECISION NOT NULL,
    pose_y DOUBLE PRECISION NOT NULL,
    target_x DOUBLE PRECISION NOT NULL,
    target_y DOUBLE PRECISION NOT NULL,
    pitch DOUBLE PRECISION NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_models3d_rooms_model_order
    ON models3d.model_rooms(model_id, sort_order ASC);

CREATE TABLE IF NOT EXISTS models3d.model_walkable_grids (
    model_id UUID PRIMARY KEY REFERENCES models3d.models(id) ON DELETE CASCADE,
    grid_width INTEGER NOT NULL CHECK (grid_width > 0),
    grid_height INTEGER NOT NULL CHECK (grid_height > 0),
    depth_m DOUBLE PRECISION NOT NULL CHECK (depth_m > 0),
    cells_per_metre DOUBLE PRECISION NOT NULL DEFAULT 40.0 CHECK (cells_per_metre > 0),
    rle_rows JSONB NOT NULL,
    walls JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_models3d_models_updated_at
    BEFORE UPDATE ON models3d.models
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();

CREATE TRIGGER trg_models3d_walkable_updated_at
    BEFORE UPDATE ON models3d.model_walkable_grids
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();
