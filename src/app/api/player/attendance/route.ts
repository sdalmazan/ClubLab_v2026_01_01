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
    const numWeight = Number(body.weightKg);
    const sessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;

    if (!Number.isFinite(numWeight) || numWeight <= 30 || numWeight >= 200) {
      return NextResponse.json(
        { error: "Introduce un peso válido entre 30 y 200 kg." },
        { status: 400 }
      );
    }

    const todayStr = getLocalDateString();
    const adminSupabase = createAdminClient();

    // 1. Update current weight on player profile
    const { error: playerUpdateErr } = await adminSupabase
      .from("players")
      .update({ weight_kg: numWeight })
      .eq("id", ctx.player.id)
      .eq("organization_id", ctx.organizationId);

    if (playerUpdateErr) {
      return NextResponse.json({ error: playerUpdateErr.message }, { status: 500 });
    }

    // 2. Upsert daily weight in player_wellness_checkins
    const { data: existingCheckin } = await adminSupabase
      .from("player_wellness_checkins")
      .select("id")
      .eq("player_id", ctx.player.id)
      .eq("date", todayStr)
      .maybeSingle();

    if (existingCheckin) {
      const { error: wErr } = await adminSupabase
        .from("player_wellness_checkins")
        .update({ weight_kg: numWeight })
        .eq("id", existingCheckin.id);
      if (wErr) {
        return NextResponse.json({ error: wErr.message }, { status: 500 });
      }
    } else {
      const { error: wErr } = await adminSupabase
        .from("player_wellness_checkins")
        .insert({
          organization_id: ctx.organizationId,
          player_id: ctx.player.id,
          date: todayStr,
          sleep_quality: 4,
          fatigue: 2,
          mood: 4,
          muscle_soreness: 1,
          stress: 2,
          weight_kg: numWeight,
        });
      if (wErr) {
        return NextResponse.json({ error: wErr.message }, { status: 500 });
      }
    }

    // 3. Record attendance in session_attendance using real columns only (verify session belongs to org)
    if (sessionId) {
      const { data: sessionRow } = await adminSupabase
        .from("training_sessions")
        .select("id, organization_id")
        .eq("id", sessionId)
        .eq("organization_id", ctx.organizationId)
        .maybeSingle();

      if (sessionRow) {
        const { error: attErr } = await adminSupabase
          .from("session_attendance")
          .upsert(
            {
              organization_id: ctx.organizationId,
              session_id: sessionRow.id,
              player_id: ctx.player.id,
              status: "present",
              notes: `Asistencia confirmada por jugador (${numWeight} kg)`,
            },
            { onConflict: "session_id,player_id" }
          );
        if (attErr) {
          return NextResponse.json({ error: attErr.message }, { status: 500 });
        }
      }
    }

    return NextResponse.json({
      success: true,
      weightKg: numWeight,
      date: todayStr,
    });
  } catch (err: any) {
    console.error("[POST /api/player/attendance] Error:", err);
    return NextResponse.json({ error: err.message || "Error al registrar la asistencia." }, { status: 500 });
  }
}
