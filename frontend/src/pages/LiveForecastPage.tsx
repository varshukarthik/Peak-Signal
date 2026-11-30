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
import {
  AlertCircle,
  BarChart2,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Sparkles,
  Zap,
} from 'lucide-react';
import { Card } from '../components/Card';
import { StatusBadge } from '../components/StatusBadge';
import {
  extractApiError,
  getSamplePresets,
  predictDemand,
} from '../services/api';
import { classifyDemand } from '../utils/export';
import type {
  DemandPredictionInput,
  DemandPredictionResponse,
  SamplePreset,
} from '../types';

const DEFAULT_INPUT: DemandPredictionInput = {
  lag_24: 0.62,
  lag_48: 0.58,
  lag_168: 0.65,
  rolling_mean_24: 0.49,
  is_weekend: 0,
  holiday: 0,
  temp: 5.4,
  apparent_temp: 3.2,
  humidity: 0.82,
  is_tou: 1,
  hour: 18,
  dayofweek: 2,
  price_band: 'High',
  acorn_group: 'Comfortable',
};

const DAYS_OF_WEEK = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const LiveForecastPage: React.FC = () => {
  const [form, setForm] = useState<DemandPredictionInput>(DEFAULT_INPUT);
  const [presets, setPresets] = useState<SamplePreset[]>([]);
  const [activePreset, setActivePreset] = useState<SamplePreset | null>(null);
  const [result, setResult] = useState<DemandPredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    getSamplePresets()
      .then((list) => setPresets(list))
      .catch(() => {});
  }, []);

  const updateNumber = (key: keyof DemandPredictionInput, raw: string) => {
    const num = parseFloat(raw);
    setForm((prev) => ({
      ...prev,
      [key]: Number.isNaN(num) ? 0 : num,
    }));
  };

  const applyPreset = (p: SamplePreset) => {
    setForm({ ...p.features });
    setActivePreset(p);
    setValidationError(null);
    setError(null);
  };

  const handleReset = () => {
    setForm(DEFAULT_INPUT);
    setActivePreset(null);
    setResult(null);
    setError(null);
    setValidationError(null);
  };

  const validate = (): string | null => {
    if (
      form.lag_24 < 0 ||
      form.lag_48 < 0 ||
      form.lag_168 < 0 ||
      form.rolling_mean_24 < 0
    ) {
      return 'Historical consumption lag values cannot be negative.';
    }
    if (form.humidity < 0 || form.humidity > 1) {
      return 'Relative humidity must be between 0.00 and 1.00.';
    }
    if (form.hour < 0 || form.hour > 23) {
      return 'UK clock hour must be an integer between 0 and 23.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const vErr = validate();
    if (vErr) {
      setValidationError(vErr);
      return;
    }
    setValidationError(null);
    setLoading(true);
    setError(null);
    try {
      const res = await predictDemand(form, {
        saveHistory: true,
        source: 'live_forecast',
      });
      setResult(res);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const comparisonData = result
    ? [
        { label: 'Lag 24h', kwh: form.lag_24, fill: '#C4B5FD' },
        { label: 'Lag 48h', kwh: form.lag_48, fill: '#C4B5FD' },
        { label: 'Lag 168h (7d)', kwh: form.lag_168, fill: '#C4B5FD' },
        { label: '24h Mean', kwh: form.rolling_mean_24, fill: '#A78BFA' },
        {
          label: 'Forecast',
          kwh: result.predicted_kwh,
          fill: '#5E2AE5',
        },
      ]
    : [];

  const category = result ? classifyDemand(result.predicted_kwh) : null;

  const tooltipStyle = {
    backgroundColor: '#FFFFFF',
    borderColor: '#ECE8F8',
    borderRadius: '14px',
    fontSize: '12px',
    color: '#11111C',
    boxShadow: '0 8px 24px rgba(94, 42, 229, 0.08)',
  };

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-[#E5E0F5] bg-[#FAF9FE] px-3.5 py-2.5 font-mono text-xs text-[#11111C] focus:border-[#5E2AE5] focus:bg-white focus:outline-none tabular-nums transition-colors';

  return (
    <div className="space-y-6">
      <div className="space-y-1 pt-2">
        <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5E2AE5]">
          SINGLE-HOUR INFERENCE ENGINE
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#11111C]">
          Predict Household Hour Demand
        </h1>
        <p className="text-sm text-[#5C5B6B]">
          Execute calibrated LightGBM predictions with seasonal residual bias adjustment and automatic SQLite logging.
        </p>
      </div>

      {/* Sample Presets Toolbar */}
      <Card
        icon={Sparkles}
        title="Real Smart-Meter Benchmark Presets"
        subtitle="Load an authentic household-hour feature vector from the December 2013 held-out test split (MAC000010)"
        action={
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4DFF3] bg-white px-3.5 py-2 text-xs font-bold text-[#1D1C2B] transition-colors hover:bg-[#FAF8FF] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Vector
          </button>
        }
      >
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {presets.map((p) => {
            const isSelected = activePreset?.name === p.name;
            return (
              <button
                key={p.name}
                type="button"
                onClick={() => applyPreset(p)}
                className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-150 ${
                  isSelected
                    ? 'border-[#5E2AE5] bg-[#F5F1FF] shadow-2xs'
                    : 'border-[#ECE8F8] bg-[#FAF9FE] hover:border-[#D4C8FA] hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#11111C]">
                    {p.name}
                  </span>
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#5E2AE5]" />
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[#ECE8F8] pt-2.5 text-[11px] text-[#6E6D7A]">
                  <span className="font-mono">{p.timestamp}</span>
                  <span className="font-mono font-bold text-[#5E2AE5] tabular-nums">
                    Actual: {p.actual_kwh.toFixed(3)} kWh
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* 14-Feature Causal Input Form */}
        <Card
          icon={Zap}
          title="Single-Hour Demand Forecast Vector"
          subtitle="Strictly causal historical meter lags, weather observations, calendar indicators, and tariff contract metadata"
          className="xl:col-span-7"
        >
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Group 1: Historical Lags */}
            <div>
              <h3 className="mb-3 border-b border-[#F1EEF9] pb-1.5 text-xs font-bold text-[#5E2AE5]">
                01. Historical Smart-Meter Lags (kWh)
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    Lag 24h (Same Hour Yesterday)
                  </span>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.lag_24}
                    onChange={(e) => updateNumber('lag_24', e.target.value)}
                    className={inputClass}
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    Lag 48h (Same Hour 2 Days Ago)
                  </span>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.lag_48}
                    onChange={(e) => updateNumber('lag_48', e.target.value)}
                    className={inputClass}
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    Lag 168h (Same Hour 7 Days Ago)
                  </span>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.lag_168}
                    onChange={(e) => updateNumber('lag_168', e.target.value)}
                    className={inputClass}
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    24-Hour Rolling Mean (Shifted 24h)
                  </span>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.rolling_mean_24}
                    onChange={(e) => updateNumber('rolling_mean_24', e.target.value)}
                    className={inputClass}
                  />
                </label>
              </div>
            </div>

            {/* Group 2: Weather Observations */}
            <div>
              <h3 className="mb-3 border-b border-[#F1EEF9] pb-1.5 text-xs font-bold text-[#5E2AE5]">
                02. Meteorological Observations (London Weather)
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    Ambient Temp (°C)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={form.temp}
                    onChange={(e) => updateNumber('temp', e.target.value)}
                    className={inputClass}
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    Apparent Temp (°C)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={form.apparent_temp}
                    onChange={(e) => updateNumber('apparent_temp', e.target.value)}
                    className={inputClass}
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    Relative Humidity (0–1)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={form.humidity}
                    onChange={(e) => updateNumber('humidity', e.target.value)}
                    className={inputClass}
                  />
                </label>
              </div>
            </div>

            {/* Group 3: Calendar & Clock */}
            <div>
              <h3 className="mb-3 border-b border-[#F1EEF9] pb-1.5 text-xs font-bold text-[#5E2AE5]">
                03. Temporal &amp; Calendar Context
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    UK Clock Hour
                  </span>
                  <select
                    value={form.hour}
                    onChange={(e) => updateNumber('hour', e.target.value)}
                    className={inputClass}
                  >
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')}:00 {h >= 17 && h <= 19 ? '(Peak)' : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    Day of Week
                  </span>
                  <select
                    value={form.dayofweek}
                    onChange={(e) => {
                      const d = parseInt(e.target.value, 10);
                      setForm((p) => ({
                        ...p,
                        dayofweek: d,
                        is_weekend: d >= 5 ? 1 : 0,
                      }));
                    }}
                    className={inputClass}
                  >
                    {DAYS_OF_WEEK.map((d, idx) => (
                      <option key={d} value={idx}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    Weekend Flag
                  </span>
                  <select
                    value={form.is_weekend}
                    onChange={(e) => updateNumber('is_weekend', e.target.value)}
                    className={inputClass}
                  >
                    <option value={0}>0 · Weekday</option>
                    <option value={1}>1 · Weekend</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    UK Bank Holiday
                  </span>
                  <select
                    value={form.holiday}
                    onChange={(e) => updateNumber('holiday', e.target.value)}
                    className={inputClass}
                  >
                    <option value={0}>0 · Regular Day</option>
                    <option value={1}>1 · Bank Holiday</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Group 4: Tariff & Demographics */}
            <div>
              <h3 className="mb-3 border-b border-[#F1EEF9] pb-1.5 text-xs font-bold text-[#5E2AE5]">
                04. Tariff Contract &amp; CACI ACORN Demographic Segment
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    Tariff Structure
                  </span>
                  <select
                    value={form.is_tou}
                    onChange={(e) => updateNumber('is_tou', e.target.value)}
                    className={inputClass}
                  >
                    <option value={0}>Standard Flat Tariff</option>
                    <option value={1}>Dynamic Time-of-Use (ToU)</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    Active Price Band
                  </span>
                  <select
                    value={form.price_band}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        price_band: e.target.value as DemandPredictionInput['price_band'],
                      }))
                    }
                    className={inputClass}
                  >
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Low">Low</option>
                    <option value="Flat">Flat</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#3F3E4D]">
                    ACORN Segment
                  </span>
                  <select
                    value={form.acorn_group}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        acorn_group: e.target.value as DemandPredictionInput['acorn_group'],
                      }))
                    }
                    className={inputClass}
                  >
                    <option value="Affluent">Affluent</option>
                    <option value="Comfortable">Comfortable</option>
                  </select>
                </label>
              </div>
            </div>

            {validationError && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-800">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5E2AE5] to-[#733EF5] px-5 py-3 text-sm font-bold text-white shadow-[0_6px_18px_rgba(94,42,229,0.28)] transition-all hover:brightness-105 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Running Calibrated LightGBM Inference...
                </>
              ) : (
                <>
                  <Zap className="h-4 w-4" />
                  Predict Next-Hour Demand
                </>
              )}
            </button>
          </form>
        </Card>

        {/* Forecast Decomposition Output & Lag Comparison Chart */}
        <div className="space-y-6 xl:col-span-5">
          <Card
            icon={Zap}
            title="Inference Output &amp; Bias Adjustment"
            subtitle="Returned from /predict and logged to the SQLite prediction ledger"
          >
            {!result ? (
              <div className="flex min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#DFD8F5] bg-[#FAF9FE] p-6 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFEAFF] text-[#5E2AE5]">
                  <Zap className="h-6 w-6" strokeWidth={2} />
                </div>
                <p className="text-sm font-bold text-[#11111C]">
                  Ready for Calibrated Inference
                </p>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#6E6D7A]">
                  Configure the 14 causal inputs or choose a December 2013 preset above, then click
                  &ldquo;Predict Next-Hour Demand&rdquo;.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-[#F1EEF9] pb-4">
                  <div>
                    <p className="text-xs font-semibold text-[#6E6D7A]">
                      Final Calibrated Forecast
                    </p>
                    <p className="mt-1 font-display text-4xl font-extrabold text-[#5E2AE5] tabular-nums">
                      {result.predicted_kwh.toFixed(4)}{' '}
                      <span className="text-base font-bold text-[#11111C]">kWh</span>
                    </p>
                  </div>
                  {category && (
                    <StatusBadge
                      status={category.label}
                      label={`${category.label} Load`}
                    />
                  )}
                </div>

                <div className="grid grid-cols-2 gap-y-4 gap-x-6 text-xs">
                  <div>
                    <span className="text-[#6E6D7A]">Base LightGBM Output</span>
                    <p className="mt-1 font-mono text-sm font-bold text-[#11111C] tabular-nums">
                      {result.raw_model_prediction.toFixed(4)} kWh
                    </p>
                  </div>
                  <div>
                    <span className="text-[#6E6D7A]">October Residual Bias</span>
                    <p className="mt-1 font-mono text-sm font-bold text-[#5E2AE5] tabular-nums">
                      {result.hour_correction_applied >= 0 ? '+' : ''}
                      {result.hour_correction_applied.toFixed(4)} kWh
                    </p>
                  </div>
                  <div>
                    <span className="text-[#6E6D7A]">UK Clock Window</span>
                    <p className="mt-1 font-mono font-bold text-[#11111C] tabular-nums">
                      {String(result.hour).padStart(2, '0')}:00 ·{' '}
                      {result.is_peak_period ? 'Peak (17–19h)' : 'Off-Peak'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#6E6D7A]">Tariff &amp; Architecture</span>
                    <p className="mt-1 font-bold text-[#11111C]">
                      {result.tariff_type} · {result.model_used}
                    </p>
                  </div>
                </div>

                {activePreset && (
                  <div className="border-t border-[#F1EEF9] pt-3 text-xs flex items-center justify-between">
                    <span className="text-[#6E6D7A]">
                      Preset Observed Actual ({activePreset.timestamp})
                    </span>
                    <span className="font-mono font-bold text-[#11111C] tabular-nums">
                      {activePreset.actual_kwh.toFixed(4)} kWh
                    </span>
                  </div>
                )}

                {result.prediction_id && (
                  <div className="flex items-center gap-2 rounded-xl bg-[#E6F7ED] px-3.5 py-2.5 text-xs font-semibold text-[#15803D]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Persisted to SQLite Prediction History (Record #{result.prediction_id})
                    </span>
                  </div>
                )}
              </div>
            )}
          </Card>

          {result && (
            <Card
              icon={BarChart2}
              title="Lag Baseline vs. Predicted Demand"
              subtitle="Compares the calibrated next-hour forecast against input historical lags"
            >
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparisonData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                    <XAxis dataKey="label" stroke="#8E8D9C" fontSize={11} />
                    <YAxis stroke="#8E8D9C" fontSize={11} unit=" kWh" width={58} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <ReferenceLine
                      y={0.65}
                      stroke="#5E2AE5"
                      strokeDasharray="3 3"
                    />
                    <Bar dataKey="kwh" name="Demand (kWh)" radius={[6, 6, 0, 0]}>
                      {comparisonData.map((d) => (
                        <Cell key={d.label} fill={d.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};
