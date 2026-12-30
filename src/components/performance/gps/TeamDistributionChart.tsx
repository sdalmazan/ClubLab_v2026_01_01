import React from "react";
import { TeamDistributions } from "@/types/gps";

interface TeamDistributionChartProps {
  title: string;
  data: TeamDistributions | null;
}

export function TeamDistributionChart({ title, data }: TeamDistributionChartProps) {
  if (!data) {
    return (
      <div className="bg-slate-900 p-4 rounded-xl border border-white/10">
        <h4 className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-2">{title}</h4>
        <div className="h-20 flex items-center justify-center text-xs font-mono text-slate-500 bg-slate-950 border border-white/5 rounded-lg">
          Sin datos de distribución
        </div>
      </div>
    );
  }

  const range = data.max - data.min || 1;
  const getPos = (val: number) => ((val - data.min) / range) * 100;

  return (
    <div className="bg-slate-900 p-5 rounded-xl border border-white/10">
      <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300 mb-6">
        {title}
      </h4>

      <div className="relative h-8 w-full mt-2">
        <div className="absolute top-1/2 -translate-y-1/2 w-full h-1 bg-slate-800 rounded-full" />

        <div
          className="absolute top-1/2 -translate-y-1/2 h-4 bg-primary/20 border border-primary/40 rounded-sm"
          style={{
            left: `${getPos(data.p25)}%`,
            width: `${getPos(data.p75) - getPos(data.p25)}%`,
          }}
        />

        <div
          className="absolute top-1/2 -translate-y-1/2 h-6 w-1 bg-primary rounded-full z-10"
          style={{ left: `calc(${getPos(data.p50)}% - 2px)` }}
        />

        <div
          className="absolute top-1/2 -translate-y-1/2 h-[1px] bg-slate-600"
          style={{ left: "0%", width: `${getPos(data.p25)}%` }}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 h-[1px] bg-slate-600"
          style={{ left: `${getPos(data.p75)}%`, width: `${100 - getPos(data.p75)}%` }}
        />

        <div className="absolute top-1/2 -translate-y-1/2 h-3 w-[1px] bg-slate-500" style={{ left: "0%" }} />
        <div className="absolute top-1/2 -translate-y-1/2 h-3 w-[1px] bg-slate-500" style={{ left: "100%" }} />
      </div>

      <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-3 tabular-nums">
        <span>Mín: {data.min.toFixed(0)}</span>
        <span>Mediana: {data.p50.toFixed(0)}</span>
        <span>Máx: {data.max.toFixed(0)}</span>
      </div>
    </div>
  );
}
