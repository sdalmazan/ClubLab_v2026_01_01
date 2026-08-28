import React from 'react';
import { GPSCoverageStatus } from '@/types/gps';
import { cn } from '@/lib/utils';

interface PlayerGPSCoverageBadgeProps {
  status: GPSCoverageStatus;
  percent?: number;
  className?: string;
}

export function PlayerGPSCoverageBadge({ status, percent, className }: PlayerGPSCoverageBadgeProps) {
  let colorClass = '';
  let label = status.toString();

  switch (status) {
    case 'FULL':
      colorClass = 'bg-emerald-500 text-white';
      break;
    case 'PARTIAL':
    case 'MATCH_ONLY':
      colorClass = 'bg-amber-500 text-white';
      label = percent !== undefined ? `${percent}% GPS` : 'PARTIAL';
      break;
    case 'NONE':
      colorClass = 'bg-red-500 text-white';
      break;
    default:
      colorClass = 'bg-slate-300 text-slate-700';
  }

  return (
    <span className={cn("inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider", colorClass, className)}>
      {label}
    </span>
  );
}
