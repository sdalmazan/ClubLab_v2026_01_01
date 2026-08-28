import { createClient } from "@/lib/supabase/server";
import { PlayerSessionMonitoring, DataAvailabilityStatus } from "@/types/gps";
import { logger } from "@/lib/logger";

export async function getPlayerSessionMonitoring(
  playerId: string,
  sessionId: string
): Promise<PlayerSessionMonitoring | null> {
  const supabase = await createClient();
  
  // 1. Fetch GPS Data
  const { data: gpsData, error: gpsError } = await supabase
    .from("gps_canonical_sessions")
    .select("*")
    .eq("player_id", playerId)
    .eq("id", sessionId)
    .maybeSingle();

  if (gpsError) {
    logger.error("getPlayerSessionMonitoring - GPS", { error: gpsError.message, playerId, sessionId });
  }

  // 2. Fetch RPE Data
  const { data: rpeData, error: rpeError } = await supabase
    .from("rpe_entries")
    .select("*")
    .eq("player_id", playerId)
    .eq("session_id", sessionId)
    .maybeSingle();

  if (rpeError) {
    logger.error("getPlayerSessionMonitoring - RPE", { error: rpeError.message, playerId, sessionId });
  }

  // 3. Check data availability
  const gps_available = !!gpsData;
  const rpe_available = !!rpeData;
  
  let data_coverage_status: DataAvailabilityStatus = 'AVAILABLE';
  if (!gps_available && !rpe_available) {
    data_coverage_status = 'MISSING';
  } else if (!gps_available || !rpe_available) {
    data_coverage_status = 'NOT_AVAILABLE';
  }

  return {
    player_id: playerId,
    session_id: sessionId,
    date: gpsData?.session_date || new Date().toISOString().split('T')[0],
    gps_available,
    gps_session: gpsData || null,
    rpe_available,
    rpe: rpeData?.rpe || null,
    wellness_available: false, // Set appropriately if fetched
    wellness_score: null,
    availability_status: null,
    data_coverage_status
  };
}

export async function getPlayerDailyMonitoring(
  playerId: string,
  date: string
) {
  // Can combine GPS daily coverage, wellness for the day, and RPE for sessions on that day.
  const supabase = await createClient();

  const [{ data: gpsSession }, { data: wellness }, { data: rpe }] = await Promise.all([
    supabase.from("gps_canonical_sessions").select("*").eq("player_id", playerId).eq("session_date", date).maybeSingle(),
    supabase.from("player_wellness_checkins").select("*").eq("player_id", playerId).eq("date", date).maybeSingle(),
    supabase.from("rpe_entries").select("*, training_sessions!inner(date)").eq("player_id", playerId).eq("training_sessions.date", date).maybeSingle()
  ]);

  return {
    player_id: playerId,
    date,
    gps_session: gpsSession || null,
    wellness: wellness || null,
    rpe: rpe || null,
    gps_available: !!gpsSession,
    wellness_available: !!wellness,
    rpe_available: !!rpe
  };
}
