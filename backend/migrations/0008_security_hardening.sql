-- 0008_security_hardening.sql
-- OWASP API2 hardening: refresh token family reuse detection & progressive account lockout.

ALTER TABLE iam.users
    ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;

ALTER TABLE iam.refresh_tokens
    ADD COLUMN IF NOT EXISTS family_id UUID;

UPDATE iam.refresh_tokens
    SET family_id = id
    WHERE family_id IS NULL;

ALTER TABLE iam.refresh_tokens
    ALTER COLUMN family_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_iam_refresh_tokens_family_id
    ON iam.refresh_tokens(family_id);
