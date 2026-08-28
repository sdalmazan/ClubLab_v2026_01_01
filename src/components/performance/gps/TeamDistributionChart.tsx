import React from 'react';
import { TeamDistributions } from '@/types/gps';

interface TeamDistributionChartProps {
  title: string;
  data: TeamDistributions | null;
}

export function TeamDistributionChart({ title, data }: TeamDistributionChartProps) {
  if (!data) {
    return (
      <div className="bg-white p-4 rounded-xl border border-slate-200">
        <h4 className="text-sm font-medium text-slate-600 mb-2">{title}</h4>
        <div className="h-20 flex items-center justify-center text-xs text-slate-400 bg-slate-50 rounded-lg">
          No distribution data
        </div>
      </div>
    );
  }

  // Calculate percentages for positioning (0 to 100) based on min and max
  const range = data.max - data.min || 1;
  const getPos = (val: number) => ((val - data.min) / range) * 100;

  return (
    <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
      <h4 className="text-sm font-semibold text-slate-800 mb-6">{title}</h4>
      
      <div className="relative h-8 w-full mt-2">
        {/* Track */}
        <div className="absolute top-1/2 -translate-y-1/2 w-full h-1 bg-slate-100 rounded-full" />
        
        {/* P25 to P75 Box */}
        <div 
          className="absolute top-1/2 -translate-y-1/2 h-4 bg-blue-100 border border-blue-200 rounded-sm"
          style={{ 
            left: `${getPos(data.p25)}%`, 
            width: `${getPos(data.p75) - getPos(data.p25)}%` 
          }}
        />
        
        {/* Median (P50) Line */}
        <div 
          className="absolute top-1/2 -translate-y-1/2 h-6 w-1 bg-blue-500 rounded-full shadow-sm z-10"
          style={{ left: `calc(${getPos(data.p50)}% - 2px)` }}
        />
        
        {/* Whiskers (Min to Max) */}
        <div className="absolute top-1/2 -translate-y-1/2 h-[1px] bg-slate-300" style={{ left: '0%', width: `${getPos(data.p25)}%` }} />
        <div className="absolute top-1/2 -translate-y-1/2 h-[1px] bg-slate-300" style={{ left: `${getPos(data.p75)}%`, width: `${100 - getPos(data.p75)}%` }} />
        
        {/* End caps */}
        <div className="absolute top-1/2 -translate-y-1/2 h-3 w-[1px] bg-slate-400" style={{ left: '0%' }} />
        <div className="absolute top-1/2 -translate-y-1/2 h-3 w-[1px] bg-slate-400" style={{ left: '100%' }} />
      </div>
      
      <div className="flex justify-between text-[10px] text-slate-400 mt-3 font-medium">
        <span>Min: {data.min.toFixed(0)}</span>
        <span>Median: {data.p50.toFixed(0)}</span>
        <span>Max: {data.max.toFixed(0)}</span>
      </div>
    </div>
  );
}
