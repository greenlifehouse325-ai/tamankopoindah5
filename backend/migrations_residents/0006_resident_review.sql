-- Keep invited accounts separate from self-registration. Existing active
-- residents are unaffected. A verified email alone does not grant access.
ALTER TABLE residents.profiles DROP CONSTRAINT IF EXISTS profiles_status_check;
ALTER TABLE residents.profiles ADD CONSTRAINT profiles_status_check
    CHECK (status IN ('invited', 'pending', 'active', 'rejected', 'suspended', 'deleted'));
ALTER TABLE residents.profiles ALTER COLUMN status SET DEFAULT 'pending';
CREATE INDEX IF NOT EXISTS idx_residents_profile_review
    ON residents.profiles (status, created_at DESC, id DESC)
    WHERE deleted_at IS NULL AND email_verified_at IS NOT NULL;
