import React from "react";
import { PlayerBenchmark } from "@/types/gps";
import { SampleSizeWarning } from "./SampleSizeWarning";

interface PlayerBenchmarkChartProps {
  title: string;
  benchmark: PlayerBenchmark | null;
}

export function PlayerBenchmarkChart({ title, benchmark }: PlayerBenchmarkChartProps) {
  if (!benchmark || benchmark.value == null) {
    return (
      <div className="bg-slate-900 p-4 rounded-xl border border-white/10">
        <h4 className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-2">{title}</h4>
        <div className="h-12 flex items-center justify-center text-xs font-mono text-slate-500 bg-slate-950 border border-white/5 rounded-lg">
          Sin datos de referencia
        </div>
      </div>
    );
  }

  const { value, percentile, rank, total_players, sample_size, population_scope } = benchmark;
  const validPercentile = percentile != null ? Math.max(0, Math.min(100, percentile)) : 50;

  return (
    <div className="bg-slate-900 p-4 rounded-xl border border-white/10">
      <div className="flex justify-between items-start mb-4 gap-2">
        <div className="min-w-0">
          <h4 className="text-xs font-semibold text-white truncate">{title}</h4>
          <p className="text-[9px] font-mono text-slate-500 uppercase tracking-wider">
            {population_scope.replace(/_/g, " ")}
          </p>
        </div>
        <div className="text-right shrink-0">
          <div className="text-lg font-mono font-bold text-white tabular-nums">
            {value.toLocaleString("es-ES", { maximumFractionDigits: 1 })}
          </div>
          <div className="text-[10px] font-mono font-bold text-primary tabular-nums">
            {percentile != null ? `P${Math.round(percentile)}` : "—"} · #{rank}/{total_players}
          </div>
        </div>
      </div>

      <div className="relative h-6 w-full mt-2 mb-2">
        <div className="absolute top-1/2 -translate-y-1/2 w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
          <div className="absolute left-1/4 right-1/4 top-0 bottom-0 bg-primary/20" />
        </div>

        <div
          className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 bg-primary border-2 border-slate-950 rounded-full z-10 transition-all"
          style={{ left: `calc(${validPercentile}% - 7px)` }}
        />

        <div className="absolute top-full w-full flex justify-between text-[9px] font-mono text-slate-500 mt-1">
          <span>Mín</span>
          <span>Media</span>
          <span>Máx</span>
        </div>
      </div>

      <div className="mt-4">
        <SampleSizeWarning n={sample_size} />
      </div>
    </div>
  );
}
