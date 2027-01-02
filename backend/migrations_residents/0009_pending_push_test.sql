-- One explicitly requested image test per profile, triggered only by
-- registration of a new authenticated Android device. No tokens stored here.
CREATE TABLE residents.pending_push_test (
 profile_id uuid PRIMARY KEY REFERENCES residents.profiles(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT now(),
 CHECK (expires_at > requested_at AND expires_at <= requested_at + interval '7 days')
);
ALTER TABLE residents.pending_push_test ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON residents.pending_push_test FROM public,anon,authenticated;
GRANT SELECT,DELETE ON residents.pending_push_test TO tki_resident_app;
CREATE POLICY read_requested_test ON residents.pending_push_test FOR SELECT TO tki_resident_app USING (true);
CREATE POLICY claim_requested_test ON residents.pending_push_test FOR DELETE TO tki_resident_app USING (true);
