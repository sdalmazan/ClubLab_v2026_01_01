import React from "react";
import { TopPerformer } from "@/types/gps";

interface TeamTopPerformersProps {
  title: string;
  metric: string;
  performers: TopPerformer[];
}

export function TeamTopPerformers({ title, performers }: TeamTopPerformersProps) {
  return (
    <div className="bg-slate-900 rounded-xl border border-white/10 overflow-hidden flex flex-col h-full">
      <div className="p-3.5 border-b border-white/10 bg-slate-950">
        <h3 className="font-mono font-bold uppercase tracking-wider text-slate-300 text-[11px]">
          {title}
        </h3>
      </div>

      <div className="p-3.5 flex-1">
        {performers.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 py-4">
            Sin datos disponibles
          </div>
        ) : (
          <ul className="divide-y divide-white/5">
            {performers.map((p, i) => (
              <li key={p.player_id} className="flex items-center justify-between py-2 first:pt-0 last:pb-0 gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums w-4 shrink-0">
                    {i + 1}
                  </span>
                  <span className="text-xs font-medium text-white truncate">{p.player_name}</span>
                </div>
                <span className="font-mono font-bold text-xs text-primary tabular-nums shrink-0">
                  {p.value.toLocaleString("es-ES", { maximumFractionDigits: 1 })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
