import React from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';

export const LoadingState: React.FC<{ message?: string }> = ({
  message = 'Loading PeakSignal telemetry...',
}) => (
  <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-xl border border-white/[0.08] bg-[#19191b] p-8 text-center">
    <Loader2 className="h-5 w-5 animate-spin text-[#a1a1a6]" strokeWidth={1.5} />
    <p className="text-sm text-[#85858b]">{message}</p>
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-xl border border-[#e5484d]/30 bg-[#19191b] p-6 text-center">
    <AlertTriangle className="h-5 w-5 text-[#e5484d]" strokeWidth={1.5} />
    <p className="max-w-lg text-sm text-[#ededed]">{message}</p>
    {onRetry && (
      <button
        onClick={onRetry}
        className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#232325] px-4 py-2 text-xs font-medium text-[#ededed] transition-colors duration-150 hover:border-white/[0.16] hover:bg-[#2c2c2f]"
      >
        <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
        Retry connection
      </button>
    )}
  </div>
);
