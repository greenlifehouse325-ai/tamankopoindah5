-- 0001_init_residents.sql
-- Isolated schema for MyTKI mobile resident identity, occupancies, invitations,
-- device bindings, preferences, UU PDP records, and append-only resident audit trail.
-- Intended for Supabase PostgreSQL (ap-southeast-1) and also portable to local PG17 tests.
-- NEVER merge these tables into `public` or Railway's `iam` schema.

CREATE SCHEMA IF NOT EXISTS residents;
CREATE SCHEMA IF NOT EXISTS residents_audit;

CREATE OR REPLACE FUNCTION residents.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, residents
AS $$
BEGIN
    NEW.updated_at := pg_catalog.now();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION residents.prevent_append_only_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
BEGIN
    RAISE EXCEPTION 'tabel % bersifat append-only dan tidak dapat diubah atau dihapus', TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

-- Official residential/commercial clusters reference (synced from TKI catalog, no cross-DB join).
CREATE TABLE IF NOT EXISTS residents.clusters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'residential' CHECK (category IN ('residential', 'commercial')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Official housing/SOHO units reference (source-of-truth IDs for occupancy authorization).
CREATE TABLE IF NOT EXISTS residents.units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cluster_id UUID NOT NULL REFERENCES residents.clusters(id) ON DELETE RESTRICT,
    official_unit_code TEXT NOT NULL UNIQUE,
    block TEXT NOT NULL CHECK (char_length(btrim(block)) BETWEEN 1 AND 32),
    house_number TEXT NOT NULL CHECK (char_length(btrim(house_number)) BETWEEN 1 AND 32),
    unit_label TEXT NOT NULL CHECK (char_length(btrim(unit_label)) BETWEEN 1 AND 120),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_residents_units_cluster_block_num
    ON residents.units (cluster_id, LOWER(block), LOWER(house_number));
CREATE INDEX IF NOT EXISTS idx_residents_units_cluster_id
    ON residents.units (cluster_id);

-- Resident profile keyed by Supabase Auth `auth.users.id` (no brittle cross-schema FK).
CREATE TABLE IF NOT EXISTS residents.profiles (
    id UUID PRIMARY KEY,
    official_resident_code TEXT UNIQUE,
    full_name TEXT NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 120),
    email TEXT NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
    phone_e164 TEXT CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+628[0-9]{8,12}$'),
    email_verified_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('invited', 'active', 'suspended', 'deleted')),
    tier TEXT NOT NULL DEFAULT 'account_verified'
        CHECK (tier IN ('account_verified', 'unit_verified')),
    token_revoked_before TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_residents_profiles_email_lower
    ON residents.profiles (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_residents_profiles_status
    ON residents.profiles (status) WHERE deleted_at IS NULL;

-- Many-to-many resident <-> unit authorization with validity window (Proposal M-05, Table 13).
CREATE TABLE IF NOT EXISTS residents.occupancies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES residents.profiles(id) ON DELETE RESTRICT,
    unit_id UUID NOT NULL REFERENCES residents.units(id) ON DELETE RESTRICT,
    relation TEXT NOT NULL CHECK (relation IN ('owner', 'tenant', 'family')),
    valid_from DATE NOT NULL,
    valid_to DATE,
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'revoked', 'expired')),
    approved_by UUID,
    approved_at TIMESTAMPTZ,
    revoked_by UUID,
    revoked_at TIMESTAMPTZ,
    revoke_reason TEXT CHECK (revoke_reason IS NULL OR char_length(revoke_reason) <= 300),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_residents_occupancies_dates CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

CREATE INDEX IF NOT EXISTS idx_residents_occupancies_profile_active
    ON residents.occupancies (profile_id, status, valid_from, valid_to);
CREATE INDEX IF NOT EXISTS idx_residents_occupancies_unit_id
    ON residents.occupancies (unit_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_residents_occupancies_active_owner
    ON residents.occupancies (unit_id)
    WHERE relation = 'owner' AND status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS uq_residents_occupancies_active_pair
    ON residents.occupancies (profile_id, unit_id)
    WHERE status = 'active';

-- Staff-issued activation invitations (Proposal M-01).
-- `code_hash` stores HMAC-SHA256(INVITE_PEPPER, "{id}:{email_lower}:{code}").
CREATE TABLE IF NOT EXISTS residents.invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
    full_name TEXT NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 120),
    phone_e164 TEXT CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+628[0-9]{8,12}$'),
    unit_id UUID NOT NULL REFERENCES residents.units(id) ON DELETE RESTRICT,
    relation TEXT NOT NULL CHECK (relation IN ('owner', 'tenant', 'family')),
    valid_from DATE NOT NULL,
    valid_to DATE,
    code_hash TEXT NOT NULL CHECK (char_length(code_hash) = 64),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
    expires_at TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    accepted_profile_id UUID REFERENCES residents.profiles(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_residents_invitations_dates CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_residents_invitations_pending_email_unit
    ON residents.invitations (LOWER(email), unit_id)
    WHERE accepted_at IS NULL AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_residents_invitations_unit_id
    ON residents.invitations (unit_id);
CREATE INDEX IF NOT EXISTS idx_residents_invitations_accepted_profile_id
    ON residents.invitations (accepted_profile_id) WHERE accepted_profile_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_residents_invitations_expires_at
    ON residents.invitations (expires_at) WHERE accepted_at IS NULL AND revoked_at IS NULL;

-- Optional self-signup unit ownership/residency claims awaiting staff review (Tier 2).
CREATE TABLE IF NOT EXISTS residents.unit_claims (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES residents.profiles(id) ON DELETE CASCADE,
    cluster_slug TEXT NOT NULL CHECK (char_length(btrim(cluster_slug)) BETWEEN 1 AND 80),
    block TEXT NOT NULL CHECK (char_length(btrim(block)) BETWEEN 1 AND 32),
    house_number TEXT NOT NULL CHECK (char_length(btrim(house_number)) BETWEEN 1 AND 32),
    relation TEXT NOT NULL CHECK (relation IN ('owner', 'tenant', 'family')),
    contact_phone_e164 TEXT NOT NULL CHECK (contact_phone_e164 ~ '^\+628[0-9]{8,12}$'),
    note TEXT CHECK (note IS NULL OR char_length(note) <= 500),
    proof_storage_key TEXT CHECK (proof_storage_key IS NULL OR char_length(proof_storage_key) <= 300),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    reviewed_by UUID,
    reviewed_at TIMESTAMPTZ,
    review_note TEXT CHECK (review_note IS NULL OR char_length(review_note) <= 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_residents_unit_claims_pending
    ON residents.unit_claims (profile_id, cluster_slug, LOWER(block), LOWER(house_number))
    WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_residents_unit_claims_profile_status
    ON residents.unit_claims (profile_id, status);
CREATE INDEX IF NOT EXISTS idx_residents_unit_claims_queue
    ON residents.unit_claims (status, created_at DESC);

-- Staff-reviewed identity modifications (Proposal M-17).
CREATE TABLE IF NOT EXISTS residents.identity_change_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES residents.profiles(id) ON DELETE CASCADE,
    field_name TEXT NOT NULL CHECK (field_name IN ('full_name', 'phone_e164', 'email', 'occupancy_transfer')),
    old_value_masked TEXT,
    requested_value TEXT NOT NULL CHECK (char_length(btrim(requested_value)) BETWEEN 1 AND 254),
    reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 500),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    reviewed_by UUID,
    reviewed_at TIMESTAMPTZ,
    review_note TEXT CHECK (review_note IS NULL OR char_length(review_note) <= 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_residents_identity_req_profile_status
    ON residents.identity_change_requests (profile_id, status);
CREATE INDEX IF NOT EXISTS idx_residents_identity_req_queue
    ON residents.identity_change_requests (status, created_at DESC);

-- Registered mobile devices for active-session management and FCM/APNs push routing (Proposal M-13).
CREATE TABLE IF NOT EXISTS residents.devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES residents.profiles(id) ON DELETE CASCADE,
    device_id UUID NOT NULL,
    device_name TEXT NOT NULL DEFAULT 'Perangkat MyTKI' CHECK (char_length(device_name) <= 120),
    platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
    app_version TEXT CHECK (app_version IS NULL OR char_length(app_version) <= 40),
    fcm_token TEXT CHECK (fcm_token IS NULL OR char_length(fcm_token) <= 4096),
    last_ip_masked TEXT CHECK (last_ip_masked IS NULL OR char_length(last_ip_masked) <= 64),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_residents_devices_profile_device UNIQUE (profile_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_residents_devices_profile_active
    ON residents.devices (profile_id, last_seen_at DESC) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_residents_devices_fcm_active
    ON residents.devices (fcm_token) WHERE fcm_token IS NOT NULL AND revoked_at IS NULL;

-- Resident theme & notification preferences (Proposal M-18, M-19).
CREATE TABLE IF NOT EXISTS residents.user_preferences (
    profile_id UUID PRIMARY KEY REFERENCES residents.profiles(id) ON DELETE CASCADE,
    billing_alerts BOOLEAN NOT NULL DEFAULT TRUE,
    cluster_announcements BOOLEAN NOT NULL DEFAULT TRUE,
    estate_updates BOOLEAN NOT NULL DEFAULT FALSE,
    theme_mode TEXT NOT NULL DEFAULT 'system' CHECK (theme_mode IN ('light', 'dark', 'system')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Versioned UU PDP consent evidence (append-only).
CREATE TABLE IF NOT EXISTS residents.consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES residents.profiles(id) ON DELETE RESTRICT,
    consent_type TEXT NOT NULL CHECK (consent_type IN ('privacy', 'terms', 'ai_assistant')),
    version TEXT NOT NULL CHECK (char_length(btrim(version)) BETWEEN 1 AND 32),
    ip_masked TEXT CHECK (ip_masked IS NULL OR char_length(ip_masked) <= 64),
    accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_residents_consents_profile_type
    ON residents.consents (profile_id, consent_type, accepted_at DESC);

-- UU PDP account deletion requests (account is suspended immediately while preserving legal records).
CREATE TABLE IF NOT EXISTS residents.deletion_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES residents.profiles(id) ON DELETE RESTRICT,
    reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 500),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'completed', 'cancelled')),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ,
    processed_by UUID
);

CREATE INDEX IF NOT EXISTS idx_residents_deletion_requests_profile
    ON residents.deletion_requests (profile_id, status);
CREATE INDEX IF NOT EXISTS idx_residents_deletion_requests_queue
    ON residents.deletion_requests (status, requested_at DESC);

-- Append-only resident security & administrative audit log (Proposal Table 18).
CREATE TABLE IF NOT EXISTS residents_audit.logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID,
    actor_kind TEXT NOT NULL CHECK (actor_kind IN ('resident', 'admin', 'system')),
    action TEXT NOT NULL CHECK (char_length(btrim(action)) BETWEEN 1 AND 100),
    resource_type TEXT NOT NULL CHECK (char_length(btrim(resource_type)) BETWEEN 1 AND 80),
    resource_id TEXT CHECK (resource_id IS NULL OR char_length(resource_id) <= 128),
    summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_masked TEXT CHECK (ip_masked IS NULL OR char_length(ip_masked) <= 64),
    request_id TEXT CHECK (request_id IS NULL OR char_length(request_id) <= 64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_residents_audit_logs_created_desc
    ON residents_audit.logs (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_residents_audit_logs_actor
    ON residents_audit.logs (actor_id, created_at DESC) WHERE actor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_residents_audit_logs_resource
    ON residents_audit.logs (resource_type, resource_id, created_at DESC);

-- `updated_at` triggers.
DROP TRIGGER IF EXISTS trg_residents_clusters_updated_at ON residents.clusters;
CREATE TRIGGER trg_residents_clusters_updated_at
    BEFORE UPDATE ON residents.clusters
    FOR EACH ROW EXECUTE FUNCTION residents.set_updated_at();

DROP TRIGGER IF EXISTS trg_residents_units_updated_at ON residents.units;
CREATE TRIGGER trg_residents_units_updated_at
    BEFORE UPDATE ON residents.units
    FOR EACH ROW EXECUTE FUNCTION residents.set_updated_at();

DROP TRIGGER IF EXISTS trg_residents_profiles_updated_at ON residents.profiles;
CREATE TRIGGER trg_residents_profiles_updated_at
    BEFORE UPDATE ON residents.profiles
    FOR EACH ROW EXECUTE FUNCTION residents.set_updated_at();

DROP TRIGGER IF EXISTS trg_residents_occupancies_updated_at ON residents.occupancies;
CREATE TRIGGER trg_residents_occupancies_updated_at
    BEFORE UPDATE ON residents.occupancies
    FOR EACH ROW EXECUTE FUNCTION residents.set_updated_at();

DROP TRIGGER IF EXISTS trg_residents_unit_claims_updated_at ON residents.unit_claims;
CREATE TRIGGER trg_residents_unit_claims_updated_at
    BEFORE UPDATE ON residents.unit_claims
    FOR EACH ROW EXECUTE FUNCTION residents.set_updated_at();

DROP TRIGGER IF EXISTS trg_residents_identity_req_updated_at ON residents.identity_change_requests;
CREATE TRIGGER trg_residents_identity_req_updated_at
    BEFORE UPDATE ON residents.identity_change_requests
    FOR EACH ROW EXECUTE FUNCTION residents.set_updated_at();

DROP TRIGGER IF EXISTS trg_residents_devices_updated_at ON residents.devices;
CREATE TRIGGER trg_residents_devices_updated_at
    BEFORE UPDATE ON residents.devices
    FOR EACH ROW EXECUTE FUNCTION residents.set_updated_at();

DROP TRIGGER IF EXISTS trg_residents_preferences_updated_at ON residents.user_preferences;
CREATE TRIGGER trg_residents_preferences_updated_at
    BEFORE UPDATE ON residents.user_preferences
    FOR EACH ROW EXECUTE FUNCTION residents.set_updated_at();

-- Append-only immutability triggers.
DROP TRIGGER IF EXISTS trg_residents_consents_append_only ON residents.consents;
CREATE TRIGGER trg_residents_consents_append_only
    BEFORE UPDATE OR DELETE ON residents.consents
    FOR EACH ROW EXECUTE FUNCTION residents.prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_residents_audit_logs_append_only ON residents_audit.logs;
CREATE TRIGGER trg_residents_audit_logs_append_only
    BEFORE UPDATE OR DELETE ON residents_audit.logs
    FOR EACH ROW EXECUTE FUNCTION residents.prevent_append_only_mutation();
