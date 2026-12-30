"use client";

import { useState, useEffect } from "react";
import { DEFAULT_PERFORMANCE_THRESHOLDS, DEFAULT_PERFORMANCE_RULES } from "@/lib/performance/ruleEngine";
import type { PerformanceThresholds, PerformanceRule } from "@/types/performance";
import type { PerformanceSettingsMode } from "@/lib/settings/access";
import {
  DEFAULT_MEDICAL_CAPABILITIES,
  MEDICAL_CAPABILITY_META,
  resolveMedicalCapabilities,
  type MedicalCapabilitiesConfig,
  type MedicalCapability,
  type MedicalRoleKey,
} from "@/lib/permissions/medicalCapabilities";
import {
  Sliders,
  ShieldCheck,
  Save,
  CheckCircle2,
  Zap,
  Radio,
  ToggleRight,
  ToggleLeft,
  Plus,
  Trash2,
  AlertCircle,
  Activity,
  HeartPulse,
  MapPin,
  Compass,
  Scale,
} from "lucide-react";

interface PhysicalTestItem {
  id: string;
  name: string;
  category: string | null;
  unit: string | null;
  higher_is_better: boolean;
  is_active: boolean;
  description?: string | null;
}

interface PerformanceSettingsTabProps {
  mode?: PerformanceSettingsMode;
  userRole?: string;
  initialSettings?: Record<string, any>;
}

function mergeRules(saved: any): PerformanceRule[] {
  if (!Array.isArray(saved) || saved.length === 0) return DEFAULT_PERFORMANCE_RULES;
  const enabledMap = new Map<string, boolean>();
  for (const r of saved) {
    if (r?.id && typeof r.is_enabled === "boolean") {
      enabledMap.set(String(r.id), r.is_enabled);
    }
  }
  return DEFAULT_PERFORMANCE_RULES.map((rule) =>
    enabledMap.has(rule.id) ? { ...rule, is_enabled: enabledMap.get(rule.id)! } : rule
  );
}

export function PerformanceSettingsTab({
  mode = "full",
  userRole = "",
  initialSettings,
}: PerformanceSettingsTabProps) {
  const isPhysioOnly = mode === "physio_only";
  const isMedicalDirectorMode = mode === "medical_director";
  const canManageMedicalCapabilities =
    isMedicalDirectorMode || userRole === "club_admin" || userRole === "super_admin";

  const [medicalCapabilities, setMedicalCapabilities] = useState<MedicalCapabilitiesConfig>(() =>
    resolveMedicalCapabilities(initialSettings)
  );

  const [thresholds, setThresholds] = useState<PerformanceThresholds>(() => ({
    ...DEFAULT_PERFORMANCE_THRESHOLDS,
    ...(initialSettings?.performance_thresholds || {}),
  }));
  const [rules, setRules] = useState<PerformanceRule[]>(() =>
    mergeRules(initialSettings?.performance_rules)
  );
  const [gpsEnabled, setGpsEnabled] = useState<boolean>(() =>
    initialSettings?.is_gps_enabled !== undefined ? Boolean(initialSettings.is_gps_enabled) : true
  );
  const [gpsProvider, setGpsProvider] = useState<string>(() => {
    if (initialSettings?.gps_provider) return String(initialSettings.gps_provider);
    if (typeof window !== "undefined") {
      return localStorage.getItem("cl_gps_provider") || "catapult";
    }
    return "catapult";
  });
  const [defaultPhysioSlotMin, setDefaultPhysioSlotMin] = useState<number>(() => {
    if (initialSettings?.default_physio_slot_min != null) {
      return Number(initialSettings.default_physio_slot_min);
    }
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("cl_default_physio_slot_min");
      if (saved) return Number(saved);
    }
    return 10;
  });

  // Stadium pitch GPS corners P1 and P2 (empty until club configures them)
  const [pitchP1Lat, setPitchP1Lat] = useState<string>(
    () => String(initialSettings?.pitch_corners?.p1_lat ?? "")
  );
  const [pitchP1Lon, setPitchP1Lon] = useState<string>(
    () => String(initialSettings?.pitch_corners?.p1_lon ?? "")
  );
  const [pitchP2Lat, setPitchP2Lat] = useState<string>(
    () => String(initialSettings?.pitch_corners?.p2_lat ?? "")
  );
  const [pitchP2Lon, setPitchP2Lon] = useState<string>(
    () => String(initialSettings?.pitch_corners?.p2_lon ?? "")
  );

  const parseCoordStr = (val: string | number) => {
    if (val === null || val === undefined || String(val).trim() === "") return NaN;
    return parseFloat(String(val).trim().replace(",", "."));
  };

  const p1LatN = parseCoordStr(pitchP1Lat);
  const p1LonN = parseCoordStr(pitchP1Lon);
  const p2LatN = parseCoordStr(pitchP2Lat);
  const p2LonN = parseCoordStr(pitchP2Lon);
  const hasValidCorners =
    !isNaN(p1LatN) && !isNaN(p1LonN) && !isNaN(p2LatN) && !isNaN(p2LonN);

  let computedLengthM = 0;
  let computedWidthM = 0;
  if (hasValidCorners) {
    const latC = (p1LatN + p2LatN) / 2;
    const earthR = 6371000;
    const latCRad = (latC * Math.PI) / 180;
    const dLonM = (p2LonN - p1LonN) * (Math.PI / 180) * earthR * Math.cos(latCRad);
    const dLatM = (p2LatN - p1LatN) * (Math.PI / 180) * earthR;
    const absLonM = Math.abs(dLonM);
    const absLatM = Math.abs(dLatM);
    computedLengthM = Math.round(Math.max(absLonM, absLatM) * 10) / 10;
    computedWidthM = Math.round(Math.min(absLonM, absLatM) * 10) / 10;
  }

  // Physical Tests State
  const [physicalTests, setPhysicalTests] = useState<PhysicalTestItem[]>([]);
  const [loadingTests, setLoadingTests] = useState(mode === "full");
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // New Test Modal State
  const [showAddTestModal, setShowAddTestModal] = useState(false);
  const [newTestName, setNewTestName] = useState("");
  const [newTestCategory, setNewTestCategory] = useState("Fuerza");
  const [newTestUnit, setNewTestUnit] = useState("cm");
  const [newTestHigherIsBetter, setNewTestHigherIsBetter] = useState(true);
  const [newTestDescription, setNewTestDescription] = useState("");
  const [submittingTest, setSubmittingTest] = useState(false);

  // Body Fat & ISAK Skinfolds Settings State
  const [activeSkinfolds, setActiveSkinfolds] = useState<string[]>([
    "triceps", "subescapular", "biceps", "abdominal", "iliaco", "pierna",
  ]);
  const [targetFatMin, setTargetFatMin] = useState<number>(8.0);
  const [targetFatMax, setTargetFatMax] = useState<number>(12.0);

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    hydrateOrganizationSettings();
    if (mode === "full") {
      loadPhysicalTests();
      loadBodyFatSettings();
    } else if (isMedicalDirectorMode && medicalCapabilities.medical_director.manage_body_composition) {
      loadBodyFatSettings();
    }
  }, [mode, isMedicalDirectorMode]);

  async function hydrateOrganizationSettings() {
    try {
      const res = await fetch("/api/organization/settings");
      const data = await res.json();
      if (!res.ok || !data?.success) return;

      const s = data.settings || {};

      if (s.default_physio_slot_min != null) {
        const slot = Number(s.default_physio_slot_min);
        if (Number.isFinite(slot) && slot > 0) {
          setDefaultPhysioSlotMin(slot);
          if (typeof window !== "undefined") {
            localStorage.setItem("cl_default_physio_slot_min", String(slot));
          }
        }
      }

      if (s.medical_capabilities) {
        setMedicalCapabilities(resolveMedicalCapabilities(s));
      }

      if (mode === "full") {
        if (data.is_gps_enabled !== undefined) {
          const isGpsOn = Boolean(data.is_gps_enabled);
          setGpsEnabled(isGpsOn);
          if (typeof window !== "undefined") {
            localStorage.setItem("cl_is_gps_enabled", isGpsOn ? "true" : "false");
            document.cookie = `cl_is_gps_enabled=${isGpsOn ? "true" : "false"}; path=/; max-age=31536000`;
          }
        }

        const savedProvider = data.gps_provider || s.gps_provider;
        if (savedProvider) {
          setGpsProvider(String(savedProvider));
          if (typeof window !== "undefined") {
            localStorage.setItem("cl_gps_provider", String(savedProvider));
          }
        }

        if (s.performance_thresholds && typeof s.performance_thresholds === "object") {
          setThresholds({
            ...DEFAULT_PERFORMANCE_THRESHOLDS,
            ...s.performance_thresholds,
          });
        }

        if (Array.isArray(s.performance_rules)) {
          setRules(mergeRules(s.performance_rules));
        }

        if (s.pitch_corners && typeof s.pitch_corners === "object") {
          setPitchP1Lat(String(s.pitch_corners.p1_lat ?? ""));
          setPitchP1Lon(String(s.pitch_corners.p1_lon ?? ""));
          setPitchP2Lat(String(s.pitch_corners.p2_lat ?? ""));
          setPitchP2Lon(String(s.pitch_corners.p2_lon ?? ""));
        }
      }
    } catch (err) {
      console.error("Error hydrating organization settings:", err);
    }
  }

  async function loadBodyFatSettings() {
    try {
      const res = await fetch("/api/performance/body-fat/settings");
      const data = await res.json();
      if (res.ok && data) {
        if (data.active_skinfolds) setActiveSkinfolds(data.active_skinfolds);
        if (data.target_fat_min != null) setTargetFatMin(Number(data.target_fat_min));
        if (data.target_fat_max != null) setTargetFatMax(Number(data.target_fat_max));
      }
    } catch (err) {
      console.error("Error loading body fat settings:", err);
    }
  }

  async function persistGpsSetting(newValue: boolean, providerValue?: string) {
    const targetProvider = providerValue || gpsProvider;
    if (typeof window !== "undefined") {
      localStorage.setItem("cl_is_gps_enabled", newValue ? "true" : "false");
      localStorage.setItem("cl_gps_provider", targetProvider);
      document.cookie = `cl_is_gps_enabled=${newValue ? "true" : "false"}; path=/; max-age=31536000`;
    }
    try {
      const res = await fetch("/api/organization/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settingsToUpdate: {
            is_gps_enabled: newValue,
            gps_provider: targetProvider,
          },
        }),
      });
      const data = await res.json();
      if (data?.success) {
        if (data.is_gps_enabled !== undefined) setGpsEnabled(Boolean(data.is_gps_enabled));
        const respProvider = data.gps_provider || data.settings?.gps_provider;
        if (respProvider) setGpsProvider(String(respProvider));
      }
    } catch (err) {
      console.error("Error saving GPS setting:", err);
      setErrorMsg("No se pudo actualizar la configuración de GPS.");
    }
  }

  async function handleToggleGps() {
    const updated = !gpsEnabled;
    setGpsEnabled(updated);
    await persistGpsSetting(updated, gpsProvider);
  }

  async function handleGpsProviderChange(newProvider: string) {
    setGpsProvider(newProvider);
    await persistGpsSetting(gpsEnabled, newProvider);
  }

  async function loadPhysicalTests() {
    try {
      setLoadingTests(true);
      setErrorMsg(null);
      const res = await fetch("/api/performance/tests");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al cargar batería de tests");
      setPhysicalTests(data || []);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "No se pudo cargar la batería de tests.");
    } finally {
      setLoadingTests(false);
    }
  }

  async function handleToggleTest(testId: string, currentActive: boolean) {
    try {
      setTogglingId(testId);
      setErrorMsg(null);

      const res = await fetch("/api/performance/tests", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: testId,
          is_active: !currentActive,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al cambiar estado del test");

      setPhysicalTests((prev) =>
        prev.map((t) => (t.id === testId ? { ...t, is_active: !currentActive } : t))
      );
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "Error al actualizar el test.");
    } finally {
      setTogglingId(null);
    }
  }

  async function handleCreateTest(e: React.FormEvent) {
    e.preventDefault();
    if (!newTestName.trim()) return;

    try {
      setSubmittingTest(true);
      setErrorMsg(null);

      const res = await fetch("/api/performance/tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newTestName.trim(),
          category: newTestCategory,
          unit: newTestUnit.trim(),
          higher_is_better: newTestHigherIsBetter,
          description: newTestDescription.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al crear el nuevo test");

      setPhysicalTests((prev) => [...prev, data]);
      setShowAddTestModal(false);
      setNewTestName("");
      setNewTestDescription("");
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "Error al guardar el nuevo test.");
    } finally {
      setSubmittingTest(false);
    }
  }

  async function handleDeleteTest(testId: string, testName: string) {
    if (!confirm(`¿Eliminar el test "${testName}" de la batería del club?`)) return;

    try {
      setErrorMsg(null);
      const res = await fetch(`/api/performance/tests?id=${testId}`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al eliminar test");

      setPhysicalTests((prev) => prev.filter((t) => t.id !== testId));
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "Error al eliminar el test.");
    }
  }

  const handleToggleRule = (ruleId: string) => {
    setRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, is_enabled: !r.is_enabled } : r))
    );
  };

  const handleToggleMedicalCap = (roleKey: MedicalRoleKey, cap: MedicalCapability) => {
    setMedicalCapabilities((prev) => ({
      ...prev,
      [roleKey]: {
        ...prev[roleKey],
        [cap]: !prev[roleKey][cap],
      },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    setSaved(false);

    try {
      if (typeof window !== "undefined") {
        localStorage.setItem("cl_default_physio_slot_min", String(defaultPhysioSlotMin));
      }

      const settingsPayload: Record<string, any> = isPhysioOnly
        ? { default_physio_slot_min: Number(defaultPhysioSlotMin) }
        : isMedicalDirectorMode
        ? {
            default_physio_slot_min: Number(defaultPhysioSlotMin),
            medical_capabilities: medicalCapabilities,
          }
        : {
            default_physio_slot_min: Number(defaultPhysioSlotMin),
            is_gps_enabled: gpsEnabled,
            gps_provider: gpsProvider,
            performance_thresholds: thresholds,
            performance_rules: rules.map((r) => ({ id: r.id, is_enabled: r.is_enabled })),
            pitch_corners: {
              p1_lat: pitchP1Lat.trim(),
              p1_lon: pitchP1Lon.trim(),
              p2_lat: pitchP2Lat.trim(),
              p2_lon: pitchP2Lon.trim(),
            },
            ...(canManageMedicalCapabilities ? { medical_capabilities: medicalCapabilities } : {}),
          };

      const res = await fetch("/api/organization/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settingsToUpdate: settingsPayload }),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || "No se pudieron guardar los ajustes.");
      }

      if (mode === "full") {
        if (typeof window !== "undefined") {
          localStorage.setItem("cl_is_gps_enabled", gpsEnabled ? "true" : "false");
          localStorage.setItem("cl_gps_provider", gpsProvider);
          document.cookie = `cl_is_gps_enabled=${gpsEnabled ? "true" : "false"}; path=/; max-age=31536000`;
        }

        const bfRes = await fetch("/api/performance/body-fat/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            active_skinfolds: activeSkinfolds,
            target_fat_min: targetFatMin,
            target_fat_max: targetFatMax,
          }),
        });
        if (!bfRes.ok) {
          throw new Error("Los ajustes principales se guardaron, pero falló la configuración antropométrica.");
        }
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Error al guardar los ajustes.");
    } finally {
      setSaving(false);
    }
  };

  if (mode === "none") return null;

  const medicalCapabilitiesCard = canManageMedicalCapabilities ? (
    <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div>
          <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Capacidades del Área Médica
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Asigna qué acciones pueden ejecutar el Director Médico y el Fisioterapeuta dentro del club.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMedicalCapabilities(DEFAULT_MEDICAL_CAPABILITIES)}
          className="text-xxs font-mono text-slate-400 hover:text-white border border-white/10 rounded-lg px-2.5 py-1 cursor-pointer self-start sm:self-auto"
        >
          Restablecer
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="border-b border-white/10 text-xxs font-mono uppercase text-slate-500">
              <th className="py-2 pr-3">Capacidad</th>
              <th className="py-2 px-3 text-center whitespace-nowrap">Director Médico</th>
              <th className="py-2 pl-3 text-center whitespace-nowrap">Fisioterapeuta</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {MEDICAL_CAPABILITY_META.map((cap) => {
              const dirEnabled = medicalCapabilities.medical_director[cap.key];
              const physioEnabled = medicalCapabilities.physio[cap.key];
              return (
                <tr key={cap.key} className="hover:bg-white/[0.02]">
                  <td className="py-3 pr-3">
                    <span className="font-medium text-white block">{cap.label}</span>
                    <span className="text-xxs text-slate-400">{cap.description}</span>
                  </td>
                  <td className="py-3 px-3 text-center">
                    <button
                      type="button"
                      onClick={() => handleToggleMedicalCap("medical_director", cap.key)}
                      className="inline-flex items-center justify-center cursor-pointer"
                      aria-label={`${cap.label} para Director Médico`}
                    >
                      {dirEnabled ? (
                        <ToggleRight className="h-6 w-6 text-emerald-400" />
                      ) : (
                        <ToggleLeft className="h-6 w-6 text-slate-600" />
                      )}
                    </button>
                  </td>
                  <td className="py-3 pl-3 text-center">
                    <button
                      type="button"
                      onClick={() => handleToggleMedicalCap("physio", cap.key)}
                      className="inline-flex items-center justify-center cursor-pointer"
                      aria-label={`${cap.label} para Fisioterapeuta`}
                    >
                      {physioEnabled ? (
                        <ToggleRight className="h-6 w-6 text-emerald-400" />
                      ) : (
                        <ToggleLeft className="h-6 w-6 text-slate-600" />
                      )}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  ) : null;

  // Dedicated view for medical_director (slot duration + assignable capabilities matrix)
  if (isMedicalDirectorMode) {
    return (
      <div className="space-y-5 max-w-4xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-white/10 pb-4">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <HeartPulse className="h-4 w-4 text-emerald-400" />
              Área Médica y Capacidades
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Configura la agenda de consultas y define los permisos de Dirección Médica y Fisioterapia.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Guardando..." : saved ? "Guardado" : "Guardar ajustes"}
          </button>
        </div>

        {saved && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Configuración del área médica guardada correctamente.
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errorMsg}
          </div>
        )}

        <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-3">
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-white">Duración predeterminada por franja</h3>
            <p className="text-xs text-slate-400">
              Se aplicará automáticamente al abrir nuevos turnos de camilla o consulta médica.
            </p>
          </div>
          <select
            value={defaultPhysioSlotMin}
            onChange={(e) => setDefaultPhysioSlotMin(Number(e.target.value))}
            className="w-full max-w-xs rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/40 cursor-pointer"
          >
            <option value={5}>5 minutos</option>
            <option value={10}>10 minutos (recomendado)</option>
            <option value={15}>15 minutos</option>
            <option value={20}>20 minutos</option>
            <option value={30}>30 minutos</option>
          </select>
        </div>

        {medicalCapabilitiesCard}
      </div>
    );
  }

  // Compact dedicated view for physio role — zero exposure to GPS, thresholds, or rule engine
  if (isPhysioOnly) {
    return (
      <div className="space-y-5 max-w-2xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-white/10 pb-4">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <HeartPulse className="h-4 w-4 text-emerald-400" />
              Fisioterapia y Consultas
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Configura los parámetros básicos de agenda para tus sesiones de consulta y camilla.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Guardando..." : saved ? "Guardado" : "Guardar"}
          </button>
        </div>

        {saved && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Duración estándar de consulta actualizada correctamente.
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errorMsg}
          </div>
        )}

        <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-3">
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-white">Duración predeterminada por franja</h3>
            <p className="text-xs text-slate-400">
              Se aplicará automáticamente al abrir nuevos turnos de fisioterapia.
            </p>
          </div>

          <select
            value={defaultPhysioSlotMin}
            onChange={(e) => setDefaultPhysioSlotMin(Number(e.target.value))}
            className="w-full max-w-xs rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/40 cursor-pointer"
          >
            <option value={5}>5 minutos</option>
            <option value={10}>10 minutos (recomendado)</option>
            <option value={15}>15 minutos</option>
            <option value={20}>20 minutos</option>
            <option value={30}>30 minutos</option>
          </select>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Save Button */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-white/10 pb-4">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-400" />
            Rendimiento Físico, Tests y Reglas
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configura tu batería de tests, integración GPS, geometría del campo y umbrales de carga.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "Guardando..." : saved ? "Ajustes guardados" : "Guardar ajustes"}
        </button>
      </div>

      {saved && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Los parámetros de rendimiento, batería de tests y motor de reglas se han guardado con éxito.
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left Column (6 cols) */}
        <div className="xl:col-span-6 space-y-5">
          {/* Fisioterapia & Consultas */}
          <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200 flex items-center gap-2">
              <HeartPulse className="h-4 w-4 text-emerald-400" />
              Fisioterapia y Consultas
            </h3>
            <p className="text-xs text-slate-400">
              Duración estándar por franja horaria al abrir convocatorias de consulta médica.
            </p>
            <select
              value={defaultPhysioSlotMin}
              onChange={(e) => setDefaultPhysioSlotMin(Number(e.target.value))}
              className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/40 cursor-pointer"
            >
              <option value={5}>5 minutos</option>
              <option value={10}>10 minutos (recomendado)</option>
              <option value={15}>15 minutos</option>
              <option value={20}>20 minutos</option>
              <option value={30}>30 minutos</option>
            </select>
          </div>

          {/* Antropometría ISAK */}
          <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200 flex items-center gap-2">
                <Scale className="h-4 w-4 text-emerald-400" />
                Pliegues cutáneos (ISAK)
              </h3>
              <span className="text-xxs font-mono uppercase bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 px-2 py-0.5 rounded">
                Antropometría
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { key: "triceps", label: "Tricipital" },
                { key: "subescapular", label: "Subescapular" },
                { key: "biceps", label: "Bicipital" },
                { key: "abdominal", label: "Abdominal" },
                { key: "iliaco", label: "Suprailíaco" },
                { key: "pierna", label: "Gemelo / Pierna" },
              ].map((item) => {
                const isChecked = activeSkinfolds.includes(item.key);
                return (
                  <label
                    key={item.key}
                    className={`flex items-center gap-2 rounded-lg border p-2.5 transition-colors cursor-pointer ${
                      isChecked
                        ? "border-emerald-500/30 bg-slate-950 text-white"
                        : "border-white/5 bg-slate-950/50 text-slate-400"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setActiveSkinfolds([...activeSkinfolds, item.key]);
                        } else {
                          setActiveSkinfolds(activeSkinfolds.filter((k) => k !== item.key));
                        }
                      }}
                      className="rounded border-slate-700 bg-slate-900 text-emerald-500 h-3.5 w-3.5"
                    />
                    <span>{item.label}</span>
                  </label>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/10 text-xs">
              <div>
                <label className="block text-xxs font-mono text-slate-400 uppercase mb-1">
                  % Grasa mínimo
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={targetFatMin}
                  onChange={(e) => setTargetFatMin(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500/40"
                />
              </div>

              <div>
                <label className="block text-xxs font-mono text-slate-400 uppercase mb-1">
                  % Grasa máximo
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={targetFatMax}
                  onChange={(e) => setTargetFatMax(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500/40"
                />
              </div>
            </div>
          </div>

          {/* Physical Tests */}
          <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200 flex items-center gap-2">
                <Zap className="h-4 w-4 text-emerald-400" />
                Tests físicos ({physicalTests.filter((t) => t.is_active).length}/{physicalTests.length})
              </h3>

              <button
                type="button"
                onClick={() => setShowAddTestModal(true)}
                className="inline-flex items-center gap-1 bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 px-2.5 py-1 rounded-lg text-xs font-medium hover:bg-emerald-500/20 transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir test
              </button>
            </div>

            {loadingTests ? (
              <div className="flex items-center justify-center py-6">
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-emerald-500" />
              </div>
            ) : physicalTests.length === 0 ? (
              <div className="text-xs text-slate-500 italic py-4 text-center">
                No hay tests físicos configurados todavía.
              </div>
            ) : (
              <div className="space-y-2 text-xs max-h-[360px] overflow-y-auto pr-1">
                {physicalTests.map((test) => (
                  <div
                    key={test.id}
                    className={`flex items-center justify-between rounded-lg border p-3 transition-colors ${
                      test.is_active
                        ? "border-emerald-500/25 bg-slate-950"
                        : "border-white/5 bg-slate-950/50 opacity-60"
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className="font-medium text-white">{test.name}</span>
                        <span className="text-xxs font-mono uppercase bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded">
                          {test.category || "General"}
                        </span>
                        <span className="text-xxs font-mono text-emerald-400">
                          {test.unit || "u."}
                        </span>
                      </div>
                      {test.description && (
                        <p className="text-xxs text-slate-400 line-clamp-1">{test.description}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleTest(test.id, test.is_active)}
                        disabled={togglingId === test.id}
                        className="text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer"
                        title={test.is_active ? "Desactivar test" : "Activar test"}
                      >
                        {test.is_active ? (
                          <ToggleRight className="h-6 w-6 text-emerald-400" />
                        ) : (
                          <ToggleLeft className="h-6 w-6 text-slate-600" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteTest(test.id, test.name)}
                        className="text-slate-500 hover:text-rose-400 transition-colors cursor-pointer p-1"
                        title="Eliminar test"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (6 cols) */}
        <div className="xl:col-span-6 space-y-5">
          {/* GPS Tracking Config */}
          <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200 flex items-center gap-2">
                <Radio className="h-4 w-4 text-sky-400" />
                Dispositivos GPS y carga externa
              </h3>

              <button
                type="button"
                onClick={handleToggleGps}
                className="text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer"
                title={gpsEnabled ? "Desactivar GPS" : "Activar GPS"}
              >
                {gpsEnabled ? (
                  <ToggleRight className="h-6 w-6 text-emerald-400" />
                ) : (
                  <ToggleLeft className="h-6 w-6 text-slate-600" />
                )}
              </button>
            </div>

            {gpsEnabled ? (
              <div className="space-y-3 text-xs">
                <p className="text-slate-400">
                  Métricas soportadas: distancia total, HSR &gt;21 km/h, sprints &gt;25 km/h y aceleraciones/desaceleraciones.
                </p>
                <div>
                  <label className="block text-xxs font-mono uppercase text-slate-400 mb-1">
                    Proveedor GPS del club
                  </label>
                  <select
                    value={gpsProvider}
                    onChange={(e) => handleGpsProviderChange(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-slate-200 focus:border-emerald-500/40 focus:outline-none cursor-pointer"
                  >
                    <option value="catapult">Catapult Sports (OpenField)</option>
                    <option value="wimu">WIMU PRO / Hudl</option>
                    <option value="oliver">Oliver GPS</option>
                    <option value="statssports">STATS Apex GPS</option>
                    <option value="manual">Ingreso Manual / CSV</option>
                  </select>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                La recopilación de datos GPS está desactivada. La carga externa se estimará con minutos de juego y RPE.
              </p>
            )}
          </div>

          {/* Pitch Corners */}
          <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-emerald-400" />
                Geometría del campo (esquinas GPS)
              </h3>
              <span className="text-xxs font-mono uppercase bg-slate-950 text-slate-400 border border-white/10 px-2 py-0.5 rounded">
                Opcional
              </span>
            </div>

            <p className="text-xs text-slate-400">
              Coordenadas de dos esquinas opuestas del campo principal para calibrar ejes y mapas de calor GPS.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-lg border border-white/10 bg-slate-950 p-3 space-y-1.5">
                <label className="block text-xxs text-emerald-400 font-mono uppercase tracking-wider">
                  Esquina P1 (Lat, Lon)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={pitchP1Lat}
                    onChange={(e) => setPitchP1Lat(e.target.value)}
                    placeholder="Ej. 41.4821"
                    className="w-full rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 text-white text-xs font-mono tabular-nums focus:border-emerald-500/40 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={pitchP1Lon}
                    onChange={(e) => setPitchP1Lon(e.target.value)}
                    placeholder="Ej. -2.5310"
                    className="w-full rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 text-white text-xs font-mono tabular-nums focus:border-emerald-500/40 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-slate-950 p-3 space-y-1.5">
                <label className="block text-xxs text-emerald-400 font-mono uppercase tracking-wider">
                  Esquina P2 (Lat, Lon)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={pitchP2Lat}
                    onChange={(e) => setPitchP2Lat(e.target.value)}
                    placeholder="Ej. 41.4812"
                    className="w-full rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 text-white text-xs font-mono tabular-nums focus:border-emerald-500/40 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={pitchP2Lon}
                    onChange={(e) => setPitchP2Lon(e.target.value)}
                    placeholder="Ej. -2.5298"
                    className="w-full rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 text-white text-xs font-mono tabular-nums focus:border-emerald-500/40 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {hasValidCorners && (
              <div
                className={`p-3 rounded-lg border flex items-center gap-2 text-xs ${
                  computedLengthM >= 80 && computedLengthM <= 125 && computedWidthM >= 45 && computedWidthM <= 90
                    ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
                    : "bg-amber-500/10 border-amber-500/25 text-amber-300"
                }`}
              >
                <Compass className="h-4 w-4 shrink-0" />
                <div>
                  <span className="font-mono font-medium block tabular-nums">
                    {computedLengthM} m × {computedWidthM} m
                  </span>
                  <span className="text-xxs opacity-85">
                    {computedLengthM >= 80 && computedLengthM <= 125 && computedWidthM >= 45 && computedWidthM <= 90
                      ? "Dimensiones dentro del rango reglamentario habitual."
                      : "Revisa las coordenadas: las dimensiones calculadas resultan inusuales (esperado ~90-120m × 45-90m)."}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Thresholds */}
          <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-4">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200 flex items-center gap-2">
              <Sliders className="h-4 w-4 text-emerald-400" />
              Umbrales de carga y wellness
            </h3>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <label className="block text-xxs font-mono uppercase text-slate-400 mb-1">
                  Wellness alerta (0–25)
                </label>
                <input
                  type="number"
                  value={thresholds.wellness_warning_score}
                  onChange={(e) => setThresholds({ ...thresholds, wellness_warning_score: Number(e.target.value) })}
                  className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-200 focus:border-emerald-500/40 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xxs font-mono uppercase text-slate-400 mb-1">
                  Wellness crítico (0–25)
                </label>
                <input
                  type="number"
                  value={thresholds.wellness_critical_score}
                  onChange={(e) => setThresholds({ ...thresholds, wellness_critical_score: Number(e.target.value) })}
                  className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-200 focus:border-emerald-500/40 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xxs font-mono uppercase text-slate-400 mb-1">
                  ACWR alerta
                </label>
                <input
                  type="number"
                  step="0.05"
                  value={thresholds.acwr_warning_ratio}
                  onChange={(e) => setThresholds({ ...thresholds, acwr_warning_ratio: Number(e.target.value) })}
                  className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-200 focus:border-emerald-500/40 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xxs font-mono uppercase text-slate-400 mb-1">
                  ACWR crítico
                </label>
                <input
                  type="number"
                  step="0.05"
                  value={thresholds.acwr_critical_ratio}
                  onChange={(e) => setThresholds({ ...thresholds, acwr_critical_ratio: Number(e.target.value) })}
                  className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-200 focus:border-emerald-500/40 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xxs font-mono uppercase text-slate-400 mb-1">
                  Límite minutos competitivos (7 días)
                </label>
                <input
                  type="number"
                  value={thresholds.max_minutes_7days}
                  onChange={(e) => setThresholds({ ...thresholds, max_minutes_7days: Number(e.target.value) })}
                  className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-200 focus:border-emerald-500/40 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Rule Engine Manager */}
          <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Reglas de recomendación ({rules.filter((r) => r.is_enabled).length}/{rules.length})
            </h3>

            <div className="space-y-2 text-xs">
              {rules.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-slate-950 border border-white/5 p-3"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-white block">
                      <span className="font-mono text-xxs text-slate-400 mr-1.5">{r.code}</span>
                      {r.name}
                    </span>
                    <span className="text-xxs text-slate-400">{r.description}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleRule(r.id)}
                    className="text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer shrink-0"
                  >
                    {r.is_enabled ? (
                      <ToggleRight className="h-6 w-6 text-emerald-400" />
                    ) : (
                      <ToggleLeft className="h-6 w-6 text-slate-600" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {medicalCapabilitiesCard}

      {/* MODAL: ADD NEW TEST */}
      {showAddTestModal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTest}
            className="bg-slate-900 border border-white/10 w-full max-w-md rounded-xl p-5 space-y-4 animate-fade-in"
          >
            <div className="flex justify-between items-center border-b border-white/10 pb-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Plus className="h-4 w-4 text-emerald-400" />
                Añadir test físico
              </h3>
              <button
                type="button"
                onClick={() => setShowAddTestModal(false)}
                className="text-slate-400 hover:text-white text-sm cursor-pointer px-1"
              >
                ×
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xxs font-mono text-slate-400 uppercase mb-1">
                  Nombre del test *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. CMJ, Sprint 30m, Yo-Yo IR1..."
                  value={newTestName}
                  onChange={(e) => setNewTestName(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500/40 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xxs font-mono text-slate-400 uppercase mb-1">
                    Categoría
                  </label>
                  <select
                    value={newTestCategory}
                    onChange={(e) => setNewTestCategory(e.target.value)}
                    className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs text-white focus:border-emerald-500/40 focus:outline-none cursor-pointer"
                  >
                    <option value="Fuerza">Fuerza / Potencia</option>
                    <option value="Velocidad">Velocidad / Aceleración</option>
                    <option value="Aeróbico">Aeróbico / RSA</option>
                    <option value="Neuromuscular">Neuromuscular</option>
                    <option value="Antropometría">Antropometría ISAK</option>
                    <option value="Movilidad">Movilidad / Asimetría</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xxs font-mono text-slate-400 uppercase mb-1">
                    Unidad
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="cm, seg, kg, m/s"
                    value={newTestUnit}
                    onChange={(e) => setNewTestUnit(e.target.value)}
                    className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500/40 focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={newTestHigherIsBetter}
                  onChange={(e) => setNewTestHigherIsBetter(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-900 text-emerald-500 h-3.5 w-3.5"
                />
                Un mayor valor indica mejor rendimiento
              </label>

              <div>
                <label className="block text-xxs font-mono text-slate-400 uppercase mb-1">
                  Protocolo (opcional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Describe brevemente el protocolo..."
                  value={newTestDescription}
                  onChange={(e) => setNewTestDescription(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500/40 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowAddTestModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="submit"
                disabled={submittingTest}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs disabled:opacity-50 cursor-pointer"
              >
                {submittingTest ? "Guardando..." : "Crear y activar"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
