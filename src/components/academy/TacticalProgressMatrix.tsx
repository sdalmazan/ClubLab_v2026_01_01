"use client";

import { useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface TeamRow {
  id: string;
  name: string;
  sessionsCount: number;
  totalMinutes: number;
}

export function TacticalProgressMatrix() {
  const [rows, setRows] = useState<TeamRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function loadMatrix() {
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

        const { data: teams } = await supabase
          .from("teams")
          .select("id, name")
          .eq("organization_id", orgRole.organization_id)
          .order("name", { ascending: true });

        if (!teams || teams.length === 0) return;

        const monthStart = new Date();
        monthStart.setDate(1);
        const startStr = monthStart.toISOString().split("T")[0];

        const { data: sessions } = await supabase
          .from("training_sessions")
          .select("team_id, total_duration_min")
          .in(
            "team_id",
            teams.map((t: any) => t.id)
          )
          .gte("date", startStr);

        const built: TeamRow[] = teams.map((t: any) => {
          const teamSessions = (sessions || []).filter((s: any) => s.team_id === t.id);
          const totalMinutes = teamSessions.reduce(
            (sum: number, s: any) => sum + (Number(s.total_duration_min) || 0),
            0
          );
          return {
            id: t.id,
            name: t.name,
            sessionsCount: teamSessions.length,
            totalMinutes,
          };
        });

        if (!cancelled) setRows(built);
      } catch (err) {
        console.error("Error cargando matriz metodológica:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadMatrix();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-5 text-white animate-fade-in">
      <div className="bg-slate-900 border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3 flex-wrap gap-2">
          <div>
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2">
              <Activity className="size-4 text-primary" />
              Carga Metodológica Mensual por Equipo
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Sesiones y minutos reales registrados en el mes en curso.
            </p>
          </div>
        </div>

        {loading ? (
          <p className="text-xs font-mono text-slate-500 py-8 text-center">
            Cargando sesiones del mes...
          </p>
        ) : rows.length === 0 ? (
          <p className="text-xs text-slate-400 py-8 text-center">
            No hay equipos registrados todavía para calcular el cumplimiento metodológico.
          </p>
        ) : (
          <div className="bg-slate-950 border border-white/10 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-200">
                <thead className="bg-white/5 border-b border-white/10 uppercase text-[10px] font-mono font-bold text-slate-400 tracking-wider">
                  <tr>
                    <th className="p-3.5">Categoría / Equipo</th>
                    <th className="p-3.5 text-right">Sesiones (Mes)</th>
                    <th className="p-3.5 text-right">Minutos Totales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="p-3.5 font-sans font-semibold text-white">
                        {row.name}
                      </td>
                      <td className="p-3.5 text-right text-slate-300">
                        {row.sessionsCount}
                      </td>
                      <td className="p-3.5 text-right text-primary font-bold">
                        {row.totalMinutes}m
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
