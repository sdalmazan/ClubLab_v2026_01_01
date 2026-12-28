-- Migration 055: Link calendar events (training_sessions & matches) to federated stat_matches
-- and create org_scouting_shortlist table for persisted player scouting watchlists.

ALTER TABLE public.training_sessions
  ADD COLUMN IF NOT EXISTS federation_match_id TEXT;

CREATE INDEX IF NOT EXISTS idx_training_sessions_team_fed_match
  ON public.training_sessions (team_id, federation_match_id)
  WHERE federation_match_id IS NOT NULL;

ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS federation_match_id TEXT;

CREATE INDEX IF NOT EXISTS idx_matches_team_fed_match
  ON public.matches (team_id, federation_match_id)
  WHERE federation_match_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.org_scouting_shortlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  player_name TEXT NOT NULL,
  team_name TEXT,
  season TEXT NOT NULL,
  competition TEXT,
  position TEXT,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'watch')),
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, player_name, season)
);

CREATE INDEX IF NOT EXISTS idx_org_scouting_shortlist_org
  ON public.org_scouting_shortlist (organization_id, priority, created_at DESC);

ALTER TABLE public.org_scouting_shortlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "org_scouting_shortlist_select" ON public.org_scouting_shortlist;
CREATE POLICY "org_scouting_shortlist_select"
  ON public.org_scouting_shortlist FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles uor
      WHERE uor.user_id = (select auth.uid())
        AND uor.organization_id = org_scouting_shortlist.organization_id
    )
  );

DROP POLICY IF EXISTS "org_scouting_shortlist_insert" ON public.org_scouting_shortlist;
CREATE POLICY "org_scouting_shortlist_insert"
  ON public.org_scouting_shortlist FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles uor
      WHERE uor.user_id = (select auth.uid())
        AND uor.organization_id = org_scouting_shortlist.organization_id
        AND uor.role::text IN (
          'super_admin','club_admin','head_coach','coach','physical_coach',
          'physio','sporting_director','academy_director','academy_coordinator'
        )
    )
  );

DROP POLICY IF EXISTS "org_scouting_shortlist_update" ON public.org_scouting_shortlist;
CREATE POLICY "org_scouting_shortlist_update"
  ON public.org_scouting_shortlist FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles uor
      WHERE uor.user_id = (select auth.uid())
        AND uor.organization_id = org_scouting_shortlist.organization_id
        AND uor.role::text IN (
          'super_admin','club_admin','head_coach','coach','physical_coach',
          'physio','sporting_director','academy_director','academy_coordinator'
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles uor
      WHERE uor.user_id = (select auth.uid())
        AND uor.organization_id = org_scouting_shortlist.organization_id
        AND uor.role::text IN (
          'super_admin','club_admin','head_coach','coach','physical_coach',
          'physio','sporting_director','academy_director','academy_coordinator'
        )
    )
  );

DROP POLICY IF EXISTS "org_scouting_shortlist_delete" ON public.org_scouting_shortlist;
CREATE POLICY "org_scouting_shortlist_delete"
  ON public.org_scouting_shortlist FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles uor
      WHERE uor.user_id = (select auth.uid())
        AND uor.organization_id = org_scouting_shortlist.organization_id
        AND uor.role::text IN (
          'super_admin','club_admin','head_coach','coach','physical_coach',
          'physio','sporting_director','academy_director','academy_coordinator'
        )
    )
  );
