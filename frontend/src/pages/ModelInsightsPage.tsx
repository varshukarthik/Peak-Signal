import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, BarChart2, BrainCircuit, Layers, TrendingUp } from 'lucide-react';
import { Card } from '../components/Card';
import { ErrorState, LoadingState } from '../components/LoadingState';
import { extractApiError, getModelInsights } from '../services/api';
import type { ModelInsightsResponse } from '../types';

export const ModelInsightsPage: React.FC = () => {
  const [data, setData] = useState<ModelInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInsights = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getModelInsights();
      setData(res);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInsights();
  }, []);

  if (loading) {
    return <LoadingState message="Loading model benchmarks, feature importances & residuals..." />;
  }

  if (error || !data) {
    return (
      <ErrorState
        message={error ?? 'Failed to load model insights.'}
        onRetry={loadInsights}
      />
    );
  }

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
      <Card
        icon={BrainCircuit}
        title={`Selected Architecture: ${data.selected_model} + October Hourly Residual Calibration`}
        subtitle="Chronological train, validation, and held-out winter test splits across 1,576,800 smart-meter records"
      >
        <div className="grid grid-cols-1 gap-6 divide-y divide-[#F1EEF9] sm:grid-cols-3 sm:divide-y-0 sm:divide-x">
          <div>
            <p className="text-xs font-bold text-[#5E2AE5]">
              01. Training Split
            </p>
            <p className="mt-1 font-display text-base font-extrabold text-[#11111C]">
              {data.splits.train.period}
            </p>
            <p className="mt-0.5 font-mono text-xs text-[#6E6D7A] tabular-nums">
              {data.splits.train.samples.toLocaleString()} meter observations
            </p>
          </div>

          <div className="pt-4 sm:pt-0 sm:pl-6">
            <p className="text-xs font-bold text-[#5E2AE5]">
              02. Validation &amp; Bias Calibration
            </p>
            <p className="mt-1 font-display text-base font-extrabold text-[#11111C]">
              {data.splits.validation.period}
            </p>
            <p className="mt-0.5 font-mono text-xs text-[#6E6D7A] tabular-nums">
              {data.splits.validation.samples.toLocaleString()} meter observations
            </p>
          </div>

          <div className="pt-4 sm:pt-0 sm:pl-6">
            <p className="text-xs font-bold text-[#5E2AE5]">
              03. Held-Out Winter Test Split
            </p>
            <p className="mt-1 font-display text-base font-extrabold text-[#5E2AE5]">
              {data.splits.test.period}
            </p>
            <p className="mt-0.5 font-mono text-xs text-[#6E6D7A] tabular-nums">
              {data.splits.test.samples.toLocaleString()} meter observations
            </p>
          </div>
        </div>
      </Card>

      {/* Validation & Test Benchmark Leaderboards */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card
          icon={Award}
          title="Model Selection Leaderboard (Oct Validation)"
          subtitle="5 candidate architectures benchmarked on October 2013 validation split"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#F1EEF9] text-[#6E6D7A]">
                  <th className="py-2.5 pr-3 font-semibold">Architecture</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">House MAE</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">House RMSE</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">House R²</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">Group WAPE</th>
                  <th className="py-2.5 font-semibold text-right">Peak WAPE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5F2FC] font-mono tabular-nums">
                {data.validation_leaderboard.map((row) => {
                  const isWinner = row.model === 'LightGBM';
                  return (
                    <tr
                      key={row.model}
                      className={
                        isWinner
                          ? 'bg-[#F3EEFF] text-[#5E2AE5] font-bold'
                          : 'text-[#3F3E4D] hover:bg-[#FAF9FE]'
                      }
                    >
                      <td className="py-2.5 pr-3 font-sans flex items-center gap-1.5">
                        {isWinner && <Award className="h-3.5 w-3.5 shrink-0 text-[#5E2AE5]" />}
                        <span>{row.model}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-right">{row.house_mae.toFixed(4)}</td>
                      <td className="py-2.5 pr-3 text-right">{row.house_rmse.toFixed(4)}</td>
                      <td className="py-2.5 pr-3 text-right">{row.house_r2.toFixed(4)}</td>
                      <td className="py-2.5 pr-3 text-right">{row.group_wape.toFixed(2)}%</td>
                      <td className="py-2.5 text-right">{row.peak_wape.toFixed(2)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          icon={Award}
          title="Final Held-Out Test Benchmark (Nov–Dec)"
          subtitle="Refit on Jan–Oct + seasonal hourly residual calibration reduces Peak WAPE to 5.74%"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#F1EEF9] text-[#6E6D7A]">
                  <th className="py-2.5 pr-3 font-semibold">Architecture</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">House MAE</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">House RMSE</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">House R²</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">Group WAPE</th>
                  <th className="py-2.5 font-semibold text-right">Peak WAPE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5F2FC] font-mono tabular-nums">
                {data.test_benchmark.map((row) => {
                  const isCalibrated = row.model.includes('Calibration');
                  return (
                    <tr
                      key={row.model}
                      className={
                        isCalibrated
                          ? 'bg-[#E6F7ED] text-[#15803D] font-bold'
                          : 'text-[#3F3E4D] hover:bg-[#FAF9FE]'
                      }
                    >
                      <td className="py-2.5 pr-3 font-sans flex items-center gap-1.5">
                        {isCalibrated && (
                          <Award className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                        )}
                        <span>{row.model}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-right">{row.house_mae.toFixed(4)}</td>
                      <td className="py-2.5 pr-3 text-right">{row.house_rmse.toFixed(4)}</td>
                      <td className="py-2.5 pr-3 text-right">{row.house_r2.toFixed(4)}</td>
                      <td className="py-2.5 pr-3 text-right">{row.group_wape.toFixed(2)}%</td>
                      <td className="py-2.5 text-right">{row.peak_wape.toFixed(2)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* MAE, RMSE, R2 Visual Comparisons */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card
          icon={BarChart2}
          title="Validation MAE Comparison"
          subtitle="Mean Absolute Error (kWh · lower is better)"
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.validation_leaderboard}
                layout="vertical"
                margin={{ left: 10 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                <XAxis type="number" stroke="#8E8D9C" fontSize={10} />
                <YAxis
                  type="category"
                  dataKey="model"
                  stroke="#8E8D9C"
                  fontSize={10}
                  width={108}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="house_mae" name="House MAE (kWh)" radius={[0, 5, 5, 0]}>
                  {data.validation_leaderboard.map((m) => (
                    <Cell
                      key={m.model}
                      fill={m.model === 'LightGBM' ? '#5E2AE5' : '#C4B5FD'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          icon={BarChart2}
          title="Validation RMSE Comparison"
          subtitle="Root Mean Squared Error (kWh · lower is better)"
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.validation_leaderboard}
                layout="vertical"
                margin={{ left: 10 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                <XAxis type="number" stroke="#8E8D9C" fontSize={10} />
                <YAxis
                  type="category"
                  dataKey="model"
                  stroke="#8E8D9C"
                  fontSize={10}
                  width={108}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="house_rmse" name="House RMSE (kWh)" radius={[0, 5, 5, 0]}>
                  {data.validation_leaderboard.map((m) => (
                    <Cell
                      key={m.model}
                      fill={m.model === 'LightGBM' ? '#5E2AE5' : '#C4B5FD'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          icon={TrendingUp}
          title="Validation R² Score Comparison"
          subtitle="Coefficient of Determination (higher is better)"
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.validation_leaderboard}
                layout="vertical"
                margin={{ left: 10 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                <XAxis type="number" domain={[0, 0.7]} stroke="#8E8D9C" fontSize={10} />
                <YAxis
                  type="category"
                  dataKey="model"
                  stroke="#8E8D9C"
                  fontSize={10}
                  width={108}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="house_r2" name="House R²" radius={[0, 5, 5, 0]}>
                  {data.validation_leaderboard.map((m) => (
                    <Cell
                      key={m.model}
                      fill={m.model === 'LightGBM' ? '#15803D' : '#C4B5FD'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Feature Importance + Seasonal Residual Calibration Curve */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          icon={Layers}
          title="LightGBM Feature Importance (Split Count)"
          subtitle="Extracted directly from best_model_pipeline.pkl — 24h rolling mean and 7-day lag dominate"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.feature_importance}
                layout="vertical"
                margin={{ left: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                <XAxis type="number" stroke="#8E8D9C" fontSize={10} />
                <YAxis
                  type="category"
                  dataKey="feature"
                  stroke="#8E8D9C"
                  fontSize={10}
                  width={115}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar
                  dataKey="importance"
                  name="Split Count"
                  fill="#5E2AE5"
                  radius={[0, 5, 5, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          icon={TrendingUp}
          title="24-Hour Seasonal Residual Calibration Curve"
          subtitle="October validation mean residual (kWh) added by UK clock hour to capture winter evening surge"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.hour_correction_curve}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                <XAxis dataKey="label" stroke="#8E8D9C" fontSize={10} minTickGap={12} />
                <YAxis stroke="#8E8D9C" fontSize={11} unit=" kWh" width={65} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <ReferenceLine y={0} stroke="#8E8D9C" strokeDasharray="3 3" />
                <Line
                  type="monotone"
                  dataKey="correction_kwh"
                  name="Hourly Residual Adjustment (kWh)"
                  stroke="#5E2AE5"
                  strokeWidth={2.3}
                  dot={{ r: 3, fill: '#5E2AE5' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Out-of-Sample Scatter + Residual Histogram */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          icon={TrendingUp}
          title="Actual vs. Predicted Scatter (Nov–Dec Test)"
          subtitle="250 out-of-sample test observations from household MAC000010"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                <XAxis
                  type="number"
                  dataKey="actual"
                  name="Actual"
                  unit=" kWh"
                  stroke="#8E8D9C"
                  fontSize={11}
                />
                <YAxis
                  type="number"
                  dataKey="predicted"
                  name="Predicted"
                  unit=" kWh"
                  stroke="#8E8D9C"
                  fontSize={11}
                />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={tooltipStyle} />
                <Scatter
                  name="Test Observations"
                  data={data.scatter_sample}
                  fill="#5E2AE5"
                  fillOpacity={0.7}
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          icon={BarChart2}
          title="Residual Error Distribution (Actual − Predicted)"
          subtitle="Tightly centered near 0.00 kWh across Nov–Dec test predictions"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.residual_histogram}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                <XAxis dataKey="midpoint" stroke="#8E8D9C" fontSize={10} />
                <YAxis stroke="#8E8D9C" fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <ReferenceLine x={0} stroke="#15803D" strokeDasharray="3 3" />
                <Bar
                  dataKey="count"
                  name="Observations"
                  fill="#7C3AED"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  );
};
