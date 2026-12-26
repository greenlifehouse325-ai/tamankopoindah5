-- 0005_content.sql
-- Konten website: site settings, tim marketing, klaster, galeri, unit, fasilitas, destinasi, artikel, brosur, video.

CREATE TABLE IF NOT EXISTS content.site_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    name TEXT NOT NULL,
    tagline TEXT NOT NULL,
    phone TEXT NOT NULL,
    phone_href TEXT NOT NULL,
    email TEXT NOT NULL,
    address TEXT NOT NULL,
    hours TEXT[] NOT NULL DEFAULT '{}',
    instagram TEXT NOT NULL,
    maps TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS content.marketing_contacts (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS content.clusters (
    id UUID PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('residential', 'commercial')),
    tagline TEXT NOT NULL,
    description TEXT NOT NULL,
    hero TEXT NOT NULL,
    siteplan TEXT,
    features TEXT[] NOT NULL DEFAULT '{}',
    source TEXT,
    label TEXT,
    availability TEXT,
    video TEXT,
    hero_asset_id UUID,
    siteplan_asset_id UUID,
    video_asset_id UUID,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_clusters_category
    ON content.clusters(category, sort_order ASC, name ASC);

CREATE TABLE IF NOT EXISTS content.cluster_gallery (
    id UUID PRIMARY KEY,
    cluster_id UUID NOT NULL REFERENCES content.clusters(id) ON DELETE CASCADE,
    image_key TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    asset_id UUID,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_cluster_gallery_order
    ON content.cluster_gallery(cluster_id, sort_order ASC);

-- land_sqm & building_sqm memakai NUMERIC(10,2) agar nilai desimal seperti 82.5 tetap akurat.
CREATE TABLE IF NOT EXISTS content.units (
    id UUID PRIMARY KEY,
    cluster_id UUID NOT NULL REFERENCES content.clusters(id) ON DELETE CASCADE,
    slug TEXT NOT NULL,
    name TEXT NOT NULL,
    building_sqm NUMERIC(10,2) NOT NULL CHECK (building_sqm >= 0),
    land_sqm NUMERIC(10,2) NOT NULL CHECK (land_sqm >= 0),
    bedrooms INTEGER NOT NULL DEFAULT 0 CHECK (bedrooms >= 0),
    bathrooms INTEGER NOT NULL DEFAULT 0 CHECK (bathrooms >= 0),
    carports INTEGER NOT NULL DEFAULT 0 CHECK (carports >= 0),
    floors INTEGER NOT NULL DEFAULT 1 CHECK (floors >= 1),
    image TEXT NOT NULL,
    floorplan TEXT,
    image_asset_id UUID,
    floorplan_asset_id UUID,
    is_sold BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (cluster_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_content_units_cluster_order
    ON content.units(cluster_id, sort_order ASC);

CREATE TABLE IF NOT EXISTS content.facilities (
    id UUID PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    label TEXT NOT NULL,
    description TEXT NOT NULL,
    image TEXT NOT NULL,
    image_asset_id UUID,
    items TEXT[] NOT NULL DEFAULT '{}',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS content.destinations (
    id UUID PRIMARY KEY,
    facility_slug TEXT NOT NULL,
    label TEXT NOT NULL,
    address TEXT NOT NULL,
    query TEXT NOT NULL,
    place_id TEXT,
    image TEXT NOT NULL,
    image_asset_id UUID,
    alt TEXT NOT NULL,
    position TEXT,
    is_wide BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_destinations_facility
    ON content.destinations(facility_slug, sort_order ASC);

CREATE TABLE IF NOT EXISTS content.landmarks (
    id UUID PRIMARY KEY,
    facility_slug TEXT NOT NULL UNIQUE,
    nearby JSONB NOT NULL DEFAULT '[]'::jsonb,
    extra TEXT NOT NULL,
    caption TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS content.articles (
    id UUID PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    published_date DATE NOT NULL,
    category TEXT NOT NULL,
    image TEXT NOT NULL,
    image_asset_id UUID,
    excerpt TEXT NOT NULL,
    source TEXT,
    reading_minutes INTEGER NOT NULL DEFAULT 1 CHECK (reading_minutes >= 1),
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_articles_category_date
    ON content.articles(category, published_date DESC);

CREATE TABLE IF NOT EXISTS content.article_blocks (
    id UUID PRIMARY KEY,
    article_id UUID NOT NULL REFERENCES content.articles(id) ON DELETE CASCADE,
    block_type TEXT NOT NULL CHECK (block_type IN ('paragraph', 'heading')),
    text TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_article_blocks_order
    ON content.article_blocks(article_id, sort_order ASC);

CREATE TABLE IF NOT EXISTS content.brochures (
    id UUID PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    cluster_slug TEXT,
    title TEXT NOT NULL,
    subtitle TEXT,
    file_path TEXT NOT NULL,
    asset_id UUID,
    pages INTEGER NOT NULL CHECK (pages >= 1),
    size_label TEXT NOT NULL,
    edition TEXT NOT NULL DEFAULT 'main' CHECK (edition IN ('main', 'print', 'map')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS content.videos (
    id UUID PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    duration TEXT NOT NULL,
    poster_path TEXT NOT NULL,
    video_path TEXT NOT NULL,
    poster_asset_id UUID,
    video_asset_id UUID,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_content_site_updated_at
    BEFORE UPDATE ON content.site_settings
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();

CREATE TRIGGER trg_content_marketing_updated_at
    BEFORE UPDATE ON content.marketing_contacts
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();

CREATE TRIGGER trg_content_clusters_updated_at
    BEFORE UPDATE ON content.clusters
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();

CREATE TRIGGER trg_content_units_updated_at
    BEFORE UPDATE ON content.units
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();

CREATE TRIGGER trg_content_facilities_updated_at
    BEFORE UPDATE ON content.facilities
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();

CREATE TRIGGER trg_content_destinations_updated_at
    BEFORE UPDATE ON content.destinations
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();

CREATE TRIGGER trg_content_articles_updated_at
    BEFORE UPDATE ON content.articles
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();

CREATE TRIGGER trg_content_brochures_updated_at
    BEFORE UPDATE ON content.brochures
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();

CREATE TRIGGER trg_content_videos_updated_at
    BEFORE UPDATE ON content.videos
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();
