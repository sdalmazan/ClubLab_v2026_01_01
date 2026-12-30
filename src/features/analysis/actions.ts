'use server';

/**
 * Server Actions — Analysis Feature
 *
 * This file acts as the server-side boundary between Client Components
 * (e.g. UniversalExplorer) and the Analysis engine (which depends on
 * next/headers, supabase/server, and other server-only APIs).
 *
 * WHY this file exists:
 *   Next.js App Router requires that server-only code (anything that imports
 *   next/headers, cookies(), etc.) is never bundled for the client. Client
 *   Components cannot import directly from modules in the server dependency
 *   graph — they must go through either:
 *     1. Props/RSC composition (data fetched in Server Component, passed down)
 *     2. Server Actions (this file) — Next.js generates an RPC stub on the
 *        client and keeps the real implementation server-side only.
 *
 * All functions exported from a 'use server' file are automatically:
 *   • Excluded from the client bundle
 *   • Protected with CSRF validation by Next.js
 *   • Callable from Client Components as async functions
 *
 * NO additional cost or tooling required — this is standard Next.js App Router.
 */

import { AnalysisService } from './index';
import type { ExplorerQuery, ExplorerResult, SavedView, UserDataConsent, ReportConfig, EntityType } from './types';
import { statsAdmin } from "@/lib/supabase/stats-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { STAFF_ROLES } from "@/lib/auth/playerContext";
import { isSuperAdminUser } from "@/lib/permissions/roleOverride";
import { expandClubNameVariants, isYouthCompetition, pickPrimarySeniorCompetition } from "@/lib/scouting/teamUtils";
import { assertNotBot } from "@/lib/security/botGuard";
import {
  acquireConcurrencySlot,
  checkRateLimit,
  RATE_LIMIT_ACTION,
} from "@/lib/security/rateLimit";
import {
  ALLOWED_STAT_POSITIONS,
  doesPlayerBelongToOrgClub,
  normalizePlayerPositionKey,
} from "@/lib/scouting/playerPositions";

async function requireAuthenticatedUser() {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Unauthorized");
  return { supabase, user };
}

async function runGuardedAnalysisAction<T>(
  actionName: string,
  fn: (ctx: { supabase: any; user: any }) => Promise<T>
): Promise<T> {
  const botCheck = await assertNotBot();
  if (botCheck.blocked) {
    throw new Error("Acceso bloqueado: tráfico automatizado detectado.");
  }

  const ctx = await requireAuthenticatedUser();
  const rl = checkRateLimit(`action:${actionName}:${ctx.user.id}`, RATE_LIMIT_ACTION);
  if (!rl.allowed) {
    throw new Error("Demasiadas solicitudes simultáneas. Espera unos segundos e inténtalo de nuevo.");
  }

  const slot = acquireConcurrencySlot(`action-slot:${ctx.user.id}`, RATE_LIMIT_ACTION.maxConcurrent ?? 4);
  if (!slot.allowed) {
    throw new Error("Ya tienes varias consultas de análisis en curso. Espera a que terminen.");
  }

  try {
    return await fn(ctx);
  } finally {
    slot.release();
  }
}

async function resolvePositionEditorAccess(user: any, organizationId: string, supabase: any) {
  const sbAdmin = createAdminClient();
  const { data: allRoles } = await sbAdmin
    .from("user_organization_roles")
    .select("role, organization_id")
    .eq("user_id", user.id);

  const isSuperAdmin = Boolean(
    isSuperAdminUser((allRoles?.[0]?.role as any) || "player", user.email) ||
      allRoles?.some((r: any) => r.role === "super_admin")
  );

  const orgRoleRow = allRoles?.find((r: any) => r.organization_id === organizationId);
  const role = isSuperAdmin ? "super_admin" : orgRoleRow?.role || "trainer";
  const isStaff = !isSuperAdmin && Boolean(orgRoleRow?.role && STAFF_ROLES.has(orgRoleRow.role));

  return { isSuperAdmin, isStaff, role, hasOrgMembership: Boolean(orgRoleRow) || isSuperAdmin };
}

// ============================================================
// EXPLORER
// ============================================================

/**
 * Executes an analytical explorer query server-side.
 * Replaces the direct AnalysisService.explore() call in UniversalExplorer.
 */
export async function exploreAction(query: ExplorerQuery): Promise<ExplorerResult> {
  return runGuardedAnalysisAction("explore", async () => {
    return AnalysisService.explore(query);
  });
}

// ============================================================
// SAVED VIEWS
// ============================================================

/**
 * Fetches all saved views for an organization.
 */
export async function getSavedViewsAction(organizationId: string): Promise<SavedView[]> {
  return AnalysisService.getSavedViews(organizationId);
}

/**
 * Creates or updates a saved view.
 */
export async function saveSavedViewAction(view: SavedView): Promise<any> {
  return AnalysisService.saveSavedView(view);
}

/**
 * Deletes a saved view by ID.
 */
export async function deleteSavedViewAction(
  viewId: string,
  organizationId?: string
): Promise<boolean> {
  return AnalysisService.deleteSavedView(viewId, organizationId);
}

// ============================================================
// ANALYSIS SHORTCUTS
// ============================================================

/**
 * Fetches detailed player analysis (metrics + insights) for a specific player/season.
 */
export async function getPlayerAnalysisAction(playerName: string, season: string) {
  return runGuardedAnalysisAction("playerAnalysis", async () => {
    return AnalysisService.getPlayerAnalysis(playerName, season);
  });
}

/**
 * Fetches detailed team analysis (metrics + insights) for a specific team/season.
 */
export async function getTeamAnalysisAction(teamName: string, season: string) {
  return runGuardedAnalysisAction("teamAnalysis", async () => {
    return AnalysisService.getTeamAnalysis(teamName, season);
  });
}

// ============================================================
// GDPR CONSENTS
// ============================================================

export async function getUserConsentAction(
  userId: string,
  consentType: string,
  version: string
): Promise<UserDataConsent | null> {
  return AnalysisService.getUserConsent(userId, consentType, version);
}

export async function saveUserConsentAction(consent: UserDataConsent): Promise<any> {
  return AnalysisService.saveUserConsent(consent);
}

// ============================================================
// REPORTS
// ============================================================

/**
 * Builds a compiled report layout server-side.
 * ReportBuilder uses ExplorerEngine and AnalysisDataProvider, which are server-only.
 */
export async function buildReportAction(config: ReportConfig): Promise<any> {
  return runGuardedAnalysisAction("buildReport", async () => {
    return AnalysisService.buildReport(config);
  });
}

// ============================================================
// AUTOCOMPLETE SUGGESTIONS
// ============================================================

/**
 * Returns case-insensitive autocomplete suggestions from the database
 * matching the user query.
 */
export async function getSuggestionsAction(
  entityType: EntityType,
  query: string
): Promise<string[]> {
  await requireAuthenticatedUser();
  if (!query || query.trim().length < 2) return [];
  const cleanQuery = query.trim();

  try {
    if (entityType === "player") {
      let q = statsAdmin.from("v_player_season_stats").select("player_name");
      const words = cleanQuery.split(/\s+/).filter(Boolean);
      for (const w of words) {
        const pat = w.replace(/[aeiouáéíóúü]/gi, "_").replace(/[^a-zA-Z0-9_]/g, "");
        q = q.ilike("player_name", `%${pat}%`);
      }
      const { data } = await q.limit(100);
      const uniqueNames = Array.from(new Set(data?.map((d: any) => d.player_name) || [])) as string[];
      
      const lowerQuery = cleanQuery.toLowerCase();
      uniqueNames.sort((a, b) => {
        const aLow = a.toLowerCase();
        const bLow = b.toLowerCase();
        const aStarts = aLow.startsWith(lowerQuery) || aLow.split(", ").some(part => part.startsWith(lowerQuery));
        const bStarts = bLow.startsWith(lowerQuery) || bLow.split(", ").some(part => part.startsWith(lowerQuery));
        if (aStarts && !bStarts) return -1;
        if (!aStarts && bStarts) return 1;
        return aLow.localeCompare(bLow);
      });
      return uniqueNames.slice(0, 15);
    }

    if (entityType === "team") {
      let qHome = statsAdmin.from("stat_matches").select("home_team");
      let qAway = statsAdmin.from("stat_matches").select("away_team");
      const words = cleanQuery.split(/\s+/).filter(Boolean);

      for (const w of words) {
        const pat = w.replace(/[aeiouáéíóúü]/gi, "_").replace(/[^a-zA-Z0-9_]/g, "");
        qHome = qHome.ilike("home_team", `%${pat}%`);
        qAway = qAway.ilike("away_team", `%${pat}%`);
      }

      const { data: homeTeams } = await qHome.limit(500);
      const { data: awayTeams } = await qAway.limit(500);
      const names = [
        ...(homeTeams?.map((t: any) => t.home_team) || []),
        ...(awayTeams?.map((t: any) => t.away_team) || []),
      ];
      const uniqueTeams = Array.from(new Set(names)) as string[];

      const lowerQuery = cleanQuery.toLowerCase();
      uniqueTeams.sort((a, b) => {
        const aLow = a.toLowerCase();
        const bLow = b.toLowerCase();
        const aStarts = aLow.startsWith(lowerQuery);
        const bStarts = bLow.startsWith(lowerQuery);
        if (aStarts && !bStarts) return -1;
        if (!aStarts && bStarts) return 1;
        return aLow.localeCompare(bLow);
      });
      return uniqueTeams.slice(0, 15);
    }

    if (entityType === "competition") {
      let q = statsAdmin.from("stat_matches").select("competition");
      const words = cleanQuery.split(/\s+/).filter(Boolean);
      for (const w of words) {
        const pat = w.replace(/[aeiouáéíóúü]/gi, "_").replace(/[^a-zA-Z0-9_]/g, "");
        q = q.ilike("competition", `%${pat}%`);
      }
      const { data } = await q.limit(500);
      const uniqueComps = Array.from(new Set(data?.map((d: any) => d.competition) || [])) as string[];

      const lowerQuery = cleanQuery.toLowerCase();
      uniqueComps.sort((a, b) => {
        const aLow = a.toLowerCase();
        const bLow = b.toLowerCase();
        const aStarts = aLow.startsWith(lowerQuery);
        const bStarts = bLow.startsWith(lowerQuery);
        if (aStarts && !bStarts) return -1;
        if (!aStarts && bStarts) return 1;
        return aLow.localeCompare(bLow);
      });
      return uniqueComps.slice(0, 15);
    }

    if (entityType === "coach") {
      const { createClient } = await import("@/lib/supabase/server");
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: orgRole } = await supabase
          .from("user_organization_roles")
          .select("organization_id")
          .eq("user_id", user.id)
          .limit(1)
          .maybeSingle();

        if (orgRole) {
          const safeQuery = cleanQuery.replace(/[%,()]/g, "").trim();
          const { data: rows } = await supabase
            .from("org_scouting_match_overrides")
            .select("local_staff, visitor_staff")
            .eq("organization_id", orgRole.organization_id)
            .or(`local_staff->>coach.ilike.%${safeQuery}%,visitor_staff->>coach.ilike.%${safeQuery}%`)
            .limit(50);

          const coaches = new Set<string>();
          for (const sc of rows || []) {
            if (sc.local_staff?.coach) coaches.add(sc.local_staff.coach);
            if (sc.visitor_staff?.coach) coaches.add(sc.visitor_staff.coach);
          }
          return Array.from(coaches)
            .filter((name) => name.toLowerCase().includes(cleanQuery.toLowerCase()))
            .slice(0, 10);
        }
      }
    }
  } catch (err) {
    console.error("Error retrieving suggestions:", err);
  }

  return [];
}

/**
 * Fetches the effective player position override (org + global) and server-verified edit permissions.
 * - super_admin: can edit ANY player globally across all organizations.
 * - coaching staff: can directly edit ONLY players belonging to their own club; can propose changes for external players.
 * - players/others: read-only.
 */
export async function getPlayerPositionOverrideAction(
  playerName: string,
  organizationId: string,
  teamNameHint?: string
) {
  try {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return {
        override: null,
        scope: null as "org" | "global" | "pending" | null,
        role: "trainer",
        isSuperAdmin: false,
        isStaff: false,
        belongsToOwnClub: false,
        canEditDirectly: false,
        canPropose: false,
        clubName: "",
        currentUserId: null,
      };
    }

    const sbAdmin = createAdminClient();
    const key = normalizePlayerPositionKey(playerName);

    const [access, ownership, { data: org }, { data: globalRow }] = await Promise.all([
      resolvePositionEditorAccess(user, organizationId, supabase),
      organizationId
        ? doesPlayerBelongToOrgClub(playerName, organizationId, supabase, teamNameHint)
        : Promise.resolve({ belongsToOwnClub: false, clubName: "", resolvedTeamName: teamNameHint || null }),
      organizationId
        ? supabase.from("organizations").select("settings").eq("id", organizationId).maybeSingle()
        : Promise.resolve({ data: null }),
      sbAdmin
        .from("global_player_position_overrides")
        .select("position, player_name, team_name, updated_at")
        .eq("player_key", key)
        .maybeSingle(),
    ]);

    const orgOverride = org?.settings?.scouting?.player_positions?.[key] || null;

    let override: {
      position: string;
      status: string;
      suggestedPosition?: string;
      proposedByUserId?: string;
    } | null = null;
    let scope: "org" | "global" | "pending" | null = null;

    if (orgOverride?.status === "approved" && orgOverride?.position) {
      override = orgOverride;
      scope = "org";
    } else if (globalRow?.position) {
      override = {
        position: globalRow.position,
        status: "approved",
        ...(orgOverride?.status === "pending"
          ? {
              suggestedPosition: orgOverride.suggestedPosition,
              proposedByUserId: orgOverride.proposedByUserId,
            }
          : {}),
      };
      scope = orgOverride?.status === "pending" ? "pending" : "global";
    } else if (orgOverride?.status === "pending") {
      override = orgOverride;
      scope = "pending";
    }

    const canEditDirectly = access.isSuperAdmin || (access.isStaff && ownership.belongsToOwnClub);
    const canPropose = access.isStaff && !ownership.belongsToOwnClub;

    return {
      override,
      scope,
      role: access.role,
      isSuperAdmin: access.isSuperAdmin,
      isStaff: access.isStaff,
      belongsToOwnClub: ownership.belongsToOwnClub,
      canEditDirectly,
      canPropose,
      clubName: ownership.clubName,
      currentUserId: user.id,
    };
  } catch (err) {
    console.error("Error fetching player position override:", err);
    return {
      override: null,
      scope: null as "org" | "global" | "pending" | null,
      role: "trainer",
      isSuperAdmin: false,
      isStaff: false,
      belongsToOwnClub: false,
      canEditDirectly: false,
      canPropose: false,
      clubName: "",
      currentUserId: null,
    };
  }
}

/**
 * Saves or proposes a player position override with strict role + club-ownership enforcement.
 */
export async function savePlayerPositionOverrideAction(
  playerName: string,
  organizationId: string,
  newPosition: string,
  status: "approved" | "pending" | "rejected",
  teamNameHint?: string
) {
  try {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Unauthorized");

    const cleanName = String(playerName || "").trim();
    if (!cleanName) throw new Error("Nombre de jugador inválido");

    if (status !== "rejected" && !ALLOWED_STAT_POSITIONS.has(newPosition)) {
      throw new Error("Posición no válida");
    }

    const access = await resolvePositionEditorAccess(user, organizationId, supabase);
    if (!access.isSuperAdmin && !access.isStaff) {
      throw new Error("Forbidden: no tienes permiso para modificar posiciones de jugadores");
    }

    const ownership = await doesPlayerBelongToOrgClub(
      cleanName,
      organizationId,
      supabase,
      teamNameHint
    );

    const key = normalizePlayerPositionKey(cleanName);
    const sbAdmin = createAdminClient();

    // Case 1: super_admin -> global edit across all organizations
    if (access.isSuperAdmin) {
      if (status === "rejected") {
        await sbAdmin
          .from("global_player_position_overrides")
          .delete()
          .eq("player_key", key);

        if (organizationId) {
          const { data: org } = await sbAdmin
            .from("organizations")
            .select("settings")
            .eq("id", organizationId)
            .maybeSingle();
          if (org?.settings?.scouting?.player_positions?.[key]) {
            const settings = { ...org.settings };
            settings.scouting = { ...settings.scouting };
            settings.scouting.player_positions = { ...settings.scouting.player_positions };
            delete settings.scouting.player_positions[key];
            await sbAdmin.from("organizations").update({ settings }).eq("id", organizationId);
          }
        }
        return { success: true, scope: "global" as const, status: "rejected" as const };
      }

      const { error: upsertErr } = await sbAdmin
        .from("global_player_position_overrides")
        .upsert(
          {
            player_key: key,
            player_name: cleanName,
            team_name: ownership.resolvedTeamName || teamNameHint || null,
            position: newPosition,
            updated_by: user.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "player_key" }
        );
      if (upsertErr) throw upsertErr;

      // Keep active org override aligned if one existed so it cannot shadow the global super_admin edit
      if (organizationId) {
        const { data: org } = await sbAdmin
          .from("organizations")
          .select("settings")
          .eq("id", organizationId)
          .maybeSingle();
        if (org?.settings?.scouting?.player_positions?.[key]) {
          const settings = { ...org.settings };
          settings.scouting = { ...settings.scouting };
          settings.scouting.player_positions = { ...settings.scouting.player_positions };
          settings.scouting.player_positions[key] = {
            playerName: cleanName,
            position: newPosition,
            status: "approved",
          };
          await sbAdmin.from("organizations").update({ settings }).eq("id", organizationId);
        }
      }

      return { success: true, scope: "global" as const, status: "approved" as const };
    }

    // Case 2 & 3: Coaching staff (own club = direct approved edit; external = forced pending proposal)
    const canApproveDirectly = access.isStaff && ownership.belongsToOwnClub;
    const effectiveStatus: "approved" | "pending" | "rejected" =
      canApproveDirectly ? status : "pending";

    const { data: org } = await supabase
      .from("organizations")
      .select("settings")
      .eq("id", organizationId)
      .single();

    const settings = org?.settings || {};
    if (!settings.scouting) settings.scouting = {};
    if (!settings.scouting.player_positions) settings.scouting.player_positions = {};

    if (effectiveStatus === "rejected") {
      delete settings.scouting.player_positions[key];
    } else if (effectiveStatus === "approved") {
      const existing = settings.scouting.player_positions[key] || {};
      settings.scouting.player_positions[key] = {
        ...existing,
        position: newPosition,
        status: "approved",
        playerName: cleanName,
      };
      delete settings.scouting.player_positions[key].suggestedPosition;
      delete settings.scouting.player_positions[key].proposedByUserId;
    } else {
      const existing = settings.scouting.player_positions[key] || {};
      settings.scouting.player_positions[key] = {
        ...existing,
        playerName: cleanName,
        suggestedPosition: newPosition,
        status: "pending",
        proposedByUserId: user.id,
      };
    }

    const { error } = await supabase
      .from("organizations")
      .update({ settings })
      .eq("id", organizationId);

    if (error) throw error;
    return {
      success: true,
      scope: effectiveStatus === "pending" ? ("pending" as const) : ("org" as const),
      status: effectiveStatus,
    };
  } catch (err) {
    console.error("Error saving player position override:", err);
    throw err;
  }
}

/**
 * Dynamically resolves the league of our organization and queries all players in it for scouting.
 */
export async function getScoutingOpportunitiesAction(organizationId: string, season: string) {
  try {
    return await runGuardedAnalysisAction("scoutingOpportunities", async ({ supabase }) => {

      // Resolve organization setting to find their club name
      const { data: org } = await supabase
        .from("organizations")
        .select("name, settings")
        .eq("id", organizationId)
        .single();

      const orgName = (org?.settings as any)?.club_name || org?.name || "";
      const variants = expandClubNameVariants(orgName).filter(Boolean);

      let league = "Tercera Federación - Grupo 8"; // default fallback

      if (variants.length > 0) {
        const orClause = variants
          .slice(0, 6)
          .map((v) => {
            const safe = v.replace(/[%,()]/g, "").trim();
            return `home_team.ilike.%${safe}%,away_team.ilike.%${safe}%`;
          })
          .join(",");

        const { data: matchedRows } = await statsAdmin
          .from("stat_matches")
          .select("competition, home_team, away_team")
          .eq("season", season)
          .or(orClause)
          .limit(200);

        const seniorMatches = (matchedRows || []).filter((m: any) => !isYouthCompetition(m.competition));
        if (seniorMatches.length > 0) {
          league = pickPrimarySeniorCompetition(seniorMatches, league);
        }
      }

      const allMetrics = [
        "goals",
        "goals90",
        "minutes",
        "starts",
        "matches",
        "impact",
        "yellowCards",
        "redCards",
        "cleanSheetRatio",
        "goalsConceded90",
      ];

      const result = await AnalysisService.explore({
        entityType: "player",
        filters: {
          condition: "AND",
          rules: [
            { field: "season", operator: "eq", value: season },
            { field: "competition", operator: "eq", value: league }
          ]
        },
        metrics: allMetrics,
        page: 1,
        pageSize: 1000, // Load all players in the league
        organizationId,
      });

      return result.rows;
    });
  } catch (err) {
    console.error("Error loading scouting opportunities:", err);
    return [];
  }
}

/**
 * Dynamically calculates the standing/league position of a team in a season/competition.
 * Handles in-memory calculations over federated matches in Node.js for zero database migration impact.
 */
export async function getTeamLeaguePositionAction(
  teamName: string,
  season: string,
  competition: string
): Promise<number | null> {
  await requireAuthenticatedUser();
  try {
    const { data: matches, error } = await statsAdmin
      .from("stat_matches")
      .select("home_team, away_team, home_score, away_score")
      .eq("season", season)
      .eq("competition", competition)
      .not("home_score", "is", null)
      .not("away_score", "is", null)
      .gte("home_score", 0)
      .gte("away_score", 0);

    if (error || !matches || matches.length === 0) return null;

    const teamPoints: Record<string, number> = {};
    for (const m of matches) {
      const hScore = Number(m.home_score);
      const aScore = Number(m.away_score);
      if (isNaN(hScore) || isNaN(aScore) || hScore < 0 || aScore < 0) continue;

      if (!teamPoints[m.home_team]) teamPoints[m.home_team] = 0;
      if (!teamPoints[m.away_team]) teamPoints[m.away_team] = 0;

      if (hScore > aScore) {
        teamPoints[m.home_team] += 3;
      } else if (aScore > hScore) {
        teamPoints[m.away_team] += 3;
      } else {
        teamPoints[m.home_team] += 1;
        teamPoints[m.away_team] += 1;
      }
    }

    const sortedTeams = Object.keys(teamPoints).sort((a, b) => teamPoints[b] - teamPoints[a]);
    const index = sortedTeams.indexOf(teamName);
    return index !== -1 ? index + 1 : null;
  } catch (err) {
    console.warn("Could not get team standing:", err);
    return null;
  }
}
