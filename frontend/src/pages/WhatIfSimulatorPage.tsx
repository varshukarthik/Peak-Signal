import React, { useEffect, useState } from 'react';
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
import { ArrowRight, Play, RotateCcw, SlidersHorizontal, TrendingUp } from 'lucide-react';
import { Card } from '../components/Card';
import { ScenarioSelector } from '../components/ScenarioSelector';
import { ScenarioHistory } from '../components/ScenarioHistory';
import { extractApiError, predictDemand } from '../services/api';
import type {
  DemandPredictionInput,
  DemandPredictionResponse,
} from '../types';

const BASELINE_SCENARIO: DemandPredictionInput = {
  lag_24: 0.72,
  lag_48: 0.68,
  lag_168: 0.75,
  rolling_mean_24: 0.54,
  is_weekend: 0,
  holiday: 0,
  temp: 7.5,
  apparent_temp: 5.5,
  humidity: 0.8,
  is_tou: 0,
  hour: 18,
  dayofweek: 2,
  price_band: 'Flat',
  acorn_group: 'Comfortable',
};

export const WhatIfSimulatorPage: React.FC = () => {
  const [original] = useState<DemandPredictionInput>(BASELINE_SCENARIO);
  const [modified, setModified] = useState<DemandPredictionInput>({
    ...BASELINE_SCENARIO,
    temp: 1.5,
    apparent_temp: -1.0,
    lag_24: 0.95,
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
      const [oRes, mRes] = await Promise.all([
        predictDemand(original, { saveHistory: false, source: 'simulator' }),
        predictDemand(modified, { saveHistory: false, source: 'simulator' }),
      ]);
      setOrigPred(oRes);
      setModPred(mRes);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSimulation();
  }, []);

  const handleReset = () => {
    setModified({ ...BASELINE_SCENARIO });
  };

  const absDiff =
    origPred && modPred ? modPred.predicted_kwh - origPred.predicted_kwh : 0;
  const pctDiff =
    origPred && origPred.predicted_kwh > 0
      ? (absDiff / origPred.predicted_kwh) * 100
      : 0;

  const tooltipStyle = {
    backgroundColor: '#FFFFFF',
    borderColor: '#ECE8F8',
    borderRadius: '14px',
    fontSize: '12px',
    color: '#11111C',
    boxShadow: '0 8px 24px rgba(94, 42, 229, 0.08)',
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1 pt-2">
        <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5E2AE5]">
          COUNTERFACTUAL SENSITIVITY LAB
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#11111C]">
          What-If Scenario Simulator
        </h1>
        <p className="text-sm text-[#5C5B6B]">
          Perturb temperature, consumption lags, and dynamic Time-of-Use tariff parameters to evaluate feeder demand response.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Interactive Perturbation Controls */}
        <Card
          icon={SlidersHorizontal}
          title="Scenario Perturbation Sliders"
          subtitle="Adjust ambient temperature, prior consumption lags, clock hour, or tariff structure to measure demand elasticity"
          className="xl:col-span-6"
          action={
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4DFF3] bg-white px-3.5 py-2 text-xs font-bold text-[#1D1C2B] transition-colors hover:bg-[#FAF8FF] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Match Baseline
            </button>
          }
        >
          <div className="space-y-5">
            <div>
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-[#3F3E4D]">
                  Ambient Temperature (°C)
                </span>
                <span className="font-mono font-bold text-[#5E2AE5] tabular-nums">
                  {modified.temp.toFixed(1)}°C (Baseline: {original.temp.toFixed(1)}°C)
                </span>
              </div>
              <input
                type="range"
                min="-5"
                max="28"
                step="0.5"
                value={modified.temp}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  setModified((m) => ({
                    ...m,
                    temp: t,
                    apparent_temp: Number((t - 2.0).toFixed(1)),
                  }));
                }}
                className="mt-2 w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-[#3F3E4D]">
                  Lag 24h Consumption (Yesterday Same Hour)
                </span>
                <span className="font-mono font-bold text-[#5E2AE5] tabular-nums">
                  {modified.lag_24.toFixed(3)} kWh (Baseline: {original.lag_24.toFixed(3)} kWh)
                </span>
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
                className="mt-2 w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-[#3F3E4D]">
                  24-Hour Rolling Mean Load
                </span>
                <span className="font-mono font-bold text-[#5E2AE5] tabular-nums">
                  {modified.rolling_mean_24.toFixed(3)} kWh (Baseline:{' '}
                  {original.rolling_mean_24.toFixed(3)} kWh)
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
                className="mt-2 w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-[#3F3E4D]">
                  UK Local Clock Hour
                </span>
                <span className="font-mono font-bold text-[#5E2AE5] tabular-nums">
                  {String(modified.hour).padStart(2, '0')}:00 (Baseline:{' '}
                  {String(original.hour).padStart(2, '0')}:00)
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
                className="mt-2 w-full"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-semibold text-[#3F3E4D]">
                  Tariff Contract
                </span>
                <select
                  value={modified.is_tou}
                  onChange={(e) =>
                    setModified((m) => ({ ...m, is_tou: Number(e.target.value) }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E5E0F5] bg-[#FAF9FE] px-3.5 py-2.5 text-xs font-medium text-[#11111C] focus:border-[#5E2AE5] focus:outline-none"
                >
                  <option value={0}>Standard Flat</option>
                  <option value={1}>Dynamic Time-of-Use</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[#3F3E4D]">
                  Price Band Signal
                </span>
                <select
                  value={modified.price_band}
                  onChange={(e) =>
                    setModified((m) => ({
                      ...m,
                      price_band: e.target.value as DemandPredictionInput['price_band'],
                    }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E5E0F5] bg-[#FAF9FE] px-3.5 py-2.5 text-xs font-medium text-[#11111C] focus:border-[#5E2AE5] focus:outline-none"
                >
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                  <option value="Low">Low</option>
                  <option value="Flat">Flat</option>
                </select>
              </label>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={runSimulation}
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5E2AE5] to-[#733EF5] px-5 py-3 text-sm font-bold text-white shadow-[0_6px_18px_rgba(94,42,229,0.28)] transition-all hover:brightness-105 disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              {loading ? 'Simulating Scenarios...' : 'Compare Baseline vs. Modified'}
            </button>
          </div>
        </Card>

        {/* Side-by-Side Comparison Output */}
        <Card
          icon={TrendingUp}
          title="Scenario Comparison Results"
          subtitle="Evaluated via /predict without writing temporary counterfactual runs to the permanent SQLite ledger"
          className="xl:col-span-6"
        >
          {!origPred || !modPred ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#DFD8F5] bg-[#FAF9FE] p-6 text-center">
              <p className="text-sm text-[#6E6D7A]">
                Adjust the scenario sliders on the left and click &ldquo;Compare Baseline vs.
                Modified&rdquo; to evaluate demand sensitivity.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 border-b border-[#F1EEF9] pb-5 sm:grid-cols-3 sm:divide-x sm:divide-[#F1EEF9]">
                <div>
                  <p className="text-xs font-semibold text-[#6E6D7A]">
                    Baseline Scenario
                  </p>
                  <p className="mt-1.5 font-display text-2xl font-extrabold text-[#11111C] tabular-nums">
                    {origPred.predicted_kwh.toFixed(4)} kWh
                  </p>
                </div>

                <div className="sm:pl-4">
                  <p className="text-xs font-semibold text-[#6E6D7A]">
                    Modified Scenario
                  </p>
                  <p className="mt-1.5 font-display text-2xl font-extrabold text-[#5E2AE5] tabular-nums">
                    {modPred.predicted_kwh.toFixed(4)} kWh
                  </p>
                </div>

                <div className="sm:pl-4">
                  <p className="text-xs font-semibold text-[#6E6D7A]">
                    Net Demand Delta
                  </p>
                  <p
                    className={`mt-1.5 font-display text-xl font-extrabold tabular-nums ${
                      absDiff > 0 ? 'text-amber-600' : 'text-[#15803D]'
                    }`}
                  >
                    {absDiff >= 0 ? '+' : ''}
                    {absDiff.toFixed(4)} kWh
                  </p>
                  <p className="font-mono text-xs font-semibold text-[#6E6D7A] tabular-nums">
                    ({pctDiff >= 0 ? '+' : ''}
                    {pctDiff.toFixed(2)}%)
                  </p>
                </div>
              </div>

              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: 'Baseline Scenario', kwh: origPred.predicted_kwh },
                      { name: 'Modified Scenario', kwh: modPred.predicted_kwh },
                    ]}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                    <XAxis dataKey="name" stroke="#8E8D9C" fontSize={12} />
                    <YAxis stroke="#8E8D9C" fontSize={11} unit=" kWh" width={60} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="kwh" name="Predicted Demand (kWh)" radius={[8, 8, 0, 0]}>
                      <Cell fill="#C4B5FD" />
                      <Cell fill="#5E2AE5" />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="border-t border-[#F1EEF9] pt-4 text-xs">
                <div className="mb-2 flex items-center gap-1.5 font-bold text-[#11111C]">
                  <ArrowRight className="h-3.5 w-3.5 text-[#5E2AE5]" />
                  Active Parameter Shifts
                </div>
                <div className="grid grid-cols-2 gap-2.5 font-mono text-xs text-[#5A5968] tabular-nums">
                  <span>
                    Temp: {original.temp}°C → {modified.temp}°C
                  </span>
                  <span>
                    Clock: {String(original.hour).padStart(2, '0')}:00 →{' '}
                    {String(modified.hour).padStart(2, '0')}:00
                  </span>
                  <span>
                    Lag 24h: {original.lag_24.toFixed(2)} → {modified.lag_24.toFixed(2)} kWh
                  </span>
                  <span>
                    Price Band: {original.price_band} → {modified.price_band}
                  </span>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Residential Manager — Scenario-Based Demand Simulation & History */}
      <ScenarioSelector />
      <ScenarioHistory />
    </div>
  );
};
