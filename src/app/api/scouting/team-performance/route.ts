import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import {
  isPlayedMatch,
  isSameClubName,
  isYouthCompetition,
  normalizeClubCoreName,
  pickPrimarySeniorCompetition,
  toAccentTolerantPattern,
} from "@/lib/scouting/teamUtils";

export const dynamic = "force-dynamic";

function computeSplit(rows: Array<{ gf: number; ga: number; result: "win" | "draw" | "loss" }>) {
  const played = rows.length;
  const wins = rows.filter((r) => r.result === "win").length;
  const draws = rows.filter((r) => r.result === "draw").length;
  const losses = rows.filter((r) => r.result === "loss").length;
  const goalsFor = rows.reduce((s, r) => s + r.gf, 0);
  const goalsAgainst = rows.reduce((s, r) => s + r.ga, 0);
  const points = wins * 3 + draws;
  const ppg = played > 0 ? parseFloat((points / played).toFixed(2)) : 0;
  return { played, wins, draws, losses, goalsFor, goalsAgainst, points, ppg };
}

function computeStandingsPosition(
  matchesUpToMatchday: any[],
  targetClub: string
): { position: number | null; totalTeams: number } {
  const table = new Map<string, { pts: number; gd: number; gf: number; name: string }>();

  const ensureTeam = (name: string) => {
    const key = normalizeClubCoreName(name) || name.toLowerCase().trim();
    if (!table.has(key)) {
      table.set(key, { pts: 0, gd: 0, gf: 0, name });
    }
    return table.get(key)!;
  };

  for (const m of matchesUpToMatchday) {
    if (!isPlayedMatch(m)) continue;
    const h = Number(m.home_score);
    const a = Number(m.away_score);
    const home = ensureTeam(m.home_team);
    const away = ensureTeam(m.away_team);
    home.gf += h;
    home.gd += h - a;
    away.gf += a;
    away.gd += a - h;
    if (h > a) home.pts += 3;
    else if (a > h) away.pts += 3;
    else {
      home.pts += 1;
      away.pts += 1;
    }
  }

  const sorted = Array.from(table.values()).sort(
    (x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || x.name.localeCompare(y.name)
  );
  const idx = sorted.findIndex((row) => isSameClubName(row.name, targetClub));
  return {
    position: idx >= 0 ? idx + 1 : null,
    totalTeams: sorted.length,
  };
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { data: orgRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, organizations(name)")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (!orgRole?.organization_id) {
      return NextResponse.json({ error: "Organización no encontrada" }, { status: 404 });
    }

    const orgRel = Array.isArray((orgRole as any).organizations)
      ? (orgRole as any).organizations[0]
      : (orgRole as any).organizations;
    const clubName = String(orgRel?.name || "").trim();

    if (!clubName) {
      return NextResponse.json({ error: "Organización sin nombre configurado" }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const season = searchParams.get("season")?.trim() || "2026/2027";
    const requestedComp = searchParams.get("competition")?.trim() || "";

    const expandedSeasons = Array.from(
      new Set([season, season.replace("-", "/"), season.replace("/", "-")])
    );

    const coreName = normalizeClubCoreName(clubName) || clubName;
    const pattern = toAccentTolerantPattern(coreName);

    // 1. Find all matches for the club in the requested season to resolve its competition
    let clubMatchesQuery = statsAdmin
      .from("stat_matches")
      .select("id, competition, season, matchday, match_date, home_team, away_team, home_score, away_score")
      .in("season", expandedSeasons)
      .or(`home_team.ilike.%${pattern}%,away_team.ilike.%${pattern}%`)
      .order("matchday", { ascending: true });

    if (requestedComp) {
      clubMatchesQuery = clubMatchesQuery.eq("competition", requestedComp);
    }

    const { data: rawClubMatches, error: cmErr } = await clubMatchesQuery;
    if (cmErr) {
      return NextResponse.json({ error: cmErr.message }, { status: 500 });
    }

    const clubMatches = (rawClubMatches || []).filter(
      (m: any) => isSameClubName(m.home_team, clubName) || isSameClubName(m.away_team, clubName)
    );

    // Find latest season with played SENIOR matches for fallback CTA
    let latestSeasonWithData: string | null = null;
    const { data: recentPlayed } = await statsAdmin
      .from("stat_matches")
      .select("season, competition")
      .or(`home_team.ilike.%${pattern}%,away_team.ilike.%${pattern}%`)
      .gte("home_score", 0)
      .gte("away_score", 0)
      .order("season", { ascending: false })
      .limit(100);

    const recentSeniorPlayed = (recentPlayed || []).filter(
      (r: any) => !isYouthCompetition(r.competition)
    );
    if (recentSeniorPlayed.length > 0) {
      latestSeasonWithData =
        Array.from(
          new Set<string>(recentSeniorPlayed.map((r: any) => String(r.season)).filter(Boolean))
        ).sort((a, b) => b.localeCompare(a))[0] || null;
    }

    const activeCompetition =
      requestedComp || pickPrimarySeniorCompetition(clubMatches);

    // Strictly isolate matches to activeCompetition so youth fixtures sharing club name never mix in
    const scopedClubMatches = clubMatches.filter(
      (m: any) => String(m.competition || "").trim() === activeCompetition
    );

    const playedMatches = scopedClubMatches.filter((m: any) => isPlayedMatch(m));
    const remaining = scopedClubMatches.length - playedMatches.length;

    if (playedMatches.length === 0) {
      return NextResponse.json({
        summary: {
          clubName,
          season,
          competition: activeCompetition,
          played: 0,
          remaining,
          points: 0,
          position: null,
          totalTeams: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          goalDiff: 0,
          cleanSheets: 0,
          ppg: 0,
          form: [],
        },
        homeSplit: computeSplit([]),
        awaySplit: computeSplit([]),
        progression: [],
        goalIntervals: {
          labels: ["0-15'", "16-30'", "31-45'", "46-60'", "61-75'", "76-90+'"],
          scored: [0, 0, 0, 0, 0, 0],
          conceded: [0, 0, 0, 0, 0, 0],
        },
        topPerformers: {
          scorers: [],
          minutes: [],
          impact: [],
          cards: [],
        },
        latestSeasonWithData,
      });
    }

    // 2. Fetch full league matches for accurate position progression, plus goal events & player stats in parallel
    const clubMatchIds = playedMatches.map((m: any) => m.id);
    const [leagueMatchesRes, goalEventsRes, playerStatsRes] = await Promise.all([
      statsAdmin
        .from("stat_matches")
        .select("matchday, home_team, away_team, home_score, away_score")
        .in("season", expandedSeasons)
        .eq("competition", activeCompetition)
        .gte("home_score", 0)
        .gte("away_score", 0),
      statsAdmin
        .from("stat_events")
        .select("match_id, event_type, team_name, minute")
        .in("match_id", clubMatchIds)
        .in("event_type", ["goal", "penalty_goal", "own_goal"]),
      statsAdmin
        .from("v_player_season_stats")
        .select("player_name, team_name, season, competition, goals, minutes, matches, starts, impact, yellow_cards, red_cards, goals_90, position")
        .in("season", expandedSeasons)
        .eq("competition", activeCompetition),
    ]);

    const leagueMatches = leagueMatchesRes.data || [];
    const goalEvents = goalEventsRes.data || [];
    const allPlayerStats = (playerStatsRes.data || []).filter((p: any) =>
      isSameClubName(p.team_name, clubName)
    );

    // 3. Build progression + home/away splits
    const homeRows: Array<{ gf: number; ga: number; result: "win" | "draw" | "loss" }> = [];
    const awayRows: Array<{ gf: number; ga: number; result: "win" | "draw" | "loss" }> = [];
    const progression: any[] = [];

    let cumulativePoints = 0;
    let cleanSheets = 0;
    const formAll: Array<"W" | "D" | "L"> = [];

    for (const m of playedMatches) {
      const isHome = isSameClubName(m.home_team, clubName);
      const gf = Number(isHome ? m.home_score : m.away_score);
      const ga = Number(isHome ? m.away_score : m.home_score);
      const opponent = isHome ? m.away_team : m.home_team;
      const result: "win" | "draw" | "loss" =
        gf > ga ? "win" : gf < ga ? "loss" : "draw";

      if (result === "win") {
        cumulativePoints += 3;
        formAll.push("W");
      } else if (result === "draw") {
        cumulativePoints += 1;
        formAll.push("D");
      } else {
        formAll.push("L");
      }

      if (ga === 0) cleanSheets++;

      if (isHome) homeRows.push({ gf, ga, result });
      else awayRows.push({ gf, ga, result });

      const matchesUpTo = leagueMatches.filter((lm: any) => Number(lm.matchday) <= Number(m.matchday));
      const { position } = computeStandingsPosition(matchesUpTo, clubName);

      progression.push({
        matchday: m.matchday,
        date: m.match_date,
        opponent,
        isHome,
        goalsFor: gf,
        goalsAgainst: ga,
        result,
        cumulativePoints,
        position,
      });
    }

    const finalStanding = computeStandingsPosition(leagueMatches, clubName);
    const homeSplit = computeSplit(homeRows);
    const awaySplit = computeSplit(awayRows);
    const totalWins = homeSplit.wins + awaySplit.wins;
    const totalDraws = homeSplit.draws + awaySplit.draws;
    const totalLosses = homeSplit.losses + awaySplit.losses;
    const totalGF = homeSplit.goalsFor + awaySplit.goalsFor;
    const totalGA = homeSplit.goalsAgainst + awaySplit.goalsAgainst;

    // 4. Goal timing buckets (15-min intervals)
    const scored = [0, 0, 0, 0, 0, 0];
    const conceded = [0, 0, 0, 0, 0, 0];
    const bucketIdx = (min: number) => {
      if (min <= 15) return 0;
      if (min <= 30) return 1;
      if (min <= 45) return 2;
      if (min <= 60) return 3;
      if (min <= 75) return 4;
      return 5;
    };

    for (const ev of goalEvents) {
      const idx = bucketIdx(Number(ev.minute) || 0);
      const isTeamNamed = isSameClubName(ev.team_name, clubName);
      const isOwnGoal = ev.event_type === "own_goal";
      const isOurGoal = (isTeamNamed && !isOwnGoal) || (!isTeamNamed && isOwnGoal);
      if (isOurGoal) scored[idx]++;
      else conceded[idx]++;
    }

    // 5. Squad top performers
    const scorers = [...allPlayerStats]
      .sort((a: any, b: any) => (b.goals || 0) - (a.goals || 0) || (b.goals_90 || 0) - (a.goals_90 || 0))
      .slice(0, 5);
    const minutes = [...allPlayerStats]
      .sort((a: any, b: any) => (b.minutes || 0) - (a.minutes || 0))
      .slice(0, 5);
    const impact = [...allPlayerStats]
      .sort((a: any, b: any) => (b.impact || 0) - (a.impact || 0))
      .slice(0, 5);
    const cards = [...allPlayerStats]
      .map((p: any) => ({
        ...p,
        card_points: (p.yellow_cards || 0) + (p.red_cards || 0) * 3,
      }))
      .sort((a: any, b: any) => b.card_points - a.card_points)
      .slice(0, 5);

    return NextResponse.json({
      summary: {
        clubName,
        season,
        competition: activeCompetition,
        played: playedMatches.length,
        remaining,
        points: cumulativePoints,
        position: finalStanding.position,
        totalTeams: finalStanding.totalTeams,
        wins: totalWins,
        draws: totalDraws,
        losses: totalLosses,
        goalsFor: totalGF,
        goalsAgainst: totalGA,
        goalDiff: totalGF - totalGA,
        cleanSheets,
        ppg: parseFloat((cumulativePoints / playedMatches.length).toFixed(2)),
        form: formAll.slice(-5),
      },
      homeSplit,
      awaySplit,
      progression,
      goalIntervals: {
        labels: ["0-15'", "16-30'", "31-45'", "46-60'", "61-75'", "76-90+'"],
        scored,
        conceded,
      },
      topPerformers: { scorers, minutes, impact, cards },
      latestSeasonWithData,
    }, {
      headers: {
        "Cache-Control": "private, max-age=300, stale-while-revalidate=3600",
      },
    });
  } catch (err: any) {
    console.error("[GET /api/scouting/team-performance] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Error calculando rendimiento del club" },
      { status: 500 }
    );
  }
}
