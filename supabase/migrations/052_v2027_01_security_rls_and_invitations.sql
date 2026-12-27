-- ============================================================================
-- Migration 052: v2027_01 Security RLS Hardening & Invitation Expiration
-- ============================================================================
-- 1. Adds expires_at to public.player_invitations + partial index on pending tokens.
-- 2. Replaces overly permissive FOR ALL org-wide policies with role-aware
--    per-operation policies (SELECT vs INSERT/UPDATE/DELETE) on:
--      - public.players
--      - public.player_team_memberships
--      - public.wellness_entries
--      - public.session_attendance
--      - public.player_tasks
--      - public.player_recommendations
--      - public.matches
--      - public.training_sessions
-- ============================================================================

-- ── A. Invitation expiration ────────────────────────────────────────────────
ALTER TABLE public.player_invitations
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days');

-- Keep currently pending invitations valid for 14 days after migration
UPDATE public.player_invitations
SET expires_at = NOW() + INTERVAL '14 days'
WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_player_invitations_token_pending
  ON public.player_invitations (token)
  WHERE status = 'pending';

-- ── B. public.players ───────────────────────────────────────────────────────
DROP POLICY IF EXISTS "org_isolation" ON public.players;
DROP POLICY IF EXISTS "players_select_org" ON public.players;
DROP POLICY IF EXISTS "players_insert_staff" ON public.players;
DROP POLICY IF EXISTS "players_update_staff_or_self" ON public.players;
DROP POLICY IF EXISTS "players_delete_staff" ON public.players;

CREATE POLICY "players_select_org"
  ON public.players FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = players.organization_id
    )
  );

CREATE POLICY "players_insert_staff"
  ON public.players FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = players.organization_id
        AND r.role <> 'player'
    )
  );

CREATE POLICY "players_update_staff_or_self"
  ON public.players FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = players.organization_id
        AND r.role <> 'player'
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = players.organization_id
        AND r.role <> 'player'
    )
  );

CREATE POLICY "players_delete_staff"
  ON public.players FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = players.organization_id
        AND r.role <> 'player'
    )
  );

-- ── C. public.player_team_memberships ───────────────────────────────────────
DROP POLICY IF EXISTS "org_isolation" ON public.player_team_memberships;
DROP POLICY IF EXISTS "ptm_select_org" ON public.player_team_memberships;
DROP POLICY IF EXISTS "ptm_insert_staff" ON public.player_team_memberships;
DROP POLICY IF EXISTS "ptm_update_staff" ON public.player_team_memberships;
DROP POLICY IF EXISTS "ptm_delete_staff" ON public.player_team_memberships;

CREATE POLICY "ptm_select_org"
  ON public.player_team_memberships FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.players p
      JOIN public.user_organization_roles r ON r.organization_id = p.organization_id
      WHERE p.id = player_team_memberships.player_id
        AND r.user_id = auth.uid()
    )
  );

CREATE POLICY "ptm_insert_staff"
  ON public.player_team_memberships FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.players p
      JOIN public.user_organization_roles r ON r.organization_id = p.organization_id
      WHERE p.id = player_team_memberships.player_id
        AND r.user_id = auth.uid()
        AND r.role <> 'player'
    )
  );

CREATE POLICY "ptm_update_staff"
  ON public.player_team_memberships FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.players p
      JOIN public.user_organization_roles r ON r.organization_id = p.organization_id
      WHERE p.id = player_team_memberships.player_id
        AND r.user_id = auth.uid()
        AND r.role <> 'player'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.players p
      JOIN public.user_organization_roles r ON r.organization_id = p.organization_id
      WHERE p.id = player_team_memberships.player_id
        AND r.user_id = auth.uid()
        AND r.role <> 'player'
    )
  );

CREATE POLICY "ptm_delete_staff"
  ON public.player_team_memberships FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.players p
      JOIN public.user_organization_roles r ON r.organization_id = p.organization_id
      WHERE p.id = player_team_memberships.player_id
        AND r.user_id = auth.uid()
        AND r.role <> 'player'
    )
  );

-- ── D. public.wellness_entries ──────────────────────────────────────────────
DROP POLICY IF EXISTS "org_isolation" ON public.wellness_entries;
DROP POLICY IF EXISTS "wellness_entries_select" ON public.wellness_entries;
DROP POLICY IF EXISTS "wellness_entries_insert" ON public.wellness_entries;
DROP POLICY IF EXISTS "wellness_entries_update" ON public.wellness_entries;
DROP POLICY IF EXISTS "wellness_entries_delete_staff" ON public.wellness_entries;

CREATE POLICY "wellness_entries_select"
  ON public.wellness_entries FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = wellness_entries.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = wellness_entries.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = wellness_entries.organization_id
    )
  );

CREATE POLICY "wellness_entries_insert"
  ON public.wellness_entries FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = wellness_entries.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = wellness_entries.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = wellness_entries.organization_id
    )
  );

CREATE POLICY "wellness_entries_update"
  ON public.wellness_entries FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = wellness_entries.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = wellness_entries.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = wellness_entries.organization_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = wellness_entries.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = wellness_entries.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = wellness_entries.organization_id
    )
  );

CREATE POLICY "wellness_entries_delete_staff"
  ON public.wellness_entries FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = wellness_entries.organization_id
        AND r.role <> 'player'
    )
  );

-- ── E. public.session_attendance ────────────────────────────────────────────
DROP POLICY IF EXISTS "org_isolation" ON public.session_attendance;
DROP POLICY IF EXISTS "session_attendance_select" ON public.session_attendance;
DROP POLICY IF EXISTS "session_attendance_insert" ON public.session_attendance;
DROP POLICY IF EXISTS "session_attendance_update" ON public.session_attendance;
DROP POLICY IF EXISTS "session_attendance_delete_staff" ON public.session_attendance;

CREATE POLICY "session_attendance_select"
  ON public.session_attendance FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = session_attendance.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = session_attendance.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = session_attendance.organization_id
    )
  );

CREATE POLICY "session_attendance_insert"
  ON public.session_attendance FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = session_attendance.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = session_attendance.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = session_attendance.organization_id
    )
  );

CREATE POLICY "session_attendance_update"
  ON public.session_attendance FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = session_attendance.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = session_attendance.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = session_attendance.organization_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = session_attendance.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = session_attendance.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = session_attendance.organization_id
    )
  );

CREATE POLICY "session_attendance_delete_staff"
  ON public.session_attendance FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = session_attendance.organization_id
        AND r.role <> 'player'
    )
  );

-- ── F. public.player_tasks ──────────────────────────────────────────────────
DROP POLICY IF EXISTS "org_isolation" ON public.player_tasks;
DROP POLICY IF EXISTS "player_tasks_select" ON public.player_tasks;
DROP POLICY IF EXISTS "player_tasks_insert_staff" ON public.player_tasks;
DROP POLICY IF EXISTS "player_tasks_update" ON public.player_tasks;
DROP POLICY IF EXISTS "player_tasks_delete_staff" ON public.player_tasks;

CREATE POLICY "player_tasks_select"
  ON public.player_tasks FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_tasks.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = player_tasks.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = player_tasks.organization_id
    )
  );

CREATE POLICY "player_tasks_insert_staff"
  ON public.player_tasks FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_tasks.organization_id
        AND r.role <> 'player'
    )
  );

CREATE POLICY "player_tasks_update"
  ON public.player_tasks FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_tasks.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = player_tasks.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = player_tasks.organization_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_tasks.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = player_tasks.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = player_tasks.organization_id
    )
  );

CREATE POLICY "player_tasks_delete_staff"
  ON public.player_tasks FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_tasks.organization_id
        AND r.role <> 'player'
    )
  );

-- ── G. public.player_recommendations ────────────────────────────────────────
DROP POLICY IF EXISTS "users_manage_org_recommendations" ON public.player_recommendations;
DROP POLICY IF EXISTS "player_recommendations_select" ON public.player_recommendations;
DROP POLICY IF EXISTS "player_recommendations_insert_staff" ON public.player_recommendations;
DROP POLICY IF EXISTS "player_recommendations_update_staff" ON public.player_recommendations;
DROP POLICY IF EXISTS "player_recommendations_delete_staff" ON public.player_recommendations;

CREATE POLICY "player_recommendations_select"
  ON public.player_recommendations FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_recommendations.organization_id
        AND r.role <> 'player'
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = player_recommendations.player_id
        AND p.user_id = auth.uid()
        AND p.organization_id = player_recommendations.organization_id
    )
  );

CREATE POLICY "player_recommendations_insert_staff"
  ON public.player_recommendations FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_recommendations.organization_id
        AND r.role <> 'player'
    )
  );

CREATE POLICY "player_recommendations_update_staff"
  ON public.player_recommendations FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_recommendations.organization_id
        AND r.role <> 'player'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_recommendations.organization_id
        AND r.role <> 'player'
    )
  );

CREATE POLICY "player_recommendations_delete_staff"
  ON public.player_recommendations FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = player_recommendations.organization_id
        AND r.role <> 'player'
    )
  );

-- ── H. public.matches ───────────────────────────────────────────────────────
DROP POLICY IF EXISTS "org_isolation" ON public.matches;
DROP POLICY IF EXISTS "matches_select_org" ON public.matches;
DROP POLICY IF EXISTS "matches_insert_staff" ON public.matches;
DROP POLICY IF EXISTS "matches_update_staff" ON public.matches;
DROP POLICY IF EXISTS "matches_delete_staff" ON public.matches;

CREATE POLICY "matches_select_org"
  ON public.matches FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = matches.organization_id
    )
  );

CREATE POLICY "matches_insert_staff"
  ON public.matches FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = matches.organization_id
        AND r.role <> 'player'
    )
  );

CREATE POLICY "matches_update_staff"
  ON public.matches FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = matches.organization_id
        AND r.role <> 'player'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = matches.organization_id
        AND r.role <> 'player'
    )
  );

CREATE POLICY "matches_delete_staff"
  ON public.matches FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = matches.organization_id
        AND r.role <> 'player'
    )
  );

-- ── I. public.training_sessions ─────────────────────────────────────────────
DROP POLICY IF EXISTS "org_isolation" ON public.training_sessions;
DROP POLICY IF EXISTS "training_sessions_select_org" ON public.training_sessions;
DROP POLICY IF EXISTS "training_sessions_insert_staff" ON public.training_sessions;
DROP POLICY IF EXISTS "training_sessions_update_staff" ON public.training_sessions;
DROP POLICY IF EXISTS "training_sessions_delete_staff" ON public.training_sessions;

CREATE POLICY "training_sessions_select_org"
  ON public.training_sessions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = training_sessions.organization_id
    )
  );

CREATE POLICY "training_sessions_insert_staff"
  ON public.training_sessions FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = training_sessions.organization_id
        AND r.role <> 'player'
    )
  );

CREATE POLICY "training_sessions_update_staff"
  ON public.training_sessions FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = training_sessions.organization_id
        AND r.role <> 'player'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = training_sessions.organization_id
        AND r.role <> 'player'
    )
  );

CREATE POLICY "training_sessions_delete_staff"
  ON public.training_sessions FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_organization_roles r
      WHERE r.user_id = auth.uid()
        AND r.organization_id = training_sessions.organization_id
        AND r.role <> 'player'
    )
  );
