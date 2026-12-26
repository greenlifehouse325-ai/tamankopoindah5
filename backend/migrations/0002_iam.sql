-- 0002_iam.sql
-- Modul Identity & Access Management: user, RBAC role/permission, refresh token rotasi, dan API key perangkat.

CREATE TABLE IF NOT EXISTS iam.users (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS iam.roles (
    id UUID PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    permissions TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS iam.user_roles (
    user_id UUID NOT NULL REFERENCES iam.users(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES iam.roles(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS iam.refresh_tokens (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES iam.users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_iam_refresh_tokens_user_id ON iam.refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_iam_refresh_tokens_expires_at ON iam.refresh_tokens(expires_at);

-- Disiapkan untuk integrasi perangkat (CCTV, sensor IoT, layanan kantor internal).
CREATE TABLE IF NOT EXISTS iam.api_keys (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    scopes TEXT[] NOT NULL DEFAULT '{}',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_iam_users_updated_at
    BEFORE UPDATE ON iam.users
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();

-- Role default sistem (idempoten).
INSERT INTO iam.roles (id, slug, name, permissions) VALUES
    ('00000000-0000-4000-8000-000000000001', 'super_admin', 'Super Administrator', ARRAY['*']),
    ('00000000-0000-4000-8000-000000000002', 'editor', 'Editor Konten', ARRAY['content:read', 'content:write', 'media:read', 'media:write', 'models3d:read']),
    ('00000000-0000-4000-8000-000000000003', 'media_manager', 'Pengelola Media & 3D', ARRAY['media:read', 'media:write', 'models3d:read', 'models3d:write']),
    ('00000000-0000-4000-8000-000000000004', 'sales', 'Tim Pemasaran', ARRAY['content:read', 'inquiries:read', 'inquiries:write']),
    ('00000000-0000-4000-8000-000000000005', 'viewer', 'Pengamat', ARRAY['content:read', 'media:read', 'models3d:read', 'audit:read']),
    ('00000000-0000-4000-8000-000000000006', 'device_cctv', 'Perangkat CCTV', ARRAY['cctv:ingest', 'media:write'])
ON CONFLICT (slug) DO NOTHING;
