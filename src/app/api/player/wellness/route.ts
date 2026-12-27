import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedPlayerContext, getLocalDateString } from "@/lib/auth/playerContext";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.player) {
      return NextResponse.json({ completed: false, checkin: null });
    }

    const todayStr = getLocalDateString();
    const { data: checkin, error } = await supabase
      .from("player_wellness_checkins")
      .select("*")
      .eq("player_id", ctx.player.id)
      .eq("date", todayStr)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ completed: false, checkin: null, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ completed: !!checkin, checkin: checkin || null, date: todayStr });
  } catch (e: any) {
    return NextResponse.json({ completed: false, checkin: null, error: e.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const {
      sleepQuality,
      fatigue,
      mood,
      muscleSoreness,
      stress,
      hasDiscomfort,
      discomfortPart,
      discomfortIntensity,
      comments,
      playerId: inputPlayerId,
    } = body;

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.organizationId) {
      return NextResponse.json(
        { error: "No perteneces a ninguna organización activa." },
        { status: 403 }
      );
    }

    const adminSb = createAdminClient();
    let targetPlayerId: string | null = null;
    let targetOrgId = ctx.organizationId;

    if (!ctx.isStaff) {
      // Players may ONLY submit check-ins for their own linked player record
      if (!ctx.player) {
        return NextResponse.json(
          { error: "No se encontró una ficha de jugador vinculada a tu cuenta." },
          { status: 403 }
        );
      }
      targetPlayerId = ctx.player.id;
      targetOrgId = ctx.player.organization_id;
    } else if (inputPlayerId && typeof inputPlayerId === "string") {
      const { data: targetP } = await adminSb
        .from("players")
        .select("id, organization_id")
        .eq("id", inputPlayerId)
        .maybeSingle();

      if (!targetP || (!ctx.isSuperAdmin && targetP.organization_id !== ctx.organizationId)) {
        return NextResponse.json(
          { error: "El jugador no pertenece a tu organización." },
          { status: 403 }
        );
      }
      targetPlayerId = targetP.id;
      targetOrgId = targetP.organization_id;
    } else if (ctx.player) {
      targetPlayerId = ctx.player.id;
      targetOrgId = ctx.player.organization_id;
    }

    if (!targetPlayerId) {
      return NextResponse.json(
        { error: "No se pudo identificar el jugador para registrar el check-in." },
        { status: 400 }
      );
    }

    const todayStr = getLocalDateString();
    const { data: saved, error: upsertErr } = await adminSb
      .from("player_wellness_checkins")
      .upsert(
        {
          organization_id: targetOrgId,
          player_id: targetPlayerId,
          date: todayStr,
          sleep_quality: Number(sleepQuality ?? 4),
          fatigue: Number(fatigue ?? 2),
          mood: Number(mood ?? 4),
          muscle_soreness: Number(muscleSoreness ?? 1),
          stress: Number(stress ?? 2),
          has_discomfort: Boolean(hasDiscomfort),
          discomfort_body_part: hasDiscomfort ? (discomfortPart || null) : null,
          discomfort_intensity: hasDiscomfort ? Number(discomfortIntensity ?? 3) : null,
          notes: typeof comments === "string" && comments.trim() ? comments.trim() : null,
        },
        { onConflict: "player_id,date" }
      )
      .select("*")
      .single();

    if (upsertErr) {
      console.error("[POST /api/player/wellness] Upsert error:", upsertErr.message);
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, checkin: saved, date: todayStr });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Error al guardar check-in." }, { status: 500 });
  }
}
