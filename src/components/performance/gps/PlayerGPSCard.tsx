import React from 'react';
import { GPSCanonicalSession } from '@/types/gps';
import { MetricStatusBadge } from './MetricStatusBadge';

interface PlayerGPSCardProps {
  session: GPSCanonicalSession | null;
}

export function PlayerGPSCard({ session }: PlayerGPSCardProps) {
  if (!session) {
    return (
      <div className="flex flex-col items-center justify-center p-8 bg-white border border-dashed border-slate-200 rounded-xl text-slate-400">
        <p className="font-medium text-slate-500">No GPS data available</p>
        <p className="text-sm">This session was not tracked or data is missing.</p>
      </div>
    );
  }

  const renderMetric = (label: string, value: number | null, unit: string, status?: string) => (
    <div className="flex flex-col p-3 bg-slate-50 rounded-lg border border-slate-100">
      <span className="text-xs text-slate-500 font-medium">{label}</span>
      <div className="flex items-baseline gap-1 mt-1">
        <span className="text-xl font-bold text-slate-800">
          {value != null ? value.toLocaleString(undefined, { maximumFractionDigits: 1 }) : '--'}
        </span>
        <span className="text-xs text-slate-500">{unit}</span>
      </div>
      {status === 'APPROXIMATE_RECONSTRUCTION' && (
        <MetricStatusBadge status="APPROXIMATE_RECONSTRUCTION" className="mt-1" />
      )}
    </div>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
      <div className="p-4 border-b border-slate-100 flex justify-between items-center">
        <h3 className="font-semibold text-slate-800">External Load</h3>
        <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-1 rounded-md">
          {session.duration_minutes} min
        </span>
      </div>
      
      <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
        {renderMetric('Total Distance', session.distance_m, 'm')}
        {renderMetric('Dist / Min', session.distance_per_min, 'm/min')}
        {renderMetric('HSD', session.hsd_m, 'm')}
        {renderMetric('VHSD', session.vhsd_m, 'm')}
        {renderMetric('Sprint', session.sprint_m, 'm')}
        {renderMetric('Max Speed', session.max_speed_kmh, 'km/h')}
        {renderMetric('HMLD', session.hmld_m, 'm', session.hmld_m_status)}
        {renderMetric('Kinematic Spikes (Acc)', session.kinematic_spike_acc_count, 'n')}
      </div>
    </div>
  );
}
