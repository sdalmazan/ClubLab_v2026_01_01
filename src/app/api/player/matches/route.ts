import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.organizationId) {
      return NextResponse.json({ error: "Sin organización" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const requestedSeason = searchParams.get("season")?.trim() || "";

    const adminSb = createAdminClient();

    const [{ data: orgRow }, { data: clubs }] = await Promise.all([
      adminSb
        .from("organizations")
        .select("name, settings")
        .eq("id", ctx.organizationId)
        .maybeSingle(),
      adminSb
        .from("clubs")
        .select("id")
        .eq("organization_id", ctx.organizationId),
    ]);

    const clubName =
      (orgRow as any)?.settings?.club_name || orgRow?.name || "Mi Club";
    const clubIds = (clubs || []).map((c: any) => c.id).filter(Boolean);

    let seasonsQuery = adminSb
      .from("seasons")
      .select("id, name, is_active, start_date")
      .order("start_date", { ascending: false });

    if (clubIds.length > 0) {
      seasonsQuery = seasonsQuery.or(
        `organization_id.eq.${ctx.organizationId},club_id.in.(${clubIds.join(",")})`
      );
    } else {
      seasonsQuery = seasonsQuery.eq("organization_id", ctx.organizationId);
    }

    const { data: seasonsData } = await seasonsQuery;
    const seasons = seasonsData || [];

    const activeSeasonObj =
      (requestedSeason
        ? seasons.find((s: any) => s.name === requestedSeason || s.id === requestedSeason)
        : null) ||
      seasons.find((s: any) => s.id === ctx.player?.season_id) ||
      seasons.find((s: any) => s.is_active) ||
      seasons[0] ||
      null;

    let matchesQuery = adminSb
      .from("matches")
      .select(`
        id,
        date,
        opponent,
        competition,
        competition_type,
        is_home,
        home_score,
        away_score,
        result,
        is_official,
        team_id,
        season_id,
        match_player_stats (
          player_id,
          minutes_played,
          is_starter,
          goals,
          assists,
          yellow_cards,
          red_cards,
          rating
        )
      `)
      .eq("organization_id", ctx.organizationId)
      .order("date", { ascending: false });

    if (ctx.player?.team_id) {
      matchesQuery = matchesQuery.eq("team_id", ctx.player.team_id);
    }

    if (activeSeasonObj?.id) {
      matchesQuery = matchesQuery.eq("season_id", activeSeasonObj.id);
    }

    const { data: dbMatches, error: matchesErr } = await matchesQuery;
    if (matchesErr) {
      return NextResponse.json({ error: matchesErr.message }, { status: 500 });
    }

    const playerId = ctx.player?.id || null;

    let matchesPlayed = 0;
    let starts = 0;
    let totalMinutes = 0;
    let totalGoals = 0;
    let totalAssists = 0;
    let yellowCards = 0;
    let redCards = 0;

    const formattedMatches = (dbMatches || []).map((m: any) => {
      const statsArr: any[] = Array.isArray(m.match_player_stats)
        ? m.match_player_stats
        : [];
      const myStat = playerId
        ? statsArr.find((st: any) => st.player_id === playerId) || null
        : null;

      if (myStat) {
        const mins = Number(myStat.minutes_played || 0);
        if (mins > 0 || myStat.is_starter) matchesPlayed++;
        if (myStat.is_starter) starts++;
        totalMinutes += mins;
        totalGoals += Number(myStat.goals || 0);
        totalAssists += Number(myStat.assists || 0);
        yellowCards += Number(myStat.yellow_cards || 0);
        redCards += Number(myStat.red_cards || 0);
      }

      return {
        id: m.id,
        date: m.date,
        opponent: m.opponent || "Rival",
        competition: m.competition || (m.is_official ? "Oficial" : "Amistoso"),
        isHome: Boolean(m.is_home),
        homeScore: m.home_score,
        awayScore: m.away_score,
        result: m.result,
        isOfficial: Boolean(m.is_official),
        clubName,
        myStat: myStat
          ? {
              minutesPlayed: Number(myStat.minutes_played || 0),
              isStarter: Boolean(myStat.is_starter),
              goals: Number(myStat.goals || 0),
              assists: Number(myStat.assists || 0),
              yellowCards: Number(myStat.yellow_cards || 0),
              redCards: Number(myStat.red_cards || 0),
              rating: myStat.rating ?? null,
            }
          : null,
      };
    });

    return NextResponse.json({
      success: true,
      clubName,
      activeSeason: activeSeasonObj?.name || requestedSeason || "",
      availableSeasons: seasons.map((s: any) => ({
        id: s.id,
        name: s.name,
        isActive: Boolean(s.is_active),
      })),
      matches: formattedMatches,
      seasonStats: {
        matchesPlayed,
        starts,
        totalMinutes,
        totalGoals,
        totalAssists,
        yellowCards,
        redCards,
      },
    });
  } catch (err: any) {
    console.error("[GET /api/player/matches] Error:", err);
    return NextResponse.json(
      { error: err.message || "Error al cargar los partidos del jugador." },
      { status: 500 }
    );
  }
}
