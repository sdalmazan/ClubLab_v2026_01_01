import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import { calculateRivalAnalysis } from "@/lib/scouting/rivalAnalysisEngine";
import { getScoutingMatchOverridesMap } from "@/lib/scouting/matchOverrides";
import {
  fetchByMatchIds,
  isPlayedMatch,
  isSameClubName,
  normalizeClubCoreName,
  pickPrimarySeniorCompetition,
  toAccentTolerantPattern,
} from "@/lib/scouting/teamUtils";
import { assertNotBot } from "@/lib/security/botGuard";
import {
  acquireConcurrencySlot,
  checkRateLimit,
  RATE_LIMIT_HEAVY,
  rateLimitResponse,
} from "@/lib/security/rateLimit";

export async function GET(request: Request) {
  const botCheck = await assertNotBot();
  if (botCheck.blocked) {
    return NextResponse.json({ error: "Acceso denegado: tráfico automatizado detectado." }, { status: 403 });
  }

  let releaseSlot = () => {};
  try {
    const supabase = await createClient();

    // 1. Verificar sesión
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const rl = checkRateLimit(`heavy:rival-analysis:${user.id}`, RATE_LIMIT_HEAVY);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSec);
    }
    const slot = acquireConcurrencySlot(`heavy-slot:${user.id}`, RATE_LIMIT_HEAVY.maxConcurrent ?? 3);
    if (!slot.allowed) {
      return rateLimitResponse(5, "Demasiadas consultas pesadas simultáneas. Espera a que terminen.");
    }
    releaseSlot = slot.release;

    // 2. Obtener parámetros de búsqueda
    const { searchParams } = new URL(request.url);
    const rivalName = searchParams.get("rivalName")?.trim() || "";
    const season = searchParams.get("season")?.trim() || "";
    const competition = searchParams.get("competition")?.trim() || "";

    if (!rivalName) {
      return NextResponse.json(
        { error: "El parámetro rivalName es obligatorio" },
        { status: 400 }
      );
    }

    // 3. Obtener organización del usuario
    const { data: orgRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, organizations(name)")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    const orgRel = Array.isArray((orgRole as any)?.organizations)
      ? (orgRole as any).organizations[0]
      : (orgRole as any)?.organizations;
    const orgName = String(orgRel?.name || "").trim();
    const isOwnTeam = Boolean(orgName) && isSameClubName(rivalName, orgName);

    const coreName = normalizeClubCoreName(rivalName) || rivalName;
    const pattern = toAccentTolerantPattern(coreName);
    const safeExact = rivalName.replace(/[,()]/g, "").trim();
    const expandedSeasons = season
      ? Array.from(new Set([season, season.replace("-", "/"), season.replace("/", "-")]))
      : [];

    // 4. Push team filter down into SQL (.or) + paginate to prevent 1000-row truncation
    const orFilters = [
      `home_team.ilike.%${safeExact}%`,
      `away_team.ilike.%${safeExact}%`,
    ];
    if (pattern && pattern !== safeExact) {
      orFilters.push(`home_team.ilike.%${pattern}%`, `away_team.ilike.%${pattern}%`);
    }

    const fetchedMatches: any[] = [];
    const pageSize = 1000;
    let from = 0;
    let hasMore = true;

    while (hasMore) {
      let query = statsAdmin
        .from("stat_matches")
        .select("*")
        .or(orFilters.join(","))
        .order("matchday", { ascending: true })
        .range(from, from + pageSize - 1);

      if (expandedSeasons.length > 0) {
        query = query.in("season", expandedSeasons);
      }
      if (competition) {
        query = query.eq("competition", competition);
      }

      const { data, error: matchesErr } = await query;
      if (matchesErr) {
        return NextResponse.json({ error: matchesErr.message }, { status: 500 });
      }
      if (data && data.length > 0) {
        fetchedMatches.push(...data);
      }
      if (!data || data.length < pageSize) {
        hasMore = false;
      } else {
        from += pageSize;
      }
    }

    const matchedRivalMatches = fetchedMatches.filter(
      (m: any) =>
        isPlayedMatch(m) &&
        (isSameClubName(m.home_team, rivalName) || isSameClubName(m.away_team, rivalName))
    );

    const activeCompetition =
      competition || pickPrimarySeniorCompetition(matchedRivalMatches);

    // Strictly isolate to a single competition so youth teams never mix into senior scouting reports
    const rivalMatches = matchedRivalMatches.filter(
      (m: any) => String(m.competition || "").trim() === activeCompetition
    );

    if (rivalMatches.length === 0) {
      return NextResponse.json({
        message:
          "No se encontraron enfrentamientos oficiales disputados para este equipo en la temporada seleccionada",
        rivalName,
        season,
        matchesPlayed: 0,
      });
    }

    const matchIds = rivalMatches.map((m: any) => m.id);

    // Cargar overrides únicamente para los partidos de este rival
    const scoutingMatches = orgRole?.organization_id
      ? await getScoutingMatchOverridesMap(supabase, orgRole.organization_id, matchIds)
      : {};
    const orgSettings = { scouting: { matches: scoutingMatches } };

    // 5. Obtener alineaciones, eventos e influencia por jugador en paralelo sin truncamiento de 1000 filas
    const [lineupsData, eventsData, influenceData] = await Promise.all([
      fetchByMatchIds<any>(statsAdmin, "stat_lineups", "*", matchIds),
      fetchByMatchIds<any>(statsAdmin, "stat_events", "*", matchIds, (q) =>
        q.order("minute", { ascending: true }).order("extra_time", { ascending: true })
      ),
      fetchByMatchIds<any>(
        statsAdmin,
        "stat_player_match_influence",
        "match_id, player_name, team_name, is_starter, minutes_on, substituted_in_min, substituted_out_min, score_home_at_entry, score_away_at_entry, score_home_at_exit, score_away_at_exit, goals_for_while_on, goals_against_while_on, goal_diff_while_on, goals_scored, penalties_scored, yellow_cards, red_cards, team_result",
        matchIds
      ),
    ]);

    // 6. Calcular las métricas avanzadas de scouting e impacto ON/OFF en memoria
    const analysisResult = calculateRivalAnalysis(
      rivalName,
      season,
      rivalMatches,
      lineupsData,
      eventsData,
      orgSettings,
      influenceData,
      { isOwnTeam }
    );

    return NextResponse.json(analysisResult, {
      headers: {
        "Cache-Control": "private, max-age=300, stale-while-revalidate=3600",
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  } finally {
    releaseSlot();
  }
}
