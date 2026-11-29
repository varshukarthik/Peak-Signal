import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { Card } from '../components/Card';
import { ErrorState, LoadingState } from '../components/LoadingState';
import {
  extractApiError,
  getModelInsights,
  getOverviewAnalytics,
  getPeakLoadAnalytics,
  getPredictionHistory,
} from '../services/api';
import type {
  ModelInsightsResponse,
  OverviewResponse,
  PeakLoadResponse,
  PredictionHistoryRecord,
} from '../types';
import { downloadCsv } from '../utils/export';

export const ReportsPage: React.FC = () => {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [insights, setInsights] = useState<ModelInsightsResponse | null>(null);
  const [peakLoad, setPeakLoad] = useState<PeakLoadResponse | null>(null);
  const [history, setHistory] = useState<PredictionHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, mi, pl, hist] = await Promise.all([
        getOverviewAnalytics(),
        getModelInsights(),
        getPeakLoadAnalytics({ elevated_threshold: 0.65, critical_threshold: 0.85 }),
        getPredictionHistory({ limit: 500 }),
      ]);
      setOverview(ov);
      setInsights(mi);
      setPeakLoad(pl);
      setHistory(hist.records);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  if (loading) return <LoadingState message="Preparing exportable PeakSignal reports..." />;
  if (error || !overview || !insights || !peakLoad) {
    return <ErrorState message={error ?? 'Failed to load report data.'} onRetry={loadAll} />;
  }

  const exportPredictionHistory = () => {
    const rows = history.map((r) => ({
      id: r.id,
      created_at: r.created_at,
      source: r.source,
      predicted_kwh: r.predicted_kwh,
      raw_model_prediction: r.raw_model_prediction,
      hour_correction_applied: r.hour_correction_applied,
      actual_kwh: r.actual_kwh ?? '',
      absolute_error: r.absolute_error ?? '',
      hour: r.input_features.hour,
      temp_c: r.input_features.temp,
      price_band: r.input_features.price_band,
      acorn_group: r.input_features.acorn_group,
      model_used: r.model_used,
    }));
    downloadCsv('peaksignal_prediction_history.csv', rows);
  };

  const exportHistoricalDemand = () => {
    downloadCsv('peaksignal_hourly_demand_summary.csv', overview.hourly_distribution);
  };

  const exportModelEvaluation = () => {
    const combined = [
      ...insights.validation_leaderboard.map((r) => ({ split: 'October Validation', ...r })),
      ...insights.test_benchmark.map((r) => ({ split: 'Nov-Dec Test', ...r })),
    ];
    downloadCsv('peaksignal_model_evaluation.csv', combined);
  };

  const exportPeakReport = () => {
    downloadCsv('peaksignal_peak_demand_events.csv', peakLoad.daily_peaks_recent);
  };

  return (
    <div className="space-y-6">
      <Card
        title="Exportable Intelligence Reports"
        subtitle="Download genuine CSV datasets or print a formatted PDF summary"
        action={
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
          >
            <Printer className="h-3.5 w-3.5" />
            Export / Print PDF Report
          </button>
        }
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-white/[0.08] bg-[#19191b] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#ededed]">
                  Prediction History Report
                </h3>
                <p className="mt-1 text-xs text-[#85858b]">
                  All {history.length} saved SQLite forecasts, inputs, and observed errors.
                </p>
              </div>
              <FileSpreadsheet className="h-5 w-5 text-[#a1a1a6]" />
            </div>
            <button
              type="button"
              disabled={history.length === 0}
              onClick={exportPredictionHistory}
              className="no-print mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#232325] px-3 py-1.5 text-xs font-medium text-[#ededed] hover:border-[#a1a1a6] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Download CSV ({history.length} rows)
            </button>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#19191b] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#ededed]">
                  Historical Demand Report
                </h3>
                <p className="mt-1 text-xs text-[#85858b]">
                  24-hour demand profile aggregated across 180 London households (2013).
                </p>
              </div>
              <FileSpreadsheet className="h-5 w-5 text-[#f59e0b]" />
            </div>
            <button
              type="button"
              onClick={exportHistoricalDemand}
              className="no-print mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#232325] px-3 py-1.5 text-xs font-medium text-[#ededed] hover:border-[#f59e0b]"
            >
              <Download className="h-3.5 w-3.5" />
              Download CSV (24 hours)
            </button>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#19191b] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#ededed]">
                  Model Evaluation Report
                </h3>
                <p className="mt-1 text-xs text-[#85858b]">
                  October validation & Nov–Dec test metrics (MAE, RMSE, R², WAPE).
                </p>
              </div>
              <FileSpreadsheet className="h-5 w-5 text-[#4cc38a]" />
            </div>
            <button
              type="button"
              onClick={exportModelEvaluation}
              className="no-print mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#232325] px-3 py-1.5 text-xs font-medium text-[#ededed] hover:border-[#4cc38a]"
            >
              <Download className="h-3.5 w-3.5" />
              Download CSV (9 rows)
            </button>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#19191b] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#ededed]">
                  Peak-Demand Report
                </h3>
                <p className="mt-1 text-xs text-[#85858b]">
                  Recent 30-day peak-period (17:00–19:00) demand & threshold statuses.
                </p>
              </div>
              <FileSpreadsheet className="h-5 w-5 text-[#f59e0b]" />
            </div>
            <button
              type="button"
              onClick={exportPeakReport}
              className="no-print mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#232325] px-3 py-1.5 text-xs font-medium text-[#ededed] hover:border-[#f59e0b]"
            >
              <Download className="h-3.5 w-3.5" />
              Download CSV (30 days)
            </button>
          </div>
        </div>
      </Card>

      {/* Printable Executive Summary */}
      <Card
        title="Executive Summary Preview (Printable)"
        subtitle="Included when exporting to PDF via browser print"
      >
        <div className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
          <div className="rounded-lg border border-white/[0.08] bg-[#19191b] p-3">
            <span className="text-[#85858b]">Selected Model</span>
            <p className="mt-1 font-semibold text-[#ededed]">{insights.selected_model}</p>
          </div>
          <div className="rounded-lg border border-white/[0.08] bg-[#19191b] p-3">
            <span className="text-[#85858b]">Test House MAE</span>
            <p className="mt-1 font-mono font-semibold text-[#a1a1a6]">0.2427 kWh</p>
          </div>
          <div className="rounded-lg border border-white/[0.08] bg-[#19191b] p-3">
            <span className="text-[#85858b]">Test Peak WAPE</span>
            <p className="mt-1 font-mono font-semibold text-[#4cc38a]">5.74%</p>
          </div>
          <div className="rounded-lg border border-white/[0.08] bg-[#19191b] p-3">
            <span className="text-[#85858b]">Dataset Coverage</span>
            <p className="mt-1 font-mono font-semibold text-[#ededed]">
              {overview.kpis.dataset_households} homes / 2013
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
};
