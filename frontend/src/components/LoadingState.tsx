import React from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';

export const LoadingState: React.FC<{ message?: string }> = ({
  message = 'Loading PeakSignal intelligence...',
}) => (
  <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-xl border border-slate-800/80 bg-[#142238]/60 p-8 text-center">
    <Loader2 className="h-7 w-7 animate-spin text-[#22D3EE]" />
    <p className="text-sm text-[#94A3B8]">{message}</p>
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-xl border border-red-500/30 bg-red-500/5 p-6 text-center">
    <AlertTriangle className="h-7 w-7 text-[#EF4444]" />
    <p className="max-w-lg text-sm text-[#F8FAFC]">{message}</p>
    {onRetry && (
      <button
        onClick={onRetry}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#101A2B] px-3.5 py-1.5 text-xs font-medium text-[#F8FAFC] transition hover:border-[#3B82F6]"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Retry Connection
      </button>
    )}
  </div>
);
