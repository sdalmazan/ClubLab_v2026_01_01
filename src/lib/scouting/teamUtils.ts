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
