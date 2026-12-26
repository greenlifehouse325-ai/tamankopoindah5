-- 0003_media.sql
-- Registry metadata aset biner. File asli disimpan di Object Storage (S3/MinIO/R2 atau disk lokal), bukan BLOB DB.

CREATE TABLE IF NOT EXISTS media.assets (
    id UUID PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN (
        'image',
        'hero',
        'floorplan',
        'video',
        'pdf',
        'model3d_mesh',
        'model3d_packed',
        'model3d_texture',
        'cctv_clip',
        'other'
    )),
    original_filename TEXT NOT NULL,
    bucket TEXT NOT NULL,
    object_key TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    expected_size_bytes BIGINT NOT NULL CHECK (expected_size_bytes >= 0),
    actual_size_bytes BIGINT CHECK (actual_size_bytes IS NULL OR actual_size_bytes >= 0),
    sha256 TEXT,
    width INTEGER CHECK (width IS NULL OR width > 0),
    height INTEGER CHECK (height IS NULL OR height > 0),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'archived')),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    uploaded_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_media_assets_kind_status
    ON media.assets(kind, status, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_media_assets_created_desc
    ON media.assets(created_at DESC, id DESC)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_media_assets_updated_at
    BEFORE UPDATE ON media.assets
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();
