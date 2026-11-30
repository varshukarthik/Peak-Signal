import React, { useEffect, useState } from 'react';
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
import { BarChart3, Calendar, Filter, Home, RotateCcw, Sparkles, TrendingUp } from 'lucide-react';
import { Card } from '../components/Card';
import { ErrorState, LoadingState } from '../components/LoadingState';
import { extractApiError, getExplorerAnalytics } from '../services/api';
import { getHouseholdDemandProfile, getPortfolio } from '../services/portfolioApi';
import type { ExplorerResponse } from '../types';
import type { HouseholdDemandProfile } from '../types/portfolio';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function heatColor(val: number, min: number, max: number): string {
  const ratio = max > min ? (val - min) / (max - min) : 0;
  if (ratio > 0.8) {
    return 'bg-[#5E2AE5] text-white font-bold';
  }
  if (ratio > 0.6) {
    return 'bg-[#7C3AED] text-white font-semibold';
  }
  if (ratio > 0.4) {
    return 'bg-[#A78BFA] text-white';
  }
  if (ratio > 0.2) {
    return 'bg-[#DDD6FE] text-[#31109F]';
  }
  return 'bg-[#F3F0FF] text-[#6E6D7A]';
}

export const DemandExplorerPage: React.FC = () => {
  const [startDate, setStartDate] = useState('2013-01-01');
  const [endDate, setEndDate] = useState('2013-12-31');
  const [tariff, setTariff] = useState('all');
  const [acorn, setAcorn] = useState('all');
  const [data, setData] = useState<ExplorerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Individual household profile state
  const [portfolioHouseholds, setPortfolioHouseholds] = useState<string[]>([]);
  const [selectedHousehold, setSelectedHousehold] = useState<string>('');
  const [householdProfile, setHouseholdProfile] = useState<HouseholdDemandProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [hhSearch, setHhSearch] = useState('');

  const fetchExplorer = async (params?: {
    start_date?: string;
    end_date?: string;
    tariff?: string;
    acorn?: string;
  }) => {
    setLoading(true);
    setError(null);
    try {
      const res = await getExplorerAnalytics(
        params ?? {
          start_date: startDate,
          end_date: endDate,
          tariff,
          acorn,
        }
      );
      setData(res);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExplorer();
    // Load portfolio households for the household profile dropdown
    getPortfolio().then((p) => {
      const ids = (p.household_ids ?? []) as string[];
      setPortfolioHouseholds(ids);
      if (ids.length > 0) {
        setSelectedHousehold(ids[0]);
        loadHouseholdProfile(ids[0]);
      }
    }).catch(() => {});
  }, []);

  const loadHouseholdProfile = async (hhId: string) => {
    if (!hhId) return;
    setProfileLoading(true);
    try {
      const prof = await getHouseholdDemandProfile(hhId);
      setHouseholdProfile(prof);
    } catch {
      setHouseholdProfile(null);
    } finally {
      setProfileLoading(false);
    }
  };

  const handleReset = () => {
    setStartDate('2013-01-01');
    setEndDate('2013-12-31');
    setTariff('all');
    setAcorn('all');
    fetchExplorer({
      start_date: '2013-01-01',
      end_date: '2013-12-31',
      tariff: 'all',
      acorn: 'all',
    });
  };

  const hmValues = data?.heatmap.map((h) => h.mean_kwh) ?? [0];
  const hmMin = Math.min(...hmValues);
  const hmMax = Math.max(...hmValues);

  const tooltipStyle = {
    backgroundColor: '#FFFFFF',
    borderColor: '#ECE8F8',
    borderRadius: '14px',
    fontSize: '12px',
    color: '#11111C',
    boxShadow: '0 8px 24px rgba(94, 42, 229, 0.08)',
  };

  const controlClass =
    'mt-1.5 w-full rounded-xl border border-[#E5E0F5] bg-[#FAF9FE] px-3.5 py-2.5 text-xs font-medium text-[#11111C] focus:border-[#5E2AE5] focus:bg-white focus:outline-none';

  return (
    <div className="space-y-6">
      {/* Filter Controls Card */}
      <Card
        icon={Filter}
        title="Historical Demand Explorer (2013 Trial)"
        subtitle="Slice 1,576,800 hourly smart-meter readings by date window, Time-of-Use tariff contract, and ACORN demographic group"
        action={
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4DFF3] bg-white px-3.5 py-2 text-xs font-bold text-[#1D1C2B] transition-colors hover:bg-[#FAF8FF] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </button>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <label className="block">
            <span className="text-xs font-semibold text-[#3F3E4D]">
              Start Date
            </span>
            <input
              type="date"
              min="2013-01-01"
              max="2013-12-31"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={`${controlClass} font-mono`}
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-[#3F3E4D]">
              End Date
            </span>
            <input
              type="date"
              min="2013-01-01"
              max="2013-12-31"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={`${controlClass} font-mono`}
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-[#3F3E4D]">
              Tariff Contract
            </span>
            <select
              value={tariff}
              onChange={(e) => setTariff(e.target.value)}
              className={controlClass}
            >
              <option value="all">All Tariffs (ToU + Flat)</option>
              <option value="tou">Dynamic Time-of-Use Only</option>
              <option value="flat">Standard Flat Only</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-[#3F3E4D]">
              ACORN Demographic
            </span>
            <select
              value={acorn}
              onChange={(e) => setAcorn(e.target.value)}
              className={controlClass}
            >
              <option value="all">All Segments</option>
              <option value="Affluent">Affluent Households</option>
              <option value="Comfortable">Comfortable Households</option>
            </select>
          </label>

          <div className="flex items-end">
            <button
              type="button"
              onClick={() => fetchExplorer()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5E2AE5] to-[#733EF5] px-4 py-2.5 text-xs font-bold text-white shadow-[0_6px_18px_rgba(94,42,229,0.25)] transition-all hover:brightness-105 whitespace-nowrap shrink-0"
            >
              <Filter className="h-3.5 w-3.5" />
              Apply Filter Slice
            </button>
          </div>
        </div>
      </Card>

      {loading ? (
        <LoadingState message="Aggregating filtered smart-meter records from SQLite..." />
      ) : error || !data ? (
        <ErrorState
          message={error ?? 'Failed to load explorer analytics.'}
          onRetry={() => fetchExplorer()}
        />
      ) : (
        <>
          <Card
            icon={Sparkles}
            title="Automated Telemetry Findings"
            subtitle={`Derived from ${data.rows_matched.toLocaleString()} matching hourly meter observations`}
          >
            <div className="grid grid-cols-1 gap-6 divide-y divide-[#F1EEF9] md:grid-cols-3 md:divide-y-0 md:divide-x">
              {data.insights.map((insight, idx) => (
                <div key={idx} className={idx > 0 ? 'pt-4 md:pt-0 md:pl-6' : ''}>
                  <p className="font-mono text-xs font-bold text-[#5E2AE5]">
                    0{idx + 1}. Finding
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#3F3E4D]">
                    {insight}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          {/* 7x24 Demand Heatmap in Violet Scale */}
          <Card
            icon={Calendar}
            title="7 × 24 Residential Demand Heatmap (kWh)"
            subtitle="Average household electricity consumption across UK clock hours (00:00–23:00) and days of the week"
          >
            <div className="overflow-x-auto">
              <div className="min-w-[780px]">
                <div className="mb-1.5 grid grid-cols-[56px_repeat(24,minmax(0,1fr))] gap-1 text-center text-[11px] text-[#6E6D7A]">
                  <div />
                  {Array.from({ length: 24 }, (_, h) => (
                    <div key={h} className="font-mono tabular-nums">
                      {String(h).padStart(2, '0')}
                    </div>
                  ))}
                </div>
                {DAYS.map((dayName, dIdx) => (
                  <div
                    key={dayName}
                    className="mb-1 grid grid-cols-[56px_repeat(24,minmax(0,1fr))] items-center gap-1"
                  >
                    <div className="text-xs font-semibold text-[#3F3E4D]">
                      {dayName}
                    </div>
                    {Array.from({ length: 24 }, (_, h) => {
                      const cell = data.heatmap.find(
                        (item) => item.dayofweek === dIdx && item.hour === h
                      );
                      const val = cell?.mean_kwh ?? 0;
                      return (
                        <div
                          key={h}
                          title={`${dayName} ${String(h).padStart(2, '0')}:00 — ${val.toFixed(4)} kWh`}
                          className={`flex h-7 items-center justify-center rounded-md text-[10px] font-mono tabular-nums transition-transform hover:scale-105 ${heatColor(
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

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card
              icon={TrendingUp}
              title="Filtered Hourly Demand Curve"
              subtitle="Mean kWh per household across the selected date and demographic slice"
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.hourly}>
                    <defs>
                      <linearGradient id="explorerAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#5E2AE5" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="#C4B5FD" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                    <XAxis dataKey="label" stroke="#8E8D9C" fontSize={11} minTickGap={12} />
                    <YAxis stroke="#8E8D9C" fontSize={11} unit=" kWh" width={60} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Area
                      type="monotone"
                      dataKey="mean_kwh"
                      name="Mean Demand (kWh)"
                      stroke="#31109F"
                      fill="url(#explorerAreaGrad)"
                      strokeWidth={2.3}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card
              icon={BarChart3}
              title="Weekday vs. Weekend Diurnal Profile"
              subtitle="Contrasts workday morning/evening ramps (solid indigo) against daytime weekend load (dashed violet)"
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.weekday_vs_weekend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                    <XAxis dataKey="label" stroke="#8E8D9C" fontSize={11} minTickGap={12} />
                    <YAxis stroke="#8E8D9C" fontSize={11} unit=" kWh" width={60} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="weekday_kwh"
                      name="Weekday (Mon–Fri)"
                      stroke="#31109F"
                      strokeWidth={2.3}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="weekend_kwh"
                      name="Weekend (Sat–Sun)"
                      stroke="#8B5CF6"
                      strokeWidth={2.3}
                      strokeDasharray="5 5"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card
              icon={TrendingUp}
              title="Daily Mean Demand Trajectory"
              subtitle="Daily average household consumption across the filtered period"
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                    <XAxis dataKey="date" stroke="#8E8D9C" fontSize={11} minTickGap={24} />
                    <YAxis stroke="#8E8D9C" fontSize={11} unit=" kWh" width={60} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Line
                      type="monotone"
                      dataKey="mean_kwh"
                      name="Daily Mean (kWh)"
                      stroke="#5E2AE5"
                      strokeWidth={2.2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card
              icon={BarChart3}
              title="Monthly Demand Trend"
              subtitle="Winter-to-summer-to-winter residential heating and lighting cycle"
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthly}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                    <XAxis dataKey="month" stroke="#8E8D9C" fontSize={11} />
                    <YAxis stroke="#8E8D9C" fontSize={11} unit=" kWh" width={60} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar
                      dataKey="mean_kwh"
                      name="Monthly Mean (kWh)"
                      fill="#7C3AED"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </>
      )}

      {/* Individual Household Demand Profile */}
      {portfolioHouseholds.length > 0 && (
        <Card
          icon={Home}
          title="Individual Household Demand Profile"
          subtitle="Compare a single household's 24-hour diurnal consumption curve against the active portfolio average"
        >
          {/* Household selector */}
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="mb-1.5 block text-xs font-semibold text-[#3F3E4D]">
                Select Household (from active portfolio — {portfolioHouseholds.length} total)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Search household ID…"
                  value={hhSearch}
                  onChange={(e) => setHhSearch(e.target.value)}
                  className="w-48 rounded-xl border border-[#E4DFF3] bg-white px-3 py-2 text-xs font-medium text-[#11111C] placeholder:text-[#A5A4B0] focus:outline-none focus:ring-2 focus:ring-[#5E2AE5]/30"
                />
                <select
                  value={selectedHousehold}
                  onChange={(e) => {
                    setSelectedHousehold(e.target.value);
                    loadHouseholdProfile(e.target.value);
                  }}
                  className="flex-1 rounded-xl border border-[#E4DFF3] bg-white px-3 py-2 text-xs font-medium text-[#11111C] focus:outline-none focus:ring-2 focus:ring-[#5E2AE5]/30"
                >
                  {portfolioHouseholds
                    .filter((id) => !hhSearch || id.toLowerCase().includes(hhSearch.toLowerCase()))
                    .map((id) => (
                      <option key={id} value={id}>{id}</option>
                    ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              onClick={() => loadHouseholdProfile(selectedHousehold)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#5E2AE5] to-[#733EF5] px-4 py-2 text-xs font-bold text-white shadow-[0_6px_18px_rgba(94,42,229,0.25)] transition-all hover:brightness-105 whitespace-nowrap"
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Load Profile
            </button>
          </div>

          {profileLoading ? (
            <div className="py-8 text-center text-xs text-[#6E6D7A]">Loading household profile…</div>
          ) : householdProfile ? (
            <>
              {/* Classification badges */}
              <div className="mb-4 flex flex-wrap gap-2">
                <span className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold ${
                  householdProfile.classification.vs_portfolio === 'Higher' ? 'bg-[#FFF7E6] text-[#B45309]' : 'bg-[#E5F7ED] text-[#15803D]'
                }`}>
                  {householdProfile.classification.vs_portfolio} than Portfolio Avg
                </span>
                {householdProfile.classification.is_peak_contributor && (
                  <span className="inline-flex items-center rounded-full bg-[#FEF2F2] px-3 py-1 text-[11px] font-bold text-[#DC2626]">
                    High Peak Contributor
                  </span>
                )}
                <span className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold ${
                  householdProfile.classification.demand_pattern === 'Variable' ? 'bg-[#FFF7E6] text-[#B45309]' : 'bg-[#EEF2FF] text-[#4F46E5]'
                }`}>
                  {householdProfile.classification.demand_pattern} Consumption
                </span>
              </div>

              {/* 24h chart */}
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={householdProfile.hourly_profile.map((h) => ({
                      hour: `${String(h.hour).padStart(2, '0')}:00`,
                      household: h.household_kwh,
                      portfolio_avg: h.portfolio_avg_kwh,
                    }))}
                    margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                    <XAxis dataKey="hour" stroke="#8E8D9C" fontSize={11} minTickGap={18} />
                    <YAxis stroke="#8E8D9C" fontSize={11} unit=" kWh" width={60} />
                    <Tooltip contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#ECE8F8', borderRadius: '14px', fontSize: '12px', color: '#11111C' }} />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="household"
                      name="Household Demand"
                      stroke="#5E2AE5"
                      strokeWidth={2.4}
                      dot={false}
                      activeDot={{ r: 4, fill: '#5E2AE5' }}
                    />
                    <Line
                      type="monotone"
                      dataKey="portfolio_avg"
                      name="Portfolio Average"
                      stroke="#A78BFA"
                      strokeWidth={1.8}
                      strokeDasharray="5 4"
                      dot={false}
                      activeDot={{ r: 4, fill: '#A78BFA' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Stats row */}
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-[#F9F7FF] p-3">
                  <p className="text-[11px] font-semibold text-[#6E6D7A]">Daily Mean</p>
                  <p className="font-display text-[16px] font-extrabold text-[#11111C] tabular-nums">{householdProfile.stats.daily_mean_kwh.toFixed(4)} <span className="text-[10px] font-normal text-[#6E6D7A]">kWh</span></p>
                </div>
                <div className="rounded-xl bg-[#F9F7FF] p-3">
                  <p className="text-[11px] font-semibold text-[#6E6D7A]">Peak Hour</p>
                  <p className="font-display text-[16px] font-extrabold text-[#11111C] tabular-nums">{String(householdProfile.stats.peak_hour).padStart(2, '0')}:00</p>
                </div>
                <div className="rounded-xl bg-[#F9F7FF] p-3">
                  <p className="text-[11px] font-semibold text-[#6E6D7A]">Peak Demand</p>
                  <p className="font-display text-[16px] font-extrabold text-[#11111C] tabular-nums">{householdProfile.stats.peak_kwh.toFixed(4)} <span className="text-[10px] font-normal text-[#6E6D7A]">kWh</span></p>
                </div>
                <div className="rounded-xl bg-[#F9F7FF] p-3">
                  <p className="text-[11px] font-semibold text-[#6E6D7A]">Peak-to-Avg Ratio</p>
                  <p className="font-display text-[16px] font-extrabold text-[#11111C] tabular-nums">{householdProfile.stats.peak_to_mean_ratio.toFixed(2)}x</p>
                </div>
              </div>
            </>
          ) : (
            <p className="py-8 text-center text-xs text-[#6E6D7A]">Select a household above to view its 24-hour demand profile.</p>
          )}
        </Card>
      )}
    </div>
  );
};
