/**
 * Single source of truth for role-based settings access and key allowlists.
 * Ensures each profile sees and modifies ONLY the configuration relevant to its role.
 */

export type SettingsTabId =
  | "profile"
  | "branding"
  | "planning"
  | "roles"
  | "methodology"
  | "performance"
  | "video";

export type PerformanceSettingsMode = "full" | "medical_director" | "physio_only" | "none";

export const ROLE_LABELS_ES: Record<string, string> = {
  super_admin: "Super Administrador",
  club_admin: "Administrador de Club",
  academy_director: "Director de Cantera",
  academy_coordinator: "Coordinador de Cantera",
  sporting_director: "Director Deportivo",
  head_coach: "Primer Entrenador",
  coach: "Entrenador",
  physical_coach: "Preparador Físico",
  medical_director: "Director Médico",
  physio: "Fisioterapeuta",
  player: "Jugador",
};

export function getRoleLabelEs(role?: string | null): string {
  if (!role) return "Sin asignar";
  return ROLE_LABELS_ES[role] || role;
}

const ROLE_SETTINGS_TABS: Record<string, SettingsTabId[]> = {
  super_admin: ["profile", "branding", "planning", "roles", "methodology", "performance", "video"],
  club_admin: ["profile", "branding", "planning", "roles", "methodology", "performance", "video"],
  academy_director: ["profile", "planning", "roles", "methodology"],
  academy_coordinator: ["profile", "planning", "methodology"],
  head_coach: ["profile", "planning", "methodology", "performance", "video"],
  coach: ["profile", "performance", "video"],
  physical_coach: ["profile", "performance"],
  medical_director: ["profile", "performance"],
  physio: ["profile", "performance"],
  sporting_director: ["profile", "video"],
  player: ["profile"],
};

export function getAllowedSettingsTabs(role: string): SettingsTabId[] {
  return ROLE_SETTINGS_TABS[role] ?? ["profile"];
}

export function canAccessSettingsTab(role: string, tab: SettingsTabId): boolean {
  return getAllowedSettingsTabs(role).includes(tab);
}

export function getPerformanceSettingsMode(role: string): PerformanceSettingsMode {
  if (role === "medical_director") return "medical_director";
  if (role === "physio") return "physio_only";
  if (
    role === "super_admin" ||
    role === "club_admin" ||
    role === "head_coach" ||
    role === "coach" ||
    role === "physical_coach"
  ) {
    return "full";
  }
  return "none";
}

export function resolveSafeSettingsTab(
  role: string,
  requestedTab?: string | null
): SettingsTabId {
  if (!requestedTab) return "profile";
  const mapped = requestedTab === "video_pack" ? "video" : requestedTab;
  const candidate = mapped as SettingsTabId;
  return canAccessSettingsTab(role, candidate) ? candidate : "profile";
}

// ============================================================
// STRICT SETTING KEY ALLOWLISTS
// ============================================================

export const BRANDING_KEYS = [
  "club_name",
  "club_logo_url",
  "club_primary_color",
  "club_secondary_color",
  "club_jersey_style",
  "pantone_home_color",
  "pantone_rival_color",
] as const;

export const PLANNING_KEYS = [
  "default_training_time",
  "default_checkin_hours_before",
  "default_checkin_close_mins_before",
  "default_checkout_mins_after",
  "default_checkout_close_hours_after",
  "filial_teams",
  "alerts_default_warmup",
  "alerts_default_cooldown",
  "default_facility_id",
  "training_settings",
] as const;

export const METHODOLOGY_KEYS = [
  "custom_tactical_concepts",
  "custom_muscle_groups",
  "custom_positions",
  "formation_coordinates",
  "methodology_settings",
] as const;

export const PERFORMANCE_FULL_KEYS = [
  "is_gps_enabled",
  "gps_enabled",
  "gps_provider",
  "performance_thresholds",
  "performance_rules",
  "pitch_corners",
  "default_physio_slot_min",
  "performance_routines",
  "testing_settings",
] as const;

export const PHYSIO_KEYS = ["default_physio_slot_min"] as const;

export const MEDICAL_CAPABILITIES_KEYS = ["medical_capabilities"] as const;

export const VIDEO_KEYS = [
  "video_settings",
  "video_tags",
  "video_descriptors",
] as const;

export const ADMIN_EXTRA_KEYS = [
  "scouting",
  "alerts_settings",
  "whatsapp_settings",
  "onboarding_completed",
] as const;

export function getWritableSettingKeysForRole(role: string): Set<string> {
  const keys = new Set<string>();
  const tabs = getAllowedSettingsTabs(role);

  if (tabs.includes("branding")) {
    BRANDING_KEYS.forEach((k) => keys.add(k));
  }
  if (tabs.includes("planning")) {
    PLANNING_KEYS.forEach((k) => keys.add(k));
  }
  if (tabs.includes("methodology")) {
    METHODOLOGY_KEYS.forEach((k) => keys.add(k));
  }
  if (tabs.includes("performance")) {
    const mode = getPerformanceSettingsMode(role);
    if (mode === "full") {
      PERFORMANCE_FULL_KEYS.forEach((k) => keys.add(k));
    } else if (mode === "medical_director") {
      PHYSIO_KEYS.forEach((k) => keys.add(k));
      MEDICAL_CAPABILITIES_KEYS.forEach((k) => keys.add(k));
    } else if (mode === "physio_only") {
      PHYSIO_KEYS.forEach((k) => keys.add(k));
    }
  }
  if (tabs.includes("video")) {
    VIDEO_KEYS.forEach((k) => keys.add(k));
  }
  if (role === "super_admin" || role === "club_admin") {
    ADMIN_EXTRA_KEYS.forEach((k) => keys.add(k));
    MEDICAL_CAPABILITIES_KEYS.forEach((k) => keys.add(k));
  }

  return keys;
}

export function getReadableSettingKeysForRole(role: string): Set<string> {
  if (role === "player" || !ROLE_SETTINGS_TABS[role]) {
    return new Set<string>();
  }

  // Writable keys are always readable by the same role.
  const keys = getWritableSettingKeysForRole(role);

  // Read-only operational flags that staff dashboards/views consume safely
  keys.add("is_gps_enabled");
  keys.add("gps_enabled");
  keys.add("gps_provider");
  keys.add("default_physio_slot_min");
  keys.add("medical_capabilities");

  return keys;
}

export function filterOrganizationSettingsForRole(
  role: string,
  rawSettings: Record<string, any> | null | undefined
): Record<string, any> {
  if (!rawSettings || typeof rawSettings !== "object") return {};
  const allowed = getReadableSettingKeysForRole(role);
  if (allowed.size === 0) return {};

  const filtered: Record<string, any> = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(rawSettings, key) && rawSettings[key] !== undefined) {
      filtered[key] = rawSettings[key];
    }
  }
  return filtered;
}
