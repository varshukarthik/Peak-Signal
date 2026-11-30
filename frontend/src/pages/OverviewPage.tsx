import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart2,
  Calendar,
  ChevronDown,
  Home,
  Layers,
  Sliders,
  SlidersHorizontal,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { ErrorState, LoadingState } from '../components/LoadingState';
import { extractApiError, getOverviewAnalytics } from '../services/api';
import type { OverviewResponse } from '../types';

export const OverviewPage: React.FC = () => {
  const { refreshTick } = useOutletContext<{ refreshTick: number }>();
  const navigate = useNavigate();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [horizonHours, setHorizonHours] = useState<24 | 48 | 72>(72);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const overview = await getOverviewAnalytics();
      setData(overview);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [refreshTick]);

  if (loading) {
    return <LoadingState message="Loading historical telemetry & test-window predictions..." />;
  }

  if (error || !data) {
    return (
      <ErrorState
        message={error ?? 'Failed to load overview telemetry.'}
        onRetry={loadData}
      />
    );
  }

  const { kpis } = data;
  const changePositive = kpis.demand_change_pct >= 0;

  const tooltipStyle = {
    backgroundColor: '#FFFFFF',
    borderColor: '#ECE8F8',
    borderRadius: '14px',
    fontSize: '12px',
    color: '#11111C',
    boxShadow: '0 8px 24px rgba(94, 42, 229, 0.08)',
  };

  const slicedSeries = data.actual_vs_predicted.slice(-horizonHours);

  return (
    <div className="space-y-6">
      {/* Top Hero Header Banner (Matches Screenshot) */}
      <div className="flex flex-col justify-between gap-4 pt-2 pb-1 lg:flex-row lg:items-end">
        <div className="space-y-1.5">
          <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5E2AE5]">
            UK POWER NETWORKS SMART METER TRIAL
          </p>
          <h1 className="font-display text-3xl sm:text-[34px] font-extrabold tracking-tight text-[#11111C] text-balance">
            Feeder Demand &amp; Day-Ahead Horizon Telemetry
          </h1>
          <p className="text-sm sm:text-[15px] text-[#5C5B6B]">
            Real-time load monitoring and short-term demand forecasting using calibrated LightGBM.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/simulator"
            className="inline-flex items-center gap-2 rounded-xl border border-[#E4DFF3] bg-white px-4 py-2.5 text-[13px] font-bold text-[#1D1C2B] shadow-2xs transition-all hover:border-[#CFC4F7] hover:bg-[#FAF8FF] whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="h-4 w-4 text-[#3F3E4D]" strokeWidth={2} />
            Scenario Simulator
          </Link>
          <Link
            to="/forecast"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#5E2AE5] to-[#733EF5] px-5 py-2.5 text-[13px] font-bold text-white shadow-[0_6px_18px_rgba(94,42,229,0.28)] transition-all hover:brightness-105 whitespace-nowrap shrink-0"
          >
            <Zap className="h-4 w-4" strokeWidth={2.2} />
            Predict Household Hour
          </Link>
        </div>
      </div>

      {/* Main Hero Chart Card: Actual vs. Calibrated LightGBM Forecast */}
      <section className="rounded-[24px] border border-[#ECE8F8] bg-white p-6 sm:p-7 shadow-[0_8px_32px_rgba(94,42,229,0.04)]">
        {/* Card Header */}
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EFEAFF] text-[#5E2AE5]">
              <TrendingUp className="h-5 w-5" strokeWidth={2.25} />
            </div>
            <div>
              <h2 className="font-display text-[18px] font-bold tracking-tight text-[#11111C]">
                Actual vs. Calibrated LightGBM Forecast
              </h2>
              <p className="mt-0.5 text-[13px] text-[#6E6D7A]">
                Chronological out-of-sample test window (Dec 2013) comparing observed smart-meter readings against post-calibrated model predictions.
              </p>
            </div>
          </div>

          {/* Right Controls: 24h | 48h | 72h Pill Selector + Custom Button */}
          <div className="flex items-center gap-2.5 self-start sm:self-center">
            <div className="inline-flex items-center rounded-xl bg-[#F5F3FB] p-1">
              {([24, 48, 72] as const).map((hrs) => {
                const active = horizonHours === hrs;
                return (
                  <button
                    key={hrs}
                    type="button"
                    onClick={() => setHorizonHours(hrs)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#EFEAFF] text-[#5E2AE5] shadow-2xs'
                        : 'text-[#5A5968] hover:text-[#11111C]'
                    }`}
                  >
                    {hrs}h
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => navigate('/explorer')}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E4DFF3] bg-white px-3.5 py-2 text-xs font-bold text-[#1D1C2B] transition-colors hover:bg-[#FAF8FF] whitespace-nowrap shrink-0"
            >
              <Calendar className="h-3.5 w-3.5 text-[#5A5968]" strokeWidth={2} />
              Custom
            </button>
          </div>
        </div>

        {/* Main Smooth Wave Chart */}
        <div className="h-[290px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={slicedSeries}
              margin={{ top: 12, right: 18, left: 0, bottom: 8 }}
            >
              <defs>
                <linearGradient id="actualPurpleArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6D28D9" stopOpacity={0.28} />
                  <stop offset="60%" stopColor="#8B5CF6" stopOpacity={0.12} />
                  <stop offset="100%" stopColor="#C4B5FD" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#F0EDF9"
                vertical={true}
              />
              <XAxis
                dataKey="label"
                stroke="#8E8D9C"
                fontSize={12}
                tickLine={false}
                axisLine={{ stroke: '#E5E0F5' }}
                tickMargin={10}
                minTickGap={48}
              />
              <YAxis
                stroke="#8E8D9C"
                fontSize={12}
                tickLine={false}
                axisLine={{ stroke: '#E5E0F5' }}
                unit=" kWh"
                width={60}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Area
                type="monotone"
                dataKey="actual_kwh"
                name="Actual Load"
                stroke="#31109F"
                strokeWidth={2.4}
                fill="url(#actualPurpleArea)"
                dot={false}
                activeDot={{ r: 4, fill: '#31109F' }}
              />
              <Line
                type="monotone"
                dataKey="predicted_kwh"
                name="Forecast (LightGBM)"
                stroke="#7C3AED"
                strokeWidth={2.2}
                strokeDasharray="5 5"
                dot={false}
                activeDot={{ r: 4, fill: '#7C3AED' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Custom Bottom Legend Matching Screenshot */}
        <div className="mt-3 flex items-center justify-center gap-8 text-xs font-semibold text-[#3F3E4D]">
          <div className="flex items-center gap-2.5">
            <span className="h-0.5 w-6 rounded-full bg-[#31109F]" />
            <span>Actual Load</span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="w-6 border-b-2 border-dashed border-[#7C3AED]" />
            <span>Forecast (LightGBM)</span>
          </div>
        </div>
      </section>

      {/* Bottom 3-Column Row Matching Screenshot */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Card 1: Next-Hour Forecast with Decorative Wave Corner */}
        <div className="relative overflow-hidden flex flex-col justify-between rounded-[24px] border border-[#ECE8F8] bg-white p-6 sm:p-7 shadow-[0_8px_32px_rgba(94,42,229,0.04)] lg:col-span-3">
          {/* Decorative Soft Lavender Wave in Bottom Right */}
          <svg
            viewBox="0 0 260 150"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="pointer-events-none absolute right-0 bottom-0 h-36 w-56"
            aria-hidden="true"
          >
            <path
              d="M30 150C85 150 110 95 160 80C205 66 235 40 260 35V150H30Z"
              fill="url(#cardCornerWave)"
            />
            <defs>
              <linearGradient
                id="cardCornerWave"
                x1="180"
                y1="35"
                x2="180"
                y2="150"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#D8CBFF" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#F4F0FF" stopOpacity="0.2" />
              </linearGradient>
            </defs>
          </svg>

          <div className="relative z-10">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFEAFF] text-[#5E2AE5]">
                <Calendar className="h-4 w-4" strokeWidth={2.2} />
              </div>
              <h3 className="font-display text-[15px] font-bold text-[#11111C]">
                Next-Hour Forecast
              </h3>
            </div>

            <div className="mt-6 flex items-baseline gap-1.5">
              <span className="font-display text-[40px] font-extrabold leading-none tracking-tight text-[#11111C] tabular-nums">
                {kpis.next_hour_forecast_kwh.toFixed(3)}
              </span>
              <span className="text-[17px] font-bold text-[#11111C]">kWh</span>
            </div>
          </div>

          <div className="relative z-10 mt-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5F7ED] px-3.5 py-1.5 text-xs font-bold text-[#15803D] tabular-nums">
              <ChevronDown
                className={`h-3.5 w-3.5 ${changePositive ? 'rotate-180' : ''}`}
                strokeWidth={2.5}
              />
              {changePositive ? '+' : ''}
              {kpis.demand_change_pct.toFixed(1)}% vs prior hour
            </span>
          </div>
        </div>

        {/* Card 2: Peak-Period WAPE Circular Gauge + 4 Telemetry Rows */}
        <div className="rounded-[24px] border border-[#ECE8F8] bg-white p-6 sm:p-7 shadow-[0_8px_32px_rgba(94,42,229,0.04)] lg:col-span-5">
          <h3 className="font-display text-[15px] font-bold text-[#11111C]">
            Peak-Period WAPE
          </h3>

          <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row">
            {/* Circular Ring Gauge */}
            <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 120 120">
                <circle
                  cx="60"
                  cy="60"
                  r="48"
                  fill="none"
                  stroke="#EFEAFF"
                  strokeWidth="11"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="48"
                  fill="none"
                  stroke="url(#wapeRingGrad)"
                  strokeWidth="11"
                  strokeLinecap="round"
                  strokeDasharray="301.59"
                  strokeDashoffset="170"
                />
                <defs>
                  <linearGradient id="wapeRingGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#5E2AE5" />
                    <stop offset="100%" stopColor="#9B6BFF" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-display text-[22px] font-extrabold leading-none text-[#11111C] tabular-nums">
                  5.74%
                </span>
                <span className="mt-1 text-[11px] font-semibold text-[#6E6D7A]">
                  WAPE
                </span>
              </div>
            </div>

            {/* Vertical Divider & 4 Metadata Rows */}
            <div className="w-full flex-1 divide-y divide-[#F2EFFA] border-t border-[#F2EFFA] pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
              <div className="flex items-center justify-between py-2.5 first:pt-0">
                <div className="flex items-center gap-2.5 text-xs font-medium text-[#5A5968]">
                  <Zap className="h-3.5 w-3.5 text-[#5E2AE5]" strokeWidth={2.2} />
                  <span>Trial Mean Baseline</span>
                </div>
                <span className="font-display text-xs font-extrabold text-[#11111C] tabular-nums">
                  {kpis.dataset_mean_kwh.toFixed(4)}{' '}
                  <span className="font-normal text-[#6E6D7A]">kWh</span>
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5 text-xs font-medium text-[#5A5968]">
                  <Home className="h-3.5 w-3.5 text-[#5E2AE5]" strokeWidth={2.2} />
                  <span>Households</span>
                </div>
                <span className="font-display text-xs font-extrabold text-[#11111C] tabular-nums">
                  {kpis.dataset_households}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5 text-xs font-medium text-[#5A5968]">
                  <Layers className="h-3.5 w-3.5 text-[#5E2AE5]" strokeWidth={2.2} />
                  <span>Observations</span>
                </div>
                <span className="font-display text-xs font-extrabold text-[#11111C] tabular-nums">
                  {kpis.dataset_rows.toLocaleString()}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5 last:pb-0">
                <div className="flex items-center gap-2.5 text-xs font-medium text-[#5A5968]">
                  <Sliders className="h-3.5 w-3.5 text-[#5E2AE5]" strokeWidth={2.2} />
                  <span>Model</span>
                </div>
                <span className="font-display text-xs font-extrabold text-[#11111C]">
                  Calibrated LightGBM
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Demand by Hour (Daily Avg) Purple Gradient Bar Chart */}
        <div className="rounded-[24px] border border-[#ECE8F8] bg-white p-6 sm:p-7 shadow-[0_8px_32px_rgba(94,42,229,0.04)] lg:col-span-4">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFEAFF] text-[#5E2AE5]">
              <BarChart2 className="h-4 w-4" strokeWidth={2.2} />
            </div>
            <h3 className="font-display text-[15px] font-bold text-[#11111C]">
              Demand by Hour (Daily Avg)
            </h3>
          </div>

          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.hourly_distribution}
                margin={{ top: 8, right: 4, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="hourlyBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8B5CF6" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#C4B5FD" stopOpacity={0.55} />
                  </linearGradient>
                  <linearGradient id="hourlyPeakGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#5E2AE5" stopOpacity={1} />
                    <stop offset="100%" stopColor="#9B6BFF" stopOpacity={0.75} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="label"
                  stroke="#8E8D9C"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: '#E5E0F5' }}
                  minTickGap={22}
                />
                <YAxis
                  stroke="#8E8D9C"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: '#E5E0F5' }}
                  unit=" kWh"
                  width={54}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar
                  dataKey="mean_kwh"
                  name="Daily Avg Demand (kWh)"
                  radius={[5, 5, 0, 0]}
                >
                  {data.hourly_distribution.map((entry) => (
                    <Cell
                      key={entry.hour}
                      fill={
                        entry.is_peak
                          ? 'url(#hourlyPeakGrad)'
                          : 'url(#hourlyBarGrad)'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
