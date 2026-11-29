import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon?: LucideIcon;
  accentColor?: 'blue' | 'cyan' | 'green' | 'amber' | 'red';
  trend?: {
    value: string;
    positive?: boolean;
  };
}

export const KpiCard: React.FC<KpiCardProps> = ({
  title,
  value,
  subtitle,
  accentColor,
  trend,
}) => {
  const valueTone =
    accentColor === 'amber'
      ? 'text-[#f59e0b]'
      : accentColor === 'red'
      ? 'text-[#e5484d]'
      : 'text-[#ededed]';

  return (
    <div className="print-card flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#19191b] p-5 transition-colors duration-150 hover:border-white/[0.14]">
      <div>
        <p className="text-xs font-normal leading-4 text-[#a1a1a6]">
          {title}
        </p>
        <p className={`mt-2 truncate font-mono text-[28px] font-medium leading-none tracking-tight tabular-nums ${valueTone}`}>
          {value}
        </p>
      </div>
      {(subtitle || trend) && (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs leading-4">
          {subtitle && <span className="truncate text-[#85858b]">{subtitle}</span>}
          {trend && (
            <span
              className={`shrink-0 font-mono font-medium tabular-nums ${
                trend.positive ? 'text-[#4cc38a]' : 'text-[#f59e0b]'
              }`}
            >
              {trend.value}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
