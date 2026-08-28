CREATE TABLE IF NOT EXISTS gps_player_daily_coverage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  gps_available BOOLEAN NOT NULL DEFAULT FALSE,
  sessions_with_gps INTEGER NOT NULL DEFAULT 0,
  sessions_without_gps INTEGER NOT NULL DEFAULT 0,
  sessions_total INTEGER NOT NULL DEFAULT 0,
  coverage_status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (coverage_status IN ('FULL','PARTIAL','NONE','UNKNOWN')),
  season_gps_sessions INTEGER,
  season_total_sessions INTEGER,
  season_gps_coverage_pct NUMERIC(5,2),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, player_id, date)
);
CREATE INDEX IF NOT EXISTS idx_gps_cov_player ON gps_player_daily_coverage(player_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_gps_cov_org ON gps_player_daily_coverage(organization_id, date DESC);
ALTER TABLE gps_player_daily_coverage ENABLE ROW LEVEL SECURITY;
CREATE POLICY "gps_coverage_org_select" ON gps_player_daily_coverage FOR SELECT TO authenticated USING (organization_id IN (SELECT organization_id FROM user_organization_roles WHERE user_id = auth.uid()));
CREATE POLICY "gps_coverage_service_role" ON gps_player_daily_coverage FOR ALL TO service_role USING (true) WITH CHECK (true);
