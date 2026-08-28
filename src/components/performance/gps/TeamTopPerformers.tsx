import React from 'react';
import { TopPerformer } from '@/types/gps';
import { SampleSizeWarning } from './SampleSizeWarning';

interface TeamTopPerformersProps {
  title: string;
  metric: string;
  performers: TopPerformer[];
}

export function TeamTopPerformers({ title, metric, performers }: TeamTopPerformersProps) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-full">
      <div className="p-4 border-b border-slate-100 bg-slate-50/50">
        <h3 className="font-semibold text-slate-800 text-sm">{title}</h3>
      </div>
      
      <div className="p-4 flex-1">
        {performers.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-slate-400 italic">
            No data available
          </div>
        ) : (
          <ul className="space-y-3">
            {performers.map((p, i) => (
              <li key={p.player_id} className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-slate-400 w-4">{i + 1}.</span>
                  <span className="text-sm font-medium text-slate-700">{p.player_name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{p.value.toLocaleString(undefined, { maximumFractionDigits: 1 })}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
