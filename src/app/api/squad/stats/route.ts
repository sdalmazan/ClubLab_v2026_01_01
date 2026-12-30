import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();

    // Check session
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx?.organizationId) {
      return NextResponse.json({ error: "Sin organización activa" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const teamId = searchParams.get("teamId") || "";
    const season = searchParams.get("season") || "";

    if (!teamId) {
      return NextResponse.json({ error: "El teamId es obligatorio" }, { status: 400 });
    }

    // Verify team belongs to caller's organization
    const { data: teamCheck } = await supabase
      .from("teams")
      .select("id, organization_id, clubs(organization_id)")
      .eq("id", teamId)
      .maybeSingle();

    const teamOrgId =
      (teamCheck as any)?.organization_id || (teamCheck as any)?.clubs?.organization_id;
    if (!teamCheck || teamOrgId !== ctx.organizationId) {
      return NextResponse.json({ error: "Equipo no encontrado" }, { status: 404 });
    }

    // Fetch players of this team from local DB (!inner avoids returning unlinked org players)
    const { data: players, error: playersErr } = await supabase
      .from("players")
      .select(`
        id, first_name, last_name, is_invisible,
        membership:player_team_memberships!inner(team_id, status)
      `)
      .eq("organization_id", ctx.organizationId)
      .eq("player_team_memberships.team_id", teamId)
      .in("player_team_memberships.status", ["active", "inactive"])
      .or("is_invisible.eq.false,is_invisible.is.null");

    if (playersErr) {
      return NextResponse.json({ error: playersErr.message }, { status: 500 });
    }

    const visiblePlayers = (players || []).filter((p: any) => p.is_invisible !== true);

    if (visiblePlayers.length === 0) {
      return NextResponse.json([]);
    }

    // Map to list of full names
    const playerNames = visiblePlayers.map((p: any) => `${p.first_name} ${p.last_name}`);

    // Query Statistics_DB with pagination past 1,000 rows
    const stats: any[] = [];
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      let q = statsAdmin
        .from("stat_player_match_influence")
        .select("player_name, team_name, season, minutes_on, goals_for_while_on, goals_against_while_on, goals_scored, is_starter")
        .in("player_name", playerNames);
      if (season) q = q.eq("season", season);
      const { data: page, error: statsErr } = await q.range(from, from + pageSize - 1);
      if (statsErr) {
        return NextResponse.json({ error: statsErr.message }, { status: 500 });
      }
      if (!page || page.length === 0) break;
      stats.push(...page);
      if (page.length < pageSize) break;
    }

    return NextResponse.json(stats);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
