import { createAdminClient } from "@/lib/supabase/admin";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import { isSameClubName } from "@/lib/scouting/teamUtils";

export const ALLOWED_STAT_POSITIONS = new Set([
  "goalkeeper",
  "back",
  "midfielder",
  "winger",
  "striker",
]);

export interface GlobalPositionOverride {
  position: string;
  playerName: string;
  teamName?: string | null;
  updatedAt?: string;
}

export function normalizePlayerPositionKey(playerName: string): string {
  return String(playerName || "").trim().toLowerCase();
}

function normalizePersonName(name: string): string {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Loads global super_admin player position overrides from Main_DB.
 * Paginated to bypass PostgREST's 1,000-row cap.
 */
export async function getGlobalPlayerPositionOverridesMap(): Promise<
  Record<string, GlobalPositionOverride>
> {
  const map: Record<string, GlobalPositionOverride> = {};
  try {
    const sbAdmin = createAdminClient();
    const pageSize = 1000;
    for (let from = 0; from < 10000; from += pageSize) {
      const { data, error } = await sbAdmin
        .from("global_player_position_overrides")
        .select("player_key, player_name, team_name, position, updated_at")
        .order("updated_at", { ascending: false })
        .range(from, from + pageSize - 1);

      if (error || !data || data.length === 0) break;
      for (const row of data) {
        if (row.player_key && row.position) {
          map[row.player_key] = {
            position: row.position,
            playerName: row.player_name || row.player_key,
            teamName: row.team_name ?? null,
            updatedAt: row.updated_at ?? undefined,
          };
        }
      }
      if (data.length < pageSize) break;
    }
  } catch (err) {
    console.warn("[playerPositions] Failed to load global overrides:", err);
  }
  return map;
}

/**
 * Verifies strictly server-side whether a player belongs to the given organization's club.
 * Checks both Statistics_DB latest-season team membership and Main_DB registered squad names.
 */
export async function doesPlayerBelongToOrgClub(
  playerName: string,
  organizationId: string,
  supabase: any,
  teamNameHint?: string | null
): Promise<{
  belongsToOwnClub: boolean;
  clubName: string;
  resolvedTeamName: string | null;
}> {
  const { data: org } = await supabase
    .from("organizations")
    .select("name, settings")
    .eq("id", organizationId)
    .maybeSingle();

  const clubName = String((org?.settings as any)?.club_name || org?.name || "").trim();
  const cleanPlayerName = String(playerName || "").trim();

  if (!clubName || !cleanPlayerName) {
    return {
      belongsToOwnClub: false,
      clubName,
      resolvedTeamName: teamNameHint ? String(teamNameHint).trim() : null,
    };
  }

  let resolvedTeamName: string | null = teamNameHint ? String(teamNameHint).trim() : null;
  let belongsToOwnClub = false;

  // 1. Authoritative check in Statistics_DB (latest season rows for this player)
  try {
    const { data: statRows } = await statsAdmin
      .from("v_player_season_stats")
      .select("team_name, season")
      .ilike("player_name", cleanPlayerName)
      .order("season", { ascending: false })
      .limit(10);

    if (statRows && statRows.length > 0) {
      const latestSeason = String(statRows[0].season || "");
      const latestRows = latestSeason
        ? statRows.filter((r: any) => String(r.season || "") === latestSeason)
        : statRows;

      const matchingOwn = latestRows.find((r: any) =>
        isSameClubName(String(r.team_name || ""), clubName)
      );
      if (matchingOwn) {
        belongsToOwnClub = true;
        resolvedTeamName = String(matchingOwn.team_name || resolvedTeamName || "");
      } else {
        resolvedTeamName = String(latestRows[0].team_name || resolvedTeamName || "");
      }
    }
  } catch (err) {
    console.warn("[playerPositions] Stats DB ownership lookup failed:", err);
  }

  // 2. Secondary check in Main_DB registered players (handles minor federation spelling differences)
  if (!belongsToOwnClub) {
    try {
      const { data: mainPlayers } = await supabase
        .from("players")
        .select("first_name, last_name, sporting_name")
        .eq("organization_id", organizationId)
        .limit(500);

      const targetNorm = normalizePersonName(cleanPlayerName);
      // Handle "SURNAME, NAME" format from federation acts
      const swappedTargetNorm = cleanPlayerName.includes(",")
        ? normalizePersonName(
            cleanPlayerName
              .split(",")
              .map((p) => p.trim())
              .reverse()
              .join(" ")
          )
        : targetNorm;

      const matchedLocal = (mainPlayers || []).some((p: any) => {
        const candidates = [
          normalizePersonName(`${p.first_name || ""} ${p.last_name || ""}`),
          normalizePersonName(`${p.last_name || ""} ${p.first_name || ""}`),
          normalizePersonName(p.sporting_name || ""),
        ].filter(Boolean);

        return candidates.some(
          (c) => c === targetNorm || c === swappedTargetNorm
        );
      });

      if (matchedLocal) {
        belongsToOwnClub = true;
      }
    } catch (err) {
      console.warn("[playerPositions] Main DB ownership lookup failed:", err);
    }
  }

  return {
    belongsToOwnClub,
    clubName,
    resolvedTeamName,
  };
}
