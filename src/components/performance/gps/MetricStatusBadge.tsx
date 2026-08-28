import React from 'react';
import { MetricStatus } from '@/types/gps';
import { CheckCircle2, Info, AlertTriangle, ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

interface MetricStatusBadgeProps {
  status: MetricStatus;
  className?: string;
}

export function MetricStatusBadge({ status, className }: MetricStatusBadgeProps) {
  let icon = null;
  let text = '';
  let colorClass = '';
  let tooltipText = '';

  switch (status) {
    case 'VERIFIED_EQUIVALENT':
      icon = <CheckCircle2 className="w-3.5 h-3.5" />;
      text = 'VERIFIED';
      colorClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      tooltipText = 'Verified Equivalent - High accuracy';
      break;
    case 'HIGH_CONFIDENCE_RECONSTRUCTION':
      icon = <Info className="w-3.5 h-3.5" />;
      text = 'HIGH CONF';
      colorClass = 'bg-blue-50 text-blue-700 border-blue-200';
      tooltipText = 'High Confidence Reconstruction';
      break;
    case 'APPROXIMATE_RECONSTRUCTION':
      icon = <AlertTriangle className="w-3.5 h-3.5" />;
      text = 'APPROX';
      colorClass = 'bg-amber-50 text-amber-700 border-amber-200';
      tooltipText = 'Approximate Reconstruction';
      break;
    case 'EMPIRICAL_ONLY':
      icon = <ShieldAlert className="w-3.5 h-3.5" />;
      text = 'EMPIRICAL';
      colorClass = 'bg-orange-50 text-orange-700 border-orange-200';
      tooltipText = 'Empirical Only - Use with caution';
      break;
  }

  return (
    <div 
      className={cn("inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-medium tracking-wide shadow-sm", colorClass, className)}
      title={tooltipText}
    >
      {icon}
      <span>{text}</span>
    </div>
  );
}
