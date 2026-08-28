-- View: last GPS session per player (for monitoring page header)
CREATE OR REPLACE VIEW gps_player_last_session AS
SELECT DISTINCT ON (player_id)
  id,
  organization_id,
  player_id,
  session_date,
  session_type,
  duration_s,
  distance_m,
  distance_per_min_m,
  hsd_m,
  vhsd_m,
  sprint_m,
  hmld_m,
  max_speed_kmh,
  kinematic_spike_acc_count,
  kinematic_spike_dec_count,
  gps_available,
  gps_coverage_percent,
  gps_coverage_status,
  metric_status_distance,
  metric_status_hmld,
  metric_status_kinematic_spikes
FROM gps_canonical_sessions
WHERE gps_available = TRUE
ORDER BY player_id, session_date DESC;

-- View: player match GPS history
CREATE OR REPLACE VIEW gps_player_match_history AS
SELECT
  id AS gps_session_id,
  organization_id,
  player_id,
  training_session_id,
  session_date,
  duration_s,
  ROUND((duration_s / 60.0)::NUMERIC, 1) AS duration_min,
  distance_m,
  distance_per_min_m,
  hsd_m,
  vhsd_m,
  sprint_m,
  hmld_m,
  max_speed_kmh,
  kinematic_spike_acc_count,
  kinematic_spike_dec_count,
  gps_coverage_percent,
  dq_status,
  metric_status_distance,
  metric_status_hmld,
  metric_status_kinematic_spikes,
  source_provider
FROM gps_canonical_sessions
WHERE session_type = 'MATCH'
  AND gps_available = TRUE
ORDER BY session_date DESC;

-- View: player training GPS history
CREATE OR REPLACE VIEW gps_player_training_history AS
SELECT
  id AS gps_session_id,
  organization_id,
  player_id,
  training_session_id,
  session_date,
  session_type,
  duration_s,
  ROUND((duration_s / 60.0)::NUMERIC, 1) AS duration_min,
  distance_m,
  distance_per_min_m,
  z1_m, z2_m, z3_m, z4_m, z5_m, z6_m,
  hsd_m,
  vhsd_m,
  sprint_m,
  hmld_m,
  max_speed_kmh,
  kinematic_spike_acc_count,
  kinematic_spike_dec_count,
  gps_coverage_percent,
  dq_status,
  source_provider
FROM gps_canonical_sessions
WHERE session_type IN ('TRAINING','TACTICAL','RECOVERY')
  AND gps_available = TRUE
ORDER BY session_date DESC;
