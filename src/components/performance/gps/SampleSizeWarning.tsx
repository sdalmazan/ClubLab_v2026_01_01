import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SampleSizeWarningProps {
  n: number;
  className?: string;
}

export function SampleSizeWarning({ n, className }: SampleSizeWarningProps) {
  if (n >= 10) return null; // Adequate, hide

  const isInsufficient = n < 5;
  const message = isInsufficient 
    ? `Based on ${n} session${n === 1 ? '' : 's'} — statistics may not be representative`
    : `Limited sample size (${n} sessions)`;

  return (
    <div className={cn("flex items-center gap-1.5 text-xs text-amber-600 bg-amber-50 px-2.5 py-1.5 rounded-md border border-amber-100", className)}>
      <AlertTriangle className="w-3.5 h-3.5" />
      <span>{message}</span>
    </div>
  );
}
