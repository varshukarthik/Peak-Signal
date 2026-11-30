import React from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';

export const LoadingState: React.FC<{ message?: string }> = ({
  message = 'Loading PeakSignal telemetry...',
}) => (
  <div className="space-y-6">
    <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-[22px] border border-[#ECE8F8] bg-white p-8 text-center shadow-[0_6px_28px_rgba(94,42,229,0.035)]">
      <Loader2 className="h-6 w-6 animate-spin text-[#5E2AE5]" strokeWidth={2} />
      <p className="text-sm font-medium text-[#6E6D7A]">{message}</p>
    </div>
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div className="flex min-h-[240px] flex-col items-center justify-center gap-3.5 rounded-[22px] border border-red-200 bg-white p-6 text-center shadow-[0_6px_28px_rgba(94,42,229,0.035)]">
    <AlertTriangle className="h-6 w-6 text-red-600" strokeWidth={2} />
    <div className="space-y-1">
      <p className="text-sm font-bold text-[#11111C]">
        Telemetry Request Failed
      </p>
      <p className="max-w-lg text-xs leading-relaxed text-[#6E6D7A]">
        {message}
      </p>
    </div>
    {onRetry && (
      <button
        onClick={onRetry}
        className="inline-flex items-center gap-2 rounded-xl border border-[#E5E0F5] bg-[#FAF9FE] px-4 py-2 text-xs font-semibold text-[#11111C] transition-colors duration-150 hover:bg-[#F0EBFF] whitespace-nowrap shrink-0"
      >
        <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} />
        Retry Request
      </button>
    )}
  </div>
);
