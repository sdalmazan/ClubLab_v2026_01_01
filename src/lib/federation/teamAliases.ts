// ============================================================
// teamAliases.ts — Normalización canónica y deduplicación de clubes
// ============================================================

const TEAM_CANONICAL_ALIASES: Record<string, string> = {
  "cd almazan": "S.D. Almazán",
  "c d almazan": "S.D. Almazán",
  "club deportivo almazan": "S.D. Almazán",
  "sd almazan": "S.D. Almazán",
  "s d almazan": "S.D. Almazán",
  "sociedad deportiva almazan": "S.D. Almazán",
};

function normalizeLookupKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[."'’`´“”\-_,()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normaliza comillas alrededor de sufijos de filial ("B" -> B) y aplica alias canónicos.
 */
export function canonicalizeTeamName(name: string): string {
  if (!name) return name;
  let cleaned = name
    .replace(/\s+/g, " ")
    .replace(/\s*["'“”‘’]([A-D])["'“”‘’]\s*$/gi, (_, letter: string) => ` ${letter.toUpperCase()}`)
    .trim();
  if (!cleaned) return cleaned;

  const lookup = normalizeLookupKey(cleaned);
  if (TEAM_CANONICAL_ALIASES[lookup]) {
    return TEAM_CANONICAL_ALIASES[lookup];
  }

  if (/^(?:c\.?\s*d\.?|s\.?\s*d\.?)\s+almaz[aá]n$/i.test(cleaned)) {
    return "S.D. Almazán";
  }

  return cleaned;
}

const GENERIC_TOKENS = new Set([
  "c",
  "d",
  "cd",
  "s",
  "sd",
  "f",
  "cf",
  "u",
  "ud",
  "a",
  "ad",
  "r",
  "rcd",
  "sad",
  "de",
  "del",
  "la",
  "las",
  "el",
  "los",
  "club",
  "deportivo",
  "deportiva",
  "sociedad",
  "union",
  "futbol",
  "real",
  "agrupacion",
]);

function extractTeamFingerprint(raw: string): { core: string; suffix: string } {
  const cleaned = canonicalizeTeamName(raw)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[."'’`´“”\-_,()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const tokens = cleaned.split(" ").filter(Boolean);
  let suffix = "";
  const last = tokens[tokens.length - 1];
  if (last === "b" || last === "c" || last === "d") {
    suffix = last;
    tokens.pop();
  } else if (last === "juvenil" || last === "promesas" || last === "vetusta") {
    suffix = last;
    tokens.pop();
  } else if (tokens.length >= 2 && tokens[tokens.length - 2] === "atletico" && last === "b") {
    suffix = "b";
    tokens.pop();
  }

  const coreTokens = tokens.filter((t) => !GENERIC_TOKENS.has(t));
  const core = coreTokens.length > 0 ? coreTokens.join(" ") : tokens.join(" ");
  return { core, suffix };
}

function diceBigramSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;

  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
  }

  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = bigramsA.get(bg) || 0;
    if (count > 0) {
      intersection++;
      bigramsA.set(bg, count - 1);
    }
  }

  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

function areSameTeamFingerprint(
  a: { core: string; suffix: string },
  b: { core: string; suffix: string }
): boolean {
  if (a.suffix !== b.suffix) return false;
  if (!a.core || !b.core) return false;
  if (a.core === b.core) return true;

  const compactA = a.core.replace(/\s+/g, "");
  const compactB = b.core.replace(/\s+/g, "");
  if (compactA === compactB) return true;

  const sim = diceBigramSimilarity(compactA, compactB);
  if (sim >= 0.86) return true;

  const shorter = compactA.length <= compactB.length ? compactA : compactB;
  const longer = compactA.length > compactB.length ? compactA : compactB;
  if (shorter.length >= 6 && longer.includes(shorter) && shorter.length / longer.length >= 0.75) {
    return true;
  }

  return false;
}

/**
 * Construye un resolvedor que agrupa variantes con alta similitud (e.g. `Burgos C.F. S.A.D. "B"` vs
 * `Burgos C.F. S.A.D. B`, diferencias de puntuación/acentos o abreviaturas de club) manteniendo
 * separados los filiales de los primeros equipos.
 */
export function buildTeamNameResolver(
  allNames: string[],
  preferredNames: string[] = []
): (name: string) => string {
  const counts = new Map<string, number>();
  const preferredSet = new Set<string>();

  for (const raw of preferredNames) {
    if (!raw) continue;
    const canon = canonicalizeTeamName(raw);
    preferredSet.add(canon);
  }

  for (const raw of allNames) {
    if (!raw) continue;
    const canon = canonicalizeTeamName(raw);
    counts.set(canon, (counts.get(canon) || 0) + 1);
  }

  const uniqueCanon = Array.from(counts.keys());
  const clusters: Array<{
    rep: string;
    fp: { core: string; suffix: string };
    members: string[];
  }> = [];

  for (const name of uniqueCanon) {
    const fp = extractTeamFingerprint(name);
    const match = clusters.find((c) => areSameTeamFingerprint(c.fp, fp));
    if (match) {
      match.members.push(name);
    } else {
      clusters.push({ rep: name, fp, members: [name] });
    }
  }

  const map = new Map<string, string>();
  for (const cluster of clusters) {
    const sorted = [...cluster.members].sort((a, b) => {
      const aPref = preferredSet.has(a) ? 1 : 0;
      const bPref = preferredSet.has(b) ? 1 : 0;
      if (bPref !== aPref) return bPref - aPref;

      const aQuoted = /["'“”‘’]/.test(a) ? 1 : 0;
      const bQuoted = /["'“”‘’]/.test(b) ? 1 : 0;
      if (aQuoted !== bQuoted) return aQuoted - bQuoted;

      const countDiff = (counts.get(b) || 0) - (counts.get(a) || 0);
      if (countDiff !== 0) return countDiff;

      return b.length - a.length;
    });
    const winner = sorted[0];
    for (const member of cluster.members) {
      map.set(member, winner);
    }
  }

  return (raw: string) => {
    if (!raw) return raw;
    const canon = canonicalizeTeamName(raw);
    return map.get(canon) || canon;
  };
}
