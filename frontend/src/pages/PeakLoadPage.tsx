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
import { AlertTriangle, BarChart2, Flame, Gauge, Sliders, TrendingDown } from 'lucide-react';
import { Card } from '../components/Card';
import { KpiCard } from '../components/KpiCard';
import { ErrorState, LoadingState } from '../components/LoadingState';
import { StatusBadge } from '../components/StatusBadge';
import { extractApiError, getPeakLoadAnalytics } from '../services/api';
import type { PeakLoadResponse } from '../types';

export const PeakLoadPage: React.FC = () => {
  const [elevated, setElevated] = useState(0.65);
  const [critical, setCritical] = useState(0.85);
  const [data, setData] = useState<PeakLoadResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
        </>
      )}
    </div>
  );
};
