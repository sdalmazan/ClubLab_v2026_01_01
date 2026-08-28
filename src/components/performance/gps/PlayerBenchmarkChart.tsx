import React from 'react';
import { PlayerBenchmark } from '@/types/gps';
import { SampleSizeWarning } from './SampleSizeWarning';

interface PlayerBenchmarkChartProps {
  title: string;
  benchmark: PlayerBenchmark | null;
}

export function PlayerBenchmarkChart({ title, benchmark }: PlayerBenchmarkChartProps) {
  if (!benchmark || benchmark.value == null) {
    return (
      <div className="bg-white p-4 rounded-xl border border-slate-200">
        <h4 className="text-sm font-medium text-slate-600 mb-2">{title}</h4>
        <div className="h-12 flex items-center justify-center text-xs text-slate-400 bg-slate-50 rounded-lg">
          No benchmark data
        </div>
      </div>
    );
  }

  const { value, percentile, rank, total_players, sample_size, population_scope } = benchmark;
  const validPercentile = percentile != null ? Math.max(0, Math.min(100, percentile)) : 50;

  return (
    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h4 className="text-sm font-semibold text-slate-800">{title}</h4>
          <p className="text-[10px] text-slate-500 uppercase tracking-wider">{population_scope.replace(/_/g, ' ')}</p>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold text-slate-900">{value.toLocaleString(undefined, { maximumFractionDigits: 1 })}</div>
          <div className="text-xs font-medium text-blue-600">
            {percentile != null ? `P${Math.round(percentile)}` : '-'} | #{rank} of {total_players}
          </div>
        </div>
      </div>

      <div className="relative h-6 w-full mt-2 mb-2">
        {/* Background track */}
        <div className="absolute top-1/2 -translate-y-1/2 w-full h-2 bg-slate-100 rounded-full overflow-hidden">
          {/* P25-P75 range highlight (simplified to generic range for visual) */}
          <div className="absolute left-1/4 right-1/4 top-0 bottom-0 bg-blue-100" />
        </div>
        
        {/* Player Dot */}
        <div 
          className="absolute top-1/2 -translate-y-1/2 w-4 h-4 bg-blue-600 border-2 border-white rounded-full shadow-md z-10 transition-all duration-500"
          style={{ left: `calc(${validPercentile}% - 8px)` }}
        />
        
        {/* Markers */}
        <div className="absolute top-full w-full flex justify-between text-[9px] text-slate-400 mt-1">
          <span>Min</span>
          <span>Avg</span>
          <span>Max</span>
        </div>
      </div>
      
      <div className="mt-4">
        <SampleSizeWarning n={sample_size} />
      </div>
    </div>
  );
}
