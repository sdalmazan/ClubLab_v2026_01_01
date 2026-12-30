"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Building2,
  Dumbbell,
  Video,
  Layers,
  Star,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

interface Facility {
  id: string;
  name: string;
  type: "field" | "gym" | "room" | "pool" | "other";
  surface: string | null;
  capacity: number | null;
  notes: string | null;
  is_active: boolean;
}

const TYPE_LABELS = {
  field: "Campo de Juego",
  gym: "Gimnasio",
  room: "Sala de Reunión / Vídeo",
  pool: "Piscina",
  other: "Otro",
};

const TYPE_ICONS = {
  field: Layers,
  gym: Dumbbell,
  room: Video,
  pool: Building2,
  other: Building2,
};

interface FacilitiesClientProps {
  organizationId: string;
  initialDefaultFacilityId: string | null;
}

export function FacilitiesClient({
  organizationId,
  initialDefaultFacilityId,
}: FacilitiesClientProps) {
  const supabase = createClient();

  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [defaultFacilityId, setDefaultFacilityId] = useState<string | null>(initialDefaultFacilityId);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // New facility form state
  const [name, setName] = useState("");
  const [type, setType] = useState<"field" | "gym" | "room" | "pool" | "other">("field");
  const [surface, setSurface] = useState("Hierba Artificial");
  const [capacity, setCapacity] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!organizationId) {
      setError("No tienes organización asignada");
      setLoading(false);
      return;
    }

    async function loadFacilities() {
      try {
        setLoading(true);
        setError(null);
        const { data, error: fetchErr } = await supabase
          .from("facilities")
          .select("*")
          .eq("organization_id", organizationId)
          .order("created_at", { ascending: false });

        if (fetchErr) throw fetchErr;
        setFacilities(data ?? []);
      } catch (err: any) {
        console.error(err);
        setError(err.message ?? "Error al cargar instalaciones");
      } finally {
        setLoading(false);
      }
    }

    loadFacilities();
  }, [organizationId]);

  async function handleSetDefaultFacility(facilityId: string) {
    try {
      setError(null);
      setSuccess(null);

      const isCurrentDefault = defaultFacilityId === facilityId;
      const nextDefaultId = isCurrentDefault ? null : facilityId;

      const res = await fetch("/api/organization/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settingsToUpdate: {
            default_facility_id: nextDefaultId,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error ?? "Error al establecer instalación por defecto");
      }

      setDefaultFacilityId(nextDefaultId);
      setSuccess(
        isCurrentDefault
          ? "Se ha quitado la instalación predeterminada."
          : "Instalación predeterminada guardada correctamente."
      );
    } catch (err: any) {
      setError(err.message ?? "Error al establecer instalación por defecto");
    }
  }

  async function handleAddFacility(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !organizationId) return;

    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      const newFacility = {
        organization_id: organizationId,
        name: name.trim(),
        type,
        surface: type === "field" ? surface : null,
        capacity: capacity ? Number(capacity) : null,
        notes: notes.trim() || null,
        is_active: true,
      };

      const { data, error: insertErr } = await supabase
        .from("facilities")
        .insert(newFacility)
        .select()
        .single();

      if (insertErr) throw insertErr;

      setFacilities((prev) => [data, ...prev]);
      setSuccess("Instalación creada correctamente.");

      setName("");
      setType("field");
      setSurface("Hierba Artificial");
      setCapacity("");
      setNotes("");
    } catch (err: any) {
      setError(err.message ?? "Error al crear instalación");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("¿Seguro que deseas eliminar esta instalación?")) return;

    try {
      setError(null);
      setSuccess(null);

      const { error: delErr } = await supabase
        .from("facilities")
        .delete()
        .eq("id", id);

      if (delErr) throw delErr;

      setFacilities((prev) => prev.filter((f) => f.id !== id));
      if (defaultFacilityId === id) {
        await fetch("/api/organization/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            settingsToUpdate: { default_facility_id: null },
          }),
        });
        setDefaultFacilityId(null);
      }
      setSuccess("Instalación eliminada correctamente.");
    } catch (err: any) {
      setError(err.message ?? "Error al eliminar instalación");
    }
  }

  const inputClass =
    "w-full rounded-xl bg-slate-950 border border-white/10 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/40 transition-colors";
  const labelClass = "block text-xxs font-mono text-slate-400 uppercase tracking-wider mb-1.5";

  return (
    <div className="flex flex-col gap-5 max-w-6xl mx-auto animate-fade-in">
      <div className="border-b border-white/10 pb-4 space-y-3">
        <Link
          href="/settings?tab=planning"
          className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white text-xs transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a Ajustes
        </Link>

        <div>
          <h1 className="text-xl font-semibold text-white tracking-tight flex items-center gap-2">
            <Building2 className="h-5 w-5 text-emerald-400" />
            Instalaciones y Campos
          </h1>
          <p className="text-slate-400 text-xs mt-1">
            Configura los campos, gimnasios y salas del club para asignarlos en las sesiones de entrenamiento.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-4 py-3 text-xs text-rose-300 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-4 py-3 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5">
        {/* Facilities list */}
        <div className="space-y-3">
          <h2 className="text-xs font-mono text-slate-400 uppercase tracking-wider">
            Instalaciones registradas ({facilities.length})
          </h2>

          {loading ? (
            <div className="py-12 text-center text-slate-500 text-xs">Cargando instalaciones...</div>
          ) : facilities.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 border border-dashed border-white/10 rounded-xl bg-slate-900/50">
              <Building2 className="h-7 w-7 text-slate-500 mb-2" />
              <p className="text-xs text-slate-300 font-medium">No hay instalaciones registradas</p>
              <p className="text-xxs text-slate-500 mt-1">Usa el formulario lateral para añadir la primera.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {facilities.map((fac) => {
                const Icon = TYPE_ICONS[fac.type] || Building2;
                const isDefault = defaultFacilityId === fac.id;
                return (
                  <div
                    key={fac.id}
                    className="bg-slate-900 rounded-xl border border-white/10 p-4 flex justify-between items-start gap-3 hover:border-white/20 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="p-2 rounded-lg bg-slate-950 border border-white/10 text-emerald-400 shrink-0">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="space-y-1 min-w-0">
                        <h4 className="font-semibold text-white text-sm truncate">{fac.name}</h4>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-block text-xxs font-mono uppercase tracking-wider text-slate-400 bg-slate-950 border border-white/10 rounded px-1.5 py-0.5">
                            {TYPE_LABELS[fac.type]}
                          </span>
                          {isDefault && (
                            <span className="inline-block text-xxs font-mono uppercase tracking-wider text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded px-1.5 py-0.5">
                              Predeterminada
                            </span>
                          )}
                        </div>
                        {fac.surface && (
                          <p className="text-xs text-slate-400 pt-0.5">
                            Superficie: <span className="text-slate-200">{fac.surface}</span>
                          </p>
                        )}
                        {fac.capacity && (
                          <p className="text-xs text-slate-400">
                            Capacidad: <span className="text-slate-200 font-mono tabular-nums">{fac.capacity}</span> personas
                          </p>
                        )}
                        {fac.notes && (
                          <p className="text-xs text-slate-500 pt-0.5">{fac.notes}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSetDefaultFacility(fac.id)}
                        className={cn(
                          "p-1.5 rounded-lg transition-colors cursor-pointer",
                          isDefault
                            ? "bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                            : "hover:bg-white/5 text-slate-500 hover:text-amber-300"
                        )}
                        title={
                          isDefault
                            ? "Quitar como predeterminada"
                            : "Establecer como predeterminada"
                        }
                      >
                        <Star className={cn("h-4 w-4", isDefault && "fill-amber-300")} />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(fac.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-500/10 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                        title="Eliminar instalación"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Add Facility Form */}
        <div>
          <form
            onSubmit={handleAddFacility}
            className="bg-slate-900 rounded-xl p-5 border border-white/10 space-y-4"
          >
            <h3 className="text-xs font-mono uppercase tracking-wider text-white flex items-center gap-2 border-b border-white/10 pb-2.5">
              <Plus className="h-4 w-4 text-emerald-400" />
              Nueva instalación
            </h3>

            <div>
              <label className={labelClass}>Nombre *</label>
              <input
                type="text"
                required
                placeholder="Ej: Campo F11 Principal, Gimnasio A"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Tipo</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as any)}
                className={cn(inputClass, "cursor-pointer")}
              >
                <option value="field">Campo de Juego</option>
                <option value="gym">Gimnasio</option>
                <option value="room">Sala de Reunión / Vídeo</option>
                <option value="pool">Piscina / Zona Agua</option>
                <option value="other">Otro</option>
              </select>
            </div>

            {type === "field" && (
              <div>
                <label className={labelClass}>Superficie</label>
                <select
                  value={surface}
                  onChange={(e) => setSurface(e.target.value)}
                  className={cn(inputClass, "cursor-pointer")}
                >
                  <option value="Hierba Natural">Hierba Natural</option>
                  <option value="Hierba Artificial">Hierba Artificial</option>
                  <option value="Parqué / Pista">Parqué / Pista</option>
                  <option value="Tierra">Tierra</option>
                  <option value="Sintético">Sintético</option>
                </select>
              </div>
            )}

            <div>
              <label className={labelClass}>Capacidad (Opcional)</label>
              <input
                type="number"
                placeholder="Ej: 30"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className={cn(inputClass, "font-mono tabular-nums")}
              />
            </div>

            <div>
              <label className={labelClass}>Notas</label>
              <textarea
                placeholder="Ej: Acceso por puerta trasera, iluminación regulable..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs py-2.5 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? "Guardando..." : "Crear instalación"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
