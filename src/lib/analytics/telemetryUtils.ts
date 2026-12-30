import crypto from "crypto";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Produces a deterministic, non-reversible anonymized user identifier (USR-XXXXXXXX)
 * using a server-side salted SHA-256 digest. Never exposes emails or names.
 */
export function anonymizeUserId(userId: string): string {
  const cleanId = String(userId || "").trim();
  if (!cleanId) return "USR-ANON0000";

  const salt =
    process.env.TELEMETRY_ANON_SALT ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.slice(0, 24) ||
    "clublab-telemetry-v1";

  const digest = crypto
    .createHash("sha256")
    .update(`${salt}:${cleanId}`)
    .digest("hex");

  return `USR-${digest.slice(0, 8).toUpperCase()}`;
}

/**
 * Normalizes a route path for aggregation:
 * - strips query strings and hash fragments
 * - strips /es or /en locale prefix
 * - replaces UUIDs and numeric IDs with /[id]
 */
export function normalizeTrackedPath(rawPath: string): string {
  if (!rawPath || typeof rawPath !== "string") return "/";

  let path = rawPath.split("?")[0]?.split("#")[0]?.trim() || "/";
  if (!path.startsWith("/")) path = `/${path}`;

  // Strip locale prefix
  path = path.replace(/^\/(es|en)(?:\/|$)/, "/");
  if (!path.startsWith("/")) path = `/${path}`;

  // Collapse multiple slashes
  path = path.replace(/\/{2,}/g, "/");

  // Strip trailing slash except root
  if (path.length > 1 && path.endsWith("/")) {
    path = path.slice(0, -1);
  }

  // Replace dynamic ID segments
  const segments = path.split("/").map((seg) => {
    if (!seg) return seg;
    if (UUID_REGEX.test(seg) || /^\d+$/.test(seg)) {
      return "[id]";
    }
    return seg;
  });

  const normalized = segments.join("/") || "/";
  return normalized.slice(0, 120);
}

const ROUTE_LABELS: Record<string, string> = {
  "/": "Inicio",
  "/dashboard": "Panel Principal",
  "/matches": "Partidos y Actas",
  "/matches/video": "Análisis de Vídeo",
  "/scouting": "Scouting y Mercado",
  "/performance": "Rendimiento Físico",
  "/performance/dashboard": "Rendimiento Físico",
  "/performance/monitoring": "Control de Carga",
  "/performance/gps": "Análisis GPS",
  "/performance/testing": "Tests Físicos",
  "/performance/routines": "Rutinas de Trabajo",
  "/performance/body-fat": "Composición Corporal",
  "/performance/monitoring/team": "Control de Equipo",
  "/performance/monitoring/player/[id]": "Carga de Jugador",
  "/training": "Entrenamientos",
  "/training/exercises": "Biblioteca de Ejercicios",
  "/training/preseason": "Planificación Pretemporada",
  "/players": "Plantilla",
  "/players/[id]": "Ficha de Jugador",
  "/injuries": "Fisioterapia y Lesiones",
  "/player": "Portal del Jugador",
  "/academy": "Academia",
  "/academy/results": "Resultados Academia",
  "/settings": "Configuración",
  "/onboarding": "Onboarding",
  "/admin": "Super Admin",
};

export function getFriendlyRouteLabel(normalizedPath: string): string {
  if (ROUTE_LABELS[normalizedPath]) return ROUTE_LABELS[normalizedPath];

  if (normalizedPath.startsWith("/matches/")) return "Detalle de Partido";
  if (normalizedPath.startsWith("/scouting/")) return "Scouting";
  if (normalizedPath.startsWith("/performance/")) return "Rendimiento Físico";
  if (normalizedPath.startsWith("/training/")) return "Entrenamientos";
  if (normalizedPath.startsWith("/players/")) return "Ficha de Jugador";
  if (normalizedPath.startsWith("/player/")) return "Portal del Jugador";
  if (normalizedPath.startsWith("/academy/")) return "Academia";
  if (normalizedPath.startsWith("/injuries/")) return "Fisioterapia";
  if (normalizedPath.startsWith("/settings/")) return "Configuración";

  const clean = normalizedPath.replace(/^\//, "").replace(/[-_/]/g, " ").trim();
  if (!clean) return "Inicio";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) {
    return `${mins}m ${String(secs).padStart(2, "0")}s`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h ${String(remMins).padStart(2, "0")}m`;
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}
