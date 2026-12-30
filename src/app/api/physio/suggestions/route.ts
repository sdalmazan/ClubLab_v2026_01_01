import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";
import { hasMedicalCapability, isMedicalRole } from "@/lib/permissions/medicalCapabilities";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx?.isStaff || !ctx.organizationId) {
      return NextResponse.json({ error: "Permisos insuficientes" }, { status: 403 });
    }

    const { data, error } = await supabase
      .from("alerts")
      .select("id, player_id, message, status, created_at, players(first_name, last_name, sporting_name)")
      .eq("organization_id", ctx.organizationId)
      .eq("alert_type", "physio_suggestion")
      .in("status", ["active", "acknowledged"])
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const suggestions = (data || []).map((row: any) => {
      const p = Array.isArray(row.players) ? row.players[0] : row.players;
      const playerName =
        p?.sporting_name ||
        `${p?.first_name || ""} ${p?.last_name || ""}`.trim() ||
        "Jugador";
      return {
        id: row.id,
        player_id: row.player_id,
        player_name: playerName,
        suggestion_text: row.message,
        created_at: row.created_at
          ? new Date(row.created_at).toLocaleDateString("es-ES")
          : "",
        status: row.status === "acknowledged" ? "applied" : "pending",
      };
    });

    return NextResponse.json({ suggestions });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx?.isStaff || !ctx.organizationId) {
      return NextResponse.json({ error: "Permisos insuficientes" }, { status: 403 });
    }

    if (isMedicalRole(ctx.role)) {
      const { data: org } = await supabase
        .from("organizations")
        .select("settings")
        .eq("id", ctx.organizationId)
        .maybeSingle();
      if (!hasMedicalCapability(ctx.role, "send_staff_suggestions", org?.settings)) {
        return NextResponse.json(
          { error: "Tu rol médico no tiene habilitado el envío de recomendaciones al cuerpo técnico." },
          { status: 403 }
        );
      }
    }

    const body = await request.json();
    const playerId = String(body?.playerId || "").trim();
    const message = String(body?.message || "").trim();

    if (!playerId || !message) {
      return NextResponse.json({ error: "playerId y message son obligatorios" }, { status: 400 });
    }

    const { data: ownedPlayer } = await supabase
      .from("players")
      .select("id")
      .eq("id", playerId)
      .eq("organization_id", ctx.organizationId)
      .maybeSingle();

    if (!ownedPlayer) {
      return NextResponse.json({ error: "Jugador no encontrado" }, { status: 404 });
    }

    const { data, error } = await supabase
      .from("alerts")
      .insert({
        organization_id: ctx.organizationId,
        player_id: playerId,
        alert_type: "physio_suggestion",
        severity: "warning",
        message,
        status: "active",
      })
      .select("id, player_id, message, status, created_at")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, suggestion: data });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Error" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx?.isStaff || !ctx.organizationId) {
      return NextResponse.json({ error: "Permisos insuficientes" }, { status: 403 });
    }

    const body = await request.json();
    const id = String(body?.id || "").trim();
    const action = body?.status === "applied" ? "acknowledged" : "dismissed";

    if (!id) {
      return NextResponse.json({ error: "id es obligatorio" }, { status: 400 });
    }

    const { error } = await supabase
      .from("alerts")
      .update({
        status: action,
        acknowledged_by: user.id,
        acknowledged_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("organization_id", ctx.organizationId)
      .eq("alert_type", "physio_suggestion");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Error" }, { status: 500 });
  }
}
