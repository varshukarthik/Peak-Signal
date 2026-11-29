import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Filter, Lightbulb } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../components/Card';
import { ErrorState, LoadingState } from '../components/LoadingState';
import { extractApiError, getExplorerAnalytics } from '../services/api';
import type { ExplorerResponse } from '../types';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function heatColor(val: number, min: number, max: number): string {
  const ratio = max > min ? (val - min) / (max - min) : 0;
  if (ratio > 0.8) return 'bg-[#e5484d]/85 text-white';
  if (ratio > 0.6) return 'bg-[#f59e0b]/80 text-slate-950';
  if (ratio > 0.4) return 'bg-[#f59e0b]/75 text-white';
  if (ratio > 0.2) return 'bg-[#a1a1a6]/45 text-white';
  return 'bg-[#19191b] text-[#85858b]';
}

export const DemandExplorerPage: React.FC = () => {
  const { refreshTick } = useOutletContext<{ refreshTick: number }>();
  const [startDate, setStartDate] = useState('2013-01-01');
  const [endDate, setEndDate] = useState('2013-12-31');
  const [tariff, setTariff] = useState('all');
  const [acorn, setAcorn] = useState('all');
  const [data, setData] = useState<ExplorerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadExplorer = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getExplorerAnalytics({
        start_date: startDate,
        end_date: endDate,
        tariff,
        acorn,
      });
      setData(res);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExplorer();
  }, [refreshTick]);

  const heatmapValues = data?.heatmap.map((h) => h.mean_kwh) ?? [];
  const hmMin = heatmapValues.length ? Math.min(...heatmapValues) : 0;
  const hmMax = heatmapValues.length ? Math.max(...heatmapValues) : 1;

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <Card
        title="Historical Demand Filters"
        subtitle="Query 1.57M hourly smart meter records from hourly_2013_final.csv"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="block">
            <span className="text-xs text-[#85858b]">Start Date</span>
            <input
              type="date"
              min="2013-01-01"
              max="2013-12-31"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#141415] px-3 py-2 text-xs text-[#ededed]"
            />
          </label>
          <label className="block">
            <span className="text-xs text-[#85858b]">End Date</span>
            <input
              type="date"
              min="2013-01-01"
              max="2013-12-31"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#141415] px-3 py-2 text-xs text-[#ededed]"
            />
          </label>
          <label className="block">
            <span className="text-xs text-[#85858b]">Tariff Group</span>
            <select
              value={tariff}
              onChange={(e) => setTariff(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#141415] px-3 py-2 text-xs text-[#ededed]"
            >
              <option value="all">All Tariffs</option>
              <option value="tou">Dynamic Time-of-Use (ToU)</option>
              <option value="flat">Standard Flat</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-[#85858b]">ACORN Segment</span>
            <select
              value={acorn}
              onChange={(e) => setAcorn(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#141415] px-3 py-2 text-xs text-[#ededed]"
            >
              <option value="all">All Segments</option>
              <option value="Affluent">Affluent</option>
              <option value="Comfortable">Comfortable</option>
            </select>
          </label>
          <div className="flex items-end">
            <button
              type="button"
              onClick={loadExplorer}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
            >
              <Filter className="h-3.5 w-3.5" />
              Apply Filters
            </button>
          </div>
        </div>
      </Card>

      {loading ? (
        <LoadingState message="Aggregating historical demand slices..." />
      ) : error || !data ? (
        <ErrorState message={error ?? 'Unable to load explorer data.'} onRetry={loadExplorer} />
      ) : (
        <>
          {/* Automated Insights */}
          <Card
            title="Automated Data Insights"
            subtitle={`Derived directly from ${data.rows_matched.toLocaleString()} matching historical records`}
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {data.insights.map((insight, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-lg border border-white/[0.08] bg-[#19191b] p-3 text-xs text-[#ededed]"
                >
                  <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#a1a1a6]" />
                  <span>{insight}</span>
                </div>
              ))}
            </div>
          </Card>

          {/* 7x24 Demand Heatmap */}
          <Card
            title="Demand Heatmap (Hour of Day × Day of Week)"
            subtitle="Average household electricity demand (kWh) — highlights recurring evening peak windows"
          >
            <div className="overflow-x-auto">
              <div className="min-w-[760px]">
                <div className="mb-1.5 grid grid-cols-[56px_repeat(24,minmax(0,1fr))] gap-1 text-center text-xs text-[#85858b]">
                  <div />
                  {Array.from({ length: 24 }, (_, h) => (
                    <div key={h} className="font-mono">
                      {String(h).padStart(2, '0')}
                    </div>
                  ))}
                </div>
                {DAYS.map((dayName, dIdx) => (
                  <div
                    key={dayName}
                    className="mb-1 grid grid-cols-[56px_repeat(24,minmax(0,1fr))] items-center gap-1"
                  >
                    <div className="text-xs font-medium text-[#85858b]">{dayName}</div>
                    {Array.from({ length: 24 }, (_, h) => {
                      const cell = data.heatmap.find(
                        (item) => item.dayofweek === dIdx && item.hour === h
                      );
                      const val = cell?.mean_kwh ?? 0;
                      return (
                        <div
                          key={h}
                          title={`${dayName} ${String(h).padStart(2, '0')}:00 — ${val.toFixed(4)} kWh`}
                          className={`flex h-7 items-center justify-center rounded text-[9px] font-mono ${heatColor(
                            val,
                            hmMin,
                            hmMax
                          )}`}
                        >
                          {val.toFixed(2)}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </Card>

          {/* Hourly + Weekday vs Weekend */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Hourly Demand Curve" subtitle="Average kWh by UK clock hour">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.hourly}>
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
                    <Area
                      type="monotone"
                      dataKey="mean_kwh"
                      name="Mean Demand (kWh)"
                      stroke="#a1a1a6"
                      fill="#a1a1a6"
                      fillOpacity={0.2}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card
              title="Weekday vs Weekend Profile"
              subtitle="Hourly consumption shift on Saturdays & Sundays"
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.weekday_vs_weekend}>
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
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="weekday_kwh"
                      name="Weekday (kWh)"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="weekend_kwh"
                      name="Weekend (kWh)"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Daily & Monthly */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Daily Demand Comparison" subtitle="Daily mean household load over selected period">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="date" stroke="#85858b" fontSize={10} minTickGap={24} />
                    <YAxis stroke="#85858b" fontSize={11} unit=" kWh" width={58} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#19191b',
                        borderColor: 'rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="mean_kwh"
                      name="Daily Mean (kWh)"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card title="Monthly Demand Trend" subtitle="Seasonal winter-to-summer-to-winter cycle">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthly}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="month" stroke="#85858b" fontSize={10} />
                    <YAxis stroke="#85858b" fontSize={11} unit=" kWh" width={58} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#19191b',
                        borderColor: 'rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="mean_kwh"
                      name="Monthly Mean (kWh)"
                      fill="#a1a1a6"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};
