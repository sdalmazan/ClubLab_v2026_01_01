import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedPlayerContext, getLocalDateString } from "@/lib/auth/playerContext";

function toMadridDate(isoString: string | null | undefined): string | null {
  if (!isoString) return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(d);
}

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.player) {
      return NextResponse.json({ completed: false, checkout: null });
    }

    const todayStr = getLocalDateString();
    const adminSb = createAdminClient();
    const { data: rpeList, error } = await adminSb
      .from("rpe_entries")
      .select("*, training_sessions(date, title)")
      .eq("player_id", ctx.player.id)
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) {
      return NextResponse.json({ completed: false, checkout: null, error: error.message }, { status: 500 });
    }

    const todayRpe = (rpeList || []).find((r: any) => toMadridDate(r.created_at) === todayStr);

    return NextResponse.json({
      completed: !!todayRpe,
      checkout: todayRpe || null,
      date: todayStr,
    });
  } catch (e: any) {
    return NextResponse.json({ completed: false, checkout: null, error: e.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const adminSb = createAdminClient();
    const body = await request.json();
    const { rpe, postFeeling, notes, comments, playerId: inputPlayerId, sessionId, matchId } = body;

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.organizationId) {
      return NextResponse.json(
        { error: "No se encontró la organización asociada a esta cuenta." },
        { status: 403 }
      );
    }

    let organizationId = ctx.organizationId;
    let playerId: string | undefined;

    if (!ctx.isStaff) {
      if (!ctx.player) {
        return NextResponse.json(
          { error: "No se encontró la ficha del jugador asociada a esta cuenta." },
          { status: 403 }
        );
      }
      if (inputPlayerId && inputPlayerId !== ctx.player.id) {
        return NextResponse.json(
          { error: "No autorizado para registrar RPE de otro jugador." },
          { status: 403 }
        );
      }
      playerId = ctx.player.id;
      organizationId = ctx.player.organization_id;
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
      playerId = targetP.id;
      organizationId = targetP.organization_id;
    } else {
      playerId = ctx.player?.id;
    }

    if (!playerId) {
      return NextResponse.json(
        { error: "No se encontró la ficha del jugador asociada a esta cuenta." },
        { status: 400 }
      );
    }

    let targetDate = getLocalDateString();
    let resolvedSessionId: string | null = sessionId || null;

    if (matchId && !resolvedSessionId) {
      const { data: matchRow } = await adminSb
        .from("matches")
        .select("session_id, date, opponent, competition, team_id, organization_id")
        .eq("id", matchId)
        .eq("organization_id", organizationId)
        .maybeSingle();

      if (matchRow) {
        if (matchRow.date) targetDate = matchRow.date;
        if (matchRow.session_id) {
          resolvedSessionId = matchRow.session_id;
        } else {
          const { data: newSession } = await adminSb
            .from("training_sessions")
            .insert({
              organization_id: organizationId,
              team_id: matchRow.team_id || ctx.player?.team_id || null,
              date: matchRow.date || targetDate,
              title: `Partido vs ${matchRow.opponent || "Rival"}`,
              session_type: "match",
              notes: matchRow.competition || "Partido Oficial",
              status: "completed",
            })
            .select("id")
            .single();

          if (newSession?.id) {
            resolvedSessionId = newSession.id;
            await adminSb.from("matches").update({ session_id: newSession.id }).eq("id", matchId);
          }
        }
      }
    } else if (resolvedSessionId) {
      const { data: s } = await adminSb
        .from("training_sessions")
        .select("date, organization_id")
        .eq("id", resolvedSessionId)
        .eq("organization_id", organizationId)
        .maybeSingle();
      if (s?.date) {
        targetDate = s.date;
      } else {
        resolvedSessionId = null;
      }
    }

    if (!resolvedSessionId) {
      let fallbackQuery = adminSb
        .from("training_sessions")
        .select("id, date")
        .eq("organization_id", organizationId)
        .neq("session_type", "rest")
        .order("date", { ascending: false })
        .limit(1);

      if (ctx.player?.team_id) {
        fallbackQuery = fallbackQuery.eq("team_id", ctx.player.team_id);
      }

      const { data: fallbackSession } = await fallbackQuery.maybeSingle();
      if (fallbackSession?.id) {
        resolvedSessionId = fallbackSession.id;
      }
    }

    if (!resolvedSessionId) {
      const { data: genericSession } = await adminSb
        .from("training_sessions")
        .insert({
          organization_id: organizationId,
          team_id: ctx.player?.team_id || null,
          date: targetDate,
          title: "Entrenamiento (Registro RPE)",
          session_type: "training",
          status: "completed",
        })
        .select("id")
        .single();

      if (genericSession?.id) {
        resolvedSessionId = genericSession.id;
      } else {
        return NextResponse.json(
          { error: "No se encontró sesión válida para registrar el esfuerzo." },
          { status: 400 }
        );
      }
    }

    const finalComments =
      (typeof notes === "string" && notes.trim()) ||
      (typeof comments === "string" && comments.trim()) ||
      (matchId ? `Check-out Partido - Fecha: ${targetDate}` : `Fecha: ${targetDate}`);

    const { error: upsertErr } = await adminSb
      .from("rpe_entries")
      .upsert(
        {
          organization_id: organizationId,
          player_id: playerId,
          session_id: resolvedSessionId,
          rpe: Number(rpe ?? 7),
          post_feeling: postFeeling || "good",
          comments: finalComments,
        },
        { onConflict: "player_id,session_id" }
      );

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    // Sync attendance record using valid schema columns only
    const { error: attErr } = await adminSb
      .from("session_attendance")
      .upsert(
        {
          organization_id: organizationId,
          session_id: resolvedSessionId,
          player_id: playerId,
          status: "present",
          notes: finalComments,
        },
        { onConflict: "session_id,player_id" }
      );

    if (attErr) {
      console.warn("[POST /api/player/checkout] session_attendance sync warning:", attErr.message);
    }

    return NextResponse.json({ success: true, date: targetDate });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Error al guardar RPE." }, { status: 500 });
  }
}
