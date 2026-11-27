import React, { useState } from 'react';
import { ArrowRight, Info, Play, RotateCcw } from 'lucide-react';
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
import { Card } from '../components/Card';
import { extractApiError, predictDemand } from '../services/api';
import type { DemandPredictionInput, DemandPredictionResponse } from '../types';

const BASELINE_SCENARIO: DemandPredictionInput = {
  lag_24: 0.45,
  lag_48: 0.42,
  lag_168: 0.48,
  rolling_mean_24: 0.39,
  is_weekend: 0,
  holiday: 0,
  temp: 10.0,
  apparent_temp: 8.5,
  humidity: 0.78,
  is_tou: 0,
  hour: 18,
  dayofweek: 2,
  price_band: 'Normal',
  acorn_group: 'Comfortable',
};

export const WhatIfSimulatorPage: React.FC = () => {
  const [original] = useState<DemandPredictionInput>(BASELINE_SCENARIO);
  const [modified, setModified] = useState<DemandPredictionInput>({
    ...BASELINE_SCENARIO,
    temp: 2.0,
    apparent_temp: -1.0,
    is_tou: 1,
    price_band: 'High',
  });

  const [origPred, setOrigPred] = useState<DemandPredictionResponse | null>(null);
  const [modPred, setModPred] = useState<DemandPredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSimulation = async () => {
    setLoading(true);
    setError(null);
    try {
      const [r1, r2] = await Promise.all([
        predictDemand(original, { saveHistory: false, source: 'what_if' }),
        predictDemand(modified, { saveHistory: false, source: 'what_if' }),
      ]);
      setOrigPred(r1);
      setModPred(r2);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const absDiff =
    origPred && modPred ? modPred.predicted_kwh - origPred.predicted_kwh : 0;
  const pctDiff =
    origPred && modPred && origPred.predicted_kwh > 0
      ? (absDiff / origPred.predicted_kwh) * 100
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 text-xs text-[#F8FAFC]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#22D3EE]" />
        <div>
          <span className="font-semibold">Hypothetical Scenario Analysis Tool:</span>{' '}
          Adjust supported model features below to observe how the trained LightGBM pipeline responds
          to alternative conditions. Correlated model responses do not prove a causal relationship.
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Controls */}
        <Card
          title="Modify Scenario Parameters"
          subtitle="Only features supported by the trained 14-feature pipeline are exposed"
          className="xl:col-span-6"
          action={
            <button
              type="button"
              onClick={() => setModified(BASELINE_SCENARIO)}
              className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          }
        >
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">Ambient Temperature (°C)</span>
                <span className="font-mono text-[#22D3EE]">{modified.temp.toFixed(1)} °C</span>
              </div>
              <input
                type="range"
                min="-5"
                max="30"
                step="0.5"
                value={modified.temp}
                onChange={(e) =>
                  setModified((m) => ({ ...m, temp: Number(e.target.value) }))
                }
                className="mt-1.5 w-full accent-[#3B82F6]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">Apparent Temperature (°C)</span>
                <span className="font-mono text-[#22D3EE]">
                  {modified.apparent_temp.toFixed(1)} °C
                </span>
              </div>
              <input
                type="range"
                min="-8"
                max="30"
                step="0.5"
                value={modified.apparent_temp}
                onChange={(e) =>
                  setModified((m) => ({ ...m, apparent_temp: Number(e.target.value) }))
                }
                className="mt-1.5 w-full accent-[#3B82F6]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">Relative Humidity</span>
                <span className="font-mono text-[#22D3EE]">
                  {(modified.humidity * 100).toFixed(0)}%
                </span>
              </div>
              <input
                type="range"
                min="0.2"
                max="1.0"
                step="0.02"
                value={modified.humidity}
                onChange={(e) =>
                  setModified((m) => ({ ...m, humidity: Number(e.target.value) }))
                }
                className="mt-1.5 w-full accent-[#3B82F6]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">Lag 24h Consumption (kWh)</span>
                <span className="font-mono text-[#22D3EE]">{modified.lag_24.toFixed(3)} kWh</span>
              </div>
              <input
                type="range"
                min="0.05"
                max="3.0"
                step="0.05"
                value={modified.lag_24}
                onChange={(e) =>
                  setModified((m) => ({ ...m, lag_24: Number(e.target.value) }))
                }
                className="mt-1.5 w-full accent-[#22D3EE]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">24h Rolling Mean (kWh)</span>
                <span className="font-mono text-[#22D3EE]">
                  {modified.rolling_mean_24.toFixed(3)} kWh
                </span>
              </div>
              <input
                type="range"
                min="0.05"
                max="2.5"
                step="0.05"
                value={modified.rolling_mean_24}
                onChange={(e) =>
                  setModified((m) => ({
                    ...m,
                    rolling_mean_24: Number(e.target.value),
                  }))
                }
                className="mt-1.5 w-full accent-[#22D3EE]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">UK Clock Hour</span>
                <span className="font-mono text-[#22D3EE]">
                  {String(modified.hour).padStart(2, '0')}:00
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="23"
                step="1"
                value={modified.hour}
                onChange={(e) =>
                  setModified((m) => ({ ...m, hour: Number(e.target.value) }))
                }
                className="mt-1.5 w-full accent-[#F59E0B]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="block">
                <span className="text-xs text-[#94A3B8]">Tariff Contract</span>
                <select
                  value={modified.is_tou}
                  onChange={(e) =>
                    setModified((m) => ({ ...m, is_tou: Number(e.target.value) }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs text-[#F8FAFC]"
                >
                  <option value={0}>Standard Flat</option>
                  <option value={1}>Dynamic Time-of-Use</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-[#94A3B8]">Price Band</span>
                <select
                  value={modified.price_band}
                  onChange={(e) =>
                    setModified((m) => ({
                      ...m,
                      price_band: e.target.value as DemandPredictionInput['price_band'],
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs text-[#F8FAFC]"
                >
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                  <option value="Low">Low</option>
                  <option value="Flat">Flat</option>
                </select>
              </label>
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={runSimulation}
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              {loading ? 'Simulating Scenarios...' : 'Compare Original vs Modified'}
            </button>
          </div>
        </Card>

        {/* Scenario Comparison Output */}
        <Card
          title="Scenario Comparison Results"
          subtitle="Side-by-side FastAPI inference without polluting Prediction History"
          className="xl:col-span-6"
        >
          {!origPred || !modPred ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-700/80 p-6 text-center">
              <p className="text-sm text-[#94A3B8]">
                Adjust the sliders on the left and click &ldquo;Compare Original vs Modified&rdquo;
                to run both scenarios through the live LightGBM pipeline.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
                  <p className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
                    Original Forecast
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#3B82F6]">
                    {origPred.predicted_kwh.toFixed(4)} kWh
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
                  <p className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
                    Modified Forecast
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#22D3EE]">
                    {modPred.predicted_kwh.toFixed(4)} kWh
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
                  <p className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
                    Delta (Impact)
                  </p>
                  <p
                    className={`mt-1 font-mono text-xl font-bold ${
                      absDiff >= 0 ? 'text-[#F59E0B]' : 'text-[#22C55E]'
                    }`}
                  >
                    {absDiff >= 0 ? '+' : ''}
                    {absDiff.toFixed(4)} kWh
                  </p>
                  <p className="font-mono text-xs text-[#94A3B8]">
                    ({pctDiff >= 0 ? '+' : ''}
                    {pctDiff.toFixed(2)}%)
                  </p>
                </div>
              </div>

              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: 'Original Scenario', kwh: origPred.predicted_kwh },
                      { name: 'Modified Scenario', kwh: modPred.predicted_kwh },
                    ]}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis dataKey="name" stroke="#94A3B8" fontSize={12} />
                    <YAxis stroke="#94A3B8" fontSize={11} unit=" kWh" width={60} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#101A2B',
                        borderColor: '#334155',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="kwh" name="Predicted Demand (kWh)" radius={[6, 6, 0, 0]}>
                      <Cell fill="#3B82F6" />
                      <Cell fill="#22D3EE" />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#101A2B] p-3 text-xs text-[#94A3B8]">
                <div className="mb-1.5 flex items-center gap-1.5 font-medium text-[#F8FAFC]">
                  <ArrowRight className="h-3.5 w-3.5 text-[#22D3EE]" />
                  Key Parameter Differences
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                  <span>Temp: {original.temp}°C → {modified.temp}°C</span>
                  <span>Hour: {original.hour}:00 → {modified.hour}:00</span>
                  <span>Lag24: {original.lag_24} → {modified.lag_24} kWh</span>
                  <span>Price: {original.price_band} → {modified.price_band}</span>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
