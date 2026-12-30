import React from "react";
import { Activity, AlertCircle, HardDrive, Shield } from "lucide-react";

interface GPSDataQualityPanelProps {
  flags: string[];
  sampleCount: number | null;
  gapCount: number | null;
  coveragePercent: number | null;
  sourceEngine: string | null;
  contractVersion: string | null;
}

export function GPSDataQualityPanel({
  flags,
  sampleCount,
  gapCount,
  coveragePercent,
  sourceEngine,
  contractVersion,
}: GPSDataQualityPanelProps) {
  return (
    <div className="bg-slate-900 border border-white/10 rounded-xl p-4 text-xs space-y-3 h-full">
      <div className="flex items-center justify-between text-slate-300 font-mono text-[10px] uppercase tracking-wider">
        <span className="flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-primary" /> Calidad de datos
        </span>
        <span className="tabular-nums text-white">
          {coveragePercent != null ? `${coveragePercent}%` : "N/D"}
        </span>
      </div>

      {coveragePercent != null && (
        <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
          <div
            className="bg-primary h-full rounded-full"
            style={{ width: `${Math.min(100, Math.max(0, coveragePercent))}%` }}
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 text-slate-400 font-mono text-[11px]">
        <div className="flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-slate-500" />
          <span>Muestras: {sampleCount ?? "—"}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 text-slate-500" />
          <span>Huecos: {gapCount ?? "—"}</span>
        </div>
        <div className="flex items-center gap-1.5 col-span-2">
          <HardDrive className="w-3.5 h-3.5 text-slate-500" />
          <span className="truncate">
            Fuente: {sourceEngine || "N/D"} (v{contractVersion || "?"})
          </span>
        </div>
      </div>

      {flags && flags.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-1">
          {flags.map((flag, i) => (
            <span
              key={i}
              className="px-1.5 py-0.5 bg-slate-950 border border-white/10 text-slate-300 rounded text-[9px] font-mono uppercase"
            >
              {flag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
