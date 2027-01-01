-- 0003_reference_clusters.sql
-- Seed official Taman Kopo Indah V clusters matching `shared/catalog.json`.
-- No fake resident accounts or unverified house units are seeded in production.

INSERT INTO residents.clusters (slug, name, category, is_active, synced_at)
VALUES
    ('gardenville', 'Gardenville', 'residential', TRUE, NOW()),
    ('grand-sommerville', 'Grand Sommerville', 'residential', TRUE, NOW()),
    ('pinewood-soho', 'S.O.H.O. Pinewood', 'commercial', TRUE, NOW())
ON CONFLICT (slug) DO UPDATE
SET
    name = EXCLUDED.name,
    category = EXCLUDED.category,
    is_active = EXCLUDED.is_active,
    synced_at = NOW();
