-- 0004_device_sessions_and_hardening.sql
-- Binds Supabase Auth JWT `session_id` to `residents.devices` for strict revocation,
-- prevents duplicate active deletion requests, and enforces a role-level statement_timeout
-- so Supavisor transaction pooling (`:6543`) still bounds runaway queries.

ALTER TABLE residents.devices
    ADD COLUMN IF NOT EXISTS session_id TEXT
    CHECK (session_id IS NULL OR char_length(session_id) <= 128);

CREATE UNIQUE INDEX IF NOT EXISTS uq_residents_devices_session_id
    ON residents.devices (session_id)
    WHERE session_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_residents_deletion_requests_active
    ON residents.deletion_requests (profile_id)
    WHERE status IN ('pending', 'processing');

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'tki_resident_app') THEN
        EXECUTE 'ALTER ROLE tki_resident_app SET statement_timeout = ''15s''';
    END IF;
END;
$$;
