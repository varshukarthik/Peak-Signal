import React, { useEffect, useState } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  Cpu,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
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

  if (loading) return <LoadingState message="Loading Overview intelligence from FastAPI..." />;
  if (error || !data) {
    return <ErrorState message={error ?? 'Failed to load overview data.'} onRetry={loadData} />;
  }

  const { kpis } = data;
  const isPositiveChange = kpis.demand_change_pct >= 0;

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Latest Available Demand"
          value={`${kpis.latest_actual_kwh.toFixed(4)} kWh`}
          subtitle={`${kpis.sample_household} · ${kpis.latest_timestamp}`}
          icon={Zap}
          accentColor="blue"
        />
        <KpiCard
          title="Next-Hour Forecast"
          value={`${kpis.next_hour_forecast_kwh.toFixed(4)} kWh`}
          subtitle={`Target · ${kpis.next_hour_timestamp}`}
          icon={Activity}
          accentColor="cyan"
        />
        <KpiCard
          title="Demand Change"
          value={`${isPositiveChange ? '+' : ''}${kpis.demand_change_pct.toFixed(2)}%`}
          subtitle="Hour-over-hour forecasted shift"
          icon={isPositiveChange ? TrendingUp : TrendingDown}
          accentColor={isPositiveChange ? 'amber' : 'green'}
          trend={{
            value: isPositiveChange ? 'Rising Load' : 'Easing Load',
            positive: !isPositiveChange,
          }}
        />
        <KpiCard
          title="Model / API Status"
          value={apiOnline === false ? 'Offline' : 'Healthy'}
          subtitle={`LightGBM · ${kpis.dataset_households} homes (${(
            kpis.dataset_rows / 1_000_000
          ).toFixed(2)}M rows)`}
          icon={Cpu}
          accentColor={apiOnline === false ? 'red' : 'green'}
        />
      </div>

      {/* Main Chart: Actual vs Predicted Demand */}
      <Card
        title="Actual vs Predicted Demand (Out-of-Sample Test Window)"
        subtitle={`72-hour held-out Dec 2013 sequence for ${kpis.sample_household} · Calibrated LightGBM predictions vs smart meter actuals`}
        action={
          <Link
            to="/forecast"
            className="inline-flex items-center gap-1 rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-3 py-1.5 text-xs font-medium text-[#22D3EE] transition hover:bg-[#3B82F6]/25"
          >
            Run Live Forecast
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        }
      >
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data.actual_vs_predicted}
              margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
              <XAxis
                dataKey="label"
                stroke="#94A3B8"
                fontSize={11}
                tickMargin={8}
                minTickGap={28}
              />
              <YAxis
                stroke="#94A3B8"
                fontSize={11}
                unit=" kWh"
                width={65}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#101A2B',
                  borderColor: '#334155',
                  borderRadius: '8px',
                  color: '#F8FAFC',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
              <Line
                type="monotone"
                dataKey="actual_kwh"
                name="Actual Demand (kWh)"
                stroke="#22D3EE"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
              <Line
                type="monotone"
                dataKey="predicted_kwh"
                name="Predicted Demand (kWh)"
                stroke="#3B82F6"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
                activeDot={{ r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Secondary Visualizations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          title="Hourly Demand Distribution (24h)"
          subtitle="Mean household electricity demand across all 180 London meters (UK local clock)"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.hourly_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="label" stroke="#94A3B8" fontSize={10} minTickGap={12} />
                <YAxis stroke="#94A3B8" fontSize={11} unit=" kWh" width={60} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#101A2B',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="mean_kwh" name="Mean Demand (kWh)" radius={[4, 4, 0, 0]}>
                  {data.hourly_distribution.map((entry) => (
                    <Cell
                      key={entry.hour}
                      fill={entry.is_peak ? '#F59E0B' : '#3B82F6'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title="Weekly Demand Pattern (Mon – Sun)"
          subtitle="Daily average vs evening peak-period (17:00–19:00) household consumption"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.weekly_pattern}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="day" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} unit=" kWh" width={60} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#101A2B',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="peak_kwh"
                  name="Peak Period Avg (kWh)"
                  stroke="#F59E0B"
                  fill="#F59E0B"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="avg_kwh"
                  name="24h Daily Avg (kWh)"
                  stroke="#22D3EE"
                  fill="#22D3EE"
                  fillOpacity={0.15}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Peak vs Off-Peak + Recent Prediction Records */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card
          title="Peak vs Off-Peak Comparison"
          subtitle="Average household load during UK peak hours (17:00–19:00) vs other hours"
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.peak_vs_offpeak} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis type="number" stroke="#94A3B8" fontSize={11} unit=" kWh" />
                <YAxis
                  type="category"
                  dataKey="period"
                  stroke="#94A3B8"
                  fontSize={11}
                  width={130}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#101A2B',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="mean_kwh" name="Mean kWh" radius={[0, 6, 6, 0]}>
                  <Cell fill="#F59E0B" />
                  <Cell fill="#22D3EE" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title="Recent Prediction Records"
          subtitle="Latest forecasts persisted in SQLite via FastAPI"
          className="lg:col-span-2"
          action={
            <Link
              to="/history"
              className="text-xs font-medium text-[#22D3EE] hover:underline"
            >
              View All History →
            </Link>
          }
        >
          {recentHistory.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center rounded-lg border border-dashed border-slate-700/80 text-center">
              <p className="text-sm text-[#94A3B8]">
                No live forecasts recorded yet.
              </p>
              <Link
                to="/forecast"
                className="mt-2 text-xs font-medium text-[#3B82F6] hover:underline"
              >
                Generate your first prediction on Live Forecast →
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[#94A3B8]">
                    <th className="py-2 pr-3 font-medium">ID</th>
                    <th className="py-2 pr-3 font-medium">Hour</th>
                    <th className="py-2 pr-3 font-medium">Predicted</th>
                    <th className="py-2 pr-3 font-medium">Tariff / ACORN</th>
                    <th className="py-2 font-medium">Period</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {recentHistory.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 pr-3 font-mono text-[#94A3B8]">#{rec.id}</td>
                      <td className="py-2.5 pr-3 font-mono">
                        {String(rec.input_features.hour).padStart(2, '0')}:00
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#22D3EE]">
                        {rec.predicted_kwh.toFixed(4)} kWh
                      </td>
                      <td className="py-2.5 pr-3 text-[#94A3B8]">
                        {rec.input_features.price_band} · {rec.input_features.acorn_group}
                      </td>
                      <td className="py-2.5">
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
    </div>
  );
};
