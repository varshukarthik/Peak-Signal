import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Check, Search, Trash2 } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../components/Card';
import { ErrorState, LoadingState } from '../components/LoadingState';
import { StatusBadge } from '../components/StatusBadge';
import {
  clearPredictionHistory,
  deletePredictionRecord,
  extractApiError,
  getPredictionHistory,
  updatePredictionActual,
} from '../services/api';
import type { PredictionHistoryRecord } from '../types';

export const PredictionHistoryPage: React.FC = () => {
  const { refreshTick } = useOutletContext<{ refreshTick: number }>();
  const [records, setRecords] = useState<PredictionHistoryRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [peakOnly, setPeakOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [actualInput, setActualInput] = useState('');

  const pageSize = 15;

  const loadHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPredictionHistory({
        limit: pageSize,
        offset: page * pageSize,
        search,
        peak_only: peakOnly,
      });
      setRecords(res.records);
      setTotal(res.total);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [refreshTick, page, peakOnly]);

  const handleSaveActual = async (id: number) => {
    const val = Number(actualInput);
    if (Number.isNaN(val) || val < 0) return;
    await updatePredictionActual(id, val);
    setEditingId(null);
    setActualInput('');
    loadHistory();
  };

  const handleDelete = async (id: number) => {
    await deletePredictionRecord(id);
    loadHistory();
  };

  const handleClearAll = async () => {
    await clearPredictionHistory();
    setPage(0);
    loadHistory();
  };

  const chartData = [...records]
    .reverse()
    .map((r) => ({
      id: `#${r.id}`,
      predicted: r.predicted_kwh,
      actual: r.actual_kwh,
    }));

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      {/* Controls */}
      <Card
        title="SQLite Prediction History"
        subtitle={`${total} persisted forecast records stored via FastAPI`}
        action={
          total > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 transition hover:bg-red-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All
            </button>
          )
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#85858b]" />
            <input
              type="text"
              placeholder="Search by price band, ACORN, or model..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadHistory()}
              className="w-full rounded-lg border border-white/[0.08] bg-[#141415] py-2 pl-9 pr-3 text-xs text-[#ededed] focus:border-[#f59e0b] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#141415] px-3 py-2 text-xs text-[#ededed]">
            <input
              type="checkbox"
              checked={peakOnly}
              onChange={(e) => {
                setPage(0);
                setPeakOnly(e.target.checked);
              }}
              className="accent-[#f59e0b]"
            />
            Peak Hours Only (17–19h)
          </label>
          <button
            type="button"
            onClick={() => {
              setPage(0);
              loadHistory();
            }}
            className="rounded-lg bg-[#f59e0b] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            Search
          </button>
        </div>
      </Card>

      {loading ? (
        <LoadingState message="Loading persisted prediction history..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadHistory} />
      ) : records.length === 0 ? (
        <Card>
          <p className="py-12 text-center text-sm text-[#85858b]">
            No prediction records found. Run a prediction on the Live Forecast page to persist records here.
          </p>
        </Card>
      ) : (
        <>
          <Card
            title="Saved Forecasts vs Recorded Actuals"
            subtitle="Click 'Add Actual' in the table below to track prediction error against observed meter readings"
          >
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="id" stroke="#85858b" fontSize={11} />
                  <YAxis stroke="#85858b" fontSize={11} unit=" kWh" width={58} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#19191b',
                      borderColor: 'rgba(255,255,255,0.12)',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    name="Predicted (kWh)"
                    stroke="#f59e0b"
                    strokeWidth={2}
                  />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Observed Actual (kWh)"
                    stroke="#4cc38a"
                    strokeWidth={2}
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[#85858b]">
                    <th className="py-2 pr-3 font-medium">ID</th>
                    <th className="py-2 pr-3 font-medium">Timestamp (UTC)</th>
                    <th className="py-2 pr-3 font-medium">Key Inputs</th>
                    <th className="py-2 pr-3 font-medium">Predicted</th>
                    <th className="py-2 pr-3 font-medium">Actual</th>
                    <th className="py-2 pr-3 font-medium">Abs Error</th>
                    <th className="py-2 pr-3 font-medium">Period</th>
                    <th className="py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {records.map((r) => (
                    <tr key={r.id} className="hover:bg-[#232325]">
                      <td className="py-2 pr-3 font-mono text-[#85858b]">#{r.id}</td>
                      <td className="py-2 pr-3 font-mono text-xs text-[#85858b]">
                        {new Date(r.created_at).toLocaleString()}
                      </td>
                      <td className="py-2 pr-3 text-[#85858b]">
                        Hr {String(r.input_features.hour).padStart(2, '0')} · {r.input_features.temp}°C ·{' '}
                        {r.input_features.price_band} · {r.input_features.acorn_group}
                      </td>
                      <td className="py-2 pr-3 font-mono font-semibold text-[#a1a1a6]">
                        {r.predicted_kwh.toFixed(4)} kWh
                      </td>
                      <td className="py-2 pr-3 font-mono">
                        {editingId === r.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              value={actualInput}
                              onChange={(e) => setActualInput(e.target.value)}
                              className="w-20 rounded border border-slate-600 bg-[#141415] px-1.5 py-1 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveActual(r.id)}
                              className="rounded bg-emerald-600 p-1 text-white"
                            >
                              <Check className="h-3 w-3" />
                            </button>
                          </div>
                        ) : r.actual_kwh !== null ? (
                          <span className="text-[#4cc38a]">{r.actual_kwh.toFixed(4)} kWh</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(r.id);
                              setActualInput(String(r.predicted_kwh));
                            }}
                            className="text-xs text-[#f59e0b] hover:underline"
                          >
                            + Add Actual
                          </button>
                        )}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[#f59e0b]">
                        {r.absolute_error !== null ? `${r.absolute_error.toFixed(4)} kWh` : '—'}
                      </td>
                      <td className="py-2 pr-3">
                        <StatusBadge status={r.is_peak_period ? 'Peak' : 'Off-Peak'} />
                      </td>
                      <td className="py-2">
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          title="Delete record"
                          className="rounded p-1 text-[#85858b] hover:bg-red-500/15 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="mt-4 flex items-center justify-between border-t border-white/[0.08] pt-3 text-xs text-[#85858b]">
              <span>
                Page {page + 1} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="rounded border border-white/[0.08] px-3 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded border border-white/[0.08] px-3 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
};
