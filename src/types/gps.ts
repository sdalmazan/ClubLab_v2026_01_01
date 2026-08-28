/**
 * ClubLab v2026.01.01 — GPS Types
 * Types for GPS tracking and performance monitoring
 */

/**
 * Indicates the reliability and source of a GPS metric.
 */
export type MetricStatus = 
  | 'VERIFIED_EQUIVALENT' 
  | 'HIGH_CONFIDENCE_RECONSTRUCTION' 
  | 'APPROXIMATE_RECONSTRUCTION' 
  | 'EMPIRICAL_ONLY';

/**
 * Indicates the availability of GPS data for a given session or period.
 */
export type GPSCoverageStatus = 'FULL' | 'PARTIAL' | 'MATCH_ONLY' | 'NONE' | 'UNKNOWN';

/**
 * Indicates if data is available, missing, invalid, etc.
 */
export type DataAvailabilityStatus = 'AVAILABLE' | 'MISSING' | 'NOT_AVAILABLE' | 'INVALID' | 'UNKNOWN';

/**
 * Type of the GPS session.
 */
export type SessionType = 'MATCH' | 'TRAINING' | 'TACTICAL' | 'RECOVERY' | 'REST_DAY' | 'TEST' | 'OTHER' | 'UNKNOWN';

/**
 * Represents the core GPS data from canonical contracts.
 * Matches `gps_canonical_sessions` table.
 */
export interface GPSCanonicalSession {
  id: string;
  organization_id: string;
  player_id: string;
  device_id: string | null;
  session_date: string;
  session_type: SessionType;
  duration_minutes: number;
  
  // External Load Metrics
  distance_m: number | null;
  distance_per_min: number | null;
  hsd_m: number | null;
  vhsd_m: number | null;
  sprint_m: number | null;
  max_speed_kmh: number | null;
  hmld_m: number | null;
  kinematic_spike_acc_count: number | null;
  kinematic_spike_dec_count: number | null;
  
  // Metric Statuses
  hmld_m_status: MetricStatus;
  
  // Data Quality
  data_quality_flags: string[];
  sample_count: number | null;
  gap_count: number | null;
  coverage_percent: number | null;
  source_engine_version: string | null;
  contract_version: string | null;

  created_at: string;
  updated_at: string;
}

/**
 * GPS coverage per player/day.
 * Matches `gps_player_daily_coverage` table (if implemented as table or view).
 */
export interface PlayerGPSCoverage {
  player_id: string;
  date: string;
  coverage_status: GPSCoverageStatus;
  sessions_with_gps: number;
  total_sessions: number;
  coverage_percent: number;
}

/**
 * Benchmark data for a player compared to team distributions.
 */
export interface PlayerBenchmark {
  player_id: string;
  metric: string;
  value: number | null;
  percentile: number | null;
  rank: number | null;
  total_players: number;
  population_scope: PopulationScope;
  sample_size: number;
  sample_size_status: SampleSizeStatus;
}

/**
 * Multi-source monitoring data for a player in a session.
 */
export interface PlayerSessionMonitoring {
  player_id: string;
  session_id: string;
  date: string;
  
  // GPS Data (External Load)
  gps_available: boolean;
  gps_session: GPSCanonicalSession | null;
  
  // RPE Data (Internal Response)
  rpe_available: boolean;
  rpe: number | null;
  
  // Wellness / Availability
  wellness_available: boolean;
  wellness_score: number | null;
  availability_status: string | null;
  
  data_coverage_status: DataAvailabilityStatus;
}

/**
 * Player performance in match sessions.
 * Matches `gps_player_match_history` view.
 */
export interface PlayerMatchPerformance extends GPSCanonicalSession {
  // Can include additional match-specific fields if they exist in the view
}

/**
 * Player performance in training sessions.
 * Matches `gps_player_training_history` view.
 */
export interface PlayerTrainingPerformance extends GPSCanonicalSession {
  // Can include additional training-specific fields if they exist in the view
}

/**
 * Team-level metric distributions for benchmarks.
 */
export interface TeamDistributions {
  metric: string;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  min: number;
  max: number;
  count: number;
}

/**
 * Top performer ranking for a specific metric.
 */
export interface TopPerformer {
  player_id: string;
  player_name: string;
  value: number;
  rank: number;
  sample_size: number;
}

/**
 * Population scope for benchmarking.
 */
export type PopulationScope = 
  | 'TEAM_MATCH_LAST_10' 
  | 'TEAM_ALL_MATCHES' 
  | 'TEAM_TRAINING_CURRENT_WEEK' 
  | 'PLAYER_HISTORY';

/**
 * Key GPS metrics.
 */
export type GPSMetric = 
  | 'duration_minutes'
  | 'distance_m'
  | 'distance_per_min'
  | 'hsd_m'
  | 'vhsd_m'
  | 'sprint_m'
  | 'max_speed_kmh'
  | 'hmld_m'
  | 'kinematic_spike_acc_count'
  | 'kinematic_spike_dec_count';

/**
 * Status indicating the reliability based on sample size.
 * >= 10 adequate, 5-9 limited, < 5 insufficient
 */
export type SampleSizeStatus = 'ADEQUATE' | 'LIMITED' | 'INSUFFICIENT';

/**
 * Temporal GPS Device Assignment
 * Models real-world hardware allocation: GPS DEVICE + SESSION / PERIOD -> PLAYER
 */
export type AssignmentSource = 'MANUAL' | 'AUTO' | 'DEVICE_DEFAULT' | 'IMPORT';
export type AssignmentStatus = 'ACTIVE' | 'OVERRIDDEN' | 'CONFLICT';

export interface GPSDeviceAssignment {
  id: string;
  organization_id: string;
  team_id?: string | null;
  provider: string;
  device_id: string;
  player_id: string;
  player_name?: string;
  session_id?: string | null;
  session_date: string;
  period_id: string; // 'FIRST_HALF' | 'SECOND_HALF' | 'OVERTIME' | 'EXTRA_PERIOD' | 'TASK_1' | 'FULL_SESSION' | string
  period_name?: string | null;
  start_time_s: number;
  end_time_s?: number | null;
  start_minute: number;
  end_minute?: number | null;
  duration_min?: number | null;
  assignment_source: AssignmentSource;
  assignment_confidence: number;
  status: AssignmentStatus;
  changed_by?: string | null;
  changed_at?: string | null;
  change_reason?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeviceAssignmentConflict {
  conflict_type: 'DEVICE_OVERLAP' | 'PLAYER_OVERLAP';
  conflicting_assignment_id: string;
  conflicting_device_id: string;
  conflicting_player_id: string;
  conflicting_player_name?: string;
  conflicting_period_id: string;
  conflicting_start_min: number;
  conflicting_end_min: number;
  detail?: string;
}

