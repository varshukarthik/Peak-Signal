import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, BarChart2, Flame, Gauge, Sliders, TrendingDown, Users } from 'lucide-react';
import { Card } from '../components/Card';
import { KpiCard } from '../components/KpiCard';
import { ErrorState, LoadingState } from '../components/LoadingState';
import { StatusBadge } from '../components/StatusBadge';
import { extractApiError, getPeakLoadAnalytics } from '../services/api';
import { getPeakContributors } from '../services/portfolioApi';
import type { PeakLoadResponse } from '../types';
import type { PeakContributorsResponse } from '../types/portfolio';

export const PeakLoadPage: React.FC = () => {
  const [elevated, setElevated] = useState(0.65);
  const [critical, setCritical] = useState(0.85);
  const [data, setData] = useState<PeakLoadResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [peakContributors, setPeakContributors] = useState<PeakContributorsResponse | null>(null);

  const loadPeakData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPeakLoadAnalytics({
        elevated_threshold: elevated,
        critical_threshold: Math.max(critical, elevated + 0.05),
      });
      setData(res);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPeakData();
    getPeakContributors().then(setPeakContributors).catch(() => {});
  }, []);

  const tooltipStyle = {
    backgroundColor: '#FFFFFF',
    borderColor: '#ECE8F8',
    borderRadius: '14px',
    fontSize: '12px',
    color: '#11111C',
    boxShadow: '0 8px 24px rgba(94, 42, 229, 0.08)',
  };

  const getStatusColor = (status: 'Normal' | 'Elevated' | 'Critical') => {
    if (status === 'Critical') return '#DC2626';
    if (status === 'Elevated') return '#5E2AE5';
    return '#C4B5FD';
  };

  return (
    <div className="space-y-6">
      <Card
        icon={Sliders}
        title="Peak Load &amp; Configurable Alert Thresholds"
        subtitle="Calibrate Elevated and Critical kWh/household thresholds to classify 24-hour diurnal risk and winter evening peak stress"
      >
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#3F3E4D]">
                Elevated Load Threshold
              </span>
              <span className="font-mono font-bold text-[#5E2AE5] tabular-nums">
                {elevated.toFixed(2)} kWh
              </span>
            </div>
            <input
              type="range"
              min="0.35"
              max="1.00"
              step="0.05"
              value={elevated}
              onChange={(e) => setElevated(Number(e.target.value))}
              className="mt-2.5 w-full"
            />
            <p className="mt-1 text-[11px] text-[#6E6D7A]">
              Triggers early demand-response advisory
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#3F3E4D]">
                Critical Stress Threshold
              </span>
              <span className="font-mono font-bold text-red-600 tabular-nums">
                {critical.toFixed(2)} kWh
              </span>
            </div>
            <input
              type="range"
              min="0.50"
              max="1.40"
              step="0.05"
              value={critical}
              onChange={(e) => setCritical(Number(e.target.value))}
              className="mt-2.5 w-full"
            />
            <p className="mt-1 text-[11px] text-[#6E6D7A]">
              Marks severe evening feeder peak events
            </p>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={loadPeakData}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5E2AE5] to-[#733EF5] px-4 py-2.5 text-xs font-bold text-white shadow-[0_6px_18px_rgba(94,42,229,0.25)] transition-all hover:brightness-105 whitespace-nowrap shrink-0"
            >
              <Sliders className="h-3.5 w-3.5" />
              Recalculate Classifications
            </button>
          </div>
        </div>
      </Card>

      {loading ? (
        <LoadingState message="Evaluating peak demand thresholds across 180 London households..." />
      ) : error || !data ? (
        <ErrorState
          message={error ?? 'Unable to load peak load analysis.'}
          onRetry={loadPeakData}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              icon={Flame}
              title="Peak Hour Mean Load"
              value={data.summary.peak_hour_avg_kwh.toFixed(4)}
              unit="kWh"
              subtitle={`Maximum at ${String(data.summary.peak_hour).padStart(2, '0')}:00 UK clock`}
              accentColor="purple"
            />
            <KpiCard
              icon={TrendingDown}
              title="Overnight Minimum Load"
              value={data.summary.lowest_hour_avg_kwh.toFixed(4)}
              unit="kWh"
              subtitle={`Baseload trough at ${String(data.summary.lowest_hour).padStart(2, '0')}:00 UK clock`}
            />
            <KpiCard
              icon={Gauge}
              title="Single-Meter Max Spike"
              value={data.summary.single_meter_max_kwh.toFixed(3)}
              unit="kWh"
              subtitle="Highest recorded 1-hour household reading"
              accentColor="purple"
            />
            <KpiCard
              icon={AlertTriangle}
              title="Threshold Exceedance Days"
              value={`${data.summary.critical_days_count} Crit · ${data.summary.elevated_days_count} Elev`}
              subtitle="2013 days exceeding configured thresholds"
              accentColor={data.summary.critical_days_count > 0 ? 'red' : 'green'}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card
              icon={BarChart2}
              title="24-Hour Threshold Status Profile"
              subtitle="Hourly mean demand colored by Normal (lavender), Elevated (deep violet), and Critical (crimson) status"
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.hourly_profile}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                    <XAxis dataKey="label" stroke="#8E8D9C" fontSize={11} minTickGap={12} />
                    <YAxis stroke="#8E8D9C" fontSize={11} unit=" kWh" width={60} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <ReferenceLine
                      y={data.summary.elevated_threshold}
                      stroke="#5E2AE5"
                      strokeDasharray="3 3"
                    />
                    <ReferenceLine
                      y={data.summary.critical_threshold}
                      stroke="#DC2626"
                      strokeDasharray="3 3"
                    />
                    <Bar dataKey="mean_kwh" name="Mean Demand (kWh)" radius={[5, 5, 0, 0]}>
                      {data.hourly_profile.map((h) => (
                        <Cell key={h.hour} fill={getStatusColor(h.status)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card
              icon={Flame}
              title="30-Day Evening Peak Comparison (17:00–19:00)"
              subtitle="Daily average demand during the UK evening peak window across the final 30 days of 2013"
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.daily_peaks_recent}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                    <XAxis dataKey="date" stroke="#8E8D9C" fontSize={11} minTickGap={18} />
                    <YAxis stroke="#8E8D9C" fontSize={11} unit=" kWh" width={60} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <ReferenceLine
                      y={data.summary.elevated_threshold}
                      stroke="#5E2AE5"
                      strokeDasharray="3 3"
                    />
                    <ReferenceLine
                      y={data.summary.critical_threshold}
                      stroke="#DC2626"
                      strokeDasharray="3 3"
                    />
                    <Bar
                      dataKey="peak_period_kwh"
                      name="Peak Period Mean (kWh)"
                      radius={[5, 5, 0, 0]}
                    >
                      {data.daily_peaks_recent.map((d) => (
                        <Cell key={d.date} fill={getStatusColor(d.status)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card
            icon={AlertTriangle}
            title="Historical High-Demand Alert Events"
            subtitle="Highest evening peak-period demand days in 2013 exceeding the configured Elevated threshold"
          >
            {data.high_demand_alerts.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#6E6D7A]">
                No historical days exceed the current Elevated threshold (
                {data.summary.elevated_threshold.toFixed(2)} kWh). Lower the threshold slider above
                to inspect peak events.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#F1EEF9] text-[#6E6D7A]">
                      <th className="py-2.5 pr-4 font-semibold">Calendar Date</th>
                      <th className="py-2.5 pr-4 font-semibold text-right">
                        Evening Peak Mean (17:00–19:00)
                      </th>
                      <th className="py-2.5 pr-4 font-semibold text-right">24h Daily Mean</th>
                      <th className="py-2.5 pr-4 font-semibold text-right">Peak Multiplier</th>
                      <th className="py-2.5 font-semibold text-right">Classification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F5F2FC]">
                    {data.high_demand_alerts.map((a) => (
                      <tr
                        key={a.date}
                        className="transition-colors hover:bg-[#FAF9FE]"
                      >
                        <td className="py-2.5 pr-4 font-mono font-semibold tabular-nums text-[#11111C]">
                          {a.date}
                        </td>
                        <td className="py-2.5 pr-4 font-mono font-bold tabular-nums text-right text-[#11111C]">
                          {a.peak_period_kwh.toFixed(4)} kWh
                        </td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums text-right text-[#6E6D7A]">
                          {a.daily_mean_kwh.toFixed(4)} kWh
                        </td>
                        <td className="py-2.5 pr-4 font-mono font-bold tabular-nums text-right text-[#5E2AE5]">
                          {a.daily_mean_kwh > 0
                            ? `${(a.peak_period_kwh / a.daily_mean_kwh).toFixed(2)}x`
                            : '—'}
                        </td>
                        <td className="py-2.5 text-right">
                          <StatusBadge status={a.severity} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Household-Level Peak Contribution Analysis */}
          {peakContributors && peakContributors.top_contributors.length > 0 && (
            <Card
              icon={Users}
              title="Household-Level Peak Contribution Analysis"
              subtitle={`Top peak-contributing households in portfolio "${peakContributors.portfolio_name}" during 17:00–19:00 UK evening peak`}
            >
              {/* Summary insights */}
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-[#F9F7FF] p-3">
                  <p className="text-[11px] font-semibold text-[#6E6D7A]">Portfolio Peak (17–19h)</p>
                  <p className="font-display text-[18px] font-extrabold text-[#11111C] tabular-nums">
                    {peakContributors.portfolio_coincident_peak_kw.toFixed(2)} <span className="text-xs font-semibold text-[#6E6D7A]">kW</span>
                  </p>
                </div>
                <div className="rounded-xl bg-[#F9F7FF] p-3">
                  <p className="text-[11px] font-semibold text-[#6E6D7A]">Households in Portfolio</p>
                  <p className="font-display text-[18px] font-extrabold text-[#11111C] tabular-nums">{peakContributors.portfolio_household_count}</p>
                </div>
                <div className="rounded-xl bg-[#F9F7FF] p-3">
                  <p className="text-[11px] font-semibold text-[#6E6D7A]">Top 15 Share of Peak</p>
                  <p className="font-display text-[18px] font-extrabold text-[#11111C] tabular-nums">
                    {peakContributors.top_contributors.slice(0, 15).reduce((s, c) => s + c.portfolio_peak_share_pct, 0).toFixed(1)} <span className="text-xs font-semibold text-[#6E6D7A]">%</span>
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#F1EEF9] text-[#6E6D7A]">
                      <th className="py-2.5 pr-3 font-semibold w-10">Rank</th>
                      <th className="py-2.5 pr-4 font-semibold">Household ID</th>
                      <th className="py-2.5 pr-4 font-semibold">Acorn Group</th>
                      <th className="py-2.5 pr-4 font-semibold">Tariff</th>
                      <th className="py-2.5 pr-4 font-semibold text-right">Peak Draw (kW)</th>
                      <th className="py-2.5 pr-4 font-semibold text-right">Portfolio Share</th>
                      <th className="py-2.5 font-semibold text-right">Peak-to-Avg Ratio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F5F2FC]">
                    {peakContributors.top_contributors.slice(0, 15).map((c, i) => (
                      <tr key={c.household_id} className="transition-colors hover:bg-[#FAF9FE]">
                        <td className="py-2.5 pr-3">
                          <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold ${
                            i === 0 ? 'bg-[#FFF7E6] text-[#B45309]' :
                            i === 1 ? 'bg-[#F5F3FB] text-[#5E2AE5]' :
                            i === 2 ? 'bg-[#F0FFF4] text-[#15803D]' :
                            'bg-[#F5F3FB] text-[#6E6D7A]'
                          }`}>
                            {i + 1}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-[11px] font-semibold text-[#11111C] max-w-[160px] truncate">
                          {c.household_id}
                        </td>
                        <td className="py-2.5 pr-4 text-[#5A5968]">{c.acorn_group ?? '—'}</td>
                        <td className="py-2.5 pr-4 text-[#5A5968]">{c.tariff ?? '—'}</td>
                        <td className="py-2.5 pr-4 font-mono font-bold tabular-nums text-right text-[#11111C]">
                          {c.peak_draw_kw.toFixed(4)}
                        </td>
                        <td className="py-2.5 pr-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#EFEAFF]">
                              <div
                                className="h-1.5 rounded-full bg-[#5E2AE5]"
                                style={{ width: `${Math.min(c.portfolio_peak_share_pct * 3, 100)}%` }}
                              />
                            </div>
                            <span className="font-mono font-semibold tabular-nums text-[#5E2AE5]">
                              {c.portfolio_peak_share_pct.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 font-mono font-bold tabular-nums text-right text-[#11111C]">
                          {c.peak_to_average_ratio.toFixed(2)}x
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Insight bullets */}
              <div className="mt-4 rounded-xl bg-[#F9F7FF] p-4 space-y-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#5E2AE5] mb-2">Key Insights</p>
                {peakContributors.top_contributors.length > 0 && (
                  <p className="text-[12px] text-[#3F3E4D]">
                    • Household <span className="font-mono font-bold">{peakContributors.top_contributors[0].household_id.slice(0, 20)}…</span> is the highest peak contributor at {peakContributors.top_contributors[0].peak_draw_kw.toFixed(4)} kW ({peakContributors.top_contributors[0].portfolio_peak_share_pct.toFixed(1)}% of portfolio peak).
                  </p>
                )}
                <p className="text-[12px] text-[#3F3E4D]">
                  • Portfolio coincident peak during 17:00–19:00 is <span className="font-bold">{peakContributors.portfolio_coincident_peak_kw.toFixed(2)} kW</span> across {peakContributors.portfolio_household_count} households.
                </p>
                <p className="text-[12px] text-[#3F3E4D]">
                  • High peak-to-average ratios (&gt;2x) indicate households with volatile intraday demand patterns requiring closer capacity monitoring.
                </p>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
};

