import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
  Zap,
} from 'lucide-react';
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
import { StatusBadge } from '../components/StatusBadge';
import {
  extractApiError,
  getSamplePresets,
  predictDemand,
} from '../services/api';
import type {
  DemandPredictionInput,
  DemandPredictionResponse,
  SamplePreset,
} from '../types';
import { classifyDemand } from '../utils/export';

const DEFAULT_INPUT: DemandPredictionInput = {
  lag_24: 0.425,
  lag_48: 0.38,
  lag_168: 0.45,
  rolling_mean_24: 0.365,
  is_weekend: 0,
  holiday: 0,
  temp: 5.2,
  apparent_temp: 3.1,
  humidity: 0.85,
  is_tou: 1,
  hour: 18,
  dayofweek: 2,
  price_band: 'High',
  acorn_group: 'Comfortable',
};

const DAY_LABELS = [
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
  const [result, setResult] = useState<DemandPredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    getSamplePresets()
      .then(setPresets)
      .catch(() => {
        /* Presets are optional convenience */
      });
  }, []);

  const updateNumber = (key: keyof DemandPredictionInput, val: string) => {
    const num = Number(val);
    setForm((prev) => {
      const next = { ...prev, [key]: Number.isNaN(num) ? 0 : num };
      if (key === 'dayofweek') {
        next.is_weekend = num >= 5 ? 1 : 0;
      }
      return next;
    });
  };

  const validate = (): string | null => {
    if (form.lag_24 < 0 || form.lag_48 < 0 || form.lag_168 < 0 || form.rolling_mean_24 < 0) {
      return 'Historical lag and rolling mean kWh values must be non-negative (≥ 0).';
    }
    if (form.humidity < 0 || form.humidity > 1) {
      return 'Relative humidity must be between 0.0 and 1.0.';
    }
    if (form.hour < 0 || form.hour > 23) {
      return 'Clock hour must be between 0 and 23.';
    }
    if (form.dayofweek < 0 || form.dayofweek > 6) {
      return 'Day of week must be between 0 (Mon) and 6 (Sun).';
    }
    return null;
  };

  const handlePredict = async (e: React.FormEvent) => {
    e.preventDefault();
    const vErr = validate();
    if (vErr) {
      setValidationError(vErr);
      return;
    }
    setValidationError(null);
    setError(null);
    setLoading(true);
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
        { label: 'Lag 168h (7d)', kwh: form.lag_168, fill: '#64748B' },
        { label: 'Lag 48h (2d)', kwh: form.lag_48, fill: '#64748B' },
        { label: '24h Rolling Avg', kwh: form.rolling_mean_24, fill: '#3B82F6' },
        { label: 'Lag 24h (1d)', kwh: form.lag_24, fill: '#22D3EE' },
        { label: 'Predicted Next Hr', kwh: result.predicted_kwh, fill: '#22C55E' },
      ]
    : [];

  const category = result ? classifyDemand(result.predicted_kwh) : null;

  return (
    <div className="space-y-6">
      {/* Real Sample Presets */}
      {presets.length > 0 && (
        <Card
          title="Load Real Household-Hour Preset (Nov–Dec 2013 Test Data)"
          subtitle="Populate all 14 model features from genuine held-out smart meter records"
        >
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => {
                  setForm(p.features);
                  setValidationError(null);
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#101A2B] px-3 py-2 text-xs font-medium text-[#F8FAFC] transition hover:border-[#22D3EE] hover:text-[#22D3EE]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#22D3EE]" />
                <span>{p.name}</span>
                <span className="font-mono text-[11px] text-[#94A3B8]">
                  (Actual: {p.actual_kwh} kWh)
                </span>
              </button>
            ))}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Input Form */}
        <Card
          title="Model Input Features (14 Required Signals)"
          subtitle="Matches exact FastAPI DemandPredictionInput schema"
          className="xl:col-span-7"
        >
          <form onSubmit={handlePredict} className="space-y-5">
            {/* Lagged Demand */}
            <div>
              <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                Historical Consumption Lags (kWh)
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    Lag 24h (Same hour yesterday)
                  </span>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.lag_24}
                    onChange={(e) => updateNumber('lag_24', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 font-mono text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    Lag 48h (Same hour 2 days ago)
                  </span>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.lag_48}
                    onChange={(e) => updateNumber('lag_48', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 font-mono text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    Lag 168h (Same hour 7 days ago)
                  </span>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.lag_168}
                    onChange={(e) => updateNumber('lag_168', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 font-mono text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    24h Rolling Mean (shifted 24h)
                  </span>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.rolling_mean_24}
                    onChange={(e) => updateNumber('rolling_mean_24', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 font-mono text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>
              </div>
            </div>

            {/* Weather */}
            <div>
              <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                Meteorological Conditions
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    Temperature (°C)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={form.temp}
                    onChange={(e) => updateNumber('temp', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 font-mono text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    Apparent Temp (°C)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={form.apparent_temp}
                    onChange={(e) => updateNumber('apparent_temp', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 font-mono text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    Humidity (0.0 – 1.0)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={form.humidity}
                    onChange={(e) => updateNumber('humidity', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 font-mono text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>
              </div>
            </div>

            {/* Calendar & Tariff */}
            <div>
              <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                Calendar, Tariff & Demographic Segment
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    UK Clock Hour (0–23)
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="23"
                    value={form.hour}
                    onChange={(e) => updateNumber('hour', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 font-mono text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    Day of Week
                  </span>
                  <select
                    value={form.dayofweek}
                    onChange={(e) => updateNumber('dayofweek', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  >
                    {DAY_LABELS.map((d, idx) => (
                      <option key={d} value={idx}>
                        {idx} — {d}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    UK Bank Holiday
                  </span>
                  <select
                    value={form.holiday}
                    onChange={(e) => updateNumber('holiday', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  >
                    <option value={0}>0 — Regular Day</option>
                    <option value={1}>1 — Bank Holiday</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    Tariff Contract
                  </span>
                  <select
                    value={form.is_tou}
                    onChange={(e) => updateNumber('is_tou', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  >
                    <option value={1}>1 — Dynamic Time-of-Use</option>
                    <option value={0}>0 — Standard Flat</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    Price Band
                  </span>
                  <select
                    value={form.price_band}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        price_band: e.target.value as DemandPredictionInput['price_band'],
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  >
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Low">Low</option>
                    <option value="Flat">Flat</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#F8FAFC]">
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
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3B82F6] focus:outline-none"
                  >
                    <option value="Affluent">Affluent</option>
                    <option value="Comfortable">Comfortable</option>
                  </select>
                </label>
              </div>
            </div>

            {validationError && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}

            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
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

        {/* Result Card & Comparison Chart */}
        <div className="space-y-6 xl:col-span-5">
          <Card
            title="Forecast Output"
            subtitle="Returned directly from FastAPI /predict & persisted to SQLite"
          >
            {!result ? (
              <div className="flex min-h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-700/80 p-6 text-center">
                <Zap className="mb-2 h-7 w-7 text-[#3B82F6]" />
                <p className="text-sm font-medium text-[#F8FAFC]">
                  Ready for Inference
                </p>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  Adjust the 14 model features or load a real preset, then click
                  &ldquo;Predict Next-Hour Demand&rdquo;.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-slate-700/80 bg-[#0B1220] p-4">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-[#94A3B8]">
                      Calibrated Forecast
                    </p>
                    <p className="mt-1 font-mono text-3xl font-bold text-[#22D3EE]">
                      {result.predicted_kwh.toFixed(4)} kWh
                    </p>
                  </div>
                  {category && (
                    <StatusBadge
                      status={category.label}
                      label={`${category.label} Load`}
                    />
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-800 bg-[#101A2B] p-3">
                    <span className="text-[#94A3B8]">Raw LightGBM</span>
                    <p className="mt-1 font-mono text-sm font-semibold text-[#F8FAFC]">
                      {result.raw_model_prediction.toFixed(4)} kWh
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#101A2B] p-3">
                    <span className="text-[#94A3B8]">Seasonal Hour Bias</span>
                    <p className="mt-1 font-mono text-sm font-semibold text-[#F8FAFC]">
                      {result.hour_correction_applied >= 0 ? '+' : ''}
                      {result.hour_correction_applied.toFixed(4)} kWh
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#101A2B] p-3">
                    <span className="text-[#94A3B8]">UK Clock Period</span>
                    <p className="mt-1 font-medium text-[#F8FAFC]">
                      {String(result.hour).padStart(2, '0')}:00 (
                      {result.is_peak_period ? 'Peak 17–19h' : 'Off-Peak'})
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#101A2B] p-3">
                    <span className="text-[#94A3B8]">Tariff & Model</span>
                    <p className="mt-1 font-medium text-[#F8FAFC]">
                      {result.tariff_type} · {result.model_used}
                    </p>
                  </div>
                </div>

                {result.prediction_id && (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Saved to Prediction History (Record #{result.prediction_id})</span>
                  </div>
                )}
              </div>
            )}
          </Card>

          {result && (
            <Card
              title="Lag Baseline vs Predicted Demand"
              subtitle="Compares the next-hour forecast against input historical lags"
            >
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparisonData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis dataKey="label" stroke="#94A3B8" fontSize={10} />
                    <YAxis stroke="#94A3B8" fontSize={11} unit=" kWh" width={58} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#101A2B',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <ReferenceLine y={0.65} stroke="#F59E0B" strokeDasharray="3 3" />
                    <Bar dataKey="kwh" name="Demand (kWh)" radius={[4, 4, 0, 0]}>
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
