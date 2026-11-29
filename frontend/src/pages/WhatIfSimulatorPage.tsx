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
      <div className="flex items-start gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 text-xs text-[#ededed]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#a1a1a6]" />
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
              className="inline-flex items-center gap-1 text-xs text-[#85858b] hover:text-[#ededed]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          }
        >
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#85858b]">Ambient Temperature (°C)</span>
                <span className="font-mono text-[#a1a1a6]">{modified.temp.toFixed(1)} °C</span>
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
                className="mt-1.5 w-full accent-[#f59e0b]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#85858b]">Apparent Temperature (°C)</span>
                <span className="font-mono text-[#a1a1a6]">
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
                className="mt-1.5 w-full accent-[#f59e0b]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#85858b]">Relative Humidity</span>
                <span className="font-mono text-[#a1a1a6]">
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
                className="mt-1.5 w-full accent-[#f59e0b]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#85858b]">Lag 24h Consumption (kWh)</span>
                <span className="font-mono text-[#a1a1a6]">{modified.lag_24.toFixed(3)} kWh</span>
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
                className="mt-1.5 w-full accent-[#a1a1a6]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#85858b]">24h Rolling Mean (kWh)</span>
                <span className="font-mono text-[#a1a1a6]">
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
                className="mt-1.5 w-full accent-[#a1a1a6]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#85858b]">UK Clock Hour</span>
                <span className="font-mono text-[#a1a1a6]">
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
                className="mt-1.5 w-full accent-[#f59e0b]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="block">
                <span className="text-xs text-[#85858b]">Tariff Contract</span>
                <select
                  value={modified.is_tou}
                  onChange={(e) =>
                    setModified((m) => ({ ...m, is_tou: Number(e.target.value) }))
                  }
                  className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#141415] px-3 py-2 text-xs text-[#ededed]"
                >
                  <option value={0}>Standard Flat</option>
                  <option value={1}>Dynamic Time-of-Use</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-[#85858b]">Price Band</span>
                <select
                  value={modified.price_band}
                  onChange={(e) =>
                    setModified((m) => ({
                      ...m,
                      price_band: e.target.value as DemandPredictionInput['price_band'],
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#141415] px-3 py-2 text-xs text-[#ededed]"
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
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2 text-sm font-medium text-[#0f0f10] transition-colors duration-150 hover:bg-[#fbbf24] disabled:opacity-60"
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
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-lg border border-dashed border-white/[0.08] p-6 text-center">
              <p className="text-sm text-[#85858b]">
                Adjust the sliders on the left and click &ldquo;Compare Original vs Modified&rdquo;
                to run both scenarios through the live LightGBM pipeline.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-white/[0.08] bg-[#141415] p-4">
                  <p className="text-xs text-[#85858b]">
                    Original Forecast
                  </p>
                  <p className="mt-1 font-mono text-2xl font-medium text-[#f59e0b]">
                    {origPred.predicted_kwh.toFixed(4)} kWh
                  </p>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#141415] p-4">
                  <p className="text-xs text-[#85858b]">
                    Modified Forecast
                  </p>
                  <p className="mt-1 font-mono text-2xl font-medium text-[#a1a1a6]">
                    {modPred.predicted_kwh.toFixed(4)} kWh
                  </p>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#141415] p-4">
                  <p className="text-xs text-[#85858b]">
                    Delta (Impact)
                  </p>
                  <p
                    className={`mt-1 font-mono text-xl font-medium ${
                      absDiff >= 0 ? 'text-[#f59e0b]' : 'text-[#4cc38a]'
                    }`}
                  >
                    {absDiff >= 0 ? '+' : ''}
                    {absDiff.toFixed(4)} kWh
                  </p>
                  <p className="font-mono text-xs text-[#85858b]">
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
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="name" stroke="#85858b" fontSize={12} />
                    <YAxis stroke="#85858b" fontSize={11} unit=" kWh" width={60} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#19191b',
                        borderColor: 'rgba(255,255,255,0.12)',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="kwh" name="Predicted Demand (kWh)" radius={[6, 6, 0, 0]}>
                      <Cell fill="#f59e0b" />
                      <Cell fill="#a1a1a6" />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="rounded-lg border border-white/[0.08] bg-[#19191b] p-3 text-xs text-[#85858b]">
                <div className="mb-1.5 flex items-center gap-1.5 font-medium text-[#ededed]">
                  <ArrowRight className="h-3.5 w-3.5 text-[#a1a1a6]" />
                  Key Parameter Differences
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-xs">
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
