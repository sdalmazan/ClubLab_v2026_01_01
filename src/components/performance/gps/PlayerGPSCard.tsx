import React from "react";
import { GPSCanonicalSession } from "@/types/gps";
import { MetricStatusBadge } from "./MetricStatusBadge";

interface PlayerGPSCardProps {
  session: GPSCanonicalSession | null;
}

export function PlayerGPSCard({ session }: PlayerGPSCardProps) {
  if (!session) {
    return (
      <div className="flex flex-col items-center justify-center p-8 bg-slate-900 border border-dashed border-white/15 rounded-xl text-slate-400">
        <p className="text-xs font-mono font-bold uppercase text-slate-300">Sin datos GPS</p>
        <p className="text-xs text-slate-500 mt-1">
          Esta sesión no tiene telemetría GPS registrada.
        </p>
      </div>
    );
  }

  const renderMetric = (label: string, value: number | null, unit: string, status?: string) => (
    <div className="flex flex-col p-3 bg-slate-950 rounded-lg border border-white/10">
      <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">{label}</span>
      <div className="flex items-baseline gap-1 mt-1">
        <span className="text-xl font-mono font-bold text-white tabular-nums">
          {value != null ? value.toLocaleString("es-ES", { maximumFractionDigits: 1 }) : "—"}
        </span>
        <span className="text-[10px] font-mono text-slate-400">{unit}</span>
      </div>
      {status === "APPROXIMATE_RECONSTRUCTION" && (
        <MetricStatusBadge status="APPROXIMATE_RECONSTRUCTION" className="mt-1" />
      )}
    </div>
  );

  return (
    <div className="bg-slate-900 border border-white/10 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-white/10 flex justify-between items-center">
        <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white">
          Carga Externa
        </h3>
        <span className="text-[10px] font-mono text-slate-300 bg-slate-950 border border-white/10 px-2 py-0.5 rounded tabular-nums">
          {session.duration_minutes} min
        </span>
      </div>

      <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
        {renderMetric("Distancia Total", session.distance_m, "m")}
        {renderMetric("Dist / Min", session.distance_per_min, "m/min")}
        {renderMetric("HSR", session.hsd_m, "m")}
        {renderMetric("VHSR", session.vhsd_m, "m")}
        {renderMetric("Sprint", session.sprint_m, "m")}
        {renderMetric("Vel. Máxima", session.max_speed_kmh, "km/h")}
        {renderMetric("HMLD", session.hmld_m, "m", session.hmld_m_status)}
        {renderMetric("Picos Acc.", session.kinematic_spike_acc_count, "n")}
      </div>
    </div>
  );
}
