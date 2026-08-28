import { createClient } from "@/lib/supabase/server";
import { GPSMetric, PlayerBenchmark, PopulationScope, SampleSizeStatus, SessionType, TeamDistributions, TopPerformer } from "@/types/gps";
import { logger } from "@/lib/logger";

export function getSampleSizeStatus(n: number): SampleSizeStatus {
  if (n >= 10) return "ADEQUATE";
  if (n >= 5) return "LIMITED";
  return "INSUFFICIENT";
}

export interface GetPlayerTeamBenchmarkOptions {
  limit?: number;
}

export async function getPlayerTeamBenchmark(
  playerId: string,
  organizationId: string,
  metric: GPSMetric,
  sessionType: SessionType,
  options?: GetPlayerTeamBenchmarkOptions
): Promise<PlayerBenchmark | null> {
  const supabase = await createClient();
  
  const limit = options?.limit ?? 10;
  
  const { data, error } = await supabase.rpc("gps_player_team_benchmark", {
    p_player_id: playerId,
    p_org_id: organizationId,
    p_metric: metric,
    p_session_type: sessionType,
    p_limit: limit
  });

  if (error) {
    logger.error("getPlayerTeamBenchmark", { error: error.message, playerId, metric });
    return null;
  }

  if (!data || data.length === 0) return null;
  
  // Map result to PlayerBenchmark interface based on RPC return structure
  const result = data[0]; 
  const n = result.sample_size || 0;
  
  return {
    player_id: playerId,
    metric,
    value: result.value,
    percentile: result.percentile,
    rank: result.rank,
    total_players: result.total_players,
    population_scope: sessionType === 'MATCH' ? 'TEAM_MATCH_LAST_10' : 'TEAM_TRAINING_CURRENT_WEEK', // adjust as per logic
    sample_size: n,
    sample_size_status: getSampleSizeStatus(n)
  };
}

export async function getTeamTopPerformers(
  organizationId: string,
  metric: GPSMetric,
  sessionType: SessionType,
  limit: number = 5
): Promise<TopPerformer[]> {
  const supabase = await createClient();
  
  // This might require a specific RPC or view if gps_player_team_benchmark doesn't do top performers
  // For now, assume we call an rpc or query a view. Placeholder implementation.
  const { data, error } = await supabase.rpc("gps_team_top_performers", {
    p_org_id: organizationId,
    p_metric: metric,
    p_session_type: sessionType,
    p_limit: limit
  });

  if (error) {
    logger.error("getTeamTopPerformers", { error: error.message, organizationId, metric });
    return [];
  }

  return (data || []).map((row: any) => ({
    player_id: row.player_id,
    player_name: row.player_name,
    value: row.value,
    rank: row.rank,
    sample_size: row.sample_size || 0
  }));
}

export async function getTeamDistributions(
  organizationId: string,
  sessionType: SessionType,
  dateFrom?: string
): Promise<TeamDistributions | null> {
  const supabase = await createClient();
  
  const { data, error } = await supabase.rpc("gps_team_distributions", {
    p_org_id: organizationId,
    p_session_type: sessionType,
    p_date_from: dateFrom || null
  });

  if (error) {
    logger.error("getTeamDistributions", { error: error.message, organizationId });
    return null;
  }

  return (data || null) as TeamDistributions | null;
}
