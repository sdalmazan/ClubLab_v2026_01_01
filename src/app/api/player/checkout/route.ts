import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const adminSb = createAdminClient();
    const { data: playerRow } = await adminSb
      .from("players")
      .select("id, organization_id")
      .or(`user_id.eq.${user.id},email.eq.${user.email}`)
      .maybeSingle();

    if (!playerRow) {
      return NextResponse.json({ completed: false });
    }

    // Use local date (sv-SE locale gives YYYY-MM-DD in local timezone, not UTC)
    const todayStr = new Date().toLocaleDateString("sv-SE");

    // Find RPE entry for today: filter by created_at date (always reflects when the player submitted)
    // We deliberately avoid filtering by training_sessions.date because the fallback session
    // resolution may link the entry to a past session, making it invisible if we filter by session date.
    const { data: rpeList } = await adminSb
      .from("rpe_entries")
      .select("*, training_sessions(date, title)")
      .eq("player_id", playerRow.id)
      .order("created_at", { ascending: false })
      .limit(10);

    const todayRpe = (rpeList || []).find((r: any) => {
      const createdDate = r.created_at ? r.created_at.split("T")[0] : null;
      return createdDate === todayStr;
    });

    return NextResponse.json({
      completed: !!todayRpe,
      checkout: todayRpe || null,
    });
  } catch (e: any) {
    return NextResponse.json({ completed: false, error: e.message });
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

    const { data: orgRole } = await adminSb
      .from("user_organization_roles")
      .select("organization_id, team_id, role")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    const isStaff = Boolean(orgRole?.role && orgRole.role !== "player");
    let organizationId = orgRole?.organization_id;

    const { data: playerRow } = await adminSb
      .from("players")
      .select("id, organization_id")
      .or(`user_id.eq.${user.id},email.eq.${user.email}`)
      .maybeSingle();

    let playerId: string | undefined;
    if (!isStaff) {
      // Players can ONLY submit checkout for their own player record
      if (!playerRow) {
        return NextResponse.json(
          { error: "No se encontró la ficha del jugador asociada a esta cuenta." },
          { status: 403 }
        );
      }
      if (inputPlayerId && inputPlayerId !== playerRow.id) {
        return NextResponse.json(
          { error: "No autorizado para registrar RPE de otro jugador." },
          { status: 403 }
        );
      }
      playerId = playerRow.id;
      organizationId = organizationId || playerRow.organization_id;
    } else {
      playerId = inputPlayerId || playerRow?.id;
      if (inputPlayerId && orgRole?.role !== "super_admin") {
        const { data: targetP } = await adminSb
          .from("players")
          .select("id, organization_id")
          .eq("id", inputPlayerId)
          .maybeSingle();
        if (!targetP || targetP.organization_id !== orgRole?.organization_id) {
          return NextResponse.json(
            { error: "El jugador no pertenece a tu organización." },
            { status: 403 }
          );
        }
      }
    }

    if (!organizationId || !playerId) {
      return NextResponse.json(
        { error: "No se encontró la ficha del jugador ni la organización asociada a esta cuenta." },
        { status: 400 }
      );
    }

    let targetDate = new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD en hora local

    let resolvedSessionId = sessionId || null;

    if (matchId && !resolvedSessionId) {
      const { data: matchRow } = await adminSb
        .from("matches")
        .select("session_id, date, opponent, competition, team_id")
        .eq("id", matchId)
        .maybeSingle();

      if (matchRow) {
        if (matchRow.date) targetDate = matchRow.date;

        if (matchRow.session_id) {
          resolvedSessionId = matchRow.session_id;
        } else {
          // We MUST create a session because rpe_entries requires a session_id
          const { data: newSession, error: createSessionErr } = await adminSb
            .from("training_sessions")
            .insert({
              organization_id: organizationId,
              team_id: matchRow.team_id || orgRole?.team_id || null,
              date: matchRow.date || targetDate,
              title: `Partido vs ${matchRow.opponent || "Rival"}`,
              session_type: "match",
              notes: matchRow.competition || "Partido Oficial",
              status: "completed",
              match_opponent: matchRow.opponent,
              match_competition: matchRow.competition,
            })
            .select("id")
            .single();

          if (newSession?.id) {
            resolvedSessionId = newSession.id;
            // Link back to match
            await adminSb.from("matches").update({ session_id: newSession.id }).eq("id", matchId);
          } else {
            console.error("Error creating synthetic session for match:", createSessionErr);
          }
        }
      }
    } else if (resolvedSessionId) {
      const { data: s } = await adminSb.from("training_sessions").select("date").eq("id", resolvedSessionId).maybeSingle();
      if (s?.date) targetDate = s.date;
    }

    // Fallback: if still no session, find the most recent training session for this org (today or recent)
    if (!resolvedSessionId) {
      const { data: fallbackSession } = await adminSb
        .from("training_sessions")
        .select("id, date")
        .eq("organization_id", organizationId)
        .neq("session_type", "rest")
        .order("date", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (fallbackSession?.id) {
        resolvedSessionId = fallbackSession.id;
        // Do NOT overwrite targetDate with the fallback session's date.
        // The session is just a container for the FK constraint. The actual date
        // of this checkout is today — keeping targetDate ensures it's visible in
        // dashboard/monitoring filters that check created_at against today.
      }
    }

    // Last resort: create a generic session so the RPE is never lost
    if (!resolvedSessionId) {
      const { data: genericSession } = await adminSb
        .from("training_sessions")
        .insert({
          organization_id: organizationId,
          team_id: orgRole?.team_id || null,
          date: targetDate,
          title: "Entrenamiento (Registro Manual RPE)",
          session_type: "training",
          status: "completed",
        })
        .select("id")
        .single();

      if (genericSession?.id) {
        resolvedSessionId = genericSession.id;
      } else {
        return NextResponse.json({ error: "No se encontró sesión válida para registrar el esfuerzo." }, { status: 400 });
      }
    }

    const finalComments = notes || comments || (matchId ? `Check-out Partido (Match ID: ${matchId}) - Fecha: ${targetDate}` : `Fecha: ${targetDate}`);

    // Insert/Upsert into rpe_entries (NOTE: schema uses comments column, not notes)
    const rpePayload: any = {
      organization_id: organizationId,
      player_id: playerId,
      session_id: resolvedSessionId,
      rpe: rpe ?? 7,
      post_feeling: postFeeling || "good",
      comments: finalComments,
    };

    const { error: upsertErr } = await adminSb
      .from("rpe_entries")
      .upsert(rpePayload, { onConflict: "player_id,session_id" });

    if (upsertErr) {
      console.error("Error saving RPE entry:", upsertErr);
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    // Also sync into session_attendance so attendance lists immediately show the RPE
    if (resolvedSessionId) {
      try {
        await adminSb
          .from("session_attendance")
          .upsert({
            organization_id: organizationId,
            session_id: resolvedSessionId,
            player_id: playerId,
            status: "present",
            notes: finalComments,
          }, { onConflict: "session_id,player_id" });
      } catch (attErr) {
        console.warn("Could not sync session_attendance for RPE:", attErr);
      }
    }

    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

