import React, { useEffect, useState } from 'react';
import { Award, Download, FileDown, FileSpreadsheet, Gauge, Printer, ShieldCheck } from 'lucide-react';
import { Card } from '../components/Card';
import { ErrorState, LoadingState } from '../components/LoadingState';
import {
  extractApiError,
  getModelInsights,
  getOverviewAnalytics,
  getPeakLoadAnalytics,
  getPredictionHistory,
} from '../services/api';
import { getCapacityPlanningReport } from '../services/portfolioApi';
import { downloadCsv } from '../utils/export';
import type {
  ModelInsightsResponse,
  OverviewResponse,
  PeakLoadResponse,
  PredictionHistoryRecord,
} from '../types';
import type { CapacityPlanReport } from '../types/portfolio';

export const ReportsPage: React.FC = () => {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [insights, setInsights] = useState<ModelInsightsResponse | null>(null);
  const [peakLoad, setPeakLoad] = useState<PeakLoadResponse | null>(null);
  const [history, setHistory] = useState<PredictionHistoryRecord[]>([]);
  const [capacityReport, setCapacityReport] = useState<CapacityPlanReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, mi, pl, hist, cap] = await Promise.all([
        getOverviewAnalytics(),
        getModelInsights(),
        getPeakLoadAnalytics({ elevated_threshold: 0.65, critical_threshold: 0.85 }),
        getPredictionHistory({ limit: 500 }),
        getCapacityPlanningReport().catch(() => null),
      ]);
      setOverview(ov);
      setInsights(mi);
      setPeakLoad(pl);
      setHistory(hist.records);
      setCapacityReport(cap);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  if (loading) {
    return <LoadingState message="Compiling exportable datasets and executive telemetry..." />;
  }

  if (error || !overview || !insights || !peakLoad) {
    return (
      <ErrorState
        message={error ?? 'Failed to load report datasets.'}
        onRetry={loadAll}
      />
    );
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
    downloadCsv(
      'peaksignal_hourly_demand_summary.csv',
      overview.hourly_distribution
    );
  };

  const exportModelEvaluation = () => {
    const combined = [
      ...insights.validation_leaderboard.map((r) => ({
        split: 'October Validation',
        ...r,
      })),
      ...insights.test_benchmark.map((r) => ({ split: 'Nov-Dec Test', ...r })),
    ];
    downloadCsv('peaksignal_model_evaluation.csv', combined);
  };

  const exportPeakReport = () => {
    downloadCsv(
      'peaksignal_peak_demand_events.csv',
      peakLoad.daily_peaks_recent
    );
  };

  const exportCapacityPlanReport = () => {
    if (!capacityReport) return;
    const contributors = capacityReport.peak_analysis.contributors || capacityReport.peak_analysis.top_contributors || [];
    const rows = contributors.map((c) => ({
      portfolio_name: capacityReport.portfolio.portfolio_name,
      allocated_capacity_kw: capacityReport.portfolio.allocated_capacity_kw,
      coincident_peak_kw: capacityReport.portfolio.coincident_peak_kw,
      headroom_kw: capacityReport.portfolio.headroom_kw,
      utilization_pct: capacityReport.portfolio.utilization_pct,
      status: capacityReport.portfolio.status,
      rank: c.rank,
      household_id: c.household_id,
      acorn_group: c.acorn_group ?? '—',
      tariff: c.tariff ?? '—',
      peak_draw_kw: c.peak_draw_kw,
      overall_mean_kw: c.overall_mean_kw,
      peak_share_pct: c.portfolio_peak_share_pct,
      peak_to_average_ratio: c.peak_to_average_ratio,
    }));
    downloadCsv('peaksignal_residential_capacity_plan.csv', rows);
  };

  const reports = [
    {
      index: '01',
      title: 'Residential Portfolio Capacity Plan',
      description: capacityReport
        ? `Active portfolio "${capacityReport.portfolio.portfolio_name}" (${capacityReport.portfolio.monitored_households} households), ${capacityReport.portfolio.allocated_capacity_kw} kW allocated, coincident peak & top contributors.`
        : 'Portfolio capacity allocation, coincident peak demand, headroom, and ranked household peak contributors.',
      countLabel: capacityReport ? `${capacityReport.portfolio.monitored_households} households` : 'Active Portfolio',
      onExport: exportCapacityPlanReport,
      disabled: !capacityReport,
    },
    {
      index: '02',
      title: 'Prediction History Ledger',
      description: `All ${history.length} saved SQLite forecasts, 14 causal inputs, seasonal bias adjustments, and observed errors.`,
      countLabel: `${history.length} rows`,
      onExport: exportPredictionHistory,
      disabled: history.length === 0,
    },
    {
      index: '03',
      title: '24-Hour Diurnal Demand Profile',
      description:
        'Hourly mean, median, and peak electricity demand aggregated across 180 London households (2013).',
      countLabel: '24 clock hours',
      onExport: exportHistoricalDemand,
      disabled: false,
    },
    {
      index: '04',
      title: 'Model Evaluation Benchmarks',
      description:
        'Complete October validation and Nov–Dec held-out test metrics (House MAE, RMSE, R², Group WAPE, Peak WAPE).',
      countLabel: '9 benchmark rows',
      onExport: exportModelEvaluation,
      disabled: false,
    },
    {
      index: '05',
      title: '30-Day Evening Peak Stress Report',
      description:
        'December 2013 daily peak-period (17:00–19:00) demand, 24h daily averages, and threshold status classifications.',
      countLabel: '30 winter days',
      onExport: exportPeakReport,
      disabled: false,
    },
  ];

  return (
    <div className="space-y-6">
      <Card
        icon={FileDown}
        title="Exportable Intelligence Reports"
        subtitle="Download structured CSV datasets directly from SQLite or print a formatted executive PDF brief"
        action={
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#5E2AE5] to-[#733EF5] px-4 py-2.5 text-xs font-bold text-white shadow-[0_6px_18px_rgba(94,42,229,0.25)] transition-all hover:brightness-105 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Executive Summary
          </button>
        }
      >
        <div className="divide-y divide-[#F1EEF9]">
          {reports.map((rep) => (
            <div
              key={rep.index}
              className="flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#5E2AE5]">
                    {rep.index}.
                  </span>
                  <h3 className="font-display text-sm font-bold text-[#11111C]">
                    {rep.title}
                  </h3>
                  <span aria-hidden="true" className="text-[#D4C8FA]">
                    ·
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#5E2AE5] tabular-nums">
                    {rep.countLabel}
                  </span>
                </div>
                <p className="text-xs text-[#6E6D7A]">
                  {rep.description}
                </p>
              </div>

              <button
                type="button"
                disabled={rep.disabled}
                onClick={rep.onExport}
                className="no-print inline-flex items-center gap-2 self-start rounded-xl border border-[#E4DFF3] bg-white px-4 py-2 text-xs font-bold text-[#1D1C2B] transition-colors hover:border-[#CFC4F7] hover:bg-[#FAF8FF] disabled:opacity-40 sm:self-center whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#5E2AE5]" />
                <Download className="h-3.5 w-3.5" />
                Download CSV
              </button>
            </div>
          ))}
        </div>
      </Card>

      {/* Residential Portfolio Capacity Planning Report */}
      {capacityReport && (
        <Card
          icon={Gauge}
          title="Residential Portfolio Capacity Planning Report"
          subtitle={`Decision-support executive brief for "${capacityReport.portfolio.portfolio_name}" — evaluated on London Smart Meter trial data`}
          action={
            <button
              type="button"
              onClick={exportCapacityPlanReport}
              className="no-print inline-flex items-center gap-2 rounded-xl bg-[#EFEAFF] px-4 py-2 text-xs font-bold text-[#5E2AE5] shadow-2xs transition-all hover:bg-[#E3DAFF] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Download Capacity Plan CSV
            </button>
          }
        >
          <div className="space-y-5">
            {/* KPI metrics strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              <div className="rounded-xl bg-[#F9F7FF] p-3">
                <span className="text-[11px] font-semibold text-[#6E6D7A]">Monitored Size</span>
                <p className="mt-1 font-display text-base font-extrabold text-[#11111C] tabular-nums">
                  {capacityReport.portfolio.monitored_households}{' '}
                  <span className="text-xs font-normal text-[#6E6D7A]">meters</span>
                </p>
              </div>

              <div className="rounded-xl bg-[#F9F7FF] p-3">
                <span className="text-[11px] font-semibold text-[#6E6D7A]">Allocated Capacity</span>
                <p className="mt-1 font-display text-base font-extrabold text-[#11111C] tabular-nums">
                  {capacityReport.portfolio.allocated_capacity_kw.toFixed(1)}{' '}
                  <span className="text-xs font-normal text-[#6E6D7A]">kW</span>
                </p>
              </div>

              <div className="rounded-xl bg-[#F9F7FF] p-3">
                <span className="text-[11px] font-semibold text-[#6E6D7A]">Coincident Peak</span>
                <p className="mt-1 font-display text-base font-extrabold text-[#5E2AE5] tabular-nums">
                  {capacityReport.portfolio.coincident_peak_kw.toFixed(2)}{' '}
                  <span className="text-xs font-normal text-[#6E6D7A]">kW</span>
                </p>
              </div>

              <div className="rounded-xl bg-[#F9F7FF] p-3">
                <span className="text-[11px] font-semibold text-[#6E6D7A]">Remaining Headroom</span>
                <p
                  className={`mt-1 font-display text-base font-extrabold tabular-nums ${
                    capacityReport.portfolio.headroom_kw < 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
                  }`}
                >
                  {capacityReport.portfolio.headroom_kw.toFixed(2)}{' '}
                  <span className="text-xs font-normal text-[#6E6D7A]">kW</span>
                </p>
              </div>

              <div className="rounded-xl bg-[#F9F7FF] p-3">
                <span className="text-[11px] font-semibold text-[#6E6D7A]">Utilization</span>
                <p className="mt-1 font-display text-base font-extrabold text-[#11111C] tabular-nums">
                  {capacityReport.portfolio.utilization_pct.toFixed(1)}%
                </p>
              </div>

              <div className="rounded-xl bg-[#F9F7FF] p-3">
                <span className="text-[11px] font-semibold text-[#6E6D7A]">Capacity Status</span>
                <div className="mt-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      capacityReport.portfolio.status === 'Sufficient'
                        ? 'bg-[#E5F7ED] text-[#15803D]'
                        : capacityReport.portfolio.status === 'Limited Headroom'
                        ? 'bg-[#FFF7E6] text-[#B45309]'
                        : 'bg-[#FEF2F2] text-[#DC2626]'
                    }`}
                  >
                    <ShieldCheck className="h-3 w-3" />
                    {capacityReport.portfolio.status}
                  </span>
                </div>
              </div>
            </div>

            {/* Top 5 Peak Contributors Table */}
            {capacityReport.peak_analysis && (
              <div className="rounded-xl border border-[#F1EEF9] overflow-hidden">
                <div className="bg-[#FAF9FE] px-4 py-2.5 border-b border-[#F1EEF9]">
                  <h4 className="text-xs font-bold text-[#11111C]">
                    Top Coincident Peak Contributors (17:00–19:00 Evening Window)
                  </h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#F1EEF9] text-[#6E6D7A] bg-white">
                        <th className="py-2 px-3 font-semibold w-10">Rank</th>
                        <th className="py-2 px-3 font-semibold">Household ID</th>
                        <th className="py-2 px-3 font-semibold">Acorn Group</th>
                        <th className="py-2 px-3 font-semibold">Tariff</th>
                        <th className="py-2 px-3 font-semibold text-right">Peak Draw (kW)</th>
                        <th className="py-2 px-3 font-semibold text-right">Portfolio Peak Share</th>
                        <th className="py-2 px-3 font-semibold text-right">Peak-to-Avg</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F5F2FC] bg-white">
                      {(capacityReport.peak_analysis.contributors || capacityReport.peak_analysis.top_contributors || [])
                        .slice(0, 5)
                        .map((c, i) => (
                          <tr key={c.household_id} className="hover:bg-[#FAF9FE]">
                            <td className="py-2 px-3 font-mono font-bold text-[#5E2AE5]">#{i + 1}</td>
                            <td className="py-2 px-3 font-mono text-[11px] font-semibold text-[#11111C]">
                              {c.household_id}
                            </td>
                            <td className="py-2 px-3 text-[#5A5968]">{c.acorn_group ?? '—'}</td>
                            <td className="py-2 px-3 text-[#5A5968]">{c.tariff ?? '—'}</td>
                            <td className="py-2 px-3 font-mono font-bold tabular-nums text-right text-[#11111C]">
                              {c.peak_draw_kw.toFixed(3)} kW
                            </td>
                            <td className="py-2 px-3 font-mono font-bold tabular-nums text-right text-[#5E2AE5]">
                              {c.portfolio_peak_share_pct.toFixed(1)}%
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-right text-[#6E6D7A]">
                              {c.peak_to_average_ratio.toFixed(2)}x
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Measurement Integrity Notice */}
            <div className="rounded-xl bg-[#F9F7FF] p-3 text-[11px] text-[#5A5968] space-y-1">
              <p className="font-semibold text-[#11111C]">Measurement Integrity Notice:</p>
              <p>
                {capacityReport.methodology.interval}. Coincident peak is calculated by summing simultaneous household demands at identical clock timestamps, preventing non-coincident peak inflation.
              </p>
            </div>
          </div>
        </Card>
      )}

      <Card
        icon={Award}
        title="Executive Benchmark Summary"
        subtitle="Formatted for clean high-contrast PDF output when using browser print"
      >
        <div className="grid grid-cols-1 gap-6 divide-y divide-[#F1EEF9] sm:grid-cols-2 lg:grid-cols-4 sm:divide-y-0 sm:divide-x">
          <div>
            <span className="text-xs font-medium text-[#6E6D7A]">
              Production Architecture
            </span>
            <p className="mt-1 font-display text-base font-extrabold text-[#11111C]">
              Calibrated {insights.selected_model}
            </p>
          </div>
          <div className="pt-4 sm:pt-0 sm:pl-6">
            <span className="text-xs font-medium text-[#6E6D7A]">
              Held-Out Test House MAE
            </span>
            <p className="mt-1 font-display text-base font-extrabold text-[#5E2AE5] tabular-nums">
              0.2427 kWh
            </p>
          </div>
          <div className="pt-4 sm:pt-0 sm:pl-6">
            <span className="text-xs font-medium text-[#6E6D7A]">
              Evening Peak-Hour WAPE
            </span>
            <p className="mt-1 font-display text-base font-extrabold text-[#15803D] tabular-nums">
              5.74% (17:00–19:00)
            </p>
          </div>
          <div className="pt-4 sm:pt-0 sm:pl-6">
            <span className="text-xs font-medium text-[#6E6D7A]">
              Trial Dataset Coverage
            </span>
            <p className="mt-1 font-display text-base font-extrabold text-[#11111C] tabular-nums">
              {overview.kpis.dataset_households} meters · 2013
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
};
