/**
 * Configurable medical area capabilities for `medical_director` and `physio`.
 * Stored per organization in `organizations.settings.medical_capabilities`.
 */

export type MedicalCapability =
  | "view_medical_notes"
  | "manage_injuries"
  | "validate_return_to_play"
  | "manage_physio_slots"
  | "send_staff_suggestions"
  | "view_team_loads"
  | "manage_body_composition";

export type MedicalRoleKey = "medical_director" | "physio";

export type MedicalCapabilitiesConfig = Record<
  MedicalRoleKey,
  Record<MedicalCapability, boolean>
>;

export const MEDICAL_CAPABILITY_META: Array<{
  key: MedicalCapability;
  label: string;
  description: string;
}> = [
  {
    key: "view_medical_notes",
    label: "Ver notas y diagnósticos médicos",
    description: "Acceso a la ficha clínica confidencial e historial de lesiones.",
  },
  {
    key: "manage_injuries",
    label: "Crear y editar bajas médicas",
    description: "Registrar nuevas lesiones y añadir partes o informes adjuntos.",
  },
  {
    key: "validate_return_to_play",
    label: "Dar alta médica y fases RTP",
    description: "Actualizar la fase de readaptación (1–4) y el alta competitiva.",
  },
  {
    key: "manage_physio_slots",
    label: "Gestionar agenda y turnos de camilla",
    description: "Abrir consultas, auto-asignar horarios y marcar jugadores tratados.",
  },
  {
    key: "send_staff_suggestions",
    label: "Enviar recomendaciones al cuerpo técnico",
    description: "Emitir avisos de limitación o carga hacia entrenador y prep. físico.",
  },
  {
    key: "view_team_loads",
    label: "Consultar cargas y wellness del equipo",
    description: "Ver el módulo de Rendimiento Físico (wellness, RPE y GPS).",
  },
  {
    key: "manage_body_composition",
    label: "Gestionar composición corporal (ISAK)",
    description: "Acceder y editar pliegues cutáneos y objetivos de % de grasa.",
  },
];

export const DEFAULT_MEDICAL_CAPABILITIES: MedicalCapabilitiesConfig = {
  medical_director: {
    view_medical_notes: true,
    manage_injuries: true,
    validate_return_to_play: true,
    manage_physio_slots: true,
    send_staff_suggestions: true,
    view_team_loads: true,
    manage_body_composition: true,
  },
  physio: {
    view_medical_notes: true,
    manage_injuries: true,
    validate_return_to_play: true,
    manage_physio_slots: true,
    send_staff_suggestions: true,
    view_team_loads: false,
    manage_body_composition: false,
  },
};

export function isMedicalRole(role?: string | null): role is MedicalRoleKey {
  return role === "medical_director" || role === "physio";
}

export function resolveMedicalCapabilities(
  orgSettings?: Record<string, any> | null
): MedicalCapabilitiesConfig {
  const saved = orgSettings?.medical_capabilities;
  const mergeRole = (roleKey: MedicalRoleKey): Record<MedicalCapability, boolean> => {
    const defaults = DEFAULT_MEDICAL_CAPABILITIES[roleKey];
    const override = saved?.[roleKey];
    if (!override || typeof override !== "object") {
      return { ...defaults };
    }
    const merged: Record<MedicalCapability, boolean> = { ...defaults };
    for (const meta of MEDICAL_CAPABILITY_META) {
      if (typeof override[meta.key] === "boolean") {
        merged[meta.key] = override[meta.key];
      }
    }
    return merged;
  };

  return {
    medical_director: mergeRole("medical_director"),
    physio: mergeRole("physio"),
  };
}

export function hasMedicalCapability(
  role: string | null | undefined,
  capability: MedicalCapability,
  orgSettings?: Record<string, any> | null
): boolean {
  if (!role) return false;
  if (role === "super_admin" || role === "club_admin") return true;
  if (isMedicalRole(role)) {
    return resolveMedicalCapabilities(orgSettings)[role][capability];
  }
  if (role === "player") return false;
  // Non-medical staff fallback: no access to confidential medical notes
  if (capability === "view_medical_notes") return false;
  return true;
}
