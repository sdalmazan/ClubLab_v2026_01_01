"use client";

import { useEffect, useState } from "react";
import { MapPin, Users, Calendar } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface OrgTeamItem {
  id: string;
  name: string;
  category: string | null;
}

const WEEK_DAYS = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

export function FacilitiesQuadrant() {
  const [selectedDay, setSelectedDay] = useState<string>("Martes");
  const [teams, setTeams] = useState<OrgTeamItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function loadTeams() {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;
        const { data: orgRole } = await supabase
          .from("user_organization_roles")
          .select("organization_id")
          .eq("user_id", user.id)
          .limit(1)
          .maybeSingle();
        if (!orgRole?.organization_id) return;
        const { data } = await supabase
          .from("teams")
          .select("id, name, category")
          .eq("organization_id", orgRole.organization_id)
          .order("name", { ascending: true });
        if (!cancelled) {
          setTeams((data || []) as OrgTeamItem[]);
        }
      } catch (err) {
        console.error("Error cargando equipos para cuadrante:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadTeams();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-5 text-white animate-fade-in">
      {/* Day selector bar */}
      <div className="flex items-center justify-between gap-3 bg-slate-900 p-3 rounded-xl border border-white/10 flex-wrap">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {WEEK_DAYS.map((day) => (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-mono font-bold uppercase transition-colors cursor-pointer border",
                selectedDay === day
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-slate-950 border-white/10 text-slate-400 hover:text-white"
              )}
            >
              {day}
            </button>
          ))}
        </div>

        <span className="text-xs text-slate-400 font-mono flex items-center gap-1.5">
          <MapPin className="size-3.5 text-primary" />
          Instalaciones del Club
        </span>
      </div>

      {/* Real empty/configurable state without fabricated pitch schedules */}
      <div className="bg-slate-900 border border-white/10 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="size-4 text-primary" />
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white">
              Asignación de Campos — {selectedDay}
            </h3>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-400">
            {teams.length} equipos registrados
          </span>
        </div>

        {loading ? (
          <p className="text-xs font-mono text-slate-500 py-6 text-center">
            Cargando equipos del club...
          </p>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-400">
              No hay franjas horarias de campo guardadas para {selectedDay}. Configura tus terrenos de juego en Ajustes &rarr; Instalaciones para asignar horarios reales.
            </p>
            {teams.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                {teams.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-950 px-3 py-2.5"
                  >
                    <span className="flex items-center gap-2 text-xs font-semibold text-white truncate">
                      <Users className="size-3.5 text-slate-500 shrink-0" />
                      {t.name}
                    </span>
                    {t.category && (
                      <span className="text-[10px] font-mono text-slate-400 uppercase ml-2 shrink-0">
                        {t.category}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
