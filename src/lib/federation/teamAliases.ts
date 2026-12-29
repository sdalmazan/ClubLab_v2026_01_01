// ============================================================
// teamAliases.ts — Normalización canónica de nombres de clubes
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
    .replace(/[."'’`´\-_,()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Devuelve el nombre canónico oficial de un club cuando existe un alias conocido.
 * Ejemplo: "C.D. Almazán", "CD Almazán", "C.D. ALMAZÁN" → "S.D. Almazán".
 * Para equipos sin alias, devuelve el nombre recortado y con espacios colapsados.
 */
export function canonicalizeTeamName(name: string): string {
  if (!name) return name;
  const cleaned = name.replace(/\s+/g, " ").trim();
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
