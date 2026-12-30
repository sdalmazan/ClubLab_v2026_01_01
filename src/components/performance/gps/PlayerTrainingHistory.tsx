import React from "react";
import { PlayerTrainingPerformance } from "@/types/gps";

interface PlayerTrainingHistoryProps {
  sessions: (PlayerTrainingPerformance | { session_date: string; has_gps: false; session_type: string })[];
}

export function PlayerTrainingHistory({ sessions }: PlayerTrainingHistoryProps) {
  return (
    <div className="bg-slate-900 rounded-xl border border-white/10 overflow-hidden">
      <div className="p-4 border-b border-white/10 flex justify-between items-center bg-slate-950">
        <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white">
          Historial de Entrenamientos
        </h3>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="text-[10px] font-mono text-slate-500 uppercase bg-slate-950 border-b border-white/10">
            <tr>
              <th className="px-3 py-2.5">Fecha</th>
              <th className="px-3 py-2.5">Tipo</th>
              <th className="px-3 py-2.5 text-right">Min</th>
              <th className="px-3 py-2.5 text-right">Dist</th>
              <th className="px-3 py-2.5 text-right">m/min</th>
              <th className="px-3 py-2.5 text-right">HSR</th>
              <th className="px-3 py-2.5 text-right">Sprint</th>
              <th className="px-3 py-2.5 text-right">HMLD</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 font-mono tabular-nums">
            {sessions.map((session, i) => {
              const hasGps = !("has_gps" in session) || session.has_gps !== false;
              const date = new Date(session.session_date).toLocaleDateString("es-ES", {
                day: "2-digit",
                month: "short",
              });

              if (!hasGps) {
                return (
                  <tr key={i} className="text-slate-500">
                    <td className="px-3 py-2.5">{date}</td>
                    <td className="px-3 py-2.5 text-[10px] uppercase">
                      {"session_type" in session ? session.session_type : "—"}
                    </td>
                    <td colSpan={6} className="px-3 py-2.5 text-center font-sans text-xs">
                      Sin datos GPS
                    </td>
                  </tr>
                );
              }

              const s = session as PlayerTrainingPerformance;
              const formatNum = (n: number | null) => (n != null ? n.toFixed(0) : "—");

              return (
                <tr key={i} className="hover:bg-white/[0.02] transition-colors text-slate-300">
                  <td className="px-3 py-2.5 text-white">{date}</td>
                  <td className="px-3 py-2.5 text-[10px] uppercase text-slate-400">{s.session_type}</td>
                  <td className="px-3 py-2.5 text-right">{s.duration_minutes}</td>
                  <td className="px-3 py-2.5 text-right">{formatNum(s.distance_m)}</td>
                  <td className="px-3 py-2.5 text-right">{formatNum(s.distance_per_min)}</td>
                  <td className="px-3 py-2.5 text-right">{formatNum(s.hsd_m)}</td>
                  <td className="px-3 py-2.5 text-right">{formatNum(s.sprint_m)}</td>
                  <td className="px-3 py-2.5 text-right">{formatNum(s.hmld_m)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
