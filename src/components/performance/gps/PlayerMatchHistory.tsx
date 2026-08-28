import React from 'react';
import { PlayerMatchPerformance } from '@/types/gps';
import { MetricStatusBadge } from './MetricStatusBadge';

interface PlayerMatchHistoryProps {
  sessions: (PlayerMatchPerformance | { session_date: string, has_gps: false })[];
  totalMatches: number;
}

export function PlayerMatchHistory({ sessions, totalMatches }: PlayerMatchHistoryProps) {
  const matchesWithGps = sessions.filter(s => 'has_gps' in s ? s.has_gps : true).length;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
        <h3 className="font-semibold text-slate-800">Match History</h3>
        <span className="text-xs font-medium text-slate-500 bg-white px-2 py-1 rounded-md border border-slate-200">
          {matchesWithGps} / {totalMatches} GPS
        </span>
      </div>
      
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-[10px] text-slate-500 uppercase bg-slate-50 border-b border-slate-100">
            <tr>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium text-right">Dur</th>
              <th className="px-4 py-3 font-medium text-right">Dist</th>
              <th className="px-4 py-3 font-medium text-right">Dist/min</th>
              <th className="px-4 py-3 font-medium text-right">HSD</th>
              <th className="px-4 py-3 font-medium text-right">Sprint</th>
              <th className="px-4 py-3 font-medium text-right">Max Spd</th>
              <th className="px-4 py-3 font-medium text-right">HMLD</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sessions.map((session, i) => {
              const hasGps = !('has_gps' in session) || session.has_gps !== false;
              const date = new Date(session.session_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
              
              if (!hasGps) {
                return (
                  <tr key={i} className="hover:bg-slate-50/50 text-slate-400">
                    <td className="px-4 py-3 font-medium">{date}</td>
                    <td colSpan={7} className="px-4 py-3 text-center italic text-xs">No GPS data</td>
                  </tr>
                );
              }
              
              const s = session as PlayerMatchPerformance;
              const formatNum = (n: number | null) => n != null ? n.toFixed(0) : '--';
              
              return (
                <tr key={i} className="hover:bg-slate-50/50 transition-colors text-slate-700">
                  <td className="px-4 py-3 font-medium text-slate-900">{date}</td>
                  <td className="px-4 py-3 text-right">{s.duration_minutes}</td>
                  <td className="px-4 py-3 text-right">{formatNum(s.distance_m)}</td>
                  <td className="px-4 py-3 text-right">{formatNum(s.distance_per_min)}</td>
                  <td className="px-4 py-3 text-right">{formatNum(s.hsd_m)}</td>
                  <td className="px-4 py-3 text-right">{formatNum(s.sprint_m)}</td>
                  <td className="px-4 py-3 text-right">{s.max_speed_kmh?.toFixed(1) || '--'}</td>
                  <td className="px-4 py-3 text-right flex items-center justify-end gap-1">
                    {formatNum(s.hmld_m)}
                    {s.hmld_m_status === 'APPROXIMATE_RECONSTRUCTION' && (
                      <MetricStatusBadge status="APPROXIMATE_RECONSTRUCTION" />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
