import React from 'react';

interface StatusBadgeProps {
  status: 'Normal' | 'Elevated' | 'Critical' | 'Online' | 'Offline' | 'Peak' | 'Off-Peak';
  label?: string;
}

const STYLES: Record<StatusBadgeProps['status'], string> = {
  Normal: 'bg-emerald-500/15 text-[#22C55E] border-emerald-500/30',
  Online: 'bg-emerald-500/15 text-[#22C55E] border-emerald-500/30',
  Elevated: 'bg-amber-500/15 text-[#F59E0B] border-amber-500/30',
  Peak: 'bg-amber-500/15 text-[#F59E0B] border-amber-500/30',
  Critical: 'bg-red-500/15 text-[#EF4444] border-red-500/30',
  Offline: 'bg-red-500/15 text-[#EF4444] border-red-500/30',
  'Off-Peak': 'bg-cyan-500/15 text-[#22D3EE] border-cyan-500/30',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label }) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STYLES[status]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label ?? status}
    </span>
  );
};
