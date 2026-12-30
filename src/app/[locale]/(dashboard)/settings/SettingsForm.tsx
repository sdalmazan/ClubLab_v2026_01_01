"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  User,
  Key,
  Building2,
  UserCog,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  Palette,
  CalendarClock,
  Users,
  BookOpen,
  Activity,
  HeartPulse,
  Film,
  LogOut,
  Shield,
  ArrowRight,
} from "lucide-react";
import ImageAdjusterModal from "@/components/settings/ImageAdjusterModal";
import { PerformanceSettingsTab } from "@/components/settings/PerformanceSettingsTab";
import { TeamRolesSettingsTab } from "@/components/settings/TeamRolesSettingsTab";
import { VideoSettingsTab } from "@/components/settings/VideoSettingsTab";
import { VALIDATED_COLORS, findClosestValidatedColor } from "@/lib/colors";
import {
  canAccessSettingsTab,
  getAllowedSettingsTabs,
  getPerformanceSettingsMode,
  getRoleLabelEs,
  resolveSafeSettingsTab,
  type SettingsTabId,
} from "@/lib/settings/access";

function ColorPickerGrid({
  label,
  selectedColor,
  onChange,
}: {
  label: string;
  selectedColor: string;
  onChange: (hex: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [inputValue, setInputValue] = useState(selectedColor);

  const closestValidated = findClosestValidatedColor(selectedColor);
  const activeColor =
    VALIDATED_COLORS.find(
      (c) => c.hex.toLowerCase() === selectedColor.toLowerCase()
    ) ?? { name: "Personalizado", hex: selectedColor };

  const closestColorInfo = VALIDATED_COLORS.find(
    (c) => c.hex.toLowerCase() === closestValidated.toLowerCase()
  );

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);
    if (/^#[0-9A-Fa-f]{6}$/.test(val) || /^#[0-9A-Fa-f]{3}$/.test(val)) {
      onChange(val);
    }
  };

  const handleColorPickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);
    onChange(val);
  };

  return (
    <div className="space-y-1.5 relative w-full">
      <label className="text-xxs font-mono text-slate-400 uppercase tracking-wider flex items-center gap-2">
        {label}
        <span
          className="inline-block h-3 w-3 rounded-full border border-white/20"
          style={{ backgroundColor: selectedColor }}
        />
      </label>

      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-left text-xs font-medium text-slate-200 flex items-center justify-between hover:border-white/20 transition-colors cursor-pointer focus:outline-none"
      >
        <span className="flex items-center gap-2 truncate">
          <span
            className="h-3.5 w-3.5 rounded-full border border-white/20 shrink-0"
            style={{ backgroundColor: selectedColor }}
          />
          <span className="truncate font-mono text-[11px]">
            {activeColor.name} ({selectedColor})
          </span>
        </span>
        <ChevronDown
          className="h-3.5 w-3.5 text-slate-400 shrink-0 transition-transform duration-200"
          style={{ transform: open ? "rotate(180deg)" : "rotate(0deg)" }}
        />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 mt-1.5 w-72 rounded-xl border border-white/10 bg-slate-900 p-3.5 z-50 space-y-3">
            <div>
              <p className="text-xxs font-mono text-slate-400 uppercase tracking-wider mb-1.5">
                Color hexadecimal
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inputValue}
                  onChange={handleTextChange}
                  placeholder="#10b981"
                  className="flex-1 rounded-lg bg-slate-950 border border-white/10 px-3 py-1.5 text-xs font-mono text-white uppercase placeholder-slate-600 focus:outline-none focus:border-emerald-500/40"
                />
                <div className="relative h-8 w-8 rounded-lg overflow-hidden border border-white/10 shrink-0 cursor-pointer">
                  <input
                    type="color"
                    value={
                      selectedColor.startsWith("#") &&
                      (selectedColor.length === 4 || selectedColor.length === 7)
                        ? selectedColor
                        : "#10b981"
                    }
                    onChange={handleColorPickerChange}
                    className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                  />
                  <div className="h-full w-full" style={{ backgroundColor: selectedColor }} />
                </div>
              </div>
            </div>

            {closestValidated.toLowerCase() !== selectedColor.toLowerCase() && (
              <div className="rounded-lg bg-emerald-500/5 border border-emerald-500/20 p-2 flex items-start gap-2">
                <div
                  className="h-3.5 w-3.5 rounded-full border border-white/20 shrink-0 mt-0.5"
                  style={{ backgroundColor: closestValidated }}
                />
                <p className="text-xxs text-slate-300 leading-normal">
                  Contraste adaptado a <span className="font-mono text-emerald-300">{closestColorInfo?.name}</span> ({closestValidated}).
                </p>
              </div>
            )}

            <div>
              <p className="text-xxs font-mono text-slate-400 uppercase tracking-wider mb-1.5">
                Paleta validada
              </p>
              <div className="grid grid-cols-6 gap-1.5 max-h-[140px] overflow-y-auto pr-1">
                {VALIDATED_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => {
                      onChange(c.hex);
                      setInputValue(c.hex);
                      setOpen(false);
                    }}
                    title={c.name}
                    className={`h-7 w-7 rounded-lg border transition-transform hover:scale-105 cursor-pointer ${
                      c.hex.toLowerCase() === selectedColor.toLowerCase()
                        ? "border-white ring-1 ring-white/40"
                        : "border-white/10 hover:border-white/30"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const DEFAULT_CONCEPTS = [
  { key: "salida_balon", label: "Salida de Balón", category: "Fase Ofensiva" },
  { key: "progresion_canalizacion", label: "Progresión / Canalización", category: "Fase Ofensiva" },
  { key: "amplitud_profundidad", label: "Amplitud y Profundidad", category: "Fase Ofensiva" },
  { key: "juego_posicion", label: "Juego de Posición / Tercer Hombre", category: "Fase Ofensiva" },
  { key: "finalizacion", label: "Finalización / Ocupación del Área", category: "Fase Ofensiva" },
  { key: "bloque_alto", label: "Bloque Alto / Presión Alta", category: "Fase Defensiva" },
  { key: "bloque_medio", label: "Bloque Medio / Repliegue Medio", category: "Fase Defensiva" },
  { key: "bloque_bajo", label: "Bloque Bajo / Defensa de Área", category: "Fase Defensiva" },
  { key: "basculacion", label: "Basculación / Orientación de Ayuda", category: "Fase Defensiva" },
  { key: "vigilancias_defensivas", label: "Vigilancias Defensivas", category: "Fase Defensiva" },
  { key: "presion_tras_perdida", label: "Presión Tras Pérdida (PTP)", category: "Transición A-D" },
  { key: "repliegue_intensivo", label: "Repliegue Intensivo", category: "Transición A-D" },
  { key: "contraataque", label: "Contraataque / Transición Rápida", category: "Transición D-A" },
  { key: "asegurar_pase", label: "Asegurar Primer Pase / Conservación", category: "Transición D-A" },
  { key: "abp_ofensivo", label: "ABP Ofensivo", category: "ABP" },
  { key: "abp_defensivo", label: "ABP Defensivo", category: "ABP" },
];

const DEFAULT_MUSCLES = [
  { key: "isquiotibiales", label: "Isquiotibiales", zone: "Cadena Posterior" },
  { key: "gluteos", label: "Glúteos (Mayor y Medio)", zone: "Cadena Posterior" },
  { key: "triceps_sural", label: "Tríceps Sural (Gemelos y Sóleo)", zone: "Cadena Posterior" },
  { key: "cuadriceps", label: "Cuádriceps", zone: "Cadena Anterior" },
  { key: "core_zona_media", label: "Core / Zona Media", zone: "Cadena Anterior" },
  { key: "aductores", label: "Aductores / Pubis", zone: "Cadera-Ingle" },
  { key: "flexores_cadera", label: "Flexores de Cadera (Psóas Ilíaco)", zone: "Cadera-Ingle" },
  { key: "general_aerobico", label: "Resistencia Aeróbica (General)", zone: "General" },
  { key: "velocidad_sprint", label: "Velocidad / Sprint", zone: "General" },
  { key: "fuerza_explosiva", label: "Fuerza Explosiva / Salto", zone: "General" },
];

const DEFAULT_POSITIONS = [
  { key: "goalkeeper", label: "Portero", campogramaSlot: "goalkeeper" },
  { key: "left_back", label: "Lateral Izquierdo", campogramaSlot: "left_back" },
  { key: "left_center_back", label: "Central Izquierdo", campogramaSlot: "left_center_back" },
  { key: "right_center_back", label: "Central Derecho", campogramaSlot: "right_center_back" },
  { key: "right_back", label: "Lateral Derecho", campogramaSlot: "right_back" },
  { key: "defensive_midfielder", label: "Pivote", campogramaSlot: "defensive_midfielder" },
  { key: "playmaker_midfielder", label: "Interior", campogramaSlot: "playmaker_midfielder" },
  { key: "attacking_midfielder", label: "Mediapunta", campogramaSlot: "attacking_midfielder" },
  { key: "left_winger", label: "Extremo Izquierdo", campogramaSlot: "left_winger" },
  { key: "right_winger", label: "Extremo Derecho", campogramaSlot: "right_winger" },
  { key: "striker", label: "Delantero Centro", campogramaSlot: "striker" },
];

const DEFAULT_COORDINATES: Record<string, { x: number; y: number }> = {
  goalkeeper: { x: 50, y: 88 },
  left_back: { x: 15, y: 70 },
  left_center_back: { x: 35, y: 74 },
  right_center_back: { x: 65, y: 74 },
  right_back: { x: 85, y: 70 },
  defensive_midfielder: { x: 50, y: 56 },
  playmaker_midfielder: { x: 30, y: 44 },
  attacking_midfielder: { x: 70, y: 44 },
  left_winger: { x: 15, y: 25 },
  striker: { x: 50, y: 18 },
  right_winger: { x: 85, y: 25 },
};

const CAMPOGRAMA_SLOTS = [
  { key: "goalkeeper", num: 1, short: "POR" },
  { key: "left_back", num: 2, short: "LI" },
  { key: "left_center_back", num: 3, short: "DFC" },
  { key: "right_center_back", num: 4, short: "DFC" },
  { key: "right_back", num: 5, short: "LD" },
  { key: "defensive_midfielder", num: 6, short: "MCD" },
  { key: "playmaker_midfielder", num: 7, short: "MC" },
  { key: "attacking_midfielder", num: 8, short: "MCO" },
  { key: "left_winger", num: 9, short: "EI" },
  { key: "right_winger", num: 10, short: "ED" },
  { key: "striker", num: 11, short: "DC" },
];

interface SettingsFormProps {
  initialEmail: string;
  initialName: string;
  role: string;
  organizationName: string;
  organizationId?: string;
  organizationSettings?: Record<string, any>;
  initialTab?: SettingsTabId;
}

export function SettingsForm({
  initialEmail,
  initialName,
  role,
  organizationName,
  organizationId = "",
  organizationSettings = {},
  initialTab = "profile",
}: SettingsFormProps) {
  const router = useRouter();
  const allowedTabs = getAllowedSettingsTabs(role);
  const perfMode = getPerformanceSettingsMode(role);
  const canSeeBranding = canAccessSettingsTab(role, "branding");
  const canSeePlanning = canAccessSettingsTab(role, "planning");
  const canSeeRoles = canAccessSettingsTab(role, "roles");
  const canSeeMethodology = canAccessSettingsTab(role, "methodology");
  const canSeePerformance = canAccessSettingsTab(role, "performance");
  const canSeeVideo = canAccessSettingsTab(role, "video");
  const isSingleTab = allowedTabs.length === 1;

  const [activeTab, setActiveTab] = useState<SettingsTabId>(
    resolveSafeSettingsTab(role, initialTab)
  );

  // Account & Security states
  const [fullName, setFullName] = useState(initialName);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Org settings feedback
  const [orgSuccess, setOrgSuccess] = useState<string | null>(null);
  const [orgError, setOrgError] = useState<string | null>(null);
  const [orgLoading, setOrgLoading] = useState(false);

  // Branding states
  const [clubName, setClubName] = useState(organizationSettings?.club_name ?? "");
  const [clubLogoUrl, setClubLogoUrl] = useState(organizationSettings?.club_logo_url ?? "");
  const [clubPrimaryColor, setClubPrimaryColor] = useState(
    organizationSettings?.club_primary_color ?? "#10b981"
  );
  const [clubSecondaryColor, setClubSecondaryColor] = useState(
    organizationSettings?.club_secondary_color ?? "#22a06b"
  );
  const [clubJerseyStyle, setClubJerseyStyle] = useState(
    organizationSettings?.club_jersey_style ?? "solid"
  );
  const [homeColor, setHomeColor] = useState(
    organizationSettings?.pantone_home_color ??
      organizationSettings?.club_primary_color ??
      "#10b981"
  );
  const [rivalColor, setRivalColor] = useState(
    organizationSettings?.pantone_rival_color ?? "#3b82f6"
  );
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [selectedFileForAdjustment, setSelectedFileForAdjustment] = useState<File | null>(null);

  // Planning states
  const [defaultTrainingTime, setDefaultTrainingTime] = useState(
    organizationSettings?.default_training_time ?? "19:30"
  );
  const [checkinHours, setCheckinHours] = useState(
    organizationSettings?.default_checkin_hours_before ?? 8
  );
  const [checkinClose, setCheckinClose] = useState(
    organizationSettings?.default_checkin_close_mins_before ?? 15
  );
  const [checkoutDelay, setCheckoutDelay] = useState(
    organizationSettings?.default_checkout_mins_after ?? 30
  );
  const [checkoutClose, setCheckoutClose] = useState(
    organizationSettings?.default_checkout_close_hours_after ?? 16
  );
  const [filialTeams, setFilialTeams] = useState<string[]>(
    organizationSettings?.filial_teams ?? []
  );
  const [newFilialName, setNewFilialName] = useState("");
  const [alertsDefaultWarmup, setAlertsDefaultWarmup] = useState<string[]>(
    organizationSettings?.alerts_default_warmup ?? []
  );
  const [alertsDefaultCooldown, setAlertsDefaultCooldown] = useState<string[]>(
    organizationSettings?.alerts_default_cooldown ?? []
  );
  const [staffList, setStaffList] = useState<any[]>([]);

  // Methodology states
  const [inactiveDaysThreshold, setInactiveDaysThreshold] = useState(21);
  const [overuseWeeklyThreshold, setOveruseWeeklyThreshold] = useState(4);
  const [customConcepts, setCustomConcepts] = useState<any[]>(
    () => organizationSettings?.custom_tactical_concepts ?? DEFAULT_CONCEPTS
  );
  const [customMuscles, setCustomMuscles] = useState<any[]>(
    () => organizationSettings?.custom_muscle_groups ?? DEFAULT_MUSCLES
  );
  const [customPositions, setCustomPositions] = useState<any[]>(
    () => organizationSettings?.custom_positions ?? DEFAULT_POSITIONS
  );
  const [formationCoordinates, setFormationCoordinates] = useState<
    Record<string, { x: number; y: number }>
  >(() => organizationSettings?.formation_coordinates ?? DEFAULT_COORDINATES);
  const [newConceptLabel, setNewConceptLabel] = useState("");
  const [newConceptCategory, setNewConceptCategory] = useState("Fase Ofensiva");
  const [newMuscleLabel, setNewMuscleLabel] = useState("");
  const [newMuscleZone, setNewMuscleZone] = useState("General");
  const [newPositionLabel, setNewPositionLabel] = useState("");
  const [newPositionSlot, setNewPositionSlot] = useState("left_back");
  const [activeDragSlot, setActiveDragSlot] = useState<string | null>(null);
  const fieldRef = useRef<HTMLDivElement>(null);

  // Only load data required by the user's allowed tabs (zero wasted calls)
  useEffect(() => {
    if (!organizationId || !canSeePlanning) return;
    let active = true;
    fetch("/api/training/sessions/staff")
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (active && Array.isArray(data)) setStaffList(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [organizationId, canSeePlanning]);

  useEffect(() => {
    if (!organizationId || !canSeeMethodology) return;
    let active = true;
    const supabase = createClient();
    supabase
      .from("org_alert_settings")
      .select("concept_inactive_days_threshold, concept_overuse_weekly_threshold")
      .eq("organization_id", organizationId)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data) {
          setInactiveDaysThreshold(data.concept_inactive_days_threshold);
          setOveruseWeeklyThreshold(data.concept_overuse_weekly_threshold);
        }
      });
    return () => {
      active = false;
    };
  }, [organizationId, canSeeMethodology]);

  const tabMeta: Record<
    SettingsTabId,
    { label: string; subtitle: string; icon: React.ElementType }
  > = {
    profile: {
      label: "Cuenta y Seguridad",
      subtitle: "Datos y contraseña",
      icon: User,
    },
    branding: {
      label: "Marca e Interfaz",
      subtitle: "Escudo y colores",
      icon: Palette,
    },
    planning: {
      label: "Planificación",
      subtitle: "Horarios, campos y avisos",
      icon: CalendarClock,
    },
    roles: {
      label: "Usuarios y Roles",
      subtitle: "Personal y accesos",
      icon: Users,
    },
    methodology: {
      label: "Metodología",
      subtitle: "Conceptos y campograma",
      icon: BookOpen,
    },
    performance: {
      label:
        perfMode === "medical_director"
          ? "Área Médica"
          : perfMode === "physio_only"
          ? "Fisioterapia"
          : "Rendimiento Físico",
      subtitle:
        perfMode === "medical_director"
          ? "Turnos y permisos médicos"
          : perfMode === "physio_only"
          ? "Turnos de consulta"
          : "Tests, GPS y umbrales",
      icon: perfMode === "physio_only" || perfMode === "medical_director" ? HeartPulse : Activity,
    },
    video: {
      label: "Videoanálisis",
      subtitle: "Etiquetas y exportación",
      icon: Film,
    },
  };

  async function patchOrgSettings(settingsToUpdate: Record<string, any>) {
    const res = await fetch("/api/organization/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: organizationId || undefined,
        settingsToUpdate,
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      throw new Error(data.error || "Error al guardar los ajustes.");
    }
    return data;
  }

  const switchTab = (tab: SettingsTabId) => {
    setOrgError(null);
    setOrgSuccess(null);
    setActiveTab(tab);
  };

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  async function handleUpdateProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileSuccess(null);
    setProfileError(null);
    if (!fullName.trim()) {
      setProfileError("El nombre completo no puede estar vacío.");
      return;
    }
    setProfileLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({
      data: { full_name: fullName.trim() },
    });
    if (error) {
      setProfileError(error.message);
    } else {
      setProfileSuccess("Perfil actualizado con éxito.");
      router.refresh();
    }
    setProfileLoading(false);
  }

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordSuccess(null);
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Las contraseñas no coinciden.");
      return;
    }
    setPasswordLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      setPasswordError(error.message);
    } else {
      setPasswordSuccess("Contraseña actualizada con éxito.");
      setNewPassword("");
      setConfirmPassword("");
    }
    setPasswordLoading(false);
  }

  async function handleUploadProcessedLogo(blob: Blob) {
    setUploadingLogo(true);
    setOrgError(null);
    setOrgSuccess(null);

    try {
      const formData = new FormData();
      formData.append("file", blob, "logo.png");
      const res = await fetch("/api/clubs/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al subir el escudo");

      const newUrl = `${data.logoUrl}${data.logoUrl.includes("?") ? "&" : "?"}t=${Date.now()}`;
      setClubLogoUrl(newUrl);

      await patchOrgSettings({ club_logo_url: newUrl });
      setOrgSuccess("Escudo actualizado y guardado correctamente.");
      router.refresh();
    } catch (err: any) {
      setOrgError(err?.message || "Error al subir y guardar el escudo.");
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleSaveBranding(e: React.FormEvent) {
    e.preventDefault();
    setOrgError(null);
    setOrgSuccess(null);
    setOrgLoading(true);
    try {
      await patchOrgSettings({
        club_name: clubName.trim(),
        club_logo_url: clubLogoUrl.trim(),
        club_primary_color: clubPrimaryColor,
        club_secondary_color: clubSecondaryColor,
        club_jersey_style: clubJerseyStyle,
        pantone_home_color: homeColor,
        pantone_rival_color: rivalColor,
      });
      setOrgSuccess("Identidad de marca guardada con éxito.");
      router.refresh();
    } catch (err: any) {
      setOrgError(err?.message || "No se pudo guardar la marca.");
    } finally {
      setOrgLoading(false);
    }
  }

  async function handleSavePlanning(e: React.FormEvent) {
    e.preventDefault();
    setOrgError(null);
    setOrgSuccess(null);
    setOrgLoading(true);
    try {
      await patchOrgSettings({
        default_training_time: defaultTrainingTime.trim(),
        default_checkin_hours_before: Number(checkinHours),
        default_checkin_close_mins_before: Number(checkinClose),
        default_checkout_mins_after: Number(checkoutDelay),
        default_checkout_close_hours_after: Number(checkoutClose),
        filial_teams: filialTeams,
        alerts_default_warmup: alertsDefaultWarmup,
        alerts_default_cooldown: alertsDefaultCooldown,
      });

      // Sync filial teams into the real teams table when applicable
      const supabase = createClient();
      const { data: clubData } = await supabase
        .from("clubs")
        .select("id")
        .eq("organization_id", organizationId)
        .limit(1)
        .maybeSingle();

      if (clubData?.id && filialTeams.length > 0) {
        const { data: seasonData } = await supabase
          .from("seasons")
          .select("id")
          .eq("club_id", clubData.id)
          .eq("is_active", true)
          .limit(1)
          .maybeSingle();

        if (seasonData?.id) {
          const { data: existingTeams } = await supabase
            .from("teams")
            .select("name")
            .eq("club_id", clubData.id)
            .eq("season_id", seasonData.id);
          const existingNames = new Set(
            (existingTeams ?? []).map((t) => t.name.toLowerCase().trim())
          );

          for (const ft of filialTeams) {
            const cleanName = ft.trim();
            if (cleanName && !existingNames.has(cleanName.toLowerCase())) {
              await supabase.from("teams").insert({
                club_id: clubData.id,
                season_id: seasonData.id,
                name: cleanName,
                category: "Filial",
                gender: "male",
                color: "#10b981",
              });
            }
          }
        }
      }

      setOrgSuccess("Ajustes de planificación guardados con éxito.");
      router.refresh();
    } catch (err: any) {
      setOrgError(err?.message || "No se pudo guardar la planificación.");
    } finally {
      setOrgLoading(false);
    }
  }

  async function handleSaveMethodology(e: React.FormEvent) {
    e.preventDefault();
    setOrgError(null);
    setOrgSuccess(null);
    setOrgLoading(true);
    try {
      await patchOrgSettings({
        custom_tactical_concepts: customConcepts,
        custom_muscle_groups: customMuscles,
        custom_positions: customPositions,
        formation_coordinates: formationCoordinates,
      });

      const supabase = createClient();
      await supabase.from("org_alert_settings").upsert(
        {
          organization_id: organizationId,
          concept_inactive_days_threshold: Number(inactiveDaysThreshold),
          concept_overuse_weekly_threshold: Number(overuseWeeklyThreshold),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organization_id" }
      );

      setOrgSuccess("Ajustes metodológicos guardados con éxito.");
      router.refresh();
    } catch (err: any) {
      setOrgError(err?.message || "No se pudo guardar la metodología.");
    } finally {
      setOrgLoading(false);
    }
  }

  const addConcept = () => {
    if (!newConceptLabel.trim()) return;
    const key = newConceptLabel.trim().toLowerCase().replace(/[^a-z0-9]/g, "_");
    if (customConcepts.some((c) => c.key === key)) {
      setOrgError("Ya existe un concepto con una clave similar.");
      return;
    }
    setOrgError(null);
    setCustomConcepts([
      ...customConcepts,
      { key, label: newConceptLabel.trim(), category: newConceptCategory },
    ]);
    setNewConceptLabel("");
  };

  const addMuscle = () => {
    if (!newMuscleLabel.trim()) return;
    const key = newMuscleLabel.trim().toLowerCase().replace(/[^a-z0-9]/g, "_");
    if (customMuscles.some((m) => m.key === key)) {
      setOrgError("Ya existe un grupo muscular con una clave similar.");
      return;
    }
    setOrgError(null);
    setCustomMuscles([
      ...customMuscles,
      { key, label: newMuscleLabel.trim(), zone: newMuscleZone },
    ]);
    setNewMuscleLabel("");
  };

  const addPosition = () => {
    if (!newPositionLabel.trim()) return;
    const key = newPositionLabel.trim().toLowerCase().replace(/[^a-z0-9]/g, "_");
    if (customPositions.some((p) => p.key === key)) {
      setOrgError("Ya existe una posición con una clave similar.");
      return;
    }
    setOrgError(null);
    setCustomPositions([
      ...customPositions,
      { key, label: newPositionLabel.trim(), campogramaSlot: newPositionSlot },
    ]);
    setNewPositionLabel("");
  };

  const handlePointerDown = (slot: string, e: React.PointerEvent) => {
    e.preventDefault();
    setActiveDragSlot(slot);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!activeDragSlot || !fieldRef.current) return;
    const rect = fieldRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(0, Math.min(100, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    setFormationCoordinates((prev) => ({
      ...prev,
      [activeDragSlot]: { x, y },
    }));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setActiveDragSlot(null);
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  };

  const initials = (fullName || initialEmail || "U")
    .split("@")[0]
    .slice(0, 2)
    .toUpperCase();
  const roleLabel = getRoleLabelEs(role);

  const profileForms = (
    <div className="space-y-5">
      {/* Profile Details */}
      <div className="bg-slate-900 rounded-xl border border-white/10 p-5 space-y-4">
        <div className="flex items-center gap-3 border-b border-white/10 pb-3">
          <div className="p-2 rounded-lg bg-slate-950 border border-white/10 text-emerald-400">
            <User className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Detalles del perfil</h3>
            <p className="text-xs text-slate-400">Actualiza tu nombre visible en la plataforma</p>
          </div>
        </div>

        <form onSubmit={handleUpdateProfile} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xxs font-mono text-slate-400 uppercase tracking-wider">
                Correo electrónico
              </label>
              <input
                type="email"
                disabled
                value={initialEmail}
                className="w-full rounded-xl bg-slate-950/60 border border-white/5 px-3.5 py-2 text-xs text-slate-400 cursor-not-allowed focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-name"
                className="text-xxs font-mono text-slate-400 uppercase tracking-wider"
              >
                Nombre completo
              </label>
              <input
                id="settings-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-white/10 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/40 placeholder-slate-500"
                placeholder="Tu nombre completo"
              />
            </div>
          </div>

          {profileError && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          {profileSuccess && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{profileSuccess}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={profileLoading}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors disabled:opacity-60 cursor-pointer"
            >
              {profileLoading ? "Guardando..." : "Guardar cambios"}
            </button>
          </div>
        </form>
      </div>

      {/* Password Reset */}
      <div className="bg-slate-900 rounded-xl border border-white/10 p-5 space-y-4">
        <div className="flex items-center gap-3 border-b border-white/10 pb-3">
          <div className="p-2 rounded-lg bg-slate-950 border border-white/10 text-emerald-400">
            <Key className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Cambiar contraseña</h3>
            <p className="text-xs text-slate-400">Protege tu cuenta con una clave segura (mínimo 8 caracteres)</p>
          </div>
        </div>

        <form onSubmit={handleUpdatePassword} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="settings-new-password"
                className="text-xxs font-mono text-slate-400 uppercase tracking-wider"
              >
                Nueva contraseña
              </label>
              <input
                id="settings-new-password"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-white/10 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/40 placeholder-slate-600"
                placeholder="Mínimo 8 caracteres"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-confirm-password"
                className="text-xxs font-mono text-slate-400 uppercase tracking-wider"
              >
                Confirmar contraseña
              </label>
              <input
                id="settings-confirm-password"
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-white/10 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/40 placeholder-slate-600"
                placeholder="Repite la contraseña"
              />
            </div>
          </div>

          {passwordError && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}

          {passwordSuccess && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{passwordSuccess}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={passwordLoading}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors disabled:opacity-60 cursor-pointer"
            >
              {passwordLoading ? "Actualizando..." : "Actualizar contraseña"}
            </button>
          </div>
        </form>
      </div>

      {/* Player-specific quick links (clean, no club configuration exposure) */}
      {role === "player" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Link
            href="/player/profile"
            className="bg-slate-900 border border-white/10 hover:border-white/20 rounded-xl p-4 flex items-center justify-between gap-3 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-lg bg-slate-950 border border-white/10 text-emerald-400 shrink-0">
                <UserCog className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">Mi perfil deportivo</p>
                <p className="text-xxs text-slate-400 truncate">Dorsal, posición y datos físicos</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-slate-500 shrink-0" />
          </Link>

          <Link
            href="/player/profile/privacy"
            className="bg-slate-900 border border-white/10 hover:border-white/20 rounded-xl p-4 flex items-center justify-between gap-3 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-lg bg-slate-950 border border-white/10 text-sky-400 shrink-0">
                <Shield className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">Privacidad y datos</p>
                <p className="text-xxs text-slate-400 truncate">Consentimientos y exportación</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-slate-500 shrink-0" />
          </Link>
        </div>
      )}

      {/* Guided tutorial replay card */}
      <div className="bg-slate-900 border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-white">Tutorial guiado de inicio</p>
          <p className="text-xxs text-slate-400 mt-0.5">
            Repite el recorrido rápido por las secciones disponibles para tu perfil.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("clublab:open-tour"))}
          className="px-3.5 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-medium transition-colors cursor-pointer shrink-0"
        >
          Ver tutorial guiado
        </button>
      </div>
    </div>
  );

  // Clean single-column layout for players / single-tab profiles
  if (isSingleTab) {
    return (
      <div className="max-w-3xl space-y-5">
        <div className="bg-slate-900 border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 rounded-full bg-slate-950 border border-white/10 flex items-center justify-center text-emerald-400 font-mono font-semibold text-sm shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center flex-wrap gap-2">
                <h2 className="text-sm font-semibold text-white truncate">{fullName || "Usuario"}</h2>
                <span className="text-xxs font-mono uppercase px-2 py-0.5 rounded border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
                  {roleLabel}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                {initialEmail} · {organizationName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-medium text-rose-300 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            {signingOut ? "Saliendo..." : "Cerrar sesión"}
          </button>
        </div>

        {profileForms}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Mobile horizontal tab bar */}
      <div className="lg:hidden flex gap-1.5 overflow-x-auto pb-1">
        {allowedTabs.map((tabId) => {
          const meta = tabMeta[tabId];
          const Icon = meta.icon;
          const isActive = activeTab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => switchTab(tabId)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border cursor-pointer ${
                isActive
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  : "bg-slate-900 border-white/10 text-slate-400 hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              {meta.label}
            </button>
          );
        })}
      </div>

      {/* Desktop 2-pane workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
        {/* Left Navigation Sidebar */}
        <aside className="hidden lg:flex flex-col gap-4 lg:sticky lg:top-20">
          {/* Compact identity summary */}
          <div className="bg-slate-900 rounded-xl border border-white/10 p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-slate-950 border border-white/10 flex items-center justify-center text-emerald-400 font-mono font-semibold text-sm shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white truncate">
                  {fullName || "Usuario"}
                </h2>
                <p className="text-xxs text-slate-400 truncate">{initialEmail}</p>
              </div>
            </div>

            <div className="border-t border-white/10 pt-2.5 space-y-1.5 text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <UserCog className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">{roleLabel}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-400">
                <Building2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <span className="truncate">{organizationName}</span>
              </div>
            </div>
          </div>

          {/* Section Nav */}
          <nav className="bg-slate-900 rounded-xl border border-white/10 p-1.5 space-y-0.5">
            {allowedTabs.map((tabId) => {
              const meta = tabMeta[tabId];
              const Icon = meta.icon;
              const isActive = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => switchTab(tabId)}
                  className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                    isActive
                      ? "bg-emerald-500/10 text-white border border-emerald-500/20"
                      : "text-slate-400 hover:text-white hover:bg-white/[0.03] border border-transparent"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 mt-0.5 ${
                      isActive ? "text-emerald-400" : "text-slate-500"
                    }`}
                  />
                  <div className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      {meta.label}
                    </span>
                    <span className="block text-xxs text-slate-500 truncate mt-0.5">
                      {meta.subtitle}
                    </span>
                  </div>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-white/10 hover:border-rose-500/30 bg-slate-900 hover:bg-rose-500/10 py-2 text-xs text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            {signingOut ? "Cerrando sesión..." : "Cerrar sesión"}
          </button>
        </aside>

        {/* Right Content Workspace */}
        <div className="min-w-0 space-y-5">
          {activeTab === "profile" && profileForms}

          {/* Branding */}
          {activeTab === "branding" && canSeeBranding && organizationId && (
            <div className="bg-slate-900 rounded-xl border border-white/10 p-5 space-y-5">
              <div className="flex items-center gap-3 border-b border-white/10 pb-3">
                <div className="p-2 rounded-lg bg-slate-950 border border-white/10 text-emerald-400">
                  <Palette className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">Marca e interfaz del club</h3>
                  <p className="text-xs text-slate-400">Personaliza el escudo, nombre y colores corporativos</p>
                </div>
              </div>

              <form onSubmit={handleSaveBranding} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="club-name-input"
                      className="text-xxs font-mono text-slate-400 uppercase tracking-wider"
                    >
                      Nombre del club
                    </label>
                    <input
                      id="club-name-input"
                      type="text"
                      value={clubName}
                      onChange={(e) => setClubName(e.target.value)}
                      placeholder="Nombre oficial del club"
                      className="w-full rounded-xl bg-slate-950 border border-white/10 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/40 placeholder-slate-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xxs font-mono text-slate-400 uppercase tracking-wider block">
                      Escudo / logotipo
                    </label>
                    <div className="flex items-center gap-3 p-3 bg-slate-950 border border-white/10 rounded-xl">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white border border-white/10 p-1 overflow-hidden">
                        {clubLogoUrl ? (
                          <img src={clubLogoUrl} className="h-full w-full object-contain" alt="Escudo" />
                        ) : (
                          <Building2 className="h-5 w-5 text-slate-400" />
                        )}
                      </div>
                      <div className="flex-1 relative">
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) setSelectedFileForAdjustment(file);
                            e.target.value = "";
                          }}
                          disabled={uploadingLogo}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 disabled:cursor-not-allowed"
                        />
                        <button
                          type="button"
                          className="w-full rounded-lg border border-dashed border-white/20 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-3 py-2 transition-colors text-center"
                        >
                          {uploadingLogo ? "Subiendo..." : "Subir PNG / JPG / WEBP"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <h4 className="text-xxs font-mono text-slate-400 uppercase tracking-wider">
                    Colores corporativos y pizarra
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                    <ColorPickerGrid
                      label="Primario"
                      selectedColor={clubPrimaryColor}
                      onChange={setClubPrimaryColor}
                    />
                    <ColorPickerGrid
                      label="Secundario"
                      selectedColor={clubSecondaryColor}
                      onChange={setClubSecondaryColor}
                    />
                    <ColorPickerGrid
                      label="Local (pizarra)"
                      selectedColor={homeColor}
                      onChange={setHomeColor}
                    />
                    <ColorPickerGrid
                      label="Rival (pizarra)"
                      selectedColor={rivalColor}
                      onChange={setRivalColor}
                    />
                  </div>

                  <div className="space-y-1.5 pt-2 max-w-xs">
                    <label
                      htmlFor="settings-jersey-style"
                      className="text-xxs font-mono text-slate-400 uppercase tracking-wider block"
                    >
                      Estilo de camiseta
                    </label>
                    <select
                      id="settings-jersey-style"
                      value={clubJerseyStyle}
                      onChange={(e) => setClubJerseyStyle(e.target.value)}
                      className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none cursor-pointer"
                    >
                      <option value="solid">Liso / Sólido</option>
                      <option value="striped_vertical">Rayas Verticales</option>
                      <option value="striped_horizontal">Rayas Horizontales</option>
                      <option value="halves">Mitad y Mitad</option>
                      <option value="cross">Con Cruz</option>
                    </select>
                  </div>
                </div>

                {orgError && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{orgError}</span>
                  </div>
                )}

                {orgSuccess && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{orgSuccess}</span>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={orgLoading}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {orgLoading ? "Guardando..." : "Guardar marca"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Planning */}
          {activeTab === "planning" && canSeePlanning && organizationId && (
            <div className="bg-slate-900 rounded-xl border border-white/10 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-slate-950 border border-white/10 text-emerald-400">
                    <CalendarClock className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">Planificación y equipo</h3>
                    <p className="text-xs text-slate-400">Horarios, ventanas de check-in/out, filiales y alertas</p>
                  </div>
                </div>
                <Link
                  href="/settings/facilities"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 hover:border-white/20 bg-slate-950 hover:bg-slate-800 text-white text-xs font-medium px-3 py-2 transition-colors"
                >
                  <Building2 className="h-3.5 w-3.5 text-emerald-400" />
                  Instalaciones y campos
                </Link>
              </div>

              <form onSubmit={handleSavePlanning} className="space-y-5">
                <div className="max-w-xs space-y-1.5">
                  <label
                    htmlFor="settings-training-time"
                    className="text-xxs font-mono text-slate-400 uppercase tracking-wider"
                  >
                    Horario habitual de entrenamiento
                  </label>
                  <input
                    id="settings-training-time"
                    type="time"
                    required
                    value={defaultTrainingTime}
                    onChange={(e) => setDefaultTrainingTime(e.target.value)}
                    className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-emerald-500/40"
                  />
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <h4 className="text-xxs font-mono text-slate-400 uppercase tracking-wider">
                    Ventanas de check-in y check-out
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="settings-checkin-hours" className="text-xs text-slate-300">
                        Envío check-in
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          id="settings-checkin-hours"
                          type="number"
                          min="1"
                          max="48"
                          required
                          value={checkinHours}
                          onChange={(e) => setCheckinHours(Number(e.target.value))}
                          className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500/40"
                        />
                        <span className="text-xxs text-slate-500 font-mono">h</span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="settings-checkin-close" className="text-xs text-slate-300">
                        Cierre check-in
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          id="settings-checkin-close"
                          type="number"
                          min="1"
                          max="180"
                          required
                          value={checkinClose}
                          onChange={(e) => setCheckinClose(Number(e.target.value))}
                          className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500/40"
                        />
                        <span className="text-xxs text-slate-500 font-mono">m</span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="settings-checkout-delay" className="text-xs text-slate-300">
                        Envío check-out
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          id="settings-checkout-delay"
                          type="number"
                          min="1"
                          max="120"
                          required
                          value={checkoutDelay}
                          onChange={(e) => setCheckoutDelay(Number(e.target.value))}
                          className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500/40"
                        />
                        <span className="text-xxs text-slate-500 font-mono">m</span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="settings-checkout-close" className="text-xs text-slate-300">
                        Cierre check-out
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          id="settings-checkout-close"
                          type="number"
                          min="1"
                          max="48"
                          required
                          value={checkoutClose}
                          onChange={(e) => setCheckoutClose(Number(e.target.value))}
                          className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500/40"
                        />
                        <span className="text-xxs text-slate-500 font-mono">h</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <h4 className="text-xxs font-mono text-slate-400 uppercase tracking-wider">
                    Equipos filiales / reservas
                  </h4>
                  <div className="flex gap-2 max-w-md">
                    <input
                      type="text"
                      placeholder="Ej. Juvenil A, Filial..."
                      value={newFilialName}
                      onChange={(e) => setNewFilialName(e.target.value)}
                      className="flex-1 rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/40"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = newFilialName.trim();
                        if (clean && !filialTeams.includes(clean)) {
                          setFilialTeams([...filialTeams, clean]);
                          setNewFilialName("");
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white text-xs font-medium cursor-pointer"
                    >
                      Añadir
                    </button>
                  </div>
                  {filialTeams.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {filialTeams.map((team) => (
                        <span
                          key={team}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs"
                        >
                          {team}
                          <button
                            type="button"
                            onClick={() => setFilialTeams(filialTeams.filter((t) => t !== team))}
                            className="hover:text-white cursor-pointer"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <h4 className="text-xxs font-mono text-slate-400 uppercase tracking-wider">
                    Alertas de planificación por defecto
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-300">Calentamiento (Bloque 1)</label>
                      <div className="max-h-36 overflow-y-auto border border-white/10 rounded-xl p-3 bg-slate-950 space-y-2">
                        {staffList.length === 0 ? (
                          <p className="text-slate-500 text-xs italic">Sin personal disponible.</p>
                        ) : (
                          staffList.map((member) => (
                            <label
                              key={member.id}
                              className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer hover:text-white"
                            >
                              <input
                                type="checkbox"
                                checked={alertsDefaultWarmup.includes(member.id)}
                                onChange={(e) =>
                                  setAlertsDefaultWarmup((prev) =>
                                    e.target.checked
                                      ? [...prev, member.id]
                                      : prev.filter((id) => id !== member.id)
                                  )
                                }
                                className="rounded border-slate-700 bg-slate-900 text-emerald-500"
                              />
                              <span>
                                {member.name}{" "}
                                <span className="text-xxs text-slate-500">({getRoleLabelEs(member.role)})</span>
                              </span>
                            </label>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-300">Vuelta a la calma (Bloque 3)</label>
                      <div className="max-h-36 overflow-y-auto border border-white/10 rounded-xl p-3 bg-slate-950 space-y-2">
                        {staffList.length === 0 ? (
                          <p className="text-slate-500 text-xs italic">Sin personal disponible.</p>
                        ) : (
                          staffList.map((member) => (
                            <label
                              key={member.id}
                              className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer hover:text-white"
                            >
                              <input
                                type="checkbox"
                                checked={alertsDefaultCooldown.includes(member.id)}
                                onChange={(e) =>
                                  setAlertsDefaultCooldown((prev) =>
                                    e.target.checked
                                      ? [...prev, member.id]
                                      : prev.filter((id) => id !== member.id)
                                  )
                                }
                                className="rounded border-slate-700 bg-slate-900 text-emerald-500"
                              />
                              <span>
                                {member.name}{" "}
                                <span className="text-xxs text-slate-500">({getRoleLabelEs(member.role)})</span>
                              </span>
                            </label>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {orgError && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{orgError}</span>
                  </div>
                )}

                {orgSuccess && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{orgSuccess}</span>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={orgLoading}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {orgLoading ? "Guardando..." : "Guardar planificación"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Users & Roles */}
          {activeTab === "roles" && canSeeRoles && organizationId && (
            <div className="bg-slate-900 rounded-xl border border-white/10 p-5">
              <TeamRolesSettingsTab organizationId={organizationId} />
            </div>
          )}

          {/* Methodology */}
          {activeTab === "methodology" && canSeeMethodology && organizationId && (
            <div className="bg-slate-900 rounded-xl border border-white/10 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-slate-950 border border-white/10 text-emerald-400">
                    <BookOpen className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">Metodología y modelo de juego</h3>
                    <p className="text-xs text-slate-400">Alertas metodológicas, conceptos, grupos musculares y campograma</p>
                  </div>
                </div>
              </div>

              <form onSubmit={handleSaveMethodology} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="inactive-days-threshold"
                      className="text-xxs font-mono text-slate-400 uppercase tracking-wider"
                    >
                      Inactividad de concepto (días)
                    </label>
                    <input
                      id="inactive-days-threshold"
                      type="number"
                      min="7"
                      max="60"
                      value={inactiveDaysThreshold}
                      onChange={(e) => setInactiveDaysThreshold(Number(e.target.value))}
                      className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="overuse-weekly-threshold"
                      className="text-xxs font-mono text-slate-400 uppercase tracking-wider"
                    >
                      Límite de uso semanal
                    </label>
                    <input
                      id="overuse-weekly-threshold"
                      type="number"
                      min="1"
                      max="10"
                      value={overuseWeeklyThreshold}
                      onChange={(e) => setOveruseWeeklyThreshold(Number(e.target.value))}
                      className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500/40"
                    />
                  </div>
                </div>

                {/* Concepts & Muscles */}
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 border-t border-white/10 pt-4">
                  <div className="space-y-3 bg-slate-950 p-4 border border-white/10 rounded-xl">
                    <span className="block text-xxs font-mono text-slate-300 uppercase tracking-wider">
                      Conceptos tácticos ({customConcepts.length})
                    </span>
                    <div className="space-y-1 max-h-52 overflow-y-auto pr-1">
                      {customConcepts.map((c) => (
                        <div
                          key={c.key}
                          className="flex items-center justify-between p-2 rounded-lg bg-slate-900 border border-white/5 text-xs"
                        >
                          <div>
                            <span className="font-medium text-white block">{c.label}</span>
                            <span className="text-xxs text-slate-500 font-mono">{c.category}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setCustomConcepts(customConcepts.filter((x) => x.key !== c.key))}
                            className="text-slate-500 hover:text-rose-400 px-1.5 cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                      <input
                        type="text"
                        placeholder="Nuevo concepto..."
                        value={newConceptLabel}
                        onChange={(e) => setNewConceptLabel(e.target.value)}
                        className="flex-1 min-w-[120px] rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                      />
                      <select
                        value={newConceptCategory}
                        onChange={(e) => setNewConceptCategory(e.target.value)}
                        className="rounded-lg bg-slate-900 border border-white/10 px-2 py-1.5 text-xs text-white cursor-pointer"
                      >
                        <option value="Fase Ofensiva">Ofensivo</option>
                        <option value="Fase Defensiva">Defensivo</option>
                        <option value="Transición A-D">Trans. A-D</option>
                        <option value="Transición D-A">Trans. D-A</option>
                        <option value="ABP">ABP</option>
                      </select>
                      <button
                        type="button"
                        onClick={addConcept}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3 bg-slate-950 p-4 border border-white/10 rounded-xl">
                    <span className="block text-xxs font-mono text-slate-300 uppercase tracking-wider">
                      Grupos musculares ({customMuscles.length})
                    </span>
                    <div className="space-y-1 max-h-52 overflow-y-auto pr-1">
                      {customMuscles.map((m) => (
                        <div
                          key={m.key}
                          className="flex items-center justify-between p-2 rounded-lg bg-slate-900 border border-white/5 text-xs"
                        >
                          <div>
                            <span className="font-medium text-white block">{m.label}</span>
                            <span className="text-xxs text-slate-500 font-mono">{m.zone}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setCustomMuscles(customMuscles.filter((x) => x.key !== m.key))}
                            className="text-slate-500 hover:text-rose-400 px-1.5 cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                      <input
                        type="text"
                        placeholder="Nuevo grupo muscular..."
                        value={newMuscleLabel}
                        onChange={(e) => setNewMuscleLabel(e.target.value)}
                        className="flex-1 min-w-[120px] rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                      />
                      <select
                        value={newMuscleZone}
                        onChange={(e) => setNewMuscleZone(e.target.value)}
                        className="rounded-lg bg-slate-900 border border-white/10 px-2 py-1.5 text-xs text-white cursor-pointer"
                      >
                        <option value="Cadena Posterior">Cad. Posterior</option>
                        <option value="Cadena Anterior">Cad. Anterior</option>
                        <option value="Cadera-Ingle">Cadera-Ingle</option>
                        <option value="General">General</option>
                      </select>
                      <button
                        type="button"
                        onClick={addMuscle}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                {/* Positions & Campograma */}
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 border-t border-white/10 pt-4">
                  <div className="xl:col-span-2 space-y-3 bg-slate-950 p-4 border border-white/10 rounded-xl">
                    <span className="block text-xxs font-mono text-slate-300 uppercase tracking-wider">
                      Posiciones de la plantilla ({customPositions.length})
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                      {customPositions.map((p, index) => (
                        <div
                          key={p.key}
                          className="flex flex-col gap-2 p-3 rounded-lg bg-slate-900 border border-white/5 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xxs text-slate-500 font-mono uppercase">
                              Pos. #{index + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCustomPositions(customPositions.filter((x) => x.key !== p.key))}
                              className="text-slate-500 hover:text-rose-400 px-1 cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                          <input
                            type="text"
                            value={p.label}
                            onChange={(e) => {
                              const updated = [...customPositions];
                              updated[index] = { ...p, label: e.target.value };
                              setCustomPositions(updated);
                            }}
                            className="w-full rounded-lg bg-slate-950 border border-white/10 px-2.5 py-1 text-xs text-white focus:outline-none"
                          />
                          <select
                            value={p.campogramaSlot}
                            onChange={(e) => {
                              const updated = [...customPositions];
                              updated[index] = { ...p, campogramaSlot: e.target.value };
                              setCustomPositions(updated);
                            }}
                            className="w-full rounded-lg bg-slate-950 border border-white/10 px-2 py-1 text-xs text-white cursor-pointer"
                          >
                            {CAMPOGRAMA_SLOTS.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.short} — {s.key}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-white/10">
                      <input
                        type="text"
                        placeholder="Nueva posición (ej. Carrilero)..."
                        value={newPositionLabel}
                        onChange={(e) => setNewPositionLabel(e.target.value)}
                        className="flex-1 rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                      />
                      <select
                        value={newPositionSlot}
                        onChange={(e) => setNewPositionSlot(e.target.value)}
                        className="rounded-lg bg-slate-900 border border-white/10 px-2 py-1.5 text-xs text-white cursor-pointer"
                      >
                        {CAMPOGRAMA_SLOTS.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.short}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={addPosition}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                      >
                        Añadir
                      </button>
                    </div>
                  </div>

                  {/* Interactive Pitch */}
                  <div className="bg-slate-950 p-4 border border-white/10 rounded-xl flex flex-col gap-2.5">
                    <span className="block text-xxs font-mono text-slate-300 uppercase tracking-wider">
                      Distribución táctica (1–11)
                    </span>
                    <p className="text-xxs text-slate-500">
                      Arrastra los dorsales sobre el campo para ajustar las coordenadas del sistema base.
                    </p>
                    <div
                      ref={fieldRef}
                      onPointerMove={handlePointerMove}
                      className="relative w-full aspect-[3/4] border border-emerald-800/40 rounded-lg overflow-hidden select-none touch-none"
                      style={{
                        backgroundImage:
                          "linear-gradient(to bottom, rgba(16, 44, 27, 0.98), rgba(6, 27, 14, 0.98))",
                      }}
                    >
                      <div className="absolute inset-3 border border-white/10 rounded pointer-events-none">
                        <div className="absolute top-1/2 left-0 right-0 h-px bg-white/10" />
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-14 h-14 border border-white/10 rounded-full" />
                        <div className="absolute top-0 left-1/5 right-1/5 h-10 border-b border-x border-white/10" />
                        <div className="absolute bottom-0 left-1/5 right-1/5 h-10 border-t border-x border-white/10" />
                      </div>
                      {CAMPOGRAMA_SLOTS.map((slot) => {
                        const coord = formationCoordinates[slot.key] ?? { x: 50, y: 50 };
                        const isDragging = activeDragSlot === slot.key;
                        return (
                          <div
                            key={slot.key}
                            onPointerDown={(e) => handlePointerDown(slot.key, e)}
                            onPointerUp={handlePointerUp}
                            className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-grab active:cursor-grabbing z-10"
                            style={{ left: `${coord.x}%`, top: `${coord.y}%`, touchAction: "none" }}
                          >
                            <div
                              className={`h-6 w-6 rounded-full border flex items-center justify-center text-xxs font-mono font-semibold text-white transition-transform ${
                                isDragging
                                  ? "bg-amber-500 border-white scale-110"
                                  : "bg-emerald-600 border-white/80"
                              }`}
                            >
                              {slot.num}
                            </div>
                            <span className="mt-0.5 text-[9px] font-mono text-white bg-slate-950/90 border border-white/10 px-1 rounded leading-none">
                              {slot.short}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {orgError && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{orgError}</span>
                  </div>
                )}

                {orgSuccess && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{orgSuccess}</span>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={orgLoading}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {orgLoading ? "Guardando..." : "Guardar metodología"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Performance / Medical / Physio */}
          {activeTab === "performance" && canSeePerformance && (
            <PerformanceSettingsTab
              mode={perfMode}
              userRole={role}
              initialSettings={organizationSettings}
            />
          )}

          {/* Video */}
          {activeTab === "video" && canSeeVideo && organizationId && (
            <VideoSettingsTab
              initialSettings={organizationSettings?.video_settings}
              onSave={async (newSettings) => {
                await patchOrgSettings({ video_settings: newSettings });
                router.refresh();
              }}
            />
          )}
        </div>
      </div>

      {selectedFileForAdjustment && (
        <ImageAdjusterModal
          file={selectedFileForAdjustment}
          onClose={() => setSelectedFileForAdjustment(null)}
          onConfirm={async (blob) => {
            await handleUploadProcessedLogo(blob);
            setSelectedFileForAdjustment(null);
          }}
        />
      )}
    </div>
  );
}
