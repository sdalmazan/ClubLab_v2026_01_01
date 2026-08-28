-- ============================================================
-- Migration 047: Temporal GPS Device Assignments & Period Mapping
-- ============================================================
-- Models the real-world usage of GPS hardware:
-- Devices do NOT belong permanently to players.
-- Identity is: GPS DEVICE + SESSION / PERIOD / INTERVAL -> PLAYER.
-- Supports FIRST_HALF, SECOND_HALF, OVERTIME, EXTRA_PERIOD, TASKS, custom intervals.
-- Includes conflict detection, manual reassignment audit trail, and RLS.
-- ============================================================

CREATE TABLE IF NOT EXISTS gps_device_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'WIMU' CHECK (provider IN ('WIMU', 'CATAPULT', 'STATSPORTS', 'PLAYERTEK', 'OTHER')),
  device_id TEXT NOT NULL,                         -- e.g. 'WIMU_10', '10', 'DEV_10'
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  
  -- Session & Temporal Binding
  session_id UUID,                                 -- References wimu_sessions, training_sessions, or gps_canonical_sessions
  session_date DATE NOT NULL,
  period_id TEXT NOT NULL DEFAULT 'FULL_SESSION',  -- 'FIRST_HALF', 'SECOND_HALF', 'OVERTIME', 'EXTRA_PERIOD', 'TASK_1', 'FULL_SESSION', etc.
  period_name TEXT,                                -- Human-readable label: '1ª Parte', '2ª Parte', 'Ejercicio Posición', etc.
  
  -- Fine-grained temporal boundaries within session
  start_time_s NUMERIC(10,2) DEFAULT 0.0,          -- Seconds from session start
  end_time_s NUMERIC(10,2),                        -- Seconds from session start (NULL = until period/session end)
  start_minute NUMERIC(6,2) DEFAULT 0.0,           -- Minute from session start
  end_minute NUMERIC(6,2),                         -- Minute from session start
  duration_min NUMERIC(6,2),
  
  -- Assignment Metadata & Governance
  assignment_source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (assignment_source IN ('MANUAL', 'AUTO', 'DEVICE_DEFAULT', 'IMPORT')),
  assignment_confidence NUMERIC(3,2) NOT NULL DEFAULT 1.00 CHECK (assignment_confidence BETWEEN 0.00 AND 1.00),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'OVERRIDDEN', 'CONFLICT')),
  
  -- Audit & Reassignment Trail
  changed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at TIMESTAMPTZ,
  change_reason TEXT,
  notes TEXT,
  
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for high-performance resolution and conflict checking
CREATE INDEX IF NOT EXISTS idx_gps_assign_org_date ON gps_device_assignments(organization_id, session_date DESC);
CREATE INDEX IF NOT EXISTS idx_gps_assign_device_lookup ON gps_device_assignments(organization_id, provider, device_id, session_date);
CREATE INDEX IF NOT EXISTS idx_gps_assign_session ON gps_device_assignments(session_id, device_id) WHERE session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_gps_assign_player ON gps_device_assignments(player_id, session_date DESC);
CREATE INDEX IF NOT EXISTS idx_gps_assign_period ON gps_device_assignments(organization_id, session_date, period_id);

-- Enable RLS
ALTER TABLE gps_device_assignments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "gps_assign_org_select" ON gps_device_assignments
  FOR SELECT TO authenticated
  USING (organization_id IN (SELECT organization_id FROM user_organization_roles WHERE user_id = auth.uid()));

CREATE POLICY "gps_assign_org_insert" ON gps_device_assignments
  FOR INSERT TO authenticated
  WITH CHECK (organization_id IN (SELECT organization_id FROM user_organization_roles WHERE user_id = auth.uid()));

CREATE POLICY "gps_assign_org_update" ON gps_device_assignments
  FOR UPDATE TO authenticated
  USING (organization_id IN (SELECT organization_id FROM user_organization_roles WHERE user_id = auth.uid()));

CREATE POLICY "gps_assign_org_delete" ON gps_device_assignments
  FOR DELETE TO authenticated
  USING (organization_id IN (SELECT organization_id FROM user_organization_roles WHERE user_id = auth.uid()));

CREATE POLICY "gps_assign_service_role" ON gps_device_assignments
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- Function: Detect assignment conflicts
-- Returns conflicting assignment rows if same device has overlapping time intervals or same player has multiple devices
CREATE OR REPLACE FUNCTION gps_detect_assignment_conflicts(
  p_org_id UUID,
  p_session_date DATE,
  p_device_id TEXT,
  p_player_id UUID,
  p_period_id TEXT,
  p_start_min NUMERIC DEFAULT 0,
  p_end_min NUMERIC DEFAULT 9999,
  p_exclude_id UUID DEFAULT NULL
)
RETURNS TABLE (
  conflict_type TEXT,
  conflicting_assignment_id UUID,
  conflicting_device_id TEXT,
  conflicting_player_id UUID,
  conflicting_period_id TEXT,
  conflicting_start_min NUMERIC,
  conflicting_end_min NUMERIC
) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  -- 1. Device Conflict: Same device assigned to DIFFERENT player in overlapping interval/period
  RETURN QUERY
  SELECT 
    'DEVICE_OVERLAP'::TEXT AS conflict_type,
    a.id AS conflicting_assignment_id,
    a.device_id AS conflicting_device_id,
    a.player_id AS conflicting_player_id,
    a.period_id AS conflicting_period_id,
    COALESCE(a.start_minute, 0.0) AS conflicting_start_min,
    COALESCE(a.end_minute, 9999.0) AS conflicting_end_min
  FROM gps_device_assignments a
  WHERE a.organization_id = p_org_id
    AND a.session_date = p_session_date
    AND a.device_id = p_device_id
    AND a.player_id <> p_player_id
    AND a.status = 'ACTIVE'
    AND (p_exclude_id IS NULL OR a.id <> p_exclude_id)
    AND (
      -- Overlap by period identifier
      (a.period_id = p_period_id AND p_period_id <> 'CUSTOM')
      OR
      -- Overlap by minutes
      (COALESCE(a.start_minute, 0.0) < p_end_min AND COALESCE(a.end_minute, 9999.0) > p_start_min)
    );

  -- 2. Player Conflict: Same player assigned to DIFFERENT device in overlapping interval/period
  RETURN QUERY
  SELECT 
    'PLAYER_OVERLAP'::TEXT AS conflict_type,
    a.id AS conflicting_assignment_id,
    a.device_id AS conflicting_device_id,
    a.player_id AS conflicting_player_id,
    a.period_id AS conflicting_period_id,
    COALESCE(a.start_minute, 0.0) AS conflicting_start_min,
    COALESCE(a.end_minute, 9999.0) AS conflicting_end_min
  FROM gps_device_assignments a
  WHERE a.organization_id = p_org_id
    AND a.session_date = p_session_date
    AND a.player_id = p_player_id
    AND a.device_id <> p_device_id
    AND a.status = 'ACTIVE'
    AND (p_exclude_id IS NULL OR a.id <> p_exclude_id)
    AND (
      (a.period_id = p_period_id AND p_period_id <> 'CUSTOM')
      OR
      (COALESCE(a.start_minute, 0.0) < p_end_min AND COALESCE(a.end_minute, 9999.0) > p_start_min)
    );
END;
$$;
