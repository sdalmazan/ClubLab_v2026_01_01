-- ============================================================
-- Migración 048: Blindaje de Aislamiento Multi-Tenant y RLS
-- Proyecto: ClubLab v2026_01_02
-- Fecha: 2026-12-25
-- ============================================================
-- Cierra políticas permisivas que permitían:
--   1. Auto-asignarse cualquier organización/rol en user_organization_roles
--   2. Leer/escribir auth_otp_codes y whatsapp_message_logs desde anon/authenticated
--   3. Listar todos los tokens de player_invitations desde anon
--   4. Leer/modificar datos GPS (wimu_*) de otras organizaciones
--   5. Leer/escribir check-ins de wellness y RPE de compañeros siendo jugador
-- ============================================================

-- ─────────────────────────────────────────────────────────────
-- 1. user_organization_roles: impedir auto-asignación de rol/org desde cliente
--    (El alta de nuevas organizaciones en /onboarding usa Server Actions con service_role)
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated users can assign their own initial role" ON user_organization_roles;

-- ─────────────────────────────────────────────────────────────
-- 2. auth_otp_codes: restringir exclusivamente a service_role
-- ─────────────────────────────────────────────────────────────
ALTER TABLE auth_otp_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow admin full access to auth_otp_codes" ON auth_otp_codes;
DROP POLICY IF EXISTS "auth_otp_codes_service_role_only" ON auth_otp_codes;
CREATE POLICY "auth_otp_codes_service_role_only"
  ON auth_otp_codes
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ─────────────────────────────────────────────────────────────
-- 3. whatsapp_message_logs: restringir exclusivamente a service_role
-- ─────────────────────────────────────────────────────────────
ALTER TABLE whatsapp_message_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow admin full access to whatsapp_message_logs" ON whatsapp_message_logs;
DROP POLICY IF EXISTS "whatsapp_message_logs_service_role_only" ON whatsapp_message_logs;
CREATE POLICY "whatsapp_message_logs_service_role_only"
  ON whatsapp_message_logs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ─────────────────────────────────────────────────────────────
-- 4. player_invitations: impedir que anon/authenticated listen todos los tokens
--    (InviteForm lee invitaciones a través de GET /api/organization/invitations con service_role)
-- ─────────────────────────────────────────────────────────────
ALTER TABLE player_invitations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public_read_invitation_by_token" ON player_invitations;
DROP POLICY IF EXISTS "player_invitations_service_role" ON player_invitations;
CREATE POLICY "player_invitations_service_role"
  ON player_invitations
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ─────────────────────────────────────────────────────────────
-- 5. wimu_sessions, session_trimmed_periods, wimu_player_session_metrics
--    Aislamiento estricto por organization_id; los jugadores solo ven sus propias métricas.
-- ─────────────────────────────────────────────────────────────
ALTER TABLE wimu_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow authenticated read wimu_sessions" ON wimu_sessions;
DROP POLICY IF EXISTS "Allow authenticated insert wimu_sessions" ON wimu_sessions;
DROP POLICY IF EXISTS "Allow authenticated update wimu_sessions" ON wimu_sessions;
DROP POLICY IF EXISTS "wimu_sessions_org_select" ON wimu_sessions;
DROP POLICY IF EXISTS "wimu_sessions_staff_write" ON wimu_sessions;
DROP POLICY IF EXISTS "wimu_sessions_service_role" ON wimu_sessions;

CREATE POLICY "wimu_sessions_org_select"
  ON wimu_sessions FOR SELECT
  TO authenticated
  USING (
    organization_id IN (
      SELECT organization_id FROM user_organization_roles WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "wimu_sessions_staff_write"
  ON wimu_sessions FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = wimu_sessions.organization_id
        AND r.role <> 'player'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = wimu_sessions.organization_id
        AND r.role <> 'player'
    )
  );

CREATE POLICY "wimu_sessions_service_role"
  ON wimu_sessions FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

ALTER TABLE session_trimmed_periods ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow authenticated read session_trimmed_periods" ON session_trimmed_periods;
DROP POLICY IF EXISTS "Allow authenticated insert session_trimmed_periods" ON session_trimmed_periods;
DROP POLICY IF EXISTS "session_trimmed_periods_org_select" ON session_trimmed_periods;
DROP POLICY IF EXISTS "session_trimmed_periods_staff_write" ON session_trimmed_periods;
DROP POLICY IF EXISTS "session_trimmed_periods_service_role" ON session_trimmed_periods;

CREATE POLICY "session_trimmed_periods_org_select"
  ON session_trimmed_periods FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM wimu_sessions s
      JOIN user_organization_roles r ON r.organization_id = s.organization_id
      WHERE s.id = session_trimmed_periods.session_id
        AND r.user_id = auth.uid()
    )
  );

CREATE POLICY "session_trimmed_periods_staff_write"
  ON session_trimmed_periods FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM wimu_sessions s
      JOIN user_organization_roles r ON r.organization_id = s.organization_id
      WHERE s.id = session_trimmed_periods.session_id
        AND r.user_id = auth.uid()
        AND r.role <> 'player'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM wimu_sessions s
      JOIN user_organization_roles r ON r.organization_id = s.organization_id
      WHERE s.id = session_trimmed_periods.session_id
        AND r.user_id = auth.uid()
        AND r.role <> 'player'
    )
  );

CREATE POLICY "session_trimmed_periods_service_role"
  ON session_trimmed_periods FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

ALTER TABLE wimu_player_session_metrics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow authenticated read wimu_player_session_metrics" ON wimu_player_session_metrics;
DROP POLICY IF EXISTS "Allow authenticated insert wimu_player_session_metrics" ON wimu_player_session_metrics;
DROP POLICY IF EXISTS "wimu_metrics_read_own_or_staff" ON wimu_player_session_metrics;
DROP POLICY IF EXISTS "wimu_metrics_staff_write" ON wimu_player_session_metrics;
DROP POLICY IF EXISTS "wimu_metrics_service_role" ON wimu_player_session_metrics;

CREATE POLICY "wimu_metrics_read_own_or_staff"
  ON wimu_player_session_metrics FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM players p
      WHERE p.id = wimu_player_session_metrics.player_id
        AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM wimu_sessions s
      JOIN user_organization_roles r ON r.organization_id = s.organization_id
      WHERE s.id = wimu_player_session_metrics.session_id
        AND r.user_id = auth.uid()
        AND r.role <> 'player'
    )
  );

CREATE POLICY "wimu_metrics_staff_write"
  ON wimu_player_session_metrics FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM wimu_sessions s
      JOIN user_organization_roles r ON r.organization_id = s.organization_id
      WHERE s.id = wimu_player_session_metrics.session_id
        AND r.user_id = auth.uid()
        AND r.role <> 'player'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM wimu_sessions s
      JOIN user_organization_roles r ON r.organization_id = s.organization_id
      WHERE s.id = wimu_player_session_metrics.session_id
        AND r.user_id = auth.uid()
        AND r.role <> 'player'
    )
  );

CREATE POLICY "wimu_metrics_service_role"
  ON wimu_player_session_metrics FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ─────────────────────────────────────────────────────────────
-- 6. player_wellness_checkins y rpe_entries:
--    Un jugador solo puede leer/escribir sus propias filas;
--    el staff puede acceder a las de su organización.
-- ─────────────────────────────────────────────────────────────
ALTER TABLE player_wellness_checkins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "players_manage_own_wellness_checkins" ON player_wellness_checkins;
DROP POLICY IF EXISTS "wellness_checkins_own_or_staff" ON player_wellness_checkins;

CREATE POLICY "wellness_checkins_own_or_staff"
  ON player_wellness_checkins FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM players p
      WHERE p.id = player_wellness_checkins.player_id
        AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_wellness_checkins.organization_id
        AND r.role <> 'player'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM players p
      WHERE p.id = player_wellness_checkins.player_id
        AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_wellness_checkins.organization_id
        AND r.role <> 'player'
    )
  );

ALTER TABLE rpe_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_isolation" ON rpe_entries;
DROP POLICY IF EXISTS "rpe_entries_own_or_staff" ON rpe_entries;

CREATE POLICY "rpe_entries_own_or_staff"
  ON rpe_entries FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM players p
      WHERE p.id = rpe_entries.player_id
        AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = rpe_entries.organization_id
        AND r.role <> 'player'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM players p
      WHERE p.id = rpe_entries.player_id
        AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = rpe_entries.organization_id
        AND r.role <> 'player'
    )
  );
