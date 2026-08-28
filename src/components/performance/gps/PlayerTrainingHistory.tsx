import React from 'react';
import { PlayerTrainingPerformance } from '@/types/gps';
import { MetricStatusBadge } from './MetricStatusBadge';

interface PlayerTrainingHistoryProps {
  sessions: (PlayerTrainingPerformance | { session_date: string, has_gps: false, session_type: string })[];
}

export function PlayerTrainingHistory({ sessions }: PlayerTrainingHistoryProps) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
        <h3 className="font-semibold text-slate-800">Training History</h3>
      </div>
      
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-[10px] text-slate-500 uppercase bg-slate-50 border-b border-slate-100">
            <tr>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium text-right">Dur</th>
              <th className="px-4 py-3 font-medium text-right">Dist</th>
              <th className="px-4 py-3 font-medium text-right">Dist/min</th>
              <th className="px-4 py-3 font-medium text-right">HSD</th>
              <th className="px-4 py-3 font-medium text-right">Sprint</th>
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
                    <td className="px-4 py-3 text-[10px] uppercase">{('session_type' in session) ? session.session_type : 'UNKNOWN'}</td>
                    <td colSpan={6} className="px-4 py-3 text-center italic text-xs">No GPS data</td>
                  </tr>
                );
              }
              
              const s = session as PlayerTrainingPerformance;
              const formatNum = (n: number | null) => n != null ? n.toFixed(0) : '--';
              
              return (
                <tr key={i} className="hover:bg-slate-50/50 transition-colors text-slate-700">
                  <td className="px-4 py-3 font-medium text-slate-900">{date}</td>
                  <td className="px-4 py-3 text-[10px] uppercase text-slate-500 font-medium">{s.session_type}</td>
                  <td className="px-4 py-3 text-right">{s.duration_minutes}</td>
                  <td className="px-4 py-3 text-right">{formatNum(s.distance_m)}</td>
                  <td className="px-4 py-3 text-right">{formatNum(s.distance_per_min)}</td>
                  <td className="px-4 py-3 text-right">{formatNum(s.hsd_m)}</td>
                  <td className="px-4 py-3 text-right">{formatNum(s.sprint_m)}</td>
                  <td className="px-4 py-3 text-right flex items-center justify-end gap-1">
                    {formatNum(s.hmld_m)}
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
