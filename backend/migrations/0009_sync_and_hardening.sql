-- 0009_sync_and_hardening.sql
-- Migrasi aditif & idempoten:
-- 1) Menutup celah integritas DB (#63, #66, #86, #92)
-- 2) Menambahkan kolom & tabel konten agar seluruh Frontend Astro dinamis (#2-#15, #25, #29)
-- 3) Menambahkan tabel sync_state untuk debounce rebuild lokal/webhook

-- ===== IAM =====
ALTER TABLE iam.users
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_iam_users_failed_login_nonneg'
    ) THEN
        ALTER TABLE iam.users
            ADD CONSTRAINT chk_iam_users_failed_login_nonneg CHECK (failed_login_count >= 0);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_iam_users_token_version_pos'
    ) THEN
        ALTER TABLE iam.users
            ADD CONSTRAINT chk_iam_users_token_version_pos CHECK (token_version >= 1);
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_iam_users_email_lower
    ON iam.users(LOWER(email));

-- ===== MEDIA =====
ALTER TABLE media.assets
    ADD COLUMN IF NOT EXISTS variants JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_media_active_has_size'
    ) THEN
        ALTER TABLE media.assets
            ADD CONSTRAINT chk_media_active_has_size
            CHECK (status <> 'active' OR actual_size_bytes IS NOT NULL);
    END IF;
END $$;

-- ===== MODELS 3D =====
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_models3d_width_pos'
    ) THEN
        ALTER TABLE models3d.models
            ADD CONSTRAINT chk_models3d_width_pos CHECK (width_m IS NULL OR width_m > 0);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_models3d_depth_pos'
    ) THEN
        ALTER TABLE models3d.models
            ADD CONSTRAINT chk_models3d_depth_pos CHECK (depth_m IS NULL OR depth_m > 0);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_models3d_cluster_nonempty'
    ) THEN
        ALTER TABLE models3d.models
            ADD CONSTRAINT chk_models3d_cluster_nonempty CHECK (cluster_slug IS NULL OR cluster_slug <> '');
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_models3d_unit_nonempty'
    ) THEN
        ALTER TABLE models3d.models
            ADD CONSTRAINT chk_models3d_unit_nonempty CHECK (unit_slug IS NULL OR unit_slug <> '');
    END IF;
END $$;

-- ===== CONTENT EXTENSIONS =====
ALTER TABLE content.site_settings
    ADD COLUMN IF NOT EXISTS office_lat DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS office_lng DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS office_maps_url TEXT;

ALTER TABLE content.clusters
    ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE content.units
    ADD COLUMN IF NOT EXISTS building_label TEXT,
    ADD COLUMN IF NOT EXISTS land_label TEXT,
    ADD COLUMN IF NOT EXISTS bedrooms_label TEXT,
    ADD COLUMN IF NOT EXISTS bathrooms_label TEXT,
    ADD COLUMN IF NOT EXISTS note TEXT,
    ADD COLUMN IF NOT EXISTS price_label TEXT;

ALTER TABLE content.articles
    ADD COLUMN IF NOT EXISTS external_source_url TEXT,
    ADD COLUMN IF NOT EXISTS focal_position TEXT,
    ADD COLUMN IF NOT EXISTS editorial_slot TEXT;

CREATE INDEX IF NOT EXISTS idx_content_articles_published_date
    ON content.articles(is_published, published_date DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_content_articles_editorial_slot
    ON content.articles(editorial_slot)
    WHERE editorial_slot IS NOT NULL;

ALTER TABLE content.brochures
    ADD COLUMN IF NOT EXISTS cover_path TEXT,
    ADD COLUMN IF NOT EXISTS cover_asset_id UUID,
    ADD COLUMN IF NOT EXISTS unit_page_map JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE content.landmarks
    ADD COLUMN IF NOT EXISTS extra_asset_id UUID;

-- Bab/foto serah terima & chapter video (#7)
CREATE TABLE IF NOT EXISTS content.handover_chapters (
    id UUID PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    image_key TEXT NOT NULL,
    asset_id UUID,
    video_slug TEXT,
    start_seconds INTEGER NOT NULL DEFAULT 0 CHECK (start_seconds >= 0),
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Galeri foto udara kawasan (#9)
CREATE TABLE IF NOT EXISTS content.estate_gallery (
    id UUID PRIMARY KEY,
    group_label TEXT NOT NULL,
    image_key TEXT NOT NULL UNIQUE,
    asset_id UUID,
    caption TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_estate_gallery_order
    ON content.estate_gallery(sort_order ASC, group_label ASC);

-- Hero desktop + portrait mobile (#10)
CREATE TABLE IF NOT EXISTS content.page_heroes (
    page_key TEXT PRIMARY KEY,
    image_key TEXT NOT NULL,
    asset_id UUID,
    portrait_path TEXT,
    portrait_asset_id UUID,
    alt_text TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pin peta interaktif master plan (#11)
CREATE TABLE IF NOT EXISTS content.map_pins (
    id UUID PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    pos_x DOUBLE PRECISION NOT NULL,
    pos_y DOUBLE PRECISION NOT NULL,
    info TEXT NOT NULL DEFAULT '',
    target_url TEXT,
    target_label TEXT,
    is_3d_entry BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- FAQ dinamis (#12)
CREATE TABLE IF NOT EXISTS content.faqs (
    id UUID PRIMARY KEY,
    question TEXT NOT NULL UNIQUE,
    answer TEXT NOT NULL,
    link_label TEXT,
    link_href TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bagian dinamis halaman (ParkWalk, topik pengelolaan, panel hunian/komersial, dll.) (#13)
CREATE TABLE IF NOT EXISTS content.page_sections (
    section_key TEXT PRIMARY KEY,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Redirect SEO saat ganti slug & 6 redirect lama (#14)
CREATE TABLE IF NOT EXISTS content.redirects (
    source_path TEXT PRIMARY KEY,
    destination_path TEXT NOT NULL,
    permanent BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- State sinkronisasi publish/rebuild lokal & webhook opsional (#25)
CREATE TABLE IF NOT EXISTS content.sync_state (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    dirty BOOLEAN NOT NULL DEFAULT FALSE,
    pending_changes INTEGER NOT NULL DEFAULT 0,
    last_change_at TIMESTAMPTZ,
    last_publish_at TIMESTAMPTZ,
    last_publish_status TEXT NOT NULL DEFAULT 'idle',
    last_publish_error TEXT
);

INSERT INTO content.sync_state (id, dirty, pending_changes, last_publish_status)
VALUES (1, FALSE, 0, 'idle')
ON CONFLICT (id) DO NOTHING;

-- Updated_at triggers for new tables
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'handover_chapters',
        'estate_gallery',
        'page_heroes',
        'map_pins',
        'faqs',
        'page_sections'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_trigger
            WHERE tgname = 'trg_content_' || tbl || '_updated_at'
        ) THEN
            EXECUTE format(
                'CREATE TRIGGER trg_content_%I_updated_at BEFORE UPDATE ON content.%I FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at()',
                tbl, tbl
            );
        END IF;
    END LOOP;
END $$;

-- ===== INQUIRIES INDEX (#63) =====
CREATE INDEX IF NOT EXISTS idx_inquiries_created_desc
    ON inquiries.inquiries(created_at DESC, id DESC);

-- ===== AUDIT APPEND-ONLY TRIGGER (#92) =====
CREATE OR REPLACE FUNCTION audit.tki_prevent_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'audit.logs bersifat append-only dan tidak boleh diubah atau dihapus';
END;
$$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_audit_logs_immutable'
    ) THEN
        CREATE TRIGGER trg_audit_logs_immutable
            BEFORE UPDATE OR DELETE ON audit.logs
            FOR EACH ROW EXECUTE FUNCTION audit.tki_prevent_mutation();
    END IF;
END $$;
