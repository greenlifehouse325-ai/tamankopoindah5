-- Quota ledger. No prompts, attachments, names, device identifiers or responses.
CREATE TABLE IF NOT EXISTS residents.ai_usage (
    request_id UUID PRIMARY KEY,
    profile_id UUID REFERENCES residents.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    model TEXT NOT NULL CHECK (char_length(model) BETWEEN 1 AND 64),
    state TEXT NOT NULL DEFAULT 'reserved'
        CHECK (state IN ('reserved', 'completed', 'rejected', 'incomplete')),
    input_tokens BIGINT CHECK (input_tokens >= 0),
    output_tokens BIGINT CHECK (output_tokens >= 0),
    cost_nano_usd BIGINT NOT NULL CHECK (cost_nano_usd >= 0)
);

CREATE INDEX IF NOT EXISTS idx_residents_ai_usage_month
    ON residents.ai_usage (created_at, profile_id) INCLUDE (state, cost_nano_usd);

ALTER TABLE residents.ai_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON residents.ai_usage FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON residents.ai_usage FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON residents.ai_usage FROM authenticated;
    END IF;
END;
$$;
GRANT SELECT, INSERT ON residents.ai_usage TO tki_resident_app;
GRANT UPDATE (state, input_tokens, output_tokens, cost_nano_usd)
    ON residents.ai_usage TO tki_resident_app;
GRANT SELECT ON residents.ai_usage TO tki_backup_ro;

DROP POLICY IF EXISTS app_read_usage ON residents.ai_usage;
CREATE POLICY app_read_usage ON residents.ai_usage FOR SELECT TO tki_resident_app, tki_backup_ro USING (true);
DROP POLICY IF EXISTS app_reserve_usage ON residents.ai_usage;
CREATE POLICY app_reserve_usage ON residents.ai_usage FOR INSERT TO tki_resident_app WITH CHECK (state = 'reserved');
DROP POLICY IF EXISTS app_complete_usage ON residents.ai_usage;
CREATE POLICY app_complete_usage ON residents.ai_usage FOR UPDATE TO tki_resident_app
    USING (state = 'reserved') WITH CHECK (state IN ('completed', 'rejected', 'incomplete'));
