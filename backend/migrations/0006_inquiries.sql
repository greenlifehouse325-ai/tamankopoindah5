-- 0006_inquiries.sql
-- Pesan/prospek pengunjung website (kompatibel penuh dengan skema NestJS lama + kolom workflow admin).

CREATE TABLE IF NOT EXISTS inquiries.inquiries (
    id UUID PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    interest TEXT NOT NULL DEFAULT '',
    request TEXT NOT NULL CHECK (request IN ('visit', 'brochure', 'general')),
    message TEXT NOT NULL,
    consent_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'scheduled', 'closed')),
    assigned_to UUID,
    notes TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_inquiries_status_created
    ON inquiries.inquiries(status, created_at DESC, id DESC);

CREATE TRIGGER trg_inquiries_updated_at
    BEFORE UPDATE ON inquiries.inquiries
    FOR EACH ROW EXECUTE FUNCTION public.tki_set_updated_at();
