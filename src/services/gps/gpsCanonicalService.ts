import { createClient } from "@/lib/supabase/server";
import {
  GPSCanonicalSession,
  PlayerMatchPerformance,
  PlayerTrainingPerformance,
  PlayerGPSCoverage,
  SessionType,
  GPSDeviceAssignment,
  DeviceAssignmentConflict,
} from "@/types/gps";
import { logger } from "@/lib/logger";

export interface GetPlayerGPSSessionsOptions {
  limit?: number;
  dateFrom?: string;
  dateTo?: string;
  sessionType?: SessionType;
}

export async function getPlayerGPSSessions(
  playerId: string,
  options?: GetPlayerGPSSessionsOptions
): Promise<GPSCanonicalSession[]> {
  const supabase = await createClient();
  
  let query = supabase
    .from("gps_canonical_sessions")
    .select("*")
    .eq("player_id", playerId)
    .order("session_date", { ascending: false });

  if (options?.sessionType) {
    query = query.eq("session_type", options.sessionType);
  }
  if (options?.dateFrom) {
    query = query.gte("session_date", options.dateFrom);
  }
  if (options?.dateTo) {
    query = query.lte("session_date", options.dateTo);
  }
  if (options?.limit) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query;

  if (error) {
    logger.error("getPlayerGPSSessions", { error: error.message, playerId });
    return [];
  }

  return (data || []) as GPSCanonicalSession[];
}

export async function getPlayerLastGPSSession(
  playerId: string
): Promise<GPSCanonicalSession | null> {
  const supabase = await createClient();
  
  const { data, error } = await supabase
    .from("gps_player_last_session")
    .select("*")
    .eq("player_id", playerId)
    .maybeSingle();

  if (error) {
    logger.error("getPlayerLastGPSSession", { error: error.message, playerId });
    return null;
  }

  return (data as GPSCanonicalSession) || null;
}

export async function getPlayerMatchHistory(
  playerId: string,
  limit: number = 10
): Promise<PlayerMatchPerformance[]> {
  const supabase = await createClient();
  
  const { data, error } = await supabase
    .from("gps_player_match_history")
    .select("*")
    .eq("player_id", playerId)
    .order("session_date", { ascending: false })
    .limit(limit);

  if (error) {
    logger.error("getPlayerMatchHistory", { error: error.message, playerId });
    return [];
  }

  return (data || []) as PlayerMatchPerformance[];
}

export async function getPlayerTrainingHistory(
  playerId: string,
  limit: number = 10
): Promise<PlayerTrainingPerformance[]> {
  const supabase = await createClient();
  
  const { data, error } = await supabase
    .from("gps_player_training_history")
    .select("*")
    .eq("player_id", playerId)
    .order("session_date", { ascending: false })
    .limit(limit);

  if (error) {
    logger.error("getPlayerTrainingHistory", { error: error.message, playerId });
    return [];
  }

  return (data || []) as PlayerTrainingPerformance[];
}

export async function getPlayerGPSCoverage(
  playerId: string
): Promise<PlayerGPSCoverage | null> {
  const supabase = await createClient();
  
  const { data, error } = await supabase
    .from("gps_player_daily_coverage")
    .select("*")
    .eq("player_id", playerId)
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    logger.error("getPlayerGPSCoverage", { error: error.message, playerId });
    return null;
  }

  return (data as PlayerGPSCoverage) || null;
}

export async function getTeamGPSCoverage(
  teamId: string,
  organizationId: string
): Promise<PlayerGPSCoverage[]> {
  const supabase = await createClient();
  
  // Note: Adjust table join or query if gps_player_daily_coverage doesn't directly link to teamId
  // Assuming a direct query for all players in org and filtering or joining is handled properly in the view
  const { data, error } = await supabase
    .from("gps_player_daily_coverage")
    .select("*, players!inner(organization_id)")
    .eq("players.organization_id", organizationId)
    .order("date", { ascending: false });

  if (error) {
    logger.error("getTeamGPSCoverage", { error: error.message, teamId, organizationId });
    return [];
  }

  return (data || []) as unknown as PlayerGPSCoverage[];
}

export interface GetDeviceAssignmentsOptions {
  organizationId: string;
  sessionDate?: string;
  sessionId?: string;
  deviceId?: string;
  playerId?: string;
  periodId?: string;
}

export async function getDeviceAssignments(
  options: GetDeviceAssignmentsOptions
): Promise<GPSDeviceAssignment[]> {
  const supabase = await createClient();

  let query = supabase
    .from("gps_device_assignments")
    .select("*, players(first_name, last_name, sporting_name)")
    .eq("organization_id", options.organizationId)
    .order("created_at", { ascending: false });

  if (options.sessionDate) query = query.eq("session_date", options.sessionDate);
  if (options.sessionId) query = query.eq("session_id", options.sessionId);
  if (options.deviceId) query = query.eq("device_id", options.deviceId);
  if (options.playerId) query = query.eq("player_id", options.playerId);
  if (options.periodId) query = query.eq("period_id", options.periodId);

  const { data, error } = await query;

  if (error) {
    logger.error("getDeviceAssignments", { error: error.message, organizationId: options.organizationId });
    return [];
  }

  return (data || []).map((row: any) => {
    const p = row.players;
    const pName = p ? (p.sporting_name || `${p.first_name || ''} ${p.last_name || ''}`.trim()) : undefined;
    return {
      ...row,
      player_name: pName,
    } as GPSDeviceAssignment;
  });
}

export async function detectDeviceAssignmentConflicts(
  organizationId: string,
  sessionDate: string,
  deviceId: string,
  playerId: string,
  periodId: string,
  startMin: number = 0,
  endMin: number = 9999,
  excludeId?: string
): Promise<DeviceAssignmentConflict[]> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("gps_detect_assignment_conflicts", {
    p_org_id: organizationId,
    p_session_date: sessionDate,
    p_device_id: deviceId,
    p_player_id: playerId,
    p_period_id: periodId,
    p_start_min: startMin,
    p_end_min: endMin,
    p_exclude_id: excludeId || null
  });

  if (error) {
    logger.error("detectDeviceAssignmentConflicts", { error: error.message });
    return [];
  }

  return (data || []) as DeviceAssignmentConflict[];
}

export async function saveDeviceAssignment(
  assignment: Partial<GPSDeviceAssignment>
): Promise<{ success: boolean; data?: GPSDeviceAssignment; error?: string }> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("gps_device_assignments")
    .upsert({
      ...assignment,
      updated_at: new Date().toISOString()
    })
    .select()
    .single();

  if (error) {
    logger.error("saveDeviceAssignment", { error: error.message });
    return { success: false, error: error.message };
  }

  return { success: true, data: data as GPSDeviceAssignment };
}

export async function reassignDevice(
  assignmentId: string,
  newPlayerId: string,
  changedBy?: string,
  reason: string = "Manual Correction"
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();

  const { error } = await supabase
    .from("gps_device_assignments")
    .update({
      player_id: newPlayerId,
      assignment_source: "MANUAL",
      assignment_confidence: 1.0,
      changed_by: changedBy || null,
      changed_at: new Date().toISOString(),
      change_reason: reason,
      status: "ACTIVE",
      updated_at: new Date().toISOString()
    })
    .eq("id", assignmentId);

  if (error) {
    logger.error("reassignDevice", { error: error.message, assignmentId });
    return { success: false, error: error.message };
  }

  return { success: true };
}

