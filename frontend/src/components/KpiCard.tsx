import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  title: string;
  value: string;
  unit?: string;
  subtitle?: string;
  icon?: LucideIcon;
  accentColor?: 'blue' | 'cyan' | 'green' | 'amber' | 'red' | 'purple';
  trend?: {
    value: string;
    positive?: boolean;
  };
}

export const KpiCard: React.FC<KpiCardProps> = ({
  title,
  value,
  unit,
  subtitle,
  icon: Icon,
  accentColor,
  trend,
}) => {
  const valueTone =
    accentColor === 'amber'
      ? 'text-amber-600'
      : accentColor === 'red'
      ? 'text-red-600'
      : accentColor === 'green'
      ? 'text-emerald-600'
      : accentColor === 'purple' || accentColor === 'blue' || accentColor === 'cyan'
      ? 'text-[#5E2AE5]'
      : 'text-[#11111C]';

  return (
    <div className="print-card relative overflow-hidden flex flex-col justify-between rounded-[22px] border border-[#ECE8F8] bg-white p-6 shadow-[0_6px_28px_rgba(94,42,229,0.035)] transition-all duration-150 hover:border-[#DCD3FA]">
      <div>
        <div className="flex items-center gap-2.5">
          {Icon && (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F0EBFF] text-[#5E2AE5]">
              <Icon className="h-4 w-4" strokeWidth={2} />
            </div>
          )}
          <p className="text-[13px] font-bold text-[#11111C]">
            {title}
          </p>
        </div>
        <div className="mt-4 flex items-baseline gap-1.5">
          <p
            className={`truncate font-display text-[32px] font-extrabold leading-none tracking-tight tabular-nums ${valueTone}`}
          >
            {value}
          </p>
          {unit && (
            <span className="text-[15px] font-semibold text-[#11111C]">
              {unit}
            </span>
          )}
        </div>
      </div>

      {(subtitle || trend) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
          {trend && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${
                trend.positive
                  ? 'bg-[#E6F7ED] text-[#15803D]'
                  : 'bg-[#FEF3C7] text-[#B45309]'
              }`}
            >
              {trend.value}
            </span>
          )}
          {subtitle && (
            <span className="truncate text-xs text-[#6E6D7A]">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
