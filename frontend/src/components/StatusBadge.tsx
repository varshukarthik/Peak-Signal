import React from 'react';

interface StatusBadgeProps {
  status: 'Normal' | 'Elevated' | 'Critical' | 'Online' | 'Offline' | 'Peak' | 'Off-Peak';
  label?: string;
}

const DOT_STYLES: Record<StatusBadgeProps['status'], string> = {
  Normal: 'bg-[#4cc38a]',
  Online: 'bg-[#4cc38a]',
  Elevated: 'bg-[#f59e0b]',
  Peak: 'bg-[#f59e0b]',
  Critical: 'bg-[#e5484d]',
  Offline: 'bg-[#e5484d]',
  'Off-Peak': 'bg-[#85858b]',
};

const TEXT_STYLES: Record<StatusBadgeProps['status'], string> = {
  Normal: 'text-[#a1a1a6]',
  Online: 'text-[#ededed]',
  Elevated: 'text-[#f59e0b]',
  Peak: 'text-[#f59e0b]',
  Critical: 'text-[#e5484d]',
  Offline: 'text-[#e5484d]',
  'Off-Peak': 'text-[#85858b]',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label }) => {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-md border border-white/[0.08] bg-[#232325] px-2 py-1 font-mono text-xs font-normal leading-4 ${TEXT_STYLES[status]}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_STYLES[status]}`} />
      <span>{label ?? status}</span>
    </span>
  );
};
