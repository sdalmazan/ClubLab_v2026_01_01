// ============================================================
// Shared helpers for scouting & match comparisons
// ============================================================

export function isPlayedMatch(m: {
  home_score: number | null | undefined;
  away_score: number | null | undefined;
}): boolean {
  if (m.home_score === null || m.home_score === undefined) return false;
  if (m.away_score === null || m.away_score === undefined) return false;
  const h = Number(m.home_score);
  const a = Number(m.away_score);
  return !Number.isNaN(h) && !Number.isNaN(a) && h >= 0 && a >= 0;
}

const CLUB_PREFIX_REGEX = /^(?:(?:r\.?\s*c\.?\s*d\.?)|(?:c\.?\s*d\.?)|(?:s\.?\s*d\.?)|(?:u\.?\s*d\.?)|(?:c\.?\s*f\.?)|(?:a\.?\s*d\.?)|(?:f\.?\s*c\.?)|(?:r\.?\s*c\.?)|(?:club\s+deportivo)|(?:sociedad\s+deportiva)|(?:union\s+deportiva)|(?:real\s+club\s+deportivo))\s+/i;

export function normalizeClubCoreName(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(CLUB_PREFIX_REGEX, "")
    .trim();
}

export function isSameClubName(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  if (!a || !b) return false;
  const normA = a
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  const normB = b
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (normA === normB) return true;
  const coreA = normalizeClubCoreName(a);
  const coreB = normalizeClubCoreName(b);
  if (!coreA || !coreB) return false;
  return coreA === coreB;
}

/**
 * Builds an accent-tolerant PostgREST pattern (vowel wildcards) from a club core name.
 */
export function toAccentTolerantPattern(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[aeiou]/gi, "_")
    .replace(/[^a-zA-Z0-9_\s]/g, "")
    .trim();
}

/**
 * Expands common Spanish club prefixes so federation queries catch S.D./C.D./U.D. variants.
 */
export function expandClubNameVariants(teamName: string): string[] {
  const trimmed = teamName.trim();
  if (!trimmed) return [];
  const core = trimmed.replace(CLUB_PREFIX_REGEX, "").trim();
  const variants = new Set<string>([trimmed]);
  if (core && core !== trimmed) {
    variants.add(`C.D. ${core}`);
    variants.add(`S.D. ${core}`);
    variants.add(`U.D. ${core}`);
    variants.add(`C.F. ${core}`);
    variants.add(`A.D. ${core}`);
  }
  return Array.from(variants);
}

const YOUTH_COMPETITION_REGEX =
  /juvenil|cadete|infantil|alev[ií]n|benjam[ií]n|divisi[oó]n de honor/i;

export function isYouthCompetition(competition: string | null | undefined): boolean {
  if (!competition) return false;
  return YOUTH_COMPETITION_REGEX.test(competition);
}

function getCompetitionPriority(competition: string): number {
  const c = competition.toLowerCase();
  if (c.includes("primera federación") || c.includes("primera federacion")) return 100;
  if (c.includes("segunda federación") || c.includes("segunda federacion")) return 90;
  if (c.includes("tercera federación") || c.includes("tercera federacion")) return 80;
  if (c.includes("regional aficionados")) return 70;
  if (!isYouthCompetition(competition)) return 50;
  return 10;
}

/**
 * Picks the primary senior competition for a club given its matched fixtures.
 * Prevents youth teams sharing the exact same club name (e.g. S.D. Almazán Juvenil Regional)
 * from polluting first-team stats, standings, or reports.
 */
export function pickPrimarySeniorCompetition(
  matches: Array<{ competition?: string | null }>,
  fallback = "Tercera Federación - Grupo 8"
): string {
  const counts = new Map<string, number>();
  for (const m of matches) {
    const comp = String(m.competition || "").trim();
    if (!comp) continue;
    counts.set(comp, (counts.get(comp) || 0) + 1);
  }
  if (counts.size === 0) return fallback;

  const entries = Array.from(counts.entries());
  const seniorEntries = entries.filter(([comp]) => !isYouthCompetition(comp));
  const pool = seniorEntries.length > 0 ? seniorEntries : entries;

  pool.sort((a, b) => {
    const prioDiff = getCompetitionPriority(b[0]) - getCompetitionPriority(a[0]);
    if (prioDiff !== 0) return prioDiff;
    return b[1] - a[1];
  });

  return pool[0][0];
}

/**
 * Returns true if a player actually stepped on the pitch in a match
 * (excludes unused bench substitutes with 0 minutes and is_starter=false).
 */
export function didPlayerPlay(row: {
  is_starter?: boolean | null;
  substituted_in_min?: number | null;
  substituted_out_min?: number | null;
  minutes_on?: number | null;
}): boolean {
  return (
    Boolean(row.is_starter) ||
    Number(row.substituted_in_min || 0) > 0 ||
    Number(row.substituted_out_min || 0) > 0 ||
    Number(row.minutes_on || 0) > 0
  );
}

/**
 * Fetches all matching rows across an array of match IDs without hitting
 * PostgREST's 1,000-row silent truncation cap (chunks of 20 IDs + range pagination).
 */
export async function fetchByMatchIds<T = any>(
  client: any,
  table: string,
  selectCols: string,
  matchIds: string[],
  extraFilter?: (query: any) => any
): Promise<T[]> {
  if (!matchIds || matchIds.length === 0) return [];

  const chunkSize = 60;
  const pageSize = 1000;
  const concurrency = 4;
  const chunks: string[][] = [];
  for (let i = 0; i < matchIds.length; i += chunkSize) {
    chunks.push(matchIds.slice(i, i + chunkSize));
  }

  const allResults: T[] = [];
  for (let b = 0; b < chunks.length; b += concurrency) {
    const batch = chunks.slice(b, b + concurrency);
    const batchResults = await Promise.all(
      batch.map(async (chunk) => {
        const collected: T[] = [];
        let from = 0;
        let hasMore = true;

        while (hasMore) {
          let q = client
            .from(table)
            .select(selectCols)
            .in("match_id", chunk)
            .range(from, from + pageSize - 1);

          if (extraFilter) {
            q = extraFilter(q);
          }

          const { data, error } = await q;
          if (error) {
            throw new Error(`Error leyendo ${table}: ${error.message}`);
          }
          if (data && data.length > 0) {
            collected.push(...data);
          }
          if (!data || data.length < pageSize) {
            hasMore = false;
          } else {
            from += pageSize;
          }
        }
        return collected;
      })
    );
    for (const r of batchResults) allResults.push(...r);
  }

  return allResults;
}
