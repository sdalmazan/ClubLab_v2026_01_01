import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServerClient } from "@/lib/supabase/server";

async function getOrgId(supabase: any, userId: string): Promise<string | null> {
  const { data: roleRow } = await supabase
    .from("user_organization_roles")
    .select("organization_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (roleRow?.organization_id) return roleRow.organization_id;

  const { data: invRow } = await supabase
    .from("organization_invitations")
    .select("organization_id")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();

  if (invRow?.organization_id) return invRow.organization_id;

  const { data: firstOrg } = await supabase
    .from("organizations")
    .select("id")
    .limit(1)
    .maybeSingle();

  return firstOrg?.id ?? null;
}

/**
 * GET /api/performance/gps/assignments
 * Query device assignments for a session or date range.
 * Query params: sessionDate, sessionId, deviceId, playerId, periodId
 */
export async function GET(req: Request) {
  try {
    const serverClient = await createServerClient();
    const { data: { user } } = await serverClient.auth.getUser();
    if (!user) {
      return NextResponse.json({ success: false, error: "No autorizado" }, { status: 401 });
    }

    const orgId = await getOrgId(serverClient, user.id);
    if (!orgId) {
      return NextResponse.json({ success: false, error: "Organización no encontrada" }, { status: 404 });
    }

    const supabase = createAdminClient();
    const { searchParams } = new URL(req.url);
    const sessionDate = searchParams.get("sessionDate");
    const sessionId = searchParams.get("sessionId");
    const deviceId = searchParams.get("deviceId");
    const playerId = searchParams.get("playerId");
    const periodId = searchParams.get("periodId");

    let query = supabase
      .from("gps_device_assignments")
      .select("*, players(id, first_name, last_name, sporting_name, jersey_number)")
      .eq("organization_id", orgId)
      .order("session_date", { ascending: false })
      .order("start_minute", { ascending: true });

    if (sessionDate) query = query.eq("session_date", sessionDate);
    if (sessionId) query = query.eq("session_id", sessionId);
    if (deviceId) query = query.eq("device_id", deviceId);
    if (playerId) query = query.eq("player_id", playerId);
    if (periodId) query = query.eq("period_id", periodId);

    const { data, error } = await query;

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      assignments: data || [],
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || "Error al consultar asignaciones" }, { status: 500 });
  }
}

/**
 * POST /api/performance/gps/assignments
 * Create or validate a new temporal GPS assignment.
 * Checks for conflicts before saving unless force=true.
 */
export async function POST(req: Request) {
  try {
    const serverClient = await createServerClient();
    const { data: { user } } = await serverClient.auth.getUser();
    if (!user) {
      return NextResponse.json({ success: false, error: "No autorizado" }, { status: 401 });
    }

    const orgId = await getOrgId(serverClient, user.id);
    if (!orgId) {
      return NextResponse.json({ success: false, error: "Organización no encontrada" }, { status: 404 });
    }

    const supabase = createAdminClient();
    const body = await req.json();
    const {
      device_id,
      player_id,
      session_date,
      session_id,
      period_id = "FULL_SESSION",
      period_name,
      start_minute = 0.0,
      end_minute = 9999.0,
      assignment_source = "MANUAL",
      assignment_confidence = 1.0,
      notes,
      force = false,
    } = body;

    if (!device_id || !player_id || !session_date) {
      return NextResponse.json(
        { success: false, error: "device_id, player_id y session_date son requeridos" },
        { status: 400 }
      );
    }

    // Check conflicts via RPC
    const { data: conflicts, error: confErr } = await supabase.rpc("gps_detect_assignment_conflicts", {
      p_org_id: orgId,
      p_session_date: session_date,
      p_device_id: device_id,
      p_player_id: player_id,
      p_period_id: period_id,
      p_start_min: start_minute,
      p_end_min: end_minute,
      p_exclude_id: null,
    });

    if (confErr) {
      console.warn("Could not check conflicts via RPC:", confErr.message);
    }

    const hasConflict = Array.isArray(conflicts) && conflicts.length > 0;
    if (hasConflict && !force) {
      return NextResponse.json(
        {
          success: false,
          error: "Conflicto de asignación detectado",
          conflicts,
          conflictType: conflicts[0].conflict_type,
        },
        { status: 409 }
      );
    }

    const payload = {
      organization_id: orgId,
      provider: "WIMU",
      device_id: String(device_id),
      player_id,
      session_id: session_id || null,
      session_date,
      period_id,
      period_name: period_name || period_id,
      start_time_s: start_minute * 60.0,
      end_time_s: end_minute < 9000 ? end_minute * 60.0 : null,
      start_minute,
      end_minute: end_minute < 9000 ? end_minute : null,
      duration_min: end_minute < 9000 ? (end_minute - start_minute) : null,
      assignment_source,
      assignment_confidence,
      status: hasConflict ? "CONFLICT" : "ACTIVE",
      notes: notes || null,
    };

    const { data: inserted, error: insErr } = await supabase
      .from("gps_device_assignments")
      .insert(payload)
      .select()
      .single();

    if (insErr) {
      return NextResponse.json({ success: false, error: insErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      assignment: inserted,
      conflicts: conflicts || [],
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || "Error al crear asignación" }, { status: 500 });
  }
}

/**
 * PATCH /api/performance/gps/assignments
 * Reassign an existing assignment to a new player with audit trail.
 */
export async function PATCH(req: Request) {
  try {
    const serverClient = await createServerClient();
    const { data: { user } } = await serverClient.auth.getUser();
    if (!user) {
      return NextResponse.json({ success: false, error: "No autorizado" }, { status: 401 });
    }

    const orgId = await getOrgId(serverClient, user.id);
    if (!orgId) {
      return NextResponse.json({ success: false, error: "Organización no encontrada" }, { status: 404 });
    }

    const supabase = createAdminClient();
    const body = await req.json();
    const { assignment_id, new_player_id, reason = "Corrección manual de asignación" } = body;

    if (!assignment_id || !new_player_id) {
      return NextResponse.json(
        { success: false, error: "assignment_id y new_player_id son requeridos" },
        { status: 400 }
      );
    }

    // Fetch existing assignment
    const { data: existing, error: fetchErr } = await supabase
      .from("gps_device_assignments")
      .select("*")
      .eq("id", assignment_id)
      .eq("organization_id", orgId)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ success: false, error: "Asignación no encontrada" }, { status: 404 });
    }

    // Check conflicts for new player
    const { data: conflicts } = await supabase.rpc("gps_detect_assignment_conflicts", {
      p_org_id: orgId,
      p_session_date: existing.session_date,
      p_device_id: existing.device_id,
      p_player_id: new_player_id,
      p_period_id: existing.period_id,
      p_start_min: existing.start_minute || 0,
      p_end_min: existing.end_minute || 9999,
      p_exclude_id: assignment_id,
    });

    if (Array.isArray(conflicts) && conflicts.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Conflicto al reasignar: el nuevo jugador o dispositivo ya está asignado en ese intervalo.",
          conflicts,
        },
        { status: 409 }
      );
    }

    const updatePayload = {
      player_id: new_player_id,
      assignment_source: "MANUAL",
      assignment_confidence: 1.00,
      changed_by: user.id,
      changed_at: new Date().toISOString(),
      change_reason: reason,
      status: "ACTIVE",
      updated_at: new Date().toISOString(),
    };

    const { data: updated, error: updErr } = await supabase
      .from("gps_device_assignments")
      .update(updatePayload)
      .eq("id", assignment_id)
      .select()
      .single();

    if (updErr) {
      return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      assignment: updated,
      message: "Asignación corregida y registrada en el registro de auditoría.",
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || "Error al reasignar dispositivo" }, { status: 500 });
  }
}
