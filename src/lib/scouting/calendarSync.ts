import type { SupabaseClient } from "@supabase/supabase-js";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import {
  isPlayedMatch,
  isSameClubName,
  normalizeClubCoreName,
  toAccentTolerantPattern,
} from "./teamUtils";

export function normalizeSeasonToFederation(seasonName: string | null | undefined): string {
  if (!seasonName) return "";
  const cleaned = seasonName.trim().replace("-", "/");
  const m = cleaned.match(/^(\d{4})\/(\d{2})$/);
  if (m) {
    const century = m[1].slice(0, 2);
    return `${m[1]}/${century}${m[2]}`;
  }
  return cleaned;
}

export interface SyncTeamCalendarParams {
  organizationId: string;
  organizationName: string;
  teamId: string;
  seasonId: string | null;
  seasonName: string;
  createdBy: string | null;
  competitionFilter?: string[];
  excludeYouthCompetitions?: boolean;
}

export interface SyncTeamCalendarResult {
  created: number;
  updated: number;
  totalMatched: number;
  matchesSynced: number;
}

/**
 * Synchronizes all federated matches for a given team & season into Main DB:
 * - Creates or enriches `training_sessions` (session_type='match') with federation_match_id and match_* metadata
 * - Preserves existing user notes, start_time, and match_game_plan
 * - Keeps `public.matches` linked and in sync (idempotent)
 */
export async function syncTeamCalendarFromFederation(
  supabaseClient: SupabaseClient,
  params: SyncTeamCalendarParams
): Promise<SyncTeamCalendarResult> {
  const { organizationId, organizationName, teamId, seasonId, seasonName, createdBy, competitionFilter, excludeYouthCompetitions } = params;

  const coreName = normalizeClubCoreName(organizationName);
  const pattern = toAccentTolerantPattern(coreName);
  if (!pattern) {
    return { created: 0, updated: 0, totalMatched: 0, matchesSynced: 0 };
  }

  const fedSeason = normalizeSeasonToFederation(seasonName);
  const seasonVariants = Array.from(
    new Set([seasonName, fedSeason, fedSeason.replace("/", "-")].filter(Boolean))
  );

  // 1. Fetch federated fixtures for this club & season
  const { data: rawFedMatches, error: fedErr } = await statsAdmin
    .from("stat_matches")
    .select(
      "id, federation_id, competition, season, matchday, match_date, venue, home_team, away_team, home_score, away_score"
    )
    .in("season", seasonVariants)
    .or(`home_team.ilike.%${pattern}%,away_team.ilike.%${pattern}%`)
    .order("matchday", { ascending: true });

  if (fedErr) {
    throw new Error(`Error leyendo stat_matches: ${fedErr.message}`);
  }

  const fedMatches = (rawFedMatches || []).filter((m: any) => {
    const comp = String(m.competition || "");
    if (competitionFilter && competitionFilter.length > 0 && !competitionFilter.includes(comp)) {
      return false;
    }
    if (excludeYouthCompetitions && /juvenil|cadete|infantil|alev[ií]n|benjam[ií]n|divisi[oó]n de honor/i.test(comp)) {
      return false;
    }
    return (
      isSameClubName(m.home_team, organizationName) ||
      isSameClubName(m.away_team, organizationName)
    );
  });

  if (fedMatches.length === 0) {
    return { created: 0, updated: 0, totalMatched: 0, matchesSynced: 0 };
  }

  // 2. Load existing match calendar events & matches rows for this team
  const [{ data: existingSessions }, { data: existingMatchesRows }] = await Promise.all([
    supabaseClient
      .from("training_sessions")
      .select(
        "id, date, title, notes, status, season_id, federation_match_id, match_opponent, match_is_home, match_competition, match_score, match_result"
      )
      .eq("team_id", teamId)
      .eq("session_type", "match"),
    supabaseClient
      .from("matches")
      .select("id, session_id, date, opponent, federation_match_id")
      .eq("team_id", teamId),
  ]);

  const sessionsList: any[] = existingSessions || [];
  const matchesList: any[] = existingMatchesRows || [];
  const matchedSessionIds = new Set<string>();

  let created = 0;
  let updated = 0;
  let matchesSynced = 0;

  for (const fm of fedMatches) {
    const fedMatchUuid = String(fm.id);
    const isHome = isSameClubName(fm.home_team, organizationName);
    const opponent = String(isHome ? fm.away_team : fm.home_team).trim();
    const played = isPlayedMatch(fm);
    const ownScore = played ? Number(isHome ? fm.home_score : fm.away_score) : null;
    const oppScore = played ? Number(isHome ? fm.away_score : fm.home_score) : null;
    const matchScore = played ? `${ownScore}-${oppScore}` : null;
    const matchResult =
      played && ownScore !== null && oppScore !== null
        ? ownScore > oppScore
          ? "win"
          : ownScore < oppScore
          ? "loss"
          : "draw"
        : null;
    const matchDate = fm.match_date ? String(fm.match_date).slice(0, 10) : null;
    const competition = String(fm.competition || "Liga").trim();
    const title = `Liga vs ${opponent}`;
    const defaultNotes = `${competition} - Jornada ${fm.matchday}: ${fm.home_team} vs ${fm.away_team}`;

    // Match existing training_session by federation_match_id -> same date -> Jornada + opponent in notes
    let targetSession =
      sessionsList.find(
        (s) => s.federation_match_id && String(s.federation_match_id) === fedMatchUuid
      ) || null;

    if (!targetSession && matchDate) {
      targetSession =
        sessionsList.find(
          (s) => !matchedSessionIds.has(s.id) && String(s.date).slice(0, 10) === matchDate
        ) || null;
    }

    if (!targetSession) {
      const jornadaRegex = new RegExp(`Jornada\\s+${fm.matchday}\\b`, "i");
      targetSession =
        sessionsList.find(
          (s) =>
            !matchedSessionIds.has(s.id) &&
            typeof s.notes === "string" &&
            jornadaRegex.test(s.notes) &&
            (isSameClubName(s.match_opponent || "", opponent) ||
              s.title?.toLowerCase().includes(normalizeClubCoreName(opponent)))
        ) || null;
    }

    let sessionId: string | null = null;

    if (targetSession) {
      matchedSessionIds.add(targetSession.id);
      sessionId = targetSession.id;

      const patch: Record<string, any> = {
        federation_match_id: fedMatchUuid,
        match_opponent: opponent,
        match_is_home: isHome,
        match_competition: competition,
      };
      if (played) {
        patch.match_score = matchScore;
        patch.match_result = matchResult;
        patch.status = "completed";
      }
      if (!targetSession.season_id && seasonId) {
        patch.season_id = seasonId;
      }
      if (!targetSession.notes || !String(targetSession.notes).trim()) {
        patch.notes = defaultNotes;
      }

      const { error: updErr } = await supabaseClient
        .from("training_sessions")
        .update(patch)
        .eq("id", targetSession.id);

      if (!updErr) {
        updated++;
      } else {
        console.warn(`[calendarSync] Error updating session ${targetSession.id}:`, updErr.message);
      }
    } else if (matchDate) {
      const insertPayload: Record<string, any> = {
        organization_id: organizationId,
        team_id: teamId,
        season_id: seasonId,
        created_by: createdBy,
        title,
        date: matchDate,
        duration_min: 90,
        session_type: "match",
        microcycle_day: "MD",
        status: played ? "completed" : "planned",
        start_time: "17:00:00",
        notes: defaultNotes,
        federation_match_id: fedMatchUuid,
        match_opponent: opponent,
        match_is_home: isHome,
        match_competition: competition,
        match_score: matchScore,
        match_result: matchResult,
      };

      const { data: insertedSession, error: insErr } = await supabaseClient
        .from("training_sessions")
        .insert(insertPayload)
        .select("id")
        .single();

      if (!insErr && insertedSession?.id) {
        sessionId = insertedSession.id;
        matchedSessionIds.add(insertedSession.id);
        sessionsList.push({ ...insertPayload, id: insertedSession.id });
        created++;
      } else if (insErr) {
        console.warn(`[calendarSync] Error inserting session J${fm.matchday}:`, insErr.message);
      }
    }

    // 3. Synchronize public.matches row (idempotent link to federation_match_id + session_id)
    const existingMatch =
      matchesList.find(
        (m) => m.federation_match_id && String(m.federation_match_id) === fedMatchUuid
      ) ||
      (sessionId ? matchesList.find((m) => m.session_id === sessionId) : null) ||
      (matchDate
        ? matchesList.find(
            (m) =>
              String(m.date).slice(0, 10) === matchDate &&
              isSameClubName(m.opponent || "", opponent)
          )
        : null);

    const matchRowPatch: Record<string, any> = {
      organization_id: organizationId,
      team_id: teamId,
      season_id: seasonId,
      session_id: sessionId,
      federation_match_id: fedMatchUuid,
      opponent,
      date: matchDate,
      competition,
      competition_type: "official",
      is_home: isHome,
      home_score: played ? Number(fm.home_score) : null,
      away_score: played ? Number(fm.away_score) : null,
      result: matchResult,
      is_official: true,
    };

    if (existingMatch?.id) {
      const { error: mUpdErr } = await supabaseClient
        .from("matches")
        .update(matchRowPatch)
        .eq("id", existingMatch.id);
      if (!mUpdErr) matchesSynced++;
    } else if (matchDate) {
      const { data: insMatch, error: mInsErr } = await supabaseClient
        .from("matches")
        .insert(matchRowPatch)
        .select("id")
        .single();
      if (!mInsErr && insMatch?.id) {
        matchesList.push({ ...matchRowPatch, id: insMatch.id });
        matchesSynced++;
      }
    }
  }

  return {
    created,
    updated,
    totalMatched: fedMatches.length,
    matchesSynced,
  };
}

/**
 * CLI / Scraper helper: syncs every active team across all organizations.
 */
export async function syncAllActiveTeamsCalendar(seasonFilter?: string): Promise<{
  teamsSynced: number;
  created: number;
  updated: number;
  matchesSynced: number;
}> {
  const { createAdminClient } = await import("../supabase/admin");
  const adminSb = createAdminClient();

  const { data: orgs, error: orgErr } = await adminSb
    .from("organizations")
    .select("id, name");
  if (orgErr || !orgs) {
    throw new Error(`Error cargando organizaciones: ${orgErr?.message || "sin datos"}`);
  }

  let teamsSynced = 0;
  let totalCreated = 0;
  let totalUpdated = 0;
  let totalMatchesSynced = 0;

  const fedFilterNorm = seasonFilter ? normalizeSeasonToFederation(seasonFilter) : null;

  for (const org of orgs) {
    const { data: clubs } = await adminSb
      .from("clubs")
      .select("id")
      .eq("organization_id", org.id);

    const clubIds = (clubs || []).map((c: any) => c.id);
    if (clubIds.length === 0) continue;

    const { data: teams } = await adminSb
      .from("teams")
      .select("id, name, season_id, seasons(id, name, is_active)")
      .in("club_id", clubIds);

    const { data: staffRole } = await adminSb
      .from("user_organization_roles")
      .select("user_id")
      .eq("organization_id", org.id)
      .limit(1)
      .maybeSingle();

    const createdBy = staffRole?.user_id || null;

    for (const t of teams || []) {
      const seasonRel = Array.isArray((t as any).seasons)
        ? (t as any).seasons[0]
        : (t as any).seasons;
      if (!seasonRel?.is_active) continue;

      // Only auto-sync primary first-team squads to avoid copying Tercera/Senior fixtures into youth/affiliate teams
      const tNameNorm = String(t.name || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();
      const isPrimaryTeam =
        tNameNorm.includes("primera plantilla") ||
        tNameNorm.includes("primer equipo") ||
        tNameNorm === "senior" ||
        tNameNorm === "senior a" ||
        isSameClubName(t.name, org.name);
      if (!isPrimaryTeam) continue;

      const sNorm = normalizeSeasonToFederation(seasonRel.name);
      if (fedFilterNorm && sNorm !== fedFilterNorm) continue;

      const res = await syncTeamCalendarFromFederation(adminSb, {
        organizationId: org.id,
        organizationName: org.name,
        teamId: t.id,
        seasonId: seasonRel.id || t.season_id || null,
        seasonName: seasonRel.name,
        createdBy,
        excludeYouthCompetitions: true,
      });

      if (res.totalMatched > 0) {
        teamsSynced++;
        totalCreated += res.created;
        totalUpdated += res.updated;
        totalMatchesSynced += res.matchesSynced;
        console.log(
          `  [calendarSync] ${org.name} / ${t.name} (${seasonRel.name}): ` +
            `${res.totalMatched} partidos encontrados, ${res.created} creados, ${res.updated} actualizados, ${res.matchesSynced} en matches.`
        );
      }
    }
  }

  return {
    teamsSynced,
    created: totalCreated,
    updated: totalUpdated,
    matchesSynced: totalMatchesSynced,
  };
}
