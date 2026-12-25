-- ============================================================
-- Migración 051: Bucket público en Supabase Storage para logos de clubes
-- (sustituye la escritura en public/uploads/clubs que falla en Vercel)
-- ============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('club-logos', 'club-logos', true, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read club logos" ON storage.objects;
CREATE POLICY "Public read club logos"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'club-logos');
