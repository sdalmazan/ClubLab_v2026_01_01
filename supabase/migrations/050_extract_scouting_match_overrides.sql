-- ============================================================
-- Migración 050: Extraer organizations.settings.scouting.matches
-- (2,76 MB / 6.731 partidos) a tabla dedicada para reducir egress/RAM en 99,7%
-- ============================================================

CREATE TABLE IF NOT EXISTS public.org_scouting_match_overrides (
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  match_id TEXT NOT NULL,
  local_staff JSONB,
  visitor_staff JSONB,
  overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (organization_id, match_id)
);

ALTER TABLE public.org_scouting_match_overrides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "scouting_overrides_org_select" ON public.org_scouting_match_overrides;
CREATE POLICY "scouting_overrides_org_select"
  ON public.org_scouting_match_overrides FOR SELECT
  TO authenticated
  USING (
    organization_id IN (
      SELECT organization_id FROM public.user_organization_roles WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "scouting_overrides_staff_write" ON public.org_scouting_match_overrides;
CREATE POLICY "scouting_overrides_staff_write"
  ON public.org_scouting_match_overrides FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = org_scouting_match_overrides.organization_id
        AND r.role <> 'player'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = org_scouting_match_overrides.organization_id
        AND r.role <> 'player'
    )
  );

DROP POLICY IF EXISTS "scouting_overrides_service_role" ON public.org_scouting_match_overrides;
CREATE POLICY "scouting_overrides_service_role"
  ON public.org_scouting_match_overrides FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

INSERT INTO public.org_scouting_match_overrides (organization_id, match_id, local_staff, visitor_staff, overrides)
SELECT
  o.id,
  kv.key,
  kv.value->'local_staff',
  kv.value->'visitor_staff',
  COALESCE(kv.value->'overrides', '{}'::jsonb)
FROM public.organizations o,
LATERAL jsonb_each(o.settings->'scouting'->'matches') AS kv(key, value)
WHERE o.settings->'scouting'->'matches' IS NOT NULL
  AND jsonb_typeof(o.settings->'scouting'->'matches') = 'object'
ON CONFLICT (organization_id, match_id) DO NOTHING;

UPDATE public.organizations
SET settings = settings #- '{scouting,matches}'
WHERE settings #> '{scouting,matches}' IS NOT NULL;
