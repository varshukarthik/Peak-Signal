import React, { useEffect, useState } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../components/Card';
import { KpiCard } from '../components/KpiCard';
import { ErrorState, LoadingState } from '../components/LoadingState';
import { StatusBadge } from '../components/StatusBadge';
import {
  extractApiError,
  getOverviewAnalytics,
  getPredictionHistory,
} from '../services/api';
import type { OverviewResponse, PredictionHistoryRecord } from '../types';

interface LayoutContext {
  refreshTick: number;
  apiOnline: boolean | null;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#19191b',
  borderColor: 'rgba(255,255,255,0.12)',
  borderRadius: '8px',
  color: '#ededed',
  fontSize: '12px',
  fontFamily: 'JetBrains Mono, monospace',
};

export const OverviewPage: React.FC = () => {
  const { refreshTick, apiOnline } = useOutletContext<LayoutContext>();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [recentHistory, setRecentHistory] = useState<PredictionHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, hist] = await Promise.all([
        getOverviewAnalytics(),
        getPredictionHistory({ limit: 5 }),
      ]);
      setData(ov);
      setRecentHistory(hist.records);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [refreshTick]);

  if (loading) return <LoadingState message="Loading overview telemetry..." />;
  if (error || !data) {
    return <ErrorState message={error ?? 'Failed to load overview data.'} onRetry={loadData} />;
  }

  const { kpis } = data;
  const isPositiveChange = kpis.demand_change_pct >= 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6"
    >
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Latest observed demand"
          value={`${kpis.latest_actual_kwh.toFixed(4)} kWh`}
          subtitle={`${kpis.sample_household} · ${kpis.latest_timestamp}`}
        />
        <KpiCard
          title="Next-hour forecast"
          value={`${kpis.next_hour_forecast_kwh.toFixed(4)} kWh`}
          subtitle={`Target · ${kpis.next_hour_timestamp}`}
          accentColor="amber"
        />
        <KpiCard
          title="Hour-over-hour shift"
          value={`${isPositiveChange ? '+' : ''}${kpis.demand_change_pct.toFixed(2)}%`}
          subtitle="vs prior observed hour"
          trend={{
            value: isPositiveChange ? 'Rising load' : 'Easing load',
            positive: !isPositiveChange,
          }}
        />
        <KpiCard
          title="Telemetry & model"
          value={apiOnline === false ? 'Offline' : 'Healthy'}
          subtitle={`${kpis.dataset_households} meters · ${(
            kpis.dataset_rows / 1_000_000
          ).toFixed(2)}M rows`}
          accentColor={apiOnline === false ? 'red' : undefined}
        />
      </div>

      {/* Main Chart: Actual vs Predicted Demand */}
      <Card
        title="Actual vs predicted demand"
        subtitle={`72-hour held-out Dec 2013 sequence for ${kpis.sample_household} · Calibrated LightGBM vs meter actuals`}
        action={
          <Link
            to="/forecast"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#f59e0b] px-3 text-xs font-medium text-[#0f0f10] transition-colors duration-150 hover:bg-[#fbbf24]"
          >
            Run live forecast
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Link>
        }
      >
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data.actual_vs_predicted}
              margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
              <XAxis
                dataKey="label"
                stroke="#85858b"
                fontSize={12}
                tickMargin={8}
                minTickGap={28}
              />
              <YAxis
                stroke="#85858b"
                fontSize={12}
                unit=" kWh"
                width={68}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px', color: '#a1a1a6' }} />
              <Line
                type="monotone"
                dataKey="actual_kwh"
                name="Actual demand (kWh)"
                stroke="#ededed"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
              <Line
                type="monotone"
                dataKey="predicted_kwh"
                name="Predicted demand (kWh)"
                stroke="#f59e0b"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
                activeDot={{ r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Secondary Row: 24h Distribution (wide) + Peak vs Off-Peak (narrow) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card
          title="Hourly demand distribution (24h)"
          subtitle="Mean household demand across 180 London meters · Peak hours (17:00–19:00) in amber"
          className="lg:col-span-2"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.hourly_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="label" stroke="#85858b" fontSize={12} minTickGap={12} />
                <YAxis stroke="#85858b" fontSize={12} unit=" kWh" width={64} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="mean_kwh" name="Mean demand (kWh)" radius={[4, 4, 0, 0]}>
                  {data.hourly_distribution.map((entry) => (
                    <Cell
                      key={entry.hour}
                      fill={entry.is_peak ? '#f59e0b' : '#3f3f46'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title="Peak vs off-peak load"
          subtitle="UK evening peak (17:00–19:00) vs remaining hours"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.peak_vs_offpeak} layout="vertical" margin={{ left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis type="number" stroke="#85858b" fontSize={12} unit=" kWh" />
                <YAxis
                  type="category"
                  dataKey="period"
                  stroke="#85858b"
                  fontSize={12}
                  width={145}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="mean_kwh" name="Mean kWh" radius={[0, 4, 4, 0]}>
                  <Cell fill="#f59e0b" />
                  <Cell fill="#52525b" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Weekly Pattern + Recent Prediction Records */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card
          title="Weekly pattern (Mon – Sun)"
          subtitle="24h daily average vs evening peak-period average"
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.weekly_pattern}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="day" stroke="#85858b" fontSize={12} />
                <YAxis stroke="#85858b" fontSize={12} unit=" kWh" width={60} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px', color: '#a1a1a6' }} />
                <Area
                  type="monotone"
                  dataKey="peak_kwh"
                  name="Peak period avg (kWh)"
                  stroke="#f59e0b"
                  fill="#f59e0b"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="avg_kwh"
                  name="24h daily avg (kWh)"
                  stroke="#a1a1a6"
                  fill="#a1a1a6"
                  fillOpacity={0.1}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title="Recent prediction records"
          subtitle="Latest forecasts persisted in SQLite"
          className="lg:col-span-2"
          action={
            <Link
              to="/history"
              className="text-xs font-medium text-[#a1a1a6] transition-colors duration-150 hover:text-[#ededed]"
            >
              View all history →
            </Link>
          }
        >
          {recentHistory.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center rounded-lg border border-dashed border-white/[0.1] text-center">
              <p className="text-sm text-[#85858b]">
                No live forecasts recorded yet
              </p>
              <Link
                to="/forecast"
                className="mt-2 text-xs font-medium text-[#f59e0b] hover:underline"
              >
                Generate a prediction on Live Forecast →
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[#85858b]">
                    <th className="py-2 pr-3 font-medium">ID</th>
                    <th className="py-2 pr-3 font-medium">Hour</th>
                    <th className="py-2 pr-3 font-medium">Predicted</th>
                    <th className="py-2 pr-3 font-medium">Tariff / ACORN</th>
                    <th className="py-2 font-medium">Period</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {recentHistory.map((rec) => (
                    <tr key={rec.id} className="transition-colors duration-150 hover:bg-[#232325]/60">
                      <td className="py-3 pr-3 font-mono tabular-nums text-[#85858b]">#{rec.id}</td>
                      <td className="py-3 pr-3 font-mono tabular-nums text-[#ededed]">
                        {String(rec.input_features.hour).padStart(2, '0')}:00
                      </td>
                      <td className="py-3 pr-3 font-mono font-medium tabular-nums text-[#ededed]">
                        {rec.predicted_kwh.toFixed(4)} kWh
                      </td>
                      <td className="py-3 pr-3 text-[#a1a1a6]">
                        {rec.input_features.price_band} · {rec.input_features.acorn_group}
                      </td>
                      <td className="py-3">
                        <StatusBadge status={rec.is_peak_period ? 'Peak' : 'Off-Peak'} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </motion.div>
  );
};
