export interface ScoutingMatchNode {
  overrides: Record<string, any>;
  local_staff: any;
  visitor_staff: any;
}

const CHUNK_SIZE = 150;
const PAGE_SIZE = 1000;

/**
 * Loads match overrides from the dedicated `org_scouting_match_overrides` table
 * instead of downloading the multi-megabyte `organizations.settings` JSONB blob.
 *
 * When `matchIds` is provided, only those rows are fetched (in parallel chunks).
 * When omitted, rows are paginated safely using `.push()` (no O(N^2) spreading).
 */
export async function getScoutingMatchOverridesMap(
  supabase: any,
  orgId: string,
  matchIds?: string[]
): Promise<Record<string, ScoutingMatchNode>> {
  const result: Record<string, ScoutingMatchNode> = {};
  if (!orgId) return result;

  if (Array.isArray(matchIds)) {
    const uniqueIds = Array.from(new Set(matchIds.map(String).filter(Boolean)));
    if (uniqueIds.length === 0) return result;

    const chunks: string[][] = [];
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      chunks.push(uniqueIds.slice(i, i + CHUNK_SIZE));
    }

    const responses = await Promise.all(
      chunks.map((chunk) =>
        supabase
          .from("org_scouting_match_overrides")
          .select("match_id, local_staff, visitor_staff, overrides")
          .eq("organization_id", orgId)
          .in("match_id", chunk)
      )
    );

    for (const res of responses) {
      if (res.error || !res.data) continue;
      for (const row of res.data) {
        result[row.match_id] = {
          local_staff: row.local_staff ?? null,
          visitor_staff: row.visitor_staff ?? null,
          overrides: row.overrides ?? {},
        };
      }
    }

    return result;
  }

  let from = 0;
  let hasMore = true;
  while (hasMore) {
    const { data, error } = await supabase
      .from("org_scouting_match_overrides")
      .select("match_id, local_staff, visitor_staff, overrides")
      .eq("organization_id", orgId)
      .range(from, from + PAGE_SIZE - 1);

    if (error || !data || data.length === 0) {
      hasMore = false;
      break;
    }

    for (const row of data) {
      result[row.match_id] = {
        local_staff: row.local_staff ?? null,
        visitor_staff: row.visitor_staff ?? null,
        overrides: row.overrides ?? {},
      };
    }

    if (data.length < PAGE_SIZE) {
      hasMore = false;
    } else {
      from += PAGE_SIZE;
    }
  }

  return result;
}

/**
 * Merges and persists overrides/staff for a single match row without touching `organizations.settings`.
 */
export async function upsertScoutingMatchOverride(
  supabase: any,
  orgId: string,
  matchId: string,
  payload: {
    overrides?: Record<string, any>;
    local_staff?: any;
    visitor_staff?: any;
  }
): Promise<{ data: ScoutingMatchNode | null; error: any }> {
  const { data: existing } = await supabase
    .from("org_scouting_match_overrides")
    .select("local_staff, visitor_staff, overrides")
    .eq("organization_id", orgId)
    .eq("match_id", matchId)
    .maybeSingle();

  const merged: ScoutingMatchNode = {
    local_staff: payload.local_staff !== undefined ? payload.local_staff : (existing?.local_staff ?? null),
    visitor_staff: payload.visitor_staff !== undefined ? payload.visitor_staff : (existing?.visitor_staff ?? null),
    overrides: {
      ...(existing?.overrides ?? {}),
      ...(payload.overrides ?? {}),
    },
  };

  const { error } = await supabase
    .from("org_scouting_match_overrides")
    .upsert(
      {
        organization_id: orgId,
        match_id: matchId,
        local_staff: merged.local_staff,
        visitor_staff: merged.visitor_staff,
        overrides: merged.overrides,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "organization_id,match_id" }
    );

  if (error) {
    return { data: null, error };
  }

  return { data: merged, error: null };
}
