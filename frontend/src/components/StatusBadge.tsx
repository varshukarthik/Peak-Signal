import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, Flame, Wifi, WifiOff } from 'lucide-react';

interface StatusBadgeProps {
  status: 'Normal' | 'Elevated' | 'Critical' | 'Online' | 'Offline' | 'Peak' | 'Off-Peak';
  label?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label }) => {
  const displayLabel = label ?? status;

  if (status === 'Critical') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 whitespace-nowrap shrink-0">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        <span>{displayLabel}</span>
      </span>
    );
  }

  if (status === 'Elevated' || status === 'Peak') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
        <Flame className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        <span>{displayLabel}</span>
      </span>
    );
  }

  if (status === 'Online' || status === 'Normal') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F7ED] px-2.5 py-1 text-xs font-semibold text-[#15803D] whitespace-nowrap shrink-0">
        {status === 'Online' ? (
          <Wifi className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        )}
        <span>{displayLabel}</span>
      </span>
    );
  }

  if (status === 'Offline') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 whitespace-nowrap shrink-0">
        <WifiOff className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        <span>{displayLabel}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F1FA] px-2.5 py-1 text-xs font-semibold text-[#5E2AE5] whitespace-nowrap shrink-0">
      <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
      <span>{displayLabel}</span>
    </span>
  );
};
