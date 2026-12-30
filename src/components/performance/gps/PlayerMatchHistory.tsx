import React from "react";
import { PlayerMatchPerformance } from "@/types/gps";
import { MetricStatusBadge } from "./MetricStatusBadge";

interface PlayerMatchHistoryProps {
  sessions: (PlayerMatchPerformance | { session_date: string; has_gps: false })[];
  totalMatches: number;
}

export function PlayerMatchHistory({ sessions, totalMatches }: PlayerMatchHistoryProps) {
  const matchesWithGps = sessions.filter((s) => ("has_gps" in s ? s.has_gps : true)).length;

  return (
    <div className="bg-slate-900 rounded-xl border border-white/10 overflow-hidden">
      <div className="p-4 border-b border-white/10 flex justify-between items-center bg-slate-950">
        <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white">
          Historial de Partidos
        </h3>
        <span className="text-[10px] font-mono text-slate-300 bg-slate-900 px-2 py-0.5 rounded border border-white/10 tabular-nums">
          {matchesWithGps} / {totalMatches} GPS
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="text-[10px] font-mono text-slate-500 uppercase bg-slate-950 border-b border-white/10">
            <tr>
              <th className="px-3 py-2.5">Fecha</th>
              <th className="px-3 py-2.5 text-right">Min</th>
              <th className="px-3 py-2.5 text-right">Dist</th>
              <th className="px-3 py-2.5 text-right">m/min</th>
              <th className="px-3 py-2.5 text-right">HSR</th>
              <th className="px-3 py-2.5 text-right">Sprint</th>
              <th className="px-3 py-2.5 text-right">Vmáx</th>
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
                    <td colSpan={7} className="px-3 py-2.5 text-center font-sans text-xs">
                      Sin datos GPS
                    </td>
                  </tr>
                );
              }

              const s = session as PlayerMatchPerformance;
              const formatNum = (n: number | null) => (n != null ? n.toFixed(0) : "—");

              return (
                <tr key={i} className="hover:bg-white/[0.02] transition-colors text-slate-300">
                  <td className="px-3 py-2.5 text-white">{date}</td>
                  <td className="px-3 py-2.5 text-right">{s.duration_minutes}</td>
                  <td className="px-3 py-2.5 text-right">{formatNum(s.distance_m)}</td>
                  <td className="px-3 py-2.5 text-right">{formatNum(s.distance_per_min)}</td>
                  <td className="px-3 py-2.5 text-right">{formatNum(s.hsd_m)}</td>
                  <td className="px-3 py-2.5 text-right">{formatNum(s.sprint_m)}</td>
                  <td className="px-3 py-2.5 text-right">{s.max_speed_kmh?.toFixed(1) || "—"}</td>
                  <td className="px-3 py-2.5 text-right flex items-center justify-end gap-1">
                    {formatNum(s.hmld_m)}
                    {s.hmld_m_status === "APPROXIMATE_RECONSTRUCTION" && (
                      <MetricStatusBadge status="APPROXIMATE_RECONSTRUCTION" />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
