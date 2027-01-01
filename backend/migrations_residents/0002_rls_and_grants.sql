-- 0002_rls_and_grants.sql
-- Least-privilege database roles and defense-in-depth Row Level Security (Proposal Table 18).
-- `residents` and `residents_audit` are NEVER exposed to Supabase PostgREST (`anon`/`authenticated`).
-- Passwords for NOLOGIN roles are assigned out-of-band in secret manager / Supabase Dashboard, never in SQL.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'tki_resident_app') THEN
        CREATE ROLE tki_resident_app
            NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'tki_backup_ro') THEN
        CREATE ROLE tki_backup_ro
            NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
    END IF;
END;
$$;

-- Hard revoke from PUBLIC and Supabase client roles when present.
REVOKE ALL ON SCHEMA residents FROM PUBLIC;
REVOKE ALL ON SCHEMA residents_audit FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA residents FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA residents_audit FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA residents FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON SCHEMA residents FROM anon;
        REVOKE ALL ON SCHEMA residents_audit FROM anon;
        REVOKE ALL ON ALL TABLES IN SCHEMA residents FROM anon;
        REVOKE ALL ON ALL TABLES IN SCHEMA residents_audit FROM anon;
        REVOKE ALL ON ALL FUNCTIONS IN SCHEMA residents FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON SCHEMA residents FROM authenticated;
        REVOKE ALL ON SCHEMA residents_audit FROM authenticated;
        REVOKE ALL ON ALL TABLES IN SCHEMA residents FROM authenticated;
        REVOKE ALL ON ALL TABLES IN SCHEMA residents_audit FROM authenticated;
        REVOKE ALL ON ALL FUNCTIONS IN SCHEMA residents FROM authenticated;
    END IF;
END;
$$;

-- Enable RLS on EVERY table (defense-in-depth even inside private schemas).
ALTER TABLE residents.clusters ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents.occupancies ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents.unit_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents.identity_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents.consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents.deletion_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents_audit.logs ENABLE ROW LEVEL SECURITY;

-- Grants for `tki_resident_app` (minimum required privileges; NO UPDATE/DELETE on append-only tables).
GRANT USAGE ON SCHEMA residents TO tki_resident_app;
GRANT USAGE ON SCHEMA residents_audit TO tki_resident_app;

GRANT SELECT, INSERT, UPDATE ON residents.clusters TO tki_resident_app;
GRANT SELECT, INSERT, UPDATE ON residents.units TO tki_resident_app;
GRANT SELECT, INSERT, UPDATE ON residents.profiles TO tki_resident_app;
GRANT SELECT, INSERT, UPDATE ON residents.occupancies TO tki_resident_app;
GRANT SELECT, INSERT, UPDATE ON residents.invitations TO tki_resident_app;
GRANT SELECT, INSERT, UPDATE ON residents.unit_claims TO tki_resident_app;
GRANT SELECT, INSERT, UPDATE ON residents.identity_change_requests TO tki_resident_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON residents.devices TO tki_resident_app;
GRANT SELECT, INSERT, UPDATE ON residents.user_preferences TO tki_resident_app;
GRANT SELECT, INSERT ON residents.consents TO tki_resident_app;
GRANT SELECT, INSERT, UPDATE ON residents.deletion_requests TO tki_resident_app;
GRANT SELECT, INSERT ON residents_audit.logs TO tki_resident_app;

-- Grants for `tki_backup_ro` (strict read-only backup role for AWS S3 / offline dump).
GRANT USAGE ON SCHEMA residents TO tki_backup_ro;
GRANT USAGE ON SCHEMA residents_audit TO tki_backup_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA residents TO tki_backup_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA residents_audit TO tki_backup_ro;

-- Explicit RLS policies strictly scoped `TO tki_resident_app` and `TO tki_backup_ro`.
-- `anon` and `authenticated` receive ZERO policies (double deny-all).
DO $$
DECLARE
    tbl TEXT;
    rw_tables TEXT[] := ARRAY[
        'clusters',
        'units',
        'profiles',
        'occupancies',
        'invitations',
        'unit_claims',
        'identity_change_requests',
        'user_preferences',
        'deletion_requests'
    ];
BEGIN
    FOREACH tbl IN ARRAY rw_tables LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON residents.%I', 'app_select_' || tbl, tbl);
        EXECUTE format('CREATE POLICY %I ON residents.%I FOR SELECT TO tki_resident_app USING (true)', 'app_select_' || tbl, tbl);

        EXECUTE format('DROP POLICY IF EXISTS %I ON residents.%I', 'app_insert_' || tbl, tbl);
        EXECUTE format('CREATE POLICY %I ON residents.%I FOR INSERT TO tki_resident_app WITH CHECK (true)', 'app_insert_' || tbl, tbl);

        EXECUTE format('DROP POLICY IF EXISTS %I ON residents.%I', 'app_update_' || tbl, tbl);
        EXECUTE format('CREATE POLICY %I ON residents.%I FOR UPDATE TO tki_resident_app USING (true) WITH CHECK (true)', 'app_update_' || tbl, tbl);

        EXECUTE format('DROP POLICY IF EXISTS %I ON residents.%I', 'backup_select_' || tbl, tbl);
        EXECUTE format('CREATE POLICY %I ON residents.%I FOR SELECT TO tki_backup_ro USING (true)', 'backup_select_' || tbl, tbl);
    END LOOP;
END;
$$;

-- Devices allow DELETE by app role (session revocation cleanup).
DROP POLICY IF EXISTS app_select_devices ON residents.devices;
CREATE POLICY app_select_devices ON residents.devices FOR SELECT TO tki_resident_app USING (true);
DROP POLICY IF EXISTS app_insert_devices ON residents.devices;
CREATE POLICY app_insert_devices ON residents.devices FOR INSERT TO tki_resident_app WITH CHECK (true);
DROP POLICY IF EXISTS app_update_devices ON residents.devices;
CREATE POLICY app_update_devices ON residents.devices FOR UPDATE TO tki_resident_app USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS app_delete_devices ON residents.devices;
CREATE POLICY app_delete_devices ON residents.devices FOR DELETE TO tki_resident_app USING (true);
DROP POLICY IF EXISTS backup_select_devices ON residents.devices;
CREATE POLICY backup_select_devices ON residents.devices FOR SELECT TO tki_backup_ro USING (true);

-- Append-only consents: SELECT + INSERT only.
DROP POLICY IF EXISTS app_select_consents ON residents.consents;
CREATE POLICY app_select_consents ON residents.consents FOR SELECT TO tki_resident_app USING (true);
DROP POLICY IF EXISTS app_insert_consents ON residents.consents;
CREATE POLICY app_insert_consents ON residents.consents FOR INSERT TO tki_resident_app WITH CHECK (true);
DROP POLICY IF EXISTS backup_select_consents ON residents.consents;
CREATE POLICY backup_select_consents ON residents.consents FOR SELECT TO tki_backup_ro USING (true);

-- Append-only residents_audit.logs: SELECT + INSERT only.
DROP POLICY IF EXISTS app_select_audit_logs ON residents_audit.logs;
CREATE POLICY app_select_audit_logs ON residents_audit.logs FOR SELECT TO tki_resident_app USING (true);
DROP POLICY IF EXISTS app_insert_audit_logs ON residents_audit.logs;
CREATE POLICY app_insert_audit_logs ON residents_audit.logs FOR INSERT TO tki_resident_app WITH CHECK (true);
DROP POLICY IF EXISTS backup_select_audit_logs ON residents_audit.logs;
CREATE POLICY backup_select_audit_logs ON residents_audit.logs FOR SELECT TO tki_backup_ro USING (true);

-- Default privileges for future tables in both schemas.
ALTER DEFAULT PRIVILEGES IN SCHEMA residents REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA residents_audit REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA residents GRANT SELECT ON TABLES TO tki_backup_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA residents_audit GRANT SELECT ON TABLES TO tki_backup_ro;
