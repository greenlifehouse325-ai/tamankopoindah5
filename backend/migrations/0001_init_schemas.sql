-- 0001_init_schemas.sql
-- Satu PostgreSQL instance dengan isolasi logis 1 schema per modul.
-- Ekspansi masa depan (office, cctv, iot) menambahkan schema baru tanpa menyentuh tabel lama.

CREATE SCHEMA IF NOT EXISTS iam;
CREATE SCHEMA IF NOT EXISTS media;
CREATE SCHEMA IF NOT EXISTS models3d;
CREATE SCHEMA IF NOT EXISTS content;
CREATE SCHEMA IF NOT EXISTS inquiries;
CREATE SCHEMA IF NOT EXISTS audit;

-- Utility trigger untuk menjaga kolom updated_at selalu akurat.
CREATE OR REPLACE FUNCTION public.tki_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;
