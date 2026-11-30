import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Cloud,
  Flame,
  Snowflake,
  Star,
  Calendar,
  SlidersHorizontal,
  Play,
  CheckCircle,
  Gauge,
  TrendingDown,
  Users,
} from 'lucide-react';
import { Card } from './Card';
import { runScenario } from '../services/portfolioApi';
import type { ScenarioType, ScenarioRunResult } from '../types/portfolio';

interface ScenarioConfig {
  type: ScenarioType;
  label: string;
  description: string;
  icon: React.ElementType;
  color: string;
}

const SCENARIOS: ScenarioConfig[] = [
  {
    type: 'normal',
    label: 'Normal Conditions',
    description: 'Establish baseline prediction with default parameters.',
    icon: CheckCircle,
    color: 'text-emerald-600',
  },
  {
    type: 'rainy',
    label: 'Rainy Weather',
    description: 'High humidity, reduced temperature — typical UK rain.',
    icon: Cloud,
    color: 'text-blue-500',
  },
  {
    type: 'hot',
    label: 'Hot Weather / Heatwave',
    description: 'Elevated temperatures increase cooling demand.',
    icon: Flame,
    color: 'text-orange-500',
  },
  {
    type: 'cold',
    label: 'Cold Weather',
    description: 'Below-freezing conditions drive heating load.',
    icon: Snowflake,
    color: 'text-cyan-500',
  },
  {
    type: 'festival',
    label: 'Festival Period',
    description: 'Manager-defined demand adjustment (illustrative).',
    icon: Star,
    color: 'text-amber-500',
  },
  {
    type: 'weekend',
    label: 'Weekend / Holiday',
    description: 'Residential demand shifts on non-working days.',
    icon: Calendar,
    color: 'text-purple-500',
  },
  {
    type: 'custom',
    label: 'Custom Scenario',
    description: 'Configure all weather and calendar parameters manually.',
    icon: SlidersHorizontal,
    color: 'text-[#5E2AE5]',
  },
  {
    type: 'capacity',
    label: 'Alt. Capacity Sizing',
    description: 'Evaluate headroom under a different allocated capacity (kW).',
    icon: Gauge,
    color: 'text-teal-600',
  },
  {
    type: 'reduction',
    label: 'Demand Management',
    description: 'Apply a demand reduction assumption (−5%, −10%, −15%).',
    icon: TrendingDown,
    color: 'text-green-600',
  },
  {
    type: 'scaling',
    label: 'Portfolio Expansion',
    description: 'Simulate adding +15 households to the active portfolio.',
    icon: Users,
    color: 'text-indigo-500',
  },
];

const SCENARIO_DEFAULTS: Record<ScenarioType, Partial<{ temp: number; apparent_temp: number; humidity: number; is_weekend: number; holiday: number }>> = {
  normal: { temp: 10, apparent_temp: 8, humidity: 0.75, is_weekend: 0, holiday: 0 },
  rainy: { temp: 8, apparent_temp: 5, humidity: 0.95, is_weekend: 0, holiday: 0 },
  hot: { temp: 32, apparent_temp: 35, humidity: 0.55, is_weekend: 0, holiday: 0 },
  cold: { temp: -2, apparent_temp: -6, humidity: 0.80, is_weekend: 0, holiday: 0 },
  festival: { temp: 10, apparent_temp: 8, humidity: 0.75, is_weekend: 1, holiday: 1 },
  weekend: { temp: 10, apparent_temp: 8, humidity: 0.75, is_weekend: 1, holiday: 0 },
  custom: { temp: 10, apparent_temp: 8, humidity: 0.75, is_weekend: 0, holiday: 0 },
  capacity: { temp: 10, apparent_temp: 8, humidity: 0.75, is_weekend: 0, holiday: 0 },
  reduction: { temp: 10, apparent_temp: 8, humidity: 0.75, is_weekend: 0, holiday: 0 },
  scaling: { temp: 10, apparent_temp: 8, humidity: 0.75, is_weekend: 0, holiday: 0 },
};

const tooltipStyle = {
  backgroundColor: '#FFFFFF',
  borderColor: '#ECE8F8',
  borderRadius: '14px',
  fontSize: '12px',
  color: '#11111C',
  boxShadow: '0 8px 24px rgba(94, 42, 229, 0.08)',
};

export const ScenarioSelector: React.FC = () => {
  const [selected, setSelected] = useState<ScenarioType>('normal');
  const [scenarioName, setScenarioName] = useState('');
  const [temp, setTemp] = useState(10);
  const [humidity, setHumidity] = useState(0.75);
  const [isWeekend, setIsWeekend] = useState(0);
  const [isHoliday, setIsHoliday] = useState(0);
  const [festivalName, setFestivalName] = useState('');
  const [festivalAdj, setFestivalAdj] = useState(10);
  const [hour, setHour] = useState(18);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ScenarioRunResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Capacity scenario parameters
  const [altCapacityKw, setAltCapacityKw] = useState(60);
  const [reductionPct, setReductionPct] = useState(10);
  const [scalingHouseholds, setScalingHouseholds] = useState(15);

  const handleSelectScenario = (type: ScenarioType) => {
    setSelected(type);
    setResult(null);
    setError(null);
    const defaults = SCENARIO_DEFAULTS[type];
    if (defaults.temp !== undefined) setTemp(defaults.temp);
    if (defaults.humidity !== undefined) setHumidity(defaults.humidity);
    if (defaults.is_weekend !== undefined) setIsWeekend(defaults.is_weekend);
    if (defaults.holiday !== undefined) setIsHoliday(defaults.holiday);
  };

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    setResult(null);
    const name = scenarioName.trim() || `${SCENARIOS.find((s) => s.type === selected)?.label} — Hour ${hour}`;
    try {
      const res = await runScenario({
        scenario_name: name,
        scenario_type: selected,
        temp: 10,
        apparent_temp: 8,
        humidity: 0.75,
        is_weekend: 0,
        holiday: 0,
        hour,
        dayofweek: isWeekend ? 5 : 2,
        lag_24: 0.425,
        lag_48: 0.380,
        lag_168: 0.450,
        rolling_mean_24: 0.365,
        is_tou: 1,
        price_band: 'High',
        acorn_group: 'Comfortable',
        // Scenario overrides
        scenario_temp: selected !== 'festival' ? temp : undefined,
        scenario_apparent_temp: selected !== 'festival' ? temp - 2 : undefined,
        scenario_humidity: selected !== 'festival' ? humidity : undefined,
        scenario_is_weekend: selected !== 'festival' ? isWeekend : undefined,
        scenario_holiday: selected !== 'festival' ? isHoliday : undefined,
        // Festival
        festival_name: selected === 'festival' ? festivalName : undefined,
        festival_adjustment_pct: selected === 'festival' ? festivalAdj : undefined,
        save_to_history: true,
      });
      setResult(res);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Scenario run failed. Please try again.');
    } finally {
      setRunning(false);
    }
  };

  const selectedConfig = SCENARIOS.find((s) => s.type === selected)!;

  return (
    <Card
      kicker="Residential Manager"
      title="Scenario-Based Demand Simulation"
      subtitle="Evaluate how environmental, seasonal, and residential scenarios influence household electricity consumption."
      icon={SlidersHorizontal}
    >
      <div className="space-y-6">
        {/* Scenario type grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {SCENARIOS.map((s) => {
            const Icon = s.icon;
            const active = selected === s.type;
            return (
              <button
                key={s.type}
                onClick={() => handleSelectScenario(s.type)}
                className={`flex flex-col items-center gap-1.5 rounded-2xl border p-3 text-center transition-all ${
                  active
                    ? 'border-[#5E2AE5] bg-[#F0EBFF] shadow-sm'
                    : 'border-[#ECE8F8] bg-[#FAFAFA] hover:border-[#DCD3FA] hover:bg-[#F7F5FF]'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'text-[#5E2AE5]' : s.color}`} />
                <span className={`text-[11px] font-bold leading-tight ${active ? 'text-[#5E2AE5]' : 'text-[#11111C]'}`}>
                  {s.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Festival disclaimer */}
        {selected === 'festival' && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="text-xs text-amber-800">
              <p className="font-bold">Illustrative Manager Assumption — NOT an ML Prediction</p>
              <p className="mt-1">
                The LightGBM model has not been trained on festival-specific consumption data.
                The demand adjustment below is a manager-defined percentage applied to the ML baseline.
                Results are labelled accordingly and must not be interpreted as model-validated forecasts.
              </p>
            </div>
          </div>
        )}

        {/* Parameter controls */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Scenario name */}
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1.5 block text-xs font-semibold text-[#11111C]">
              Scenario Run Label <span className="text-[#6E6D7A]">(optional)</span>
            </label>
            <input
              type="text"
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              placeholder={`${selectedConfig.label} — ${String(hour).padStart(2,'0')}:00`}
              className="w-full rounded-xl border border-[#ECE8F8] bg-[#FAFAFA] px-4 py-2.5 text-sm text-[#11111C] placeholder:text-[#ACABBA] focus:border-[#5E2AE5] focus:outline-none focus:ring-2 focus:ring-[#5E2AE5]/20"
            />
          </div>

          {/* Hour */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#11111C]">
              Clock Hour: <span className="text-[#5E2AE5]">{String(hour).padStart(2, '0')}:00</span>
              {[17, 18, 19].includes(hour) && (
                <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                  PEAK
                </span>
              )}
            </label>
            <input
              type="range"
              min={0}
              max={23}
              step={1}
              value={hour}
              onChange={(e) => setHour(Number(e.target.value))}
              className="w-full"
            />
          </div>

          {/* Temperature (not for normal/festival when using defaults) */}
          {selected !== 'normal' && selected !== 'festival' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#11111C]">
                Temperature: <span className="text-[#5E2AE5]">{temp.toFixed(1)}°C</span>
              </label>
              <input
                type="range"
                min={-10}
                max={40}
                step={0.5}
                value={temp}
                onChange={(e) => setTemp(Number(e.target.value))}
                className="w-full"
              />
            </div>
          )}

          {/* Humidity */}
          {selected !== 'normal' && selected !== 'festival' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#11111C]">
                Humidity: <span className="text-[#5E2AE5]">{(humidity * 100).toFixed(0)}%</span>
              </label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={humidity}
                onChange={(e) => setHumidity(Number(e.target.value))}
                className="w-full"
              />
            </div>
          )}

          {/* Weekend / Holiday */}
          {(selected === 'weekend' || selected === 'custom') && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#11111C]">Day Type</label>
                <select
                  value={isWeekend}
                  onChange={(e) => setIsWeekend(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E5E0F5] bg-[#FAF9FE] px-3.5 py-2.5 text-xs font-medium text-[#11111C] focus:border-[#5E2AE5] focus:outline-none"
                >
                  <option value={0}>Weekday</option>
                  <option value={1}>Weekend</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#11111C]">Holiday Flag</label>
                <select
                  value={isHoliday}
                  onChange={(e) => setIsHoliday(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E5E0F5] bg-[#FAF9FE] px-3.5 py-2.5 text-xs font-medium text-[#11111C] focus:border-[#5E2AE5] focus:outline-none"
                >
                  <option value={0}>Not a Holiday</option>
                  <option value={1}>UK Bank Holiday</option>
                </select>
              </div>
            </>
          )}

          {/* Festival params */}
          {selected === 'festival' && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#11111C]">Festival Name</label>
                <input
                  type="text"
                  value={festivalName}
                  onChange={(e) => setFestivalName(e.target.value)}
                  placeholder="e.g. Diwali, New Year, Christmas"
                  className="w-full rounded-xl border border-[#ECE8F8] bg-[#FAFAFA] px-4 py-2.5 text-sm text-[#11111C] placeholder:text-[#ACABBA] focus:border-[#5E2AE5] focus:outline-none focus:ring-2 focus:ring-[#5E2AE5]/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#11111C]">
                  Demand Adjustment:{' '}
                  <span className="text-amber-600">{festivalAdj >= 0 ? '+' : ''}{festivalAdj}%</span>
                </label>
                <input
                  type="range"
                  min={-50}
                  max={100}
                  step={1}
                  value={festivalAdj}
                  onChange={(e) => setFestivalAdj(Number(e.target.value))}
                  className="w-full"
                />
                <p className="mt-1 text-[10px] text-[#6E6D7A]">
                  Manager-defined % applied to ML baseline. Illustrative only.
                </p>
              </div>
            </>
          )}

          {/* Capacity scenario parameters */}
          {selected === 'capacity' && (
            <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-teal-200 bg-teal-50 p-4 space-y-3">
              <p className="text-xs font-bold text-teal-800">Alternative Capacity Sizing</p>
              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#11111C]">
                  <span>Alternative Allocated Capacity</span>
                  <span className="text-teal-700 font-bold">{altCapacityKw} kW</span>
                </label>
                <input
                  type="range"
                  min={10}
                  max={300}
                  step={5}
                  value={altCapacityKw}
                  onChange={(e) => setAltCapacityKw(Number(e.target.value))}
                  className="w-full"
                />
                <p className="mt-1 text-[10px] text-[#6E6D7A]">
                  Recalculates headroom (H = C₂ − P) using this capacity instead of the currently configured allocation.
                </p>
              </div>
            </div>
          )}

          {selected === 'reduction' && (
            <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-green-200 bg-green-50 p-4 space-y-3">
              <p className="text-xs font-bold text-green-800">Demand Management Assumption</p>
              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#11111C]">
                  <span>Demand Reduction</span>
                  <span className="text-green-700 font-bold">−{reductionPct}%</span>
                </label>
                <div className="flex gap-2">
                  {[5, 10, 15].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setReductionPct(v)}
                      className={`flex-1 rounded-xl border py-2 text-xs font-bold transition-all ${
                        reductionPct === v
                          ? 'border-green-500 bg-green-100 text-green-700'
                          : 'border-[#ECE8F8] bg-white text-[#5A5968] hover:border-green-300'
                      }`}
                    >
                      −{v}%
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[10px] text-[#6E6D7A]">
                  Applies a manager-defined consumption reduction to portfolio peak demand — illustrative demand-response assumption.
                </p>
              </div>
            </div>
          )}

          {selected === 'scaling' && (
            <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-3">
              <p className="text-xs font-bold text-indigo-800">Portfolio Expansion Simulation</p>
              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#11111C]">
                  <span>Additional Households</span>
                  <span className="text-indigo-700 font-bold">+{scalingHouseholds} households</span>
                </label>
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={5}
                  value={scalingHouseholds}
                  onChange={(e) => setScalingHouseholds(Number(e.target.value))}
                  className="w-full"
                />
                <p className="mt-1 text-[10px] text-[#6E6D7A]">
                  Scales portfolio peak demand proportionally to simulate onboarding additional residential households.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Error */}
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {/* Run button */}
        <button
          onClick={handleRun}
          disabled={running}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5E2AE5] to-[#733EF5] px-5 py-3 text-sm font-bold text-white shadow-[0_6px_18px_rgba(94,42,229,0.28)] transition-all hover:brightness-105 disabled:opacity-60"
        >
          <Play className="h-4 w-4" />
          {running ? 'Running Simulation…' : `Run ${selectedConfig.label} Scenario`}
        </button>

        {/* Results */}
        {result && (
          <div className="space-y-5 rounded-2xl border border-[#ECE8F8] bg-[#FAFAFA] p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[#11111C]">{result.scenario_name}</h3>
              <span className="rounded-full border border-[#ECE8F8] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#5E2AE5]">
                {selectedConfig.label}
              </span>
              {result.is_peak_period && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                  Peak Period
                </span>
              )}
              {result.is_festival_adjustment && (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                  Illustrative Assumption
                </span>
              )}
            </div>

            {/* Festival explicit warning */}
            {result.is_festival_adjustment && result.festival_note && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <p className="font-bold mb-1">⚠ Festival Scenario Disclaimer</p>
                <p>{result.festival_note}</p>
              </div>
            )}

            {/* KPI strip */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Baseline', value: result.baseline_prediction_kwh.toFixed(4), unit: 'kWh', color: 'text-[#11111C]' },
                { label: `${selectedConfig.label}`, value: result.scenario_prediction_kwh.toFixed(4), unit: 'kWh', color: 'text-[#5E2AE5]' },
                {
                  label: 'Net Delta',
                  value: `${result.absolute_difference_kwh >= 0 ? '+' : ''}${result.absolute_difference_kwh.toFixed(4)}`,
                  unit: `kWh (${result.percentage_difference >= 0 ? '+' : ''}${result.percentage_difference.toFixed(1)}%)`,
                  color: result.absolute_difference_kwh > 0 ? 'text-amber-600' : 'text-emerald-600',
                },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-xl border border-[#ECE8F8] bg-white p-3">
                  <p className="text-[11px] font-semibold text-[#6E6D7A]">{kpi.label}</p>
                  <p className={`mt-1 font-display text-xl font-extrabold tabular-nums ${kpi.color}`}>
                    {kpi.value}
                  </p>
                  <p className="text-[11px] text-[#6E6D7A]">{kpi.unit}</p>
                </div>
              ))}
            </div>

            {/* Bar chart */}
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { name: 'Baseline', kwh: result.baseline_prediction_kwh },
                    { name: selectedConfig.label, kwh: result.scenario_prediction_kwh },
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                  <XAxis dataKey="name" stroke="#8E8D9C" fontSize={11} />
                  <YAxis stroke="#8E8D9C" fontSize={10} unit=" kWh" width={60} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="kwh" name="Predicted kWh" radius={[8, 8, 0, 0]}>
                    <Cell fill="#C4B5FD" />
                    <Cell fill={result.is_festival_adjustment ? '#F59E0B' : '#5E2AE5'} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {result.saved_to_history && (
              <p className="text-xs text-[#6E6D7A]">
                ✓ Saved to scenario history (run #{result.run_id}).
              </p>
            )}

            {/* Capacity scenario results panel */}
            {(selected === 'capacity' || selected === 'reduction' || selected === 'scaling') && result.capacity_analysis && (
              <div className="rounded-xl border border-[#ECE8F8] bg-white p-4 space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-wide text-[#5E2AE5]">
                  {selected === 'capacity' ? 'Alternative Capacity Analysis' :
                   selected === 'reduction' ? 'Demand Management Impact' :
                   'Portfolio Expansion Impact'}
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl bg-[#F9F7FF] p-3">
                    <p className="text-[11px] font-semibold text-[#6E6D7A]">
                      {selected === 'capacity' ? 'Alt. Capacity' : selected === 'reduction' ? 'Reduced Demand' : 'Scaled Demand'}
                    </p>
                    <p className="font-display text-[16px] font-extrabold text-[#11111C] tabular-nums">
                      {result.capacity_analysis.effective_capacity_kw.toFixed(2)} <span className="text-[10px] font-normal text-[#6E6D7A]">kW</span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F9F7FF] p-3">
                    <p className="text-[11px] font-semibold text-[#6E6D7A]">Scenario Peak</p>
                    <p className="font-display text-[16px] font-extrabold text-[#11111C] tabular-nums">
                      {result.capacity_analysis.scenario_peak_kw.toFixed(2)} <span className="text-[10px] font-normal text-[#6E6D7A]">kW</span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F9F7FF] p-3">
                    <p className="text-[11px] font-semibold text-[#6E6D7A]">Scenario Headroom</p>
                    <p className={`font-display text-[16px] font-extrabold tabular-nums ${result.capacity_analysis.scenario_headroom_kw < 0 ? 'text-[#DC2626]' : 'text-[#11111C]'}`}>
                      {result.capacity_analysis.scenario_headroom_kw.toFixed(2)} <span className="text-[10px] font-normal text-[#6E6D7A]">kW</span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F9F7FF] p-3">
                    <p className="text-[11px] font-semibold text-[#6E6D7A]">Utilization</p>
                    <p className="font-display text-[16px] font-extrabold text-[#11111C] tabular-nums">
                      {result.capacity_analysis.scenario_utilization_pct.toFixed(1)} <span className="text-[10px] font-normal text-[#6E6D7A]">%</span>
                    </p>
                  </div>
                </div>
                {/* Status badge */}
                <div className="flex items-center gap-2">
                  <span className={`inline-flex rounded-full px-3 py-1 text-[11px] font-bold ${
                    result.capacity_analysis.capacity_status === 'Sufficient' ? 'bg-[#E5F7ED] text-[#15803D]' :
                    result.capacity_analysis.capacity_status === 'Limited Headroom' ? 'bg-[#FFF7E6] text-[#B45309]' :
                    'bg-[#FEF2F2] text-[#DC2626]'
                  }`}>
                    {result.capacity_analysis.capacity_status}
                  </span>
                  <span className="text-[11px] text-[#6E6D7A]">
                    under this scenario
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
};
