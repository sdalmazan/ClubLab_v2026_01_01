import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import { getScoutingMatchOverridesMap } from "@/lib/scouting/matchOverrides";
import {
  isPlayedMatch,
  isSameClubName,
  normalizeClubCoreName,
  pickPrimarySeniorCompetition,
  toAccentTolerantPattern,
} from "@/lib/scouting/teamUtils";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();

    // 1. Verify session
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    // 2. Get user organization & club name
    const { data: orgRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, organizations(name)")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (!orgRole?.organization_id) {
      return NextResponse.json({ error: "Organización no encontrada" }, { status: 404 });
    }

    const orgRecord = Array.isArray((orgRole as any).organizations)
      ? (orgRole as any).organizations[0]
      : (orgRole as any).organizations;
    const orgName = String(orgRecord?.name || "").trim();

    // Extract search query params
    const { searchParams } = new URL(request.url);
    const season = searchParams.get("season")?.trim() || "";
    const targetTeam = searchParams.get("team")?.trim() || orgName;
    const competition = searchParams.get("competition")?.trim() || "";

    if (!targetTeam) {
      return NextResponse.json([]);
    }

    const coreName = normalizeClubCoreName(targetTeam) || targetTeam;
    const pattern = toAccentTolerantPattern(coreName);
    const expandedSeasons = season
      ? Array.from(new Set([season, season.replace("-", "/"), season.replace("/", "-")]))
      : [];

    // 3. Fetch team matches using real column names (home_score, away_score, matchday, competition)
    let matchesQuery = statsAdmin
      .from("stat_matches")
      .select("id, season, competition, match_date, home_team, away_team, home_score, away_score, matchday")
      .or(`home_team.ilike.%${pattern}%,away_team.ilike.%${pattern}%`)
      .order("match_date", { ascending: true });

    if (expandedSeasons.length > 0) {
      matchesQuery = matchesQuery.in("season", expandedSeasons);
    }
    if (competition) {
      matchesQuery = matchesQuery.eq("competition", competition);
    }

    const { data: rawMatches, error: matchesErr } = await matchesQuery;
    if (matchesErr) {
      return NextResponse.json({ error: matchesErr.message }, { status: 500 });
    }

    const matchedClubMatches = (rawMatches || []).filter(
      (m: any) =>
        isPlayedMatch(m) &&
        (isSameClubName(m.home_team, targetTeam) || isSameClubName(m.away_team, targetTeam))
    );

    const activeCompetition =
      competition || pickPrimarySeniorCompetition(matchedClubMatches);

    const matches = matchedClubMatches.filter(
      (m: any) => String(m.competition || "").trim() === activeCompetition
    );

    if (matches.length === 0) {
      return NextResponse.json([]);
    }

    const matchIds = matches.map((m: any) => m.id);
    const matchById = new Map<string, any>(matches.map((m: any) => [String(m.id), m]));

    // 4. Fetch overrides strictly for these matches
    const scoutingMatches = await getScoutingMatchOverridesMap(
      supabase,
      orgRole.organization_id,
      matchIds
    );

    // 5. Fetch lineups and goal events concurrently (chunked for URL safety)
    const chunkSize = 100;
    const lineupPromises = [];
    const eventPromises = [];
    for (let i = 0; i < matchIds.length; i += chunkSize) {
      const chunk = matchIds.slice(i, i + chunkSize);
      lineupPromises.push(
        statsAdmin
          .from("stat_lineups")
          .select("match_id, player_name, shirt_number, is_starter, team_name")
          .in("match_id", chunk)
      );
      eventPromises.push(
        statsAdmin
          .from("stat_events")
          .select("id, match_id, event_type, minute, player_name, team_name")
          .in("match_id", chunk)
          .in("event_type", ["goal", "penalty_goal"])
      );
    }

    const [lineupResponses, eventResponses] = await Promise.all([
      Promise.all(lineupPromises),
      Promise.all(eventPromises),
    ]);

    const lineups: any[] = [];
    for (const res of lineupResponses) {
      if (res.error) return NextResponse.json({ error: res.error.message }, { status: 500 });
      if (res.data) lineups.push(...res.data);
    }

    const goalEvents: any[] = [];
    for (const res of eventResponses) {
      if (res.error) return NextResponse.json({ error: res.error.message }, { status: 500 });
      if (res.data) goalEvents.push(...res.data);
    }

    // 6. Aggregate stats per player
    const playerMap: Record<
      string,
      {
        player_name: string;
        shirt_number: number | null;
        matches_played: number;
        starts: number;
        goals: number;
        penalty_goals: number;
        assists: number;
        total_contributions: number;
        matches_with_goals: string[];
        matches_with_assists: string[];
      }
    > = {};

    for (const l of lineups) {
      if (!isSameClubName(l.team_name, targetTeam)) continue;

      const pName = String(l.player_name || "").trim();
      if (!pName) continue;
      if (!playerMap[pName]) {
        playerMap[pName] = {
          player_name: pName,
          shirt_number: l.shirt_number || null,
          matches_played: 0,
          starts: 0,
          goals: 0,
          penalty_goals: 0,
          assists: 0,
          total_contributions: 0,
          matches_with_goals: [],
          matches_with_assists: [],
        };
      }

      playerMap[pName].matches_played += 1;
      if (l.is_starter) playerMap[pName].starts += 1;
      if (l.shirt_number && !playerMap[pName].shirt_number) {
        playerMap[pName].shirt_number = l.shirt_number;
      }
    }

    for (const event of goalEvents) {
      if (!isSameClubName(event.team_name, targetTeam)) continue;

      const matchId = String(event.match_id);
      const matchMeta = matchById.get(matchId);
      const matchdayLabel = matchMeta?.matchday ? `J${matchMeta.matchday}` : "Jornada";
      const matchOverrides = scoutingMatches[matchId]?.overrides || {};
      const assistances = matchOverrides.assistances || {};
      const goalScorers = matchOverrides.goal_scorers || {};

      const goalKey = event.id || `${event.player_name}-${event.minute}`;
      const actualScorer = String(goalScorers[goalKey] || event.player_name || "").trim();
      const actualAssistant = String(assistances[goalKey] || "").trim();

      if (actualScorer) {
        if (!playerMap[actualScorer]) {
          playerMap[actualScorer] = {
            player_name: actualScorer,
            shirt_number: null,
            matches_played: 1,
            starts: 0,
            goals: 0,
            penalty_goals: 0,
            assists: 0,
            total_contributions: 0,
            matches_with_goals: [],
            matches_with_assists: [],
          };
        }
        playerMap[actualScorer].goals += 1;
        if (event.event_type === "penalty_goal") {
          playerMap[actualScorer].penalty_goals += 1;
        }
        playerMap[actualScorer].total_contributions += 1;
        playerMap[actualScorer].matches_with_goals.push(`${matchdayLabel} (Min ${event.minute}')`);
      }

      if (actualAssistant) {
        if (!playerMap[actualAssistant]) {
          playerMap[actualAssistant] = {
            player_name: actualAssistant,
            shirt_number: null,
            matches_played: 1,
            starts: 0,
            goals: 0,
            penalty_goals: 0,
            assists: 0,
            total_contributions: 0,
            matches_with_goals: [],
            matches_with_assists: [],
          };
        }
        playerMap[actualAssistant].assists += 1;
        playerMap[actualAssistant].total_contributions += 1;
        playerMap[actualAssistant].matches_with_assists.push(`${matchdayLabel} (Min ${event.minute}')`);
      }
    }

    const squadList = Object.values(playerMap).sort(
      (a, b) =>
        b.total_contributions - a.total_contributions ||
        b.goals - a.goals ||
        b.assists - a.assists
    );

    return NextResponse.json(squadList);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
