import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface CardProps {
  title?: string;
  subtitle?: string;
  kicker?: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}

export const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  kicker,
  icon: Icon,
  action,
  children,
  className = '',
  noPadding = false,
}) => {
  return (
    <section
      className={`print-card relative overflow-hidden rounded-[22px] border border-[#ECE8F8] bg-white shadow-[0_6px_28px_rgba(94,42,229,0.035)] ${
        noPadding ? '' : 'p-6 sm:p-7'
      } ${className}`}
    >
      {(title || subtitle || kicker || action || Icon) && (
        <div
          className={`flex flex-wrap items-start justify-between gap-4 ${
            noPadding ? 'border-b border-[#F1EEF9] px-6 py-4' : 'mb-5'
          }`}
        >
          <div className="flex items-start gap-3.5 min-w-0">
            {Icon && (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0EBFF] text-[#5E2AE5]">
                <Icon className="h-5 w-5" strokeWidth={2} />
              </div>
            )}
            <div className="min-w-0">
              {kicker && (
                <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#5E2AE5]">
                  {kicker}
                </p>
              )}
              {title && (
                <h2 className="font-display text-[17px] font-bold tracking-tight text-[#11111C]">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="mt-0.5 text-[13px] leading-relaxed text-[#6E6D7A]">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={noPadding ? 'p-6' : ''}>{children}</div>
    </section>
  );
};
