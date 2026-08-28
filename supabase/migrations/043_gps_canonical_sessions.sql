CREATE TABLE IF NOT EXISTS gps_canonical_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  training_session_id UUID REFERENCES training_sessions(id) ON DELETE SET NULL,
  -- Contract version
  contract_version TEXT NOT NULL DEFAULT '1.0.0',
  engine_version TEXT NOT NULL,
  -- Session identity
  session_date DATE NOT NULL,
  session_type TEXT NOT NULL CHECK (session_type IN ('MATCH','TRAINING','TACTICAL','RECOVERY','REST_DAY','TEST','OTHER','UNKNOWN')),
  start_time_s NUMERIC(12,4),
  end_time_s NUMERIC(12,4),
  duration_s NUMERIC(12,4) NOT NULL,
  -- External Load (from canonical contract — NEVER recalculate)
  distance_m NUMERIC(10,2),
  z1_m NUMERIC(10,2),
  z2_m NUMERIC(10,2),
  z3_m NUMERIC(10,2),
  z4_m NUMERIC(10,2),
  z5_m NUMERIC(10,2),
  z6_m NUMERIC(10,2),
  hsd_m NUMERIC(10,2),
  vhsd_m NUMERIC(10,2),
  sprint_m NUMERIC(10,2),
  hmld_m NUMERIC(10,2),
  -- CRITICAL: These are kinematic spikes (100Hz dv/dt), NOT SPRO-equivalent high acc/dec
  kinematic_spike_acc_count INTEGER,
  kinematic_spike_dec_count INTEGER,
  max_speed_kmh NUMERIC(6,2),
  mean_speed_kmh NUMERIC(6,2),
  active_duration_s NUMERIC(12,4),
  distance_per_min_m NUMERIC(8,2) GENERATED ALWAYS AS (
    CASE WHEN duration_s > 0 THEN ROUND((distance_m / (duration_s / 60.0))::NUMERIC, 2) ELSE NULL END
  ) STORED,
  -- GPS Coverage
  gps_available BOOLEAN NOT NULL DEFAULT TRUE,
  gps_coverage_percent NUMERIC(6,2),
  gps_coverage_status TEXT CHECK (gps_coverage_status IN ('FULL','PARTIAL','MATCH_ONLY','NONE','UNKNOWN')),
  gps_expected_duration_s NUMERIC(12,4),
  -- Data Quality
  dq_status TEXT CHECK (dq_status IN ('PASS','WARNING','FAIL','UNKNOWN')),
  dq_sample_count INTEGER,
  dq_valid_sample_count INTEGER,
  dq_gap_count INTEGER,
  dq_invalid_sample_count INTEGER,
  dq_quality_flags JSONB DEFAULT '[]'::jsonb,
  -- Metric confidence status (preserved from contract, never upgraded)
  metric_status_distance TEXT NOT NULL DEFAULT 'HIGH_CONFIDENCE_RECONSTRUCTION',
  metric_status_speed_zones TEXT NOT NULL DEFAULT 'VERIFIED_EQUIVALENT',
  metric_status_max_speed TEXT NOT NULL DEFAULT 'VERIFIED_EQUIVALENT',
  metric_status_duration TEXT NOT NULL DEFAULT 'VERIFIED_EQUIVALENT',
  metric_status_hmld TEXT NOT NULL DEFAULT 'APPROXIMATE_RECONSTRUCTION',
  metric_status_kinematic_spikes TEXT NOT NULL DEFAULT 'EMPIRICAL_ONLY',
  -- Provenance
  source_provider TEXT NOT NULL DEFAULT 'WIMU',
  source_file TEXT NOT NULL,
  source_file_hash TEXT NOT NULL,
  source_device TEXT,
  processing_timestamp TIMESTAMPTZ,
  calculation_method TEXT,
  -- Ingestion audit
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ingested_by TEXT DEFAULT 'python_agent',
  -- Idempotency: same file can only be ingested once per org
  CONSTRAINT uq_gps_session_hash UNIQUE (organization_id, source_file_hash)
);

CREATE INDEX IF NOT EXISTS idx_gps_cs_player ON gps_canonical_sessions(player_id);
CREATE INDEX IF NOT EXISTS idx_gps_cs_org_date ON gps_canonical_sessions(organization_id, session_date DESC);
CREATE INDEX IF NOT EXISTS idx_gps_cs_type ON gps_canonical_sessions(session_type);
CREATE INDEX IF NOT EXISTS idx_gps_cs_org_player_date ON gps_canonical_sessions(organization_id, player_id, session_date DESC);
CREATE INDEX IF NOT EXISTS idx_gps_cs_training ON gps_canonical_sessions(training_session_id) WHERE training_session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_gps_cs_hash ON gps_canonical_sessions(source_file_hash);

ALTER TABLE gps_canonical_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "gps_cs_org_select" ON gps_canonical_sessions FOR SELECT TO authenticated USING (organization_id IN (SELECT organization_id FROM user_organization_roles WHERE user_id = auth.uid()));
CREATE POLICY "gps_cs_service_role" ON gps_canonical_sessions FOR ALL TO service_role USING (true) WITH CHECK (true);
