import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";
import { calculateRivalAnalysis } from "@/lib/scouting/rivalAnalysisEngine";
import { getScoutingMatchOverridesMap } from "@/lib/scouting/matchOverrides";
import {
  expandClubNameVariants,
  fetchByMatchIds,
  isPlayedMatch,
  isSameClubName,
  isYouthCompetition,
  pickPrimarySeniorCompetition,
} from "@/lib/scouting/teamUtils";
import { assertNotBot } from "@/lib/security/botGuard";
import {
  acquireConcurrencySlot,
  checkRateLimit,
  RATE_LIMIT_HEAVY,
  rateLimitResponse,
} from "@/lib/security/rateLimit";
import {
  getGlobalPlayerPositionOverridesMap,
  normalizePlayerPositionKey,
} from "@/lib/scouting/playerPositions";

export interface SquadGap {
  id: string;
  position: "goalkeeper" | "back" | "midfielder" | "striker";
  severity: "high" | "medium";
  title: string;
  summary: string;
  metricLabel: string;
  metricValue: string;
}

export interface SuggestedSigning {
  id: string;
  name: string;
  team_name: string;
  competition: string;
  season: string;
  position: "goalkeeper" | "back" | "midfielder" | "striker";
  marketTier: "same_tier" | "promotion" | "opportunity";
  fitScore: number;
  lowSampleWarning: boolean;
  reason: string;
  minutes: number;
  matches: number;
  starts: number;
  goals: number;
  goals90: number;
  impact: number;
  cleanSheetRatio: number;
  goalsConceded90: number;
  revulsiveImpact: number;
  dependency: number;
  yellowCards: number;
  redCards: number;
}

function classifyCompetitionTier(
  comp: string,
  ownComp: string
): "same_tier" | "promotion" | "opportunity" | null {
  const c = comp.toLowerCase();
  const o = ownComp.toLowerCase();
  if (c === o) return "same_tier";

  const rank = (name: string) => {
    if (name.includes("primera federación") || name.includes("primera federacion")) return 3;
    if (name.includes("segunda federación") || name.includes("segunda federacion")) return 4;
    if (name.includes("tercera federación") || name.includes("tercera federacion")) return 5;
    if (name.includes("regional aficionados") || name.includes("1ª división regional")) return 6;
    if (name.includes("división de honor") || name.includes("division de honor")) return 6;
    if (name.includes("liga nacional")) return 7;
    if (name.includes("juvenil regional")) return 8;
    return 5;
  };

  const rC = rank(c);
  const rO = rank(o);
  if (rC === rO) return "same_tier";
  if (rC > rO) return "promotion";
  return "opportunity";
}

function inferPosCategory(
  pos: string | null | undefined,
  shirt: number | null | undefined,
  goals: number
): "goalkeeper" | "back" | "midfielder" | "striker" {
  const p = String(pos || "").toLowerCase().trim();
  if (["goalkeeper", "portero", "por", "gk"].includes(p)) return "goalkeeper";
  if (["back", "defender", "defensa", "df", "center_back", "left_back", "right_back", "full_back", "cb", "lb", "rb"].includes(p))
    return "back";
  if (["striker", "forward", "winger", "delantero", "extremo", "fw", "left_winger", "right_winger"].includes(p))
    return "striker";
  if (["midfielder", "centrocampista", "mc", "dm", "am", "pivote", "defensive_midfielder", "attacking_midfielder"].includes(p))
    return "midfielder";

  const num = Number(shirt || 0);
  if ([1, 12, 13, 22, 25].includes(num)) return "goalkeeper";
  if ([2, 3, 4, 5, 15, 17, 18].includes(num)) return "back";
  if ([7, 9, 11, 19, 23, 24].includes(num)) return "striker";
  if (goals >= 4) return "striker";
  return "midfielder";
}

function toExplorerRow(p: any) {
  return {
    id: `${p.player_name}|${p.team_name}|${p.season}|${p.competition}`,
    name: p.player_name,
    entityType: "player" as const,
    details: {
      team_name: p.team_name,
      season: p.season,
      competition: p.competition,
      position: p.position,
      shirt_number: p.shirt_number ?? null,
    },
    metrics: {
      goals: Number(p.goals || 0),
      goals90: Number(p.goals90 ?? p.goals_90 ?? 0),
      minutes: Number(p.minutes || 0),
      starts: Number(p.starts || 0),
      matches: Number(p.matches || 0),
      impact: Number(p.impact ?? p.net_impact ?? 0),
      cleanSheetRatio: Number(p.cleanSheetRatio ?? p.clean_sheet_ratio ?? 0),
      goalsConceded90: Number(p.goalsConceded90 ?? p.goals_conceded_90 ?? 0),
      revulsiveImpact: Number(p.revulsiveImpact ?? p.revulsive_impact ?? 0),
      dependency: Number(p.dependency ?? 0),
      yellowCards: Number(p.yellowCards ?? p.yellow_cards ?? 0),
      redCards: Number(p.redCards ?? p.red_cards ?? 0),
    },
  };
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
      error: authErr,
    } = await supabase.auth.getUser();
    if (authErr || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const rl = checkRateLimit(`heavy:recommendations:${user.id}`, RATE_LIMIT_HEAVY);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSec);
    }
    const slot = acquireConcurrencySlot(`heavy-slot:${user.id}`, RATE_LIMIT_HEAVY.maxConcurrent ?? 3);
    if (!slot.allowed) {
      return rateLimitResponse(5, "Demasiadas consultas pesadas simultáneas. Espera a que terminen.");
    }
    releaseSlot = slot.release;

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx?.isStaff || !ctx.organizationId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const season = searchParams.get("season")?.trim() || "2026/2027";

    // 1. Load organization metadata + active Main_DB squad in parallel
    const [{ data: org }, { data: mainPlayers }] = await Promise.all([
      supabase
        .from("organizations")
        .select("name, settings")
        .eq("id", ctx.organizationId)
        .single(),
      supabase
        .from("players")
        .select("id, first_name, last_name, sporting_name, date_of_birth, dominant_foot, physical_status, player_team_memberships(positions, jersey_number, status, player_type)")
        .eq("organization_id", ctx.organizationId),
    ]);

    const clubName = String((org?.settings as any)?.club_name || org?.name || "").trim();
    const expandedSeasons = Array.from(
      new Set([season, season.replace("-", "/"), season.replace("/", "-")])
    );

    // 2. Find own club's senior matches in Statistics_DB
    const variants = expandClubNameVariants(clubName).filter(Boolean);
    let ownMatchesRaw: any[] = [];
    if (variants.length > 0) {
      const orClause = variants
        .slice(0, 6)
        .map((v) => {
          const safe = v.replace(/[%,()]/g, "").trim();
          return `home_team.ilike.%${safe}%,away_team.ilike.%${safe}%`;
        })
        .join(",");

      const { data: mData } = await statsAdmin
        .from("stat_matches")
        .select("id, season, competition, matchday, match_date, home_team, away_team, home_score, away_score, status")
        .in("season", expandedSeasons)
        .or(orClause)
        .limit(300);

      ownMatchesRaw = (mData || []).filter(
        (m: any) =>
          isPlayedMatch(m) &&
          !isYouthCompetition(m.competition) &&
          (isSameClubName(m.home_team, clubName) || isSameClubName(m.away_team, clubName))
      );
    }

    const ownCompetition =
      ownMatchesRaw.length > 0
        ? pickPrimarySeniorCompetition(ownMatchesRaw, "Tercera Federación - Grupo 8")
        : "Tercera Federación - Grupo 8";

    const ownSeniorMatches = ownMatchesRaw.filter(
      (m: any) => String(m.competition || "").trim() === ownCompetition
    );

    // 3. Run own-team tactical analysis (if played matches exist)
    let ownAnalysis: any = null;
    if (ownSeniorMatches.length > 0) {
      const matchIds = ownSeniorMatches.map((m: any) => m.id);
      const [overridesMap, lineups, events, influence] = await Promise.all([
        getScoutingMatchOverridesMap(supabase, ctx.organizationId, matchIds),
        fetchByMatchIds<any>(statsAdmin, "stat_lineups", "*", matchIds),
        fetchByMatchIds<any>(statsAdmin, "stat_events", "*", matchIds, (q) =>
          q.order("minute", { ascending: true })
        ),
        fetchByMatchIds<any>(
          statsAdmin,
          "stat_player_match_influence",
          "match_id, player_name, team_name, is_starter, minutes_on, substituted_in_min, substituted_out_min, score_home_at_entry, score_away_at_entry, score_home_at_exit, score_away_at_exit, goals_for_while_on, goals_against_while_on, goal_diff_while_on, goals_scored, penalties_scored, yellow_cards, red_cards, team_result",
          matchIds
        ),
      ]);

      ownAnalysis = calculateRivalAnalysis(
        clubName,
        season,
        ownSeniorMatches,
        lineups,
        events,
        { scouting: { matches: overridesMap } },
        influence,
        { isOwnTeam: true }
      );
    }

    // 4. Load v_player_season_stats across ALL competitions for this season + global position overrides
    const allStats: any[] = [];
    const pageSize = 1000;
    const [globalPosOverrides] = await Promise.all([
      getGlobalPlayerPositionOverridesMap(),
      (async () => {
        for (let from = 0; from < 12000; from += pageSize) {
          const { data: page, error: stErr } = await statsAdmin
            .from("v_player_season_stats")
            .select("*")
            .in("season", expandedSeasons)
            .gte("minutes", 180)
            .order("minutes", { ascending: false })
            .range(from, from + pageSize - 1);
          if (stErr || !page || page.length === 0) break;
          allStats.push(...page);
          if (page.length < pageSize) break;
        }
      })(),
    ]);

    const posOverrides = (org?.settings as any)?.scouting?.player_positions || {};

    const normalizedPlayers = allStats.map((r: any) => {
      const mins = Number(r.minutes || 0);
      const goals = Number(r.goals || 0) + Number(r.penalties_scored || 0);
      const goals90 = mins > 0 ? Number(((goals / mins) * 90).toFixed(2)) : 0;
      const matches = Number(r.matches || 0);
      const starts = Number(r.starts || 0);
      const ga = Number(r.goals_against_on ?? 0);
      const goalsConceded90 = mins > 0 ? Number(((ga / mins) * 90).toFixed(2)) : 0;
      const impact = Number(r.net_impact ?? r.impact ?? 0);
      const key = normalizePlayerPositionKey(r.player_name || "");
      const orgOvPos = posOverrides[key]?.status === "approved" ? posOverrides[key].position : null;
      const globalOvPos = globalPosOverrides[key]?.position || null;
      const position = inferPosCategory(orgOvPos || globalOvPos || r.position, r.shirt_number, goals);

      return {
        ...r,
        minutes: mins,
        matches,
        starts,
        goals,
        goals90,
        impact,
        goalsConceded90,
        cleanSheetRatio: Number(r.clean_sheet_ratio ?? 0),
        revulsiveImpact: Number(r.revulsive_impact ?? 0),
        dependency: Number(r.dependency ?? 0),
        yellowCards: Number(r.yellow_cards ?? 0),
        redCards: Number(r.red_cards ?? 0),
        position,
      };
    });

    // 5. Identify own-club starters per position (for 1-click "vs mi titular")
    const ownRows = normalizedPlayers.filter(
      (p) => clubName && isSameClubName(p.team_name, clubName) && !isYouthCompetition(p.competition)
    );
    const ownStartersByPosition: Record<string, any> = {};
    for (const pos of ["goalkeeper", "back", "midfielder", "striker"] as const) {
      const best = ownRows
        .filter((p) => p.position === pos)
        .sort((a, b) => b.minutes - a.minutes)[0];
      if (best) {
        ownStartersByPosition[pos] = toExplorerRow(best);
      }
    }

    // 6. Detect concrete squad gaps from ownAnalysis + Main_DB depth
    const activeSquad = (mainPlayers || []).filter((p: any) => {
      const mems = Array.isArray(p.player_team_memberships) ? p.player_team_memberships : [];
      return mems.some((m: any) => m.status === "active" && (!m.player_type || m.player_type === "main"));
    });

    const countByPos = { goalkeeper: 0, back: 0, midfielder: 0, striker: 0 };
    let leftFootedDefenders = 0;
    let olderPlayers = 0;
    const nowYear = new Date().getFullYear();
    for (const p of activeSquad) {
      const mems = Array.isArray(p.player_team_memberships) ? p.player_team_memberships : [];
      const activeMem = mems.find((m: any) => m.status === "active") || mems[0];
      const posCat = inferPosCategory(activeMem?.positions?.[0], activeMem?.jersey_number, 0);
      countByPos[posCat]++;
      if (posCat === "back" && String(p.dominant_foot || "").toLowerCase().includes("left")) {
        leftFootedDefenders++;
      }
      if (p.date_of_birth) {
        const age = nowYear - new Date(p.date_of_birth).getFullYear();
        if (age >= 32) olderPlayers++;
      }
    }

    const gaps: SquadGap[] = [];
    const top1Dep = Number(ownAnalysis?.attack?.goalDependency?.top1?.percentage || 0);
    const mp = Number(ownAnalysis?.matchesPlayed || 0);
    const gaPerMatch = mp > 0 ? Number(ownAnalysis.goalsAgainst || 0) / mp : 0;
    const gfPerMatch = mp > 0 ? Number(ownAnalysis.goalsFor || 0) / mp : 0;
    const subSwing = Number(ownAnalysis?.playerImpact?.spotlights?.bestRevulsive?.subPointsSwing ?? 0);
    const overloadedCount = (ownAnalysis?.squad?.intocables || []).length;

    if (top1Dep >= 32 || gfPerMatch < 1.1 || countByPos.striker < 3) {
      gaps.push({
        id: "attack_dependency",
        position: "striker",
        severity: top1Dep >= 40 || gfPerMatch < 0.9 ? "high" : "medium",
        title: top1Dep >= 32 ? "Alta dependencia de gol" : "Refuerzo ofensivo",
        summary:
          top1Dep >= 32
            ? `${ownAnalysis.attack.goalDependency.top1.name} concentra el ${top1Dep}% de los goles del equipo. Incorporar un segundo realizador reduce riesgo ante lesiones o rachas.`
            : `Promedio ofensivo de ${gfPerMatch.toFixed(2)} GF/partido (${countByPos.striker} atacantes activos en plantilla).`,
        metricLabel: top1Dep >= 32 ? "Dependencia Top 1" : "GF / partido",
        metricValue: top1Dep >= 32 ? `${top1Dep}%` : gfPerMatch.toFixed(2),
      });
    }

    if (gaPerMatch >= 1.25 || leftFootedDefenders === 0 || countByPos.back < 5) {
      gaps.push({
        id: "defensive_solidity",
        position: "back",
        severity: gaPerMatch >= 1.5 ? "high" : "medium",
        title: gaPerMatch >= 1.25 ? "Solidez defensiva" : "Profundidad defensiva",
        summary:
          gaPerMatch >= 1.25
            ? `El equipo encaja ${gaPerMatch.toFixed(2)} GC/partido. Conviene perfil defensivo con impacto positivo en goles encajados/90'.`
            : `Cobertura defensiva justa (${countByPos.back} defensas${leftFootedDefenders === 0 ? ", sin perfil zurdo marcado" : ""}).`,
        metricLabel: "GC / partido",
        metricValue: mp > 0 ? gaPerMatch.toFixed(2) : `${countByPos.back} def.`,
      });
    }

    if (overloadedCount >= 3 || countByPos.midfielder < 5) {
      gaps.push({
        id: "midfield_rotation",
        position: "midfielder",
        severity: overloadedCount >= 5 ? "high" : "medium",
        title: "Rotación en mediocampo",
        summary: `${overloadedCount} jugadores acumulan ≥80% de los minutos posibles. Añadir un mediocentro fiable alivia carga competitiva.`,
        metricLabel: "Intocables (≥80%)",
        metricValue: `${overloadedCount}`,
      });
    }

    if (mp >= 4 && (!ownAnalysis?.playerImpact?.spotlights?.bestRevulsive || subSwing <= 1)) {
      gaps.push({
        id: "revulsive_bench",
        position: "striker",
        severity: subSwing <= 0 ? "high" : "medium",
        title: "Impacto desde el banquillo",
        summary: `Los suplentes aportan un swing limitado (${subSwing > 0 ? "+" : ""}${subSwing} pts). Perfil ideal: jugador con buen G/90 y minutos como revulsivo.`,
        metricLabel: "Swing revulsivo",
        metricValue: `${subSwing > 0 ? "+" : ""}${subSwing} pts`,
      });
    }

    if (countByPos.goalkeeper <= 1 || olderPlayers >= 4) {
      gaps.push({
        id: "gk_depth",
        position: "goalkeeper",
        severity: countByPos.goalkeeper <= 1 ? "high" : "medium",
        title: countByPos.goalkeeper <= 1 ? "Cobertura en portería" : "Relevo generacional en portería",
        summary:
          countByPos.goalkeeper <= 1
            ? `Solo ${countByPos.goalkeeper} portero activo registrado en plantilla principal.`
            : `${olderPlayers} jugadores de plantilla superan los 32 años. Conviene monitorizar porteros jóvenes con minutos.`,
        metricLabel: "Porteros activos",
        metricValue: `${countByPos.goalkeeper}`,
      });
    }

    // Ensure at least 3 balanced gaps exist even early in the season
    if (gaps.length === 0) {
      gaps.push(
        {
          id: "attack_dependency",
          position: "striker",
          severity: "medium",
          title: "Oportunidades en ataque",
          summary: "Alternativas de mercado con mejor producción goleadora por 90' en tu categoría y colindantes.",
          metricLabel: "Mercado",
          metricValue: "18 ligas",
        },
        {
          id: "defensive_solidity",
          position: "back",
          severity: "medium",
          title: "Oportunidades en defensa",
          summary: "Defensas con balance positivo (+/-) y bajos goles encajados por 90'.",
          metricLabel: "Mercado",
          metricValue: "18 ligas",
        },
        {
          id: "midfield_rotation",
          position: "midfielder",
          severity: "medium",
          title: "Oportunidades en mediocampo",
          summary: "Centrocampistas con continuidad e impacto neto positivo para ampliar la rotación.",
          metricLabel: "Mercado",
          metricValue: "18 ligas",
        }
      );
    }

    // 7. Build ranked Suggested Signings per gap across 3 market tiers
    const externalPlayers = normalizedPlayers.filter(
      (p) => !clubName || !isSameClubName(p.team_name, clubName)
    );

    const scoreCandidate = (p: any, gap: SquadGap): { score: number; reason: string } => {
      const reliability = Math.min(1, p.minutes / 600);
      const startsRatio = p.matches > 0 ? p.starts / p.matches : 0;

      if (gap.id === "revulsive_bench") {
        const score = Math.round(
          Math.min(
            99,
            Math.max(
              25,
              p.goals90 * 55 + p.impact * 4 + p.revulsiveImpact * 10 + (1 - startsRatio) * 18 + reliability * 12
            )
          )
        );
        return {
          score,
          reason: `${p.goals} goles (${p.goals90.toFixed(2)}/90) · +/- ${p.impact > 0 ? "+" : ""}${p.impact} con rol de rotación`,
        };
      }

      if (gap.position === "striker") {
        const score = Math.round(
          Math.min(99, Math.max(25, p.goals * 4.5 + p.goals90 * 48 + p.impact * 2.5 + reliability * 18))
        );
        return {
          score,
          reason: `${p.goals} goles en ${p.minutes}' (${p.goals90.toFixed(2)} G/90 · +/- ${p.impact > 0 ? "+" : ""}${p.impact})`,
        };
      }

      if (gap.position === "back" || gap.position === "goalkeeper") {
        const gaBonus = Math.max(0, 2.2 - p.goalsConceded90) * 24;
        const score = Math.round(
          Math.min(99, Math.max(25, gaBonus + p.impact * 3.5 + p.cleanSheetRatio * 0.35 + reliability * 22))
        );
        return {
          score,
          reason: `${p.goalsConceded90.toFixed(2)} GC/90 · +/- ${p.impact > 0 ? "+" : ""}${p.impact} en ${p.minutes}'`,
        };
      }

      const score = Math.round(
        Math.min(99, Math.max(25, p.impact * 4.5 + p.goals90 * 28 + startsRatio * 18 + reliability * 24))
      );
      return {
        score,
        reason: `Balance +/- ${p.impact > 0 ? "+" : ""}${p.impact} · ${p.goals} g · ${p.minutes}' jugados`,
      };
    };

    const suggestionsByGap: Record<string, SuggestedSigning[]> = {};
    for (const gap of gaps) {
      const pool = externalPlayers.filter((p) => {
        if (p.position !== gap.position) return false;
        const tier = classifyCompetitionTier(p.competition || "", ownCompetition);
        if (!tier) return false;
        if (tier === "promotion" && p.minutes < 360) return false;
        if (tier === "opportunity") {
          const startsRatio = p.matches > 0 ? p.starts / p.matches : 1;
          if (startsRatio > 0.72 && p.minutes > 900) return false;
        }
        return true;
      });

      const scored: SuggestedSigning[] = pool.map((p) => {
        const tier = classifyCompetitionTier(p.competition || "", ownCompetition) || "same_tier";
        const { score, reason } = scoreCandidate(p, gap);
        return {
          id: `${p.player_name}|${p.team_name}|${p.season}|${p.competition}`,
          name: p.player_name,
          team_name: p.team_name,
          competition: p.competition,
          season: p.season,
          position: p.position,
          marketTier: tier,
          fitScore: score,
          lowSampleWarning: p.minutes < 360,
          reason,
          minutes: p.minutes,
          matches: p.matches,
          starts: p.starts,
          goals: p.goals,
          goals90: p.goals90,
          impact: p.impact,
          cleanSheetRatio: p.cleanSheetRatio,
          goalsConceded90: p.goalsConceded90,
          revulsiveImpact: p.revulsiveImpact,
          dependency: p.dependency,
          yellowCards: p.yellowCards,
          redCards: p.redCards,
        };
      });

      const byTier = (tier: "same_tier" | "promotion" | "opportunity") =>
        scored
          .filter((s) => s.marketTier === tier)
          .sort((a, b) => b.fitScore - a.fitScore || b.minutes - a.minutes)
          .slice(0, 6);

      suggestionsByGap[gap.id] = [
        ...byTier("same_tier"),
        ...byTier("promotion"),
        ...byTier("opportunity"),
      ];
    }

    return NextResponse.json(
      {
        clubName,
        season,
        competition: ownCompetition,
        matchesAnalyzed: ownSeniorMatches.length,
        totalExternalPlayers: externalPlayers.length,
        gaps,
        suggestionsByGap,
        ownStartersByPosition,
      },
      {
        headers: {
          "Cache-Control": "private, max-age=300, stale-while-revalidate=3600",
        },
      }
    );
  } catch (err: any) {
    console.error("[GET /api/scouting/recommendations] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Error generando sugerencias de scouting" },
      { status: 500 }
    );
  } finally {
    releaseSlot();
  }
}
