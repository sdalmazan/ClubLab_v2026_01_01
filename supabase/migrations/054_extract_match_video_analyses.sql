-- Migration 054: Extract organizations.settings.video_analysis into a dedicated RLS-protected table
-- Prevents bloating organizations.settings JSONB and enables single-query bulk clip loading.

CREATE TABLE IF NOT EXISTS public.org_match_video_analyses (
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  match_id TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, match_id)
);

CREATE INDEX IF NOT EXISTS idx_org_match_video_analyses_org_updated
  ON public.org_match_video_analyses (organization_id, updated_at DESC);

ALTER TABLE public.org_match_video_analyses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "org_match_video_analyses_select" ON public.org_match_video_analyses;
CREATE POLICY "org_match_video_analyses_select"
  ON public.org_match_video_analyses
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_organization_roles uor
      WHERE uor.user_id = (select auth.uid())
        AND uor.organization_id = org_match_video_analyses.organization_id
    )
  );

DROP POLICY IF EXISTS "org_match_video_analyses_insert" ON public.org_match_video_analyses;
CREATE POLICY "org_match_video_analyses_insert"
  ON public.org_match_video_analyses
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_organization_roles uor
      WHERE uor.user_id = (select auth.uid())
        AND uor.organization_id = org_match_video_analyses.organization_id
        AND uor.role::text IN (
          'super_admin',
          'club_admin',
          'head_coach',
          'coach',
          'physical_coach',
          'physio',
          'sporting_director',
          'academy_director',
          'academy_coordinator'
        )
    )
  );

DROP POLICY IF EXISTS "org_match_video_analyses_update" ON public.org_match_video_analyses;
CREATE POLICY "org_match_video_analyses_update"
  ON public.org_match_video_analyses
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_organization_roles uor
      WHERE uor.user_id = (select auth.uid())
        AND uor.organization_id = org_match_video_analyses.organization_id
        AND uor.role::text IN (
          'super_admin',
          'club_admin',
          'head_coach',
          'coach',
          'physical_coach',
          'physio',
          'sporting_director',
          'academy_director',
          'academy_coordinator'
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_organization_roles uor
      WHERE uor.user_id = (select auth.uid())
        AND uor.organization_id = org_match_video_analyses.organization_id
        AND uor.role::text IN (
          'super_admin',
          'club_admin',
          'head_coach',
          'coach',
          'physical_coach',
          'physio',
          'sporting_director',
          'academy_director',
          'academy_coordinator'
        )
    )
  );

DROP POLICY IF EXISTS "org_match_video_analyses_delete" ON public.org_match_video_analyses;
CREATE POLICY "org_match_video_analyses_delete"
  ON public.org_match_video_analyses
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_organization_roles uor
      WHERE uor.user_id = (select auth.uid())
        AND uor.organization_id = org_match_video_analyses.organization_id
        AND uor.role::text IN (
          'super_admin',
          'club_admin',
          'head_coach',
          'coach',
          'physical_coach',
          'physio',
          'sporting_director',
          'academy_director',
          'academy_coordinator'
        )
    )
  );

-- Idempotent backfill from organizations.settings -> 'video_analysis'
INSERT INTO public.org_match_video_analyses (organization_id, match_id, data, updated_at)
SELECT o.id, kv.key, kv.value, now()
FROM public.organizations o
CROSS JOIN LATERAL jsonb_each(o.settings -> 'video_analysis') AS kv(key, value)
WHERE jsonb_typeof(o.settings -> 'video_analysis') = 'object'
ON CONFLICT (organization_id, match_id) DO UPDATE
  SET data = EXCLUDED.data,
      updated_at = now();

-- Clean up migrated key from organizations.settings
UPDATE public.organizations
SET settings = settings - 'video_analysis'
WHERE settings ? 'video_analysis';
