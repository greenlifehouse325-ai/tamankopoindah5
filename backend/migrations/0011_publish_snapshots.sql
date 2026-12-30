-- 0011_publish_snapshots.sql
-- 1) Snapshot JSONB seluruh tabel content.* setiap kali publish berhasil,
--    agar admin bisa melakukan rollback massal dengan verifikasi ketik "ROLL-BACK".
-- 2) Cache sampah (soft-delete) 7 hari untuk penghapusan konten agar admin
--    bisa mengembalikan (Undo) item dari menu Riwayat Aktivitas.

CREATE TABLE IF NOT EXISTS content.publish_snapshots (
    id UUID PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID,
    note TEXT NOT NULL DEFAULT 'publish',
    tables JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_content_publish_snapshots_created
    ON content.publish_snapshots(created_at DESC);

CREATE TABLE IF NOT EXISTS content.trash_items (
    id UUID PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    payload JSONB NOT NULL,
    deleted_by UUID,
    deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
    restored_at TIMESTAMPTZ,
    restored_by UUID
);

CREATE INDEX IF NOT EXISTS idx_content_trash_active
    ON content.trash_items(expires_at ASC)
    WHERE restored_at IS NULL;
