import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Award, CheckCircle2 } from 'lucide-react';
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
import { Card } from '../components/Card';
import { ErrorState, LoadingState } from '../components/LoadingState';
import { extractApiError, getModelInsights } from '../services/api';
import type { ModelInsightsResponse } from '../types';

export const ModelInsightsPage: React.FC = () => {
  const { refreshTick } = useOutletContext<{ refreshTick: number }>();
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
  }, [refreshTick]);

  if (loading) return <LoadingState message="Loading model evaluation metrics & LightGBM feature importances..." />;
  if (error || !data) {
    return <ErrorState message={error ?? 'Failed to load model insights.'} onRetry={loadInsights} />;
  }

  return (
    <div className="space-y-6">
      {/* Why Was This Model Selected? */}
      <Card
        title="Why Was This Model Selected?"
        subtitle="Grounded in chronological October 2013 validation & Nov–Dec 2013 out-of-sample test results"
        action={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs font-medium text-[#4cc38a]">
            <Award className="h-3.5 w-3.5" />
            {data.selected_model}
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-white/[0.08] bg-[#19191b] p-4 text-xs leading-relaxed text-[#85858b]">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-[#ededed]">
              <CheckCircle2 className="h-4 w-4 text-[#4cc38a]" />
              Lowest Validation Error
            </div>
            On the October 2013 validation split ({data.splits.validation.samples.toLocaleString()} samples),
            LightGBM achieved the best House MAE (<span className="font-mono text-[#a1a1a6]">0.2012 kWh</span>),
            RMSE (<span className="font-mono text-[#a1a1a6]">0.3764</span>), and R² (<span className="font-mono text-[#a1a1a6]">0.5678</span>),
            outperforming Naive Last-Week, 4-Week Average, Ridge Regression, and Random Forest.
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-[#19191b] p-4 text-xs leading-relaxed text-[#85858b]">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-[#ededed]">
              <CheckCircle2 className="h-4 w-4 text-[#4cc38a]" />
              Strong Feeder & Peak Accuracy
            </div>
            After refitting on Jan–Oct (<span className="font-mono text-[#ededed]">1,280,294</span> rows) and
            testing on Nov–Dec ({data.splits.test.samples.toLocaleString()} samples), LightGBM + October Hour
            Calibration reduced Group WAPE to <span className="font-mono text-[#a1a1a6]">7.08%</span> and
            Peak-Hour WAPE (17:00–19:00) to <span className="font-mono text-[#a1a1a6]">5.74%</span>.
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-[#19191b] p-4 text-xs leading-relaxed text-[#85858b]">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-[#ededed]">
              <CheckCircle2 className="h-4 w-4 text-[#4cc38a]" />
              Winter Bias Calibration
            </div>
            Applying the 24-hour mean residual correction learned on October corrected systematic evening
            under-prediction as daylight shortened into November–December, lifting Test R² to{' '}
            <span className="font-mono text-[#a1a1a6]">0.6024</span>.
          </div>
        </div>
      </Card>

      {/* Model Comparison Tables */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card
          title="October 2013 Validation Leaderboard"
          subtitle="Used for unbiased model selection (133,759 samples)"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#85858b]">
                  <th className="py-2 pr-3 font-medium">Model</th>
                  <th className="py-2 pr-3 font-medium">MAE</th>
                  <th className="py-2 pr-3 font-medium">RMSE</th>
                  <th className="py-2 pr-3 font-medium">R²</th>
                  <th className="py-2 pr-3 font-medium">Group WAPE</th>
                  <th className="py-2 font-medium">Peak WAPE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono">
                {data.validation_leaderboard.map((row) => (
                  <tr
                    key={row.model}
                    className={
                      row.model === 'LightGBM'
                        ? 'bg-[#f59e0b]/10 text-[#ededed]'
                        : 'text-[#85858b]'
                    }
                  >
                    <td className="py-2 pr-3 font-sans font-medium text-[#ededed]">
                      {row.model}
                    </td>
                    <td className="py-2 pr-3">{row.house_mae.toFixed(4)}</td>
                    <td className="py-2 pr-3">{row.house_rmse.toFixed(4)}</td>
                    <td className="py-2 pr-3">{row.house_r2.toFixed(4)}</td>
                    <td className="py-2 pr-3">{row.group_wape.toFixed(2)}%</td>
                    <td className="py-2">{row.peak_wape.toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          title="Nov–Dec 2013 Final Test Benchmark"
          subtitle="Held-out winter evaluation after Jan–Oct refit (263,003 samples)"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#85858b]">
                  <th className="py-2 pr-3 font-medium">Model</th>
                  <th className="py-2 pr-3 font-medium">MAE</th>
                  <th className="py-2 pr-3 font-medium">RMSE</th>
                  <th className="py-2 pr-3 font-medium">R²</th>
                  <th className="py-2 pr-3 font-medium">Group WAPE</th>
                  <th className="py-2 font-medium">Peak WAPE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono">
                {data.test_benchmark.map((row) => (
                  <tr
                    key={row.model}
                    className={
                      row.model.includes('Calibration')
                        ? 'bg-emerald-500/10 text-[#ededed]'
                        : 'text-[#85858b]'
                    }
                  >
                    <td className="py-2 pr-3 font-sans font-medium text-[#ededed]">
                      {row.model}
                    </td>
                    <td className="py-2 pr-3">{row.house_mae.toFixed(4)}</td>
                    <td className="py-2 pr-3">{row.house_rmse.toFixed(4)}</td>
                    <td className="py-2 pr-3">{row.house_r2.toFixed(4)}</td>
                    <td className="py-2 pr-3">{row.group_wape.toFixed(2)}%</td>
                    <td className="py-2">{row.peak_wape.toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* MAE, RMSE, R2 Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title="MAE Comparison (Validation)" subtitle="Lower is better (kWh)">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.validation_leaderboard} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis type="number" stroke="#85858b" fontSize={10} />
                <YAxis type="category" dataKey="model" stroke="#85858b" fontSize={10} width={105} />
                <Tooltip contentStyle={{ backgroundColor: '#19191b', borderColor: 'rgba(255,255,255,0.12)', fontSize: '12px' }} />
                <Bar dataKey="house_mae" name="House MAE (kWh)" radius={[0, 4, 4, 0]}>
                  {data.validation_leaderboard.map((m) => (
                    <Cell key={m.model} fill={m.model === 'LightGBM' ? '#a1a1a6' : '#f59e0b'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="RMSE Comparison (Validation)" subtitle="Lower is better (kWh)">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.validation_leaderboard} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis type="number" stroke="#85858b" fontSize={10} />
                <YAxis type="category" dataKey="model" stroke="#85858b" fontSize={10} width={105} />
                <Tooltip contentStyle={{ backgroundColor: '#19191b', borderColor: 'rgba(255,255,255,0.12)', fontSize: '12px' }} />
                <Bar dataKey="house_rmse" name="House RMSE (kWh)" radius={[0, 4, 4, 0]}>
                  {data.validation_leaderboard.map((m) => (
                    <Cell key={m.model} fill={m.model === 'LightGBM' ? '#a1a1a6' : '#f59e0b'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="R² Score Comparison (Validation)" subtitle="Higher is better (max 1.0)">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.validation_leaderboard} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis type="number" domain={[0, 0.7]} stroke="#85858b" fontSize={10} />
                <YAxis type="category" dataKey="model" stroke="#85858b" fontSize={10} width={105} />
                <Tooltip contentStyle={{ backgroundColor: '#19191b', borderColor: 'rgba(255,255,255,0.12)', fontSize: '12px' }} />
                <Bar dataKey="house_r2" name="House R²" radius={[0, 4, 4, 0]}>
                  {data.validation_leaderboard.map((m) => (
                    <Cell key={m.model} fill={m.model === 'LightGBM' ? '#4cc38a' : '#f59e0b'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Scatter + Residual Histogram */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          title="Actual vs Predicted Scatter (Nov–Dec Test Sample)"
          subtitle="250 real out-of-sample test observations from MAC000010"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis type="number" dataKey="actual" name="Actual" unit=" kWh" stroke="#85858b" fontSize={11} />
                <YAxis type="number" dataKey="predicted" name="Predicted" unit=" kWh" stroke="#85858b" fontSize={11} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  contentStyle={{ backgroundColor: '#19191b', borderColor: 'rgba(255,255,255,0.12)', fontSize: '12px' }}
                />
                <Scatter name="Test Samples" data={data.scatter_sample} fill="#a1a1a6" fillOpacity={0.7} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title="Residual Error Distribution (Actual − Predicted)"
          subtitle="Centered near zero across Nov–Dec test predictions"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.residual_histogram}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="midpoint" stroke="#85858b" fontSize={10} />
                <YAxis stroke="#85858b" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#19191b', borderColor: 'rgba(255,255,255,0.12)', fontSize: '12px' }} />
                <ReferenceLine x={0} stroke="#4cc38a" strokeDasharray="3 3" />
                <Bar dataKey="count" name="Observations" fill="#f59e0b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Feature Importance + Hour Correction */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          title="LightGBM Feature Importance (Split Count)"
          subtitle="Extracted directly from trained best_model_pipeline.pkl"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.feature_importance} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis type="number" stroke="#85858b" fontSize={10} />
                <YAxis type="category" dataKey="feature" stroke="#85858b" fontSize={10} width={115} />
                <Tooltip contentStyle={{ backgroundColor: '#19191b', borderColor: 'rgba(255,255,255,0.12)', fontSize: '12px' }} />
                <Bar dataKey="importance" name="Split Importance" fill="#a1a1a6" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title="Seasonal 24-Hour Residual Calibration Curve"
          subtitle="October validation mean residual applied post-inference"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.hour_correction_curve}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="label" stroke="#85858b" fontSize={10} minTickGap={12} />
                <YAxis stroke="#85858b" fontSize={11} unit=" kWh" width={65} />
                <Tooltip contentStyle={{ backgroundColor: '#19191b', borderColor: 'rgba(255,255,255,0.12)', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <ReferenceLine y={0} stroke="#64748B" strokeDasharray="3 3" />
                <Line
                  type="monotone"
                  dataKey="correction_kwh"
                  name="Hour Bias Adjustment (kWh)"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  );
};
