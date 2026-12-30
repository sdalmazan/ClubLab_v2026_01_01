import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import { buildTeamNameResolver, canonicalizeTeamName } from "@/lib/federation/teamAliases";
import { didPlayerPlay, fetchByMatchIds } from "@/lib/scouting/teamUtils";
import { assertNotBot } from "@/lib/security/botGuard";
import {
  acquireConcurrencySlot,
  checkRateLimit,
  RATE_LIMIT_HEAVY,
  rateLimitResponse,
} from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

export interface LeagueLeaderRow {
  player_name: string;
  team_name: string;
  matches_played: number;
  starts: number;
  minutes: number;
  goals: number;
  penalties: number;
  goals_per_90: number;
  yellow_cards: number;
  red_cards: number;
  net_impact: number;
}

function normalizePlayerKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export async function GET(request: Request) {
  const botCheck = await assertNotBot();
  if (botCheck.blocked) {
    return NextResponse.json({ error: "Acceso denegado: tráfico automatizado detectado." }, { status: 403 });
  }

  let releaseSlot = () => {};
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const rl = checkRateLimit(`heavy:league-leaders:${user.id}`, RATE_LIMIT_HEAVY);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSec);
    }
    const slot = acquireConcurrencySlot(`heavy-slot:${user.id}`, RATE_LIMIT_HEAVY.maxConcurrent ?? 3);
    if (!slot.allowed) {
      return rateLimitResponse(5, "Demasiadas consultas pesadas simultáneas. Espera a que terminen.");
    }
    releaseSlot = slot.release;

    const { searchParams } = new URL(request.url);
    const season = searchParams.get("season") || "2026/2027";
    const competition = searchParams.get("competition") || "Tercera Federación - Grupo 8";

    const { data: playedMatches, error: matchErr } = await statsAdmin
      .from("stat_matches")
      .select("id, home_team, away_team")
      .eq("season", season)
      .eq("competition", competition)
      .gte("home_score", 0)
      .gte("away_score", 0);

    if (matchErr) {
      return NextResponse.json({ error: matchErr.message }, { status: 500 });
    }

    const matchesList = playedMatches || [];
    if (matchesList.length === 0) {
      return NextResponse.json({
        season,
        competition,
        matchesPlayed: 0,
        totalPlayers: 0,
        topScorers: [],
        topGoalsPer90: [],
        topMinutes: [],
        topImpact: [],
        topCards: [],
      });
    }

    const allTeamNames = matchesList.flatMap((m: any) =>
      [m.home_team, m.away_team].filter(Boolean)
    );
    const resolveTeam = buildTeamNameResolver(allTeamNames, allTeamNames);
    const matchIds = matchesList.map((m: any) => m.id);

    // Fetch ALL player influence rows safely (chunks of 20 + range pagination -> zero 1000-row truncation!)
    const influenceRows = await fetchByMatchIds<any>(
      statsAdmin,
      "stat_player_match_influence",
      "player_name, team_name, is_starter, substituted_in_min, minutes_on, goals_scored, penalties_scored, yellow_cards, red_cards, goals_for_while_on, goals_against_while_on",
      matchIds
    );

    const aggMap = new Map<string, LeagueLeaderRow>();

    for (const r of influenceRows) {
      const rawName = String(r.player_name || "").trim();
      if (!rawName) continue;
      const resolvedTeam = resolveTeam(canonicalizeTeamName(String(r.team_name || "")));
      const key = `${normalizePlayerKey(rawName)}::${normalizePlayerKey(resolvedTeam)}`;

      let row = aggMap.get(key);
      if (!row) {
        row = {
          player_name: rawName,
          team_name: resolvedTeam,
          matches_played: 0,
          starts: 0,
          minutes: 0,
          goals: 0,
          penalties: 0,
          goals_per_90: 0,
          yellow_cards: 0,
          red_cards: 0,
          net_impact: 0,
        };
        aggMap.set(key, row);
      }

      const mins = Number(r.minutes_on || 0);
      if (didPlayerPlay(r)) {
        row.matches_played += 1;
      }
      if (r.is_starter) row.starts += 1;
      row.minutes += mins;
      row.goals += Number(r.goals_scored || 0) + Number(r.penalties_scored || 0);
      row.penalties += Number(r.penalties_scored || 0);
      row.yellow_cards += Number(r.yellow_cards || 0);
      row.red_cards += Number(r.red_cards || 0);
      row.net_impact +=
        Number(r.goals_for_while_on || 0) - Number(r.goals_against_while_on || 0);
    }

    const allPlayers = Array.from(aggMap.values()).map((row) => ({
      ...row,
      goals_per_90: row.minutes > 0 ? Number(((row.goals / row.minutes) * 90).toFixed(2)) : 0,
    }));

    const minMinutes = matchesList.length >= 45 ? 270 : 90;

    const topScorers = [...allPlayers]
      .filter((p) => p.goals > 0)
      .sort((a, b) => b.goals - a.goals || a.minutes - b.minutes || a.player_name.localeCompare(b.player_name))
      .slice(0, 12);

    const topGoalsPer90 = [...allPlayers]
      .filter((p) => p.goals > 0 && p.minutes >= minMinutes)
      .sort((a, b) => b.goals_per_90 - a.goals_per_90 || b.goals - a.goals)
      .slice(0, 12);

    const topMinutes = [...allPlayers]
      .filter((p) => p.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes || b.starts - a.starts)
      .slice(0, 12);

    const topImpact = [...allPlayers]
      .filter((p) => p.minutes >= minMinutes)
      .sort((a, b) => b.net_impact - a.net_impact || b.minutes - a.minutes)
      .slice(0, 12);

    const topCards = [...allPlayers]
      .filter((p) => p.yellow_cards + p.red_cards > 0)
      .sort(
        (a, b) =>
          b.red_cards * 2 + b.yellow_cards - (a.red_cards * 2 + a.yellow_cards) ||
          b.red_cards - a.red_cards ||
          b.yellow_cards - a.yellow_cards
      )
      .slice(0, 12);

    return NextResponse.json(
      {
        season,
        competition,
        matchesPlayed: matchesList.length,
        totalPlayers: allPlayers.length,
        minMinutes,
        topScorers,
        topGoalsPer90,
        topMinutes,
        topImpact,
        topCards,
      },
      {
        headers: {
          "Cache-Control": "private, max-age=300, stale-while-revalidate=3600",
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Error interno" }, { status: 500 });
  } finally {
    releaseSlot();
  }
}
