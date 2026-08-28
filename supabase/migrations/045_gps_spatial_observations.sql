-- NOTE: Accuracy is approximately 1-3 m kinematic horizontal (High-Precision DGPS)
-- Sub-meter accuracy claim is NOT valid for kinematic scenarios
CREATE TABLE IF NOT EXISTS gps_spatial_observations (
  id BIGSERIAL PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  gps_session_id UUID NOT NULL REFERENCES gps_canonical_sessions(id) ON DELETE CASCADE,
  -- Temporal
  timestamp_s NUMERIC(14,4) NOT NULL,
  -- Spatial (DGPS quality: fix_type=4, ~1-3 m kinematic horizontal accuracy)
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  altitude_m NUMERIC(8,2),
  -- Kinematics
  speed_kmh NUMERIC(6,2),
  heading_deg NUMERIC(6,2),
  -- Quality metadata
  fix_type NUMERIC(4,1),
  pdop NUMERIC(5,2),
  -- Source
  source TEXT NOT NULL DEFAULT 'WIMU',
  spatial_accuracy_class TEXT NOT NULL DEFAULT 'DGPS_KINEMATIC_1_3M'
  -- Note: do NOT use for sub-meter tactical analysis without field calibration
);
CREATE INDEX IF NOT EXISTS idx_gps_spatial_session ON gps_spatial_observations(gps_session_id, timestamp_s);
CREATE INDEX IF NOT EXISTS idx_gps_spatial_player ON gps_spatial_observations(player_id, gps_session_id);
ALTER TABLE gps_spatial_observations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "gps_spatial_org_select" ON gps_spatial_observations FOR SELECT TO authenticated USING (organization_id IN (SELECT organization_id FROM user_organization_roles WHERE user_id = auth.uid()));
CREATE POLICY "gps_spatial_service_role" ON gps_spatial_observations FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Supabase Postgres functions for benchmarking queries (called by Next.js)
-- Percentile calculation for a player vs team
CREATE OR REPLACE FUNCTION gps_player_team_benchmark(
  p_player_id UUID,
  p_organization_id UUID,
  p_metric TEXT,
  p_session_type TEXT DEFAULT 'MATCH',
  p_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
  player_value NUMERIC,
  team_mean NUMERIC,
  team_median NUMERIC,
  team_p25 NUMERIC,
  team_p75 NUMERIC,
  team_min NUMERIC,
  team_max NUMERIC,
  difference_absolute NUMERIC,
  difference_percent NUMERIC,
  player_rank INTEGER,
  player_percentile NUMERIC,
  eligible_n INTEGER,
  sample_size INTEGER
) LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  query TEXT;
BEGIN
  -- Dynamic metric column selection (safe whitelist)
  IF p_metric NOT IN ('distance_m','hsd_m','vhsd_m','sprint_m','hmld_m','max_speed_kmh','distance_per_min_m') THEN
    RAISE EXCEPTION 'Invalid metric: %', p_metric;
  END IF;
  
  RETURN QUERY EXECUTE format($q$
    WITH recent_sessions AS (
      SELECT player_id, AVG(%I) AS avg_val
      FROM gps_canonical_sessions
      WHERE organization_id = $1
        AND session_type = $2
        AND gps_available = TRUE
        AND %I IS NOT NULL
        AND session_date >= CURRENT_DATE - INTERVAL '90 days'
      GROUP BY player_id
    ),
    player_val AS (
      SELECT avg_val FROM recent_sessions WHERE player_id = $3
    ),
    team_stats AS (
      SELECT
        AVG(avg_val) AS t_mean,
        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY avg_val) AS t_median,
        PERCENTILE_CONT(0.25) WITHIN GROUP (ORDER BY avg_val) AS t_p25,
        PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY avg_val) AS t_p75,
        MIN(avg_val) AS t_min,
        MAX(avg_val) AS t_max,
        COUNT(*) AS n
      FROM recent_sessions
    ),
    player_rank AS (
      SELECT COUNT(*) AS rnk
      FROM recent_sessions r, player_val pv
      WHERE r.avg_val > pv.avg_val
    )
    SELECT
      ROUND(pv.avg_val::NUMERIC, 2),
      ROUND(ts.t_mean::NUMERIC, 2),
      ROUND(ts.t_median::NUMERIC, 2),
      ROUND(ts.t_p25::NUMERIC, 2),
      ROUND(ts.t_p75::NUMERIC, 2),
      ROUND(ts.t_min::NUMERIC, 2),
      ROUND(ts.t_max::NUMERIC, 2),
      ROUND((pv.avg_val - ts.t_mean)::NUMERIC, 2),
      ROUND((((pv.avg_val - ts.t_mean) / NULLIF(ts.t_mean, 0)) * 100)::NUMERIC, 1),
      (pr.rnk + 1)::INTEGER,
      ROUND(((1 - pr.rnk::FLOAT / NULLIF(ts.n, 0)) * 100)::NUMERIC, 1),
      ts.n::INTEGER,
      ts.n::INTEGER
    FROM player_val pv, team_stats ts, player_rank pr
  $q$, p_metric, p_metric)
  USING p_organization_id, p_session_type, p_player_id;
END;
$$;
