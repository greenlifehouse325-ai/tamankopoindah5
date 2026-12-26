-- 0007_audit.sql
-- Jejak audit append-only untuk semua mutasi CRUD, login, dan upload media/3D.
-- Catatan: jangan pernah menyimpan password, token, atau PII sensitif di kolom summary.

CREATE TABLE IF NOT EXISTS audit.logs (
    id UUID PRIMARY KEY,
    actor_id UUID,
    actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'api_key', 'system')),
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    request_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_desc
    ON audit.logs(created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_resource
    ON audit.logs(resource_type, resource_id, created_at DESC);
