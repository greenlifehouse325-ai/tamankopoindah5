-- Migration 0010: Performance indexes for trigram search, 3D published ordering, and refresh token hygiene

DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_trgm;
EXCEPTION
    WHEN insufficient_privilege THEN NULL;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
        CREATE INDEX IF NOT EXISTS idx_inquiries_search_trgm
            ON inquiries.inquiries USING GIN (
                (COALESCE(name, '') || ' ' || COALESCE(phone, '') || ' ' || COALESCE(email, '') || ' ' || COALESCE(interest, '') || ' ' || COALESCE(message, ''))
                gin_trgm_ops
            );

        CREATE INDEX IF NOT EXISTS idx_media_assets_search_trgm
            ON media.assets USING GIN (
                (COALESCE(original_filename, '') || ' ' || COALESCE(object_key, ''))
                gin_trgm_ops
            )
            WHERE deleted_at IS NULL;

        CREATE INDEX IF NOT EXISTS idx_audit_logs_search_trgm
            ON audit.logs USING GIN (
                (COALESCE(action, '') || ' ' || COALESCE(resource_type, '') || ' ' || COALESCE(resource_id, '') || ' ' || COALESCE(request_id, ''))
                gin_trgm_ops
            );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_models3d_published_order
    ON models3d.models (cluster_slug NULLS LAST, unit_slug NULLS LAST, floor_level ASC, slug ASC)
    WHERE is_published = TRUE;

CREATE INDEX IF NOT EXISTS idx_iam_refresh_tokens_expires_at
    ON iam.refresh_tokens (expires_at);
