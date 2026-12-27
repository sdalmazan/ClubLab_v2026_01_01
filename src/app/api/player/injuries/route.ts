import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedPlayerContext, getLocalDateString } from "@/lib/auth/playerContext";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.player || !ctx.organizationId) {
      return NextResponse.json(
        { error: "No se encontró una ficha de jugador vinculada a tu cuenta." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const injuryType = typeof body.injuryType === "string" ? body.injuryType.trim() : "";
    const bodyPart = typeof body.bodyPart === "string" ? body.bodyPart.trim() : "";
    const occurredDate =
      typeof body.occurredDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.occurredDate)
        ? body.occurredDate
        : getLocalDateString();
    const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;
    const isConfidential = body.isConfidential !== false;

    if (!injuryType || !bodyPart) {
      return NextResponse.json(
        { error: "El tipo de lesión y la zona corporal son obligatorios." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: inserted, error } = await adminSupabase
      .from("injuries")
      .insert({
        organization_id: ctx.organizationId,
        player_id: ctx.player.id,
        team_id: ctx.player.team_id,
        injury_type: injuryType,
        body_part: bodyPart,
        occurred_date: occurredDate,
        notes,
        severity: "medium",
        status: "active",
        validation_status: "pending",
        is_confidential: isConfidential,
        created_by: user.id,
      })
      .select("id, injury_type, body_part, occurred_date, status, is_confidential")
      .single();

    if (error) {
      console.error("[POST /api/player/injuries] Insert error:", error.message);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, injury: inserted });
  } catch (err: any) {
    console.error("[POST /api/player/injuries] Error:", err);
    return NextResponse.json({ error: err.message || "Error al guardar la lesión." }, { status: 500 });
  }
}
