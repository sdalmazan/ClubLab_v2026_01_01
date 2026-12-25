-- ============================================================
-- Migración 049: Limpieza de políticas RLS obsoletas/permisivas
-- y endurecimiento de vistas/funciones SECURITY DEFINER en vivo
-- Aplicada en producción el 2026-12-25 vía Supabase MCP
-- ============================================================

-- 0. Asegurar columna is_confidential en injuries (si migración 035 no se aplicó)
ALTER TABLE public.injuries
  ADD COLUMN IF NOT EXISTS is_confidential BOOLEAN DEFAULT FALSE;

-- 1. organizations: eliminar cláusula NOT EXISTS (cerrar lectura por usuarios sin rol)
--    y cerrar INSERT directo (onboarding usa service_role)
DROP POLICY IF EXISTS "Users can view their own organization" ON public.organizations;
DROP POLICY IF EXISTS "Authenticated users can create organizations" ON public.organizations;
CREATE POLICY "Users can view their own organization"
  ON public.organizations FOR SELECT
  TO authenticated
  USING (
    id IN (
      SELECT organization_id
      FROM public.user_organization_roles
      WHERE user_id = auth.uid()
    )
  );

-- 2. subscriptions: cerrar INSERT abierto WITH CHECK (true)
DROP POLICY IF EXISTS "Authenticated users can create subscriptions" ON public.subscriptions;
DROP POLICY IF EXISTS "Orgs can update their own subscription" ON public.subscriptions;
CREATE POLICY "Orgs can update their own subscription"
  ON public.subscriptions FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.auth_org_id()
    AND public.auth_user_role() IN ('club_admin', 'super_admin')
  );

-- 3. injuries: eliminar política abierta y blindar lesiones confidenciales
DROP POLICY IF EXISTS "Staff can view injuries in their org" ON public.injuries;
DROP POLICY IF EXISTS "confidential_injuries_view_policy" ON public.injuries;
CREATE POLICY "confidential_injuries_view_policy"
  ON public.injuries FOR SELECT
  TO authenticated
  USING (
    organization_id IN (
      SELECT organization_id FROM public.user_organization_roles WHERE user_id = auth.uid()
    )
    AND (
      EXISTS (
        SELECT 1 FROM public.players p
        WHERE p.id = injuries.player_id
          AND p.user_id = auth.uid()
      )
      OR (
        COALESCE(is_confidential, false) = false
        AND EXISTS (
          SELECT 1 FROM public.user_organization_roles r
          WHERE r.user_id = auth.uid()
            AND r.organization_id = injuries.organization_id
            AND r.role <> 'player'
        )
      )
      OR EXISTS (
        SELECT 1 FROM public.user_organization_roles r
        WHERE r.user_id = auth.uid()
          AND r.organization_id = injuries.organization_id
          AND r.role IN ('physio', 'doctor', 'club_admin', 'super_admin')
      )
    )
  );

-- 4. player_invitations: impedir que jugadores gestionen invitaciones de su org
DROP POLICY IF EXISTS "users_manage_org_invitations" ON public.player_invitations;
DROP POLICY IF EXISTS "admins_manage_org_invitations" ON public.player_invitations;
CREATE POLICY "admins_manage_org_invitations"
  ON public.player_invitations FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_invitations.organization_id
        AND r.role IN ('super_admin', 'club_admin', 'head_coach', 'academy_director', 'academy_coordinator')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_invitations.organization_id
        AND r.role IN ('super_admin', 'club_admin', 'head_coach', 'academy_director', 'academy_coordinator')
    )
  );

-- 5. wimu_*: eliminar políticas duplicadas antiguas ("Allow org ...") que anulaban la 048
DROP POLICY IF EXISTS "Allow org insert wimu_sessions" ON public.wimu_sessions;
DROP POLICY IF EXISTS "Allow org read wimu_sessions" ON public.wimu_sessions;
DROP POLICY IF EXISTS "Allow org update wimu_sessions" ON public.wimu_sessions;
DROP POLICY IF EXISTS "Allow org insert trimmed_periods" ON public.session_trimmed_periods;
DROP POLICY IF EXISTS "Allow org read trimmed_periods" ON public.session_trimmed_periods;
DROP POLICY IF EXISTS "Allow org insert player_metrics" ON public.wimu_player_session_metrics;
DROP POLICY IF EXISTS "Allow org read player_metrics" ON public.wimu_player_session_metrics;

-- 6. Cambiar las 4 vistas SECURITY DEFINER a security_invoker = on
ALTER VIEW public.concept_minutes_by_week SET (security_invoker = on);
ALTER VIEW public.gps_player_last_session SET (security_invoker = on);
ALTER VIEW public.gps_player_match_history SET (security_invoker = on);
ALTER VIEW public.gps_player_training_history SET (security_invoker = on);

-- 7. Fijar search_path en funciones públicas
ALTER FUNCTION public.update_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.auth_org_id() SET search_path = public, pg_temp;
ALTER FUNCTION public.auth_user_role() SET search_path = public, pg_temp;
ALTER FUNCTION public.seed_default_exercises(uuid, uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.gps_detect_assignment_conflicts(uuid, date, text, uuid, text, numeric, numeric, uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.gps_player_team_benchmark(uuid, uuid, text, text, integer) SET search_path = public, pg_temp;

-- 8. Revocar EXECUTE público (anon) en funciones SECURITY DEFINER sensibles
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seed_default_exercises(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.gps_detect_assignment_conflicts(uuid, date, text, uuid, text, numeric, numeric, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.gps_player_team_benchmark(uuid, uuid, text, text, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.auth_org_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.auth_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_org_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auth_user_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gps_detect_assignment_conflicts(uuid, date, text, uuid, text, numeric, numeric, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gps_player_team_benchmark(uuid, uuid, text, text, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.seed_default_exercises(uuid, uuid) TO authenticated, service_role;
