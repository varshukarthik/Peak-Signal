import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AlertTriangle, Flame, Gauge, TrendingDown } from 'lucide-react';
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
import { Card } from '../components/Card';
import { KpiCard } from '../components/KpiCard';
import { ErrorState, LoadingState } from '../components/LoadingState';
import { StatusBadge } from '../components/StatusBadge';
import { extractApiError, getPeakLoadAnalytics } from '../services/api';
import type { PeakLoadResponse } from '../types';

export const PeakLoadPage: React.FC = () => {
  const { refreshTick } = useOutletContext<{ refreshTick: number }>();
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
  }, [refreshTick]);

  return (
    <div className="space-y-6">
      {/* Configurable Threshold Controls */}
      <Card
        title="Configurable Demand Thresholds"
        subtitle="Adjust feeder-average kWh/household thresholds to classify Normal, Elevated, and Critical demand periods"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="block">
            <div className="flex justify-between text-xs">
              <span className="text-[#85858b]">Elevated Threshold (kWh)</span>
              <span className="font-mono font-semibold text-[#f59e0b]">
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
              className="mt-2 w-full accent-[#f59e0b]"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-xs">
              <span className="text-[#85858b]">Critical Threshold (kWh)</span>
              <span className="font-mono font-semibold text-[#e5484d]">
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
              className="mt-2 w-full accent-[#e5484d]"
            />
          </label>

          <div className="flex items-end">
            <button
              type="button"
              onClick={loadPeakData}
              className="w-full rounded-lg bg-[#f59e0b] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
            >
              Recalculate Thresholds
            </button>
          </div>
        </div>
      </Card>

      {loading ? (
        <LoadingState message="Analyzing peak demand periods across 180 households..." />
      ) : error || !data ? (
        <ErrorState message={error ?? 'Unable to load peak load analysis.'} onRetry={loadPeakData} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Peak Hour Avg Demand"
              value={`${data.summary.peak_hour_avg_kwh.toFixed(4)} kWh`}
              subtitle={`Peak at ${String(data.summary.peak_hour).padStart(2, '0')}:00 UK clock`}
              icon={Flame}
              accentColor="red"
            />
            <KpiCard
              title="Lowest Hour Avg Demand"
              value={`${data.summary.lowest_hour_avg_kwh.toFixed(4)} kWh`}
              subtitle={`Minimum at ${String(data.summary.lowest_hour).padStart(2, '0')}:00 UK clock`}
              icon={TrendingDown}
              accentColor="cyan"
            />
            <KpiCard
              title="Single-Meter Max"
              value={`${data.summary.single_meter_max_kwh.toFixed(3)} kWh`}
              subtitle="Highest recorded 1h meter reading"
              icon={Gauge}
              accentColor="amber"
            />
            <KpiCard
              title="High-Demand Days"
              value={`${data.summary.critical_days_count} Crit / ${data.summary.elevated_days_count} Elev`}
              subtitle="Days exceeding configured thresholds"
              icon={AlertTriangle}
              accentColor={data.summary.critical_days_count > 0 ? 'red' : 'green'}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card
              title="24-Hour Threshold Classification"
              subtitle="Hourly mean demand colored by Normal, Elevated, and Critical status"
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.hourly_profile}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="label" stroke="#85858b" fontSize={10} minTickGap={12} />
                    <YAxis stroke="#85858b" fontSize={11} unit=" kWh" width={58} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#19191b',
                        borderColor: 'rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <ReferenceLine y={data.summary.elevated_threshold} stroke="#f59e0b" strokeDasharray="3 3" />
                    <ReferenceLine y={data.summary.critical_threshold} stroke="#e5484d" strokeDasharray="3 3" />
                    <Bar dataKey="mean_kwh" name="Mean Demand (kWh)" radius={[4, 4, 0, 0]}>
                      {data.hourly_profile.map((h) => (
                        <Cell
                          key={h.hour}
                          fill={
                            h.status === 'Critical'
                              ? '#e5484d'
                              : h.status === 'Elevated'
                              ? '#f59e0b'
                              : '#4cc38a'
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card
              title="Daily Peak-Period Comparison (Last 30 Days of 2013)"
              subtitle="Average demand during 17:00–19:00 UK peak window per day"
            >
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.daily_peaks_recent}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="date" stroke="#85858b" fontSize={10} minTickGap={18} />
                    <YAxis stroke="#85858b" fontSize={11} unit=" kWh" width={58} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#19191b',
                        borderColor: 'rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <ReferenceLine y={data.summary.elevated_threshold} stroke="#f59e0b" strokeDasharray="3 3" />
                    <ReferenceLine y={data.summary.critical_threshold} stroke="#e5484d" strokeDasharray="3 3" />
                    <Bar dataKey="peak_period_kwh" name="Peak Period Mean (kWh)" radius={[4, 4, 0, 0]}>
                      {data.daily_peaks_recent.map((d) => (
                        <Cell
                          key={d.date}
                          fill={
                            d.status === 'Critical'
                              ? '#e5484d'
                              : d.status === 'Elevated'
                              ? '#f59e0b'
                              : '#f59e0b'
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card
            title="Historical High-Demand Alert Events"
            subtitle="Top days where evening peak-period demand exceeded the configured threshold (for load scheduling, not grid failure prediction)"
          >
            {data.high_demand_alerts.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#85858b]">
                No days exceed the current Elevated threshold ({data.summary.elevated_threshold.toFixed(2)} kWh).
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[#85858b]">
                      <th className="py-2 pr-4 font-medium">Date</th>
                      <th className="py-2 pr-4 font-medium">Peak Period Avg (17–19h)</th>
                      <th className="py-2 pr-4 font-medium">24h Daily Mean</th>
                      <th className="py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {data.high_demand_alerts.map((a) => (
                      <tr key={a.date} className="hover:bg-[#232325]">
                        <td className="py-2 pr-4 font-mono">{a.date}</td>
                        <td className="py-2 pr-4 font-mono font-semibold text-[#ededed]">
                          {a.peak_period_kwh.toFixed(4)} kWh
                        </td>
                        <td className="py-2 pr-4 font-mono text-[#85858b]">
                          {a.daily_mean_kwh.toFixed(4)} kWh
                        </td>
                        <td className="py-2">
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
