import React from 'react';
import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon: LucideIcon;
  accentColor?: 'blue' | 'cyan' | 'green' | 'amber' | 'red';
  trend?: {
    value: string;
    positive?: boolean;
  };
}

const ACCENT_MAP = {
  blue: 'bg-blue-500/10 text-[#3B82F6] border-blue-500/20',
  cyan: 'bg-cyan-500/10 text-[#22D3EE] border-cyan-500/20',
  green: 'bg-emerald-500/10 text-[#22C55E] border-emerald-500/20',
  amber: 'bg-amber-500/10 text-[#F59E0B] border-amber-500/20',
  red: 'bg-red-500/10 text-[#EF4444] border-red-500/20',
};

export const KpiCard: React.FC<KpiCardProps> = ({
  title,
  value,
  subtitle,
  icon: Icon,
  accentColor = 'blue',
  trend,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="print-card rounded-xl border border-slate-800/80 bg-[#142238] p-5 shadow-sm transition-colors hover:border-slate-700/80"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-[#94A3B8]">
            {title}
          </p>
          <p className="mt-2 truncate font-mono text-2xl font-bold tracking-tight text-[#F8FAFC]">
            {value}
          </p>
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${ACCENT_MAP[accentColor]}`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
      {(subtitle || trend) && (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          {subtitle && <span className="truncate text-[#94A3B8]">{subtitle}</span>}
          {trend && (
            <span
              className={`shrink-0 font-mono font-medium ${
                trend.positive ? 'text-[#22C55E]' : 'text-[#F59E0B]'
              }`}
            >
              {trend.value}
            </span>
          )}
        </div>
      )}
    </motion.div>
  );
};
