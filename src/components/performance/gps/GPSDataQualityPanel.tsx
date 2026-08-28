import React from 'react';
import { Activity, HardDrive, Shield } from 'lucide-react';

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
  contractVersion
}: GPSDataQualityPanelProps) {
  return (
    <div className="bg-slate-50 border border-slate-100 rounded-lg p-3 text-xs space-y-3">
      <div className="flex items-center justify-between text-slate-500 font-medium">
        <span className="flex items-center gap-1.5"><Shield className="w-4 h-4" /> Data Quality</span>
        <span>{coveragePercent != null ? `${coveragePercent}% Coverage` : 'Unknown Coverage'}</span>
      </div>
      
      {coveragePercent != null && (
        <div className="w-full bg-slate-200 rounded-full h-1.5">
          <div className="bg-blue-500 h-1.5 rounded-full" style={{ width: `${Math.min(100, Math.max(0, coveragePercent))}%` }} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 text-slate-600">
        <div className="flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-slate-400" />
          <span>Samples: {sampleCount ?? 'N/A'}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 text-slate-400" />
          <span>Gaps: {gapCount ?? 'N/A'}</span>
        </div>
        <div className="flex items-center gap-1.5 col-span-2">
          <HardDrive className="w-3.5 h-3.5 text-slate-400" />
          <span className="truncate">Source: {sourceEngine || 'Unknown'} (v{contractVersion || '?'})</span>
        </div>
      </div>
      
      {flags && flags.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-1">
          {flags.map((flag, i) => (
            <span key={i} className="px-1.5 py-0.5 bg-slate-200 text-slate-700 rounded text-[10px] uppercase font-semibold">
              {flag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// Temporary import for AlertCircle since it's not exported above
import { AlertCircle } from 'lucide-react';
