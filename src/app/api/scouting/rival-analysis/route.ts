import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import { calculateRivalAnalysis } from "@/lib/scouting/rivalAnalysisEngine";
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

    // 1. Verificar sesión
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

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
      .select("organization_id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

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

    // 5. Obtener alineaciones y eventos en paralelo
    const [lineupsRes, eventsRes] = await Promise.all([
      statsAdmin.from("stat_lineups").select("*").in("match_id", matchIds),
      statsAdmin
        .from("stat_events")
        .select("*")
        .in("match_id", matchIds)
        .order("minute", { ascending: true })
        .order("extra_time", { ascending: true }),
    ]);

    if (lineupsRes.error) {
      return NextResponse.json({ error: lineupsRes.error.message }, { status: 500 });
    }
    if (eventsRes.error) {
      return NextResponse.json({ error: eventsRes.error.message }, { status: 500 });
    }

    // 6. Calcular las métricas avanzadas de scouting en memoria
    const analysisResult = calculateRivalAnalysis(
      rivalName,
      season,
      rivalMatches,
      lineupsRes.data || [],
      eventsRes.data || [],
      orgSettings
    );

    return NextResponse.json(analysisResult);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
