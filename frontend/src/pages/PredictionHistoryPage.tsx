import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { Check, Download, History, Search, Trash2, TrendingUp, X, Zap } from 'lucide-react';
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
import { downloadCsv } from '../utils/export';
import type { PredictionHistoryRecord } from '../types';

export const PredictionHistoryPage: React.FC = () => {
  const [records, setRecords] = useState<PredictionHistoryRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [peakOnly, setPeakOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [actualInput, setActualInput] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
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
  }, [page, peakOnly]);

  const handleSaveActual = async (id: number) => {
    const val = parseFloat(actualInput);
    if (Number.isNaN(val) || val < 0) return;
    try {
      await updatePredictionActual(id, val);
      setEditingId(null);
      setActualInput('');
      loadHistory();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deletePredictionRecord(id);
      loadHistory();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleClearAll = async () => {
    try {
      await clearPredictionHistory();
      setConfirmClear(false);
      setPage(0);
      loadHistory();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleExportCsv = () => {
    const rows = records.map((r) => ({
      id: r.id,
      created_at: r.created_at,
      source: r.source,
      predicted_kwh: r.predicted_kwh,
      raw_model_prediction: r.raw_model_prediction,
      hour_correction_applied: r.hour_correction_applied,
      actual_kwh: r.actual_kwh ?? '',
      absolute_error: r.absolute_error ?? '',
      is_peak_period: r.is_peak_period,
      hour: r.input_features.hour,
      temp: r.input_features.temp,
      price_band: r.input_features.price_band,
      acorn_group: r.input_features.acorn_group,
    }));
    downloadCsv('peaksignal_prediction_history.csv', rows);
  };

  const chartData = [...records]
    .reverse()
    .map((r) => ({
      id: `#${r.id}`,
      predicted: r.predicted_kwh,
      actual: r.actual_kwh,
    }));

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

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
        icon={History}
        title="Prediction History &amp; Observed Actuals Tracking"
        subtitle={`${total} persisted forecasts · Log actual smart-meter readings post-observation to monitor live absolute error`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={records.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4DFF3] bg-white px-3.5 py-2 text-xs font-bold text-[#1D1C2B] transition-colors hover:bg-[#FAF8FF] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={total === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-600 transition-colors hover:bg-red-100 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Ledger
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 py-1.5 text-xs">
                <span className="font-bold text-red-700">
                  Delete all {total}?
                </span>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="rounded-lg bg-red-600 px-2.5 py-0.5 font-bold text-white hover:bg-red-500"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded p-0.5 text-[#6E6D7A] hover:bg-red-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8E8D9C]" />
            <input
              type="text"
              placeholder="Filter by price band, ACORN segment, or model architecture..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setPage(0);
                  loadHistory();
                }
              }}
              className="w-full rounded-xl border border-[#E5E0F5] bg-[#FAF9FE] py-2.5 pl-10 pr-3 text-xs font-medium text-[#11111C] focus:border-[#5E2AE5] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-[#F5F3FB] p-1">
            <button
              type="button"
              onClick={() => {
                setPage(0);
                setPeakOnly(false);
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                !peakOnly
                  ? 'bg-[#EFEAFF] text-[#5E2AE5] shadow-2xs'
                  : 'text-[#5A5968] hover:text-[#11111C]'
              }`}
            >
              All Hours
            </button>
            <button
              type="button"
              onClick={() => {
                setPage(0);
                setPeakOnly(true);
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                peakOnly
                  ? 'bg-[#EFEAFF] text-[#5E2AE5] shadow-2xs'
                  : 'text-[#5A5968] hover:text-[#11111C]'
              }`}
            >
              Peak Window (17–19h)
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setPage(0);
              loadHistory();
            }}
            className="rounded-xl bg-gradient-to-r from-[#5E2AE5] to-[#733EF5] px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition-all hover:brightness-105 whitespace-nowrap shrink-0"
          >
            Search Ledger
          </button>
        </div>
      </Card>

      {loading ? (
        <LoadingState message="Querying persisted prediction ledger from SQLite..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadHistory} />
      ) : records.length === 0 ? (
        <Card>
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm font-bold text-[#11111C]">
              No Prediction Records Match Current Filter
            </p>
            <p className="mt-1 max-w-md text-xs text-[#6E6D7A]">
              Run a single-hour prediction on the Forecast page to persist records into the SQLite ledger.
            </p>
            <Link
              to="/forecast"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#5E2AE5] px-4 py-2.5 text-xs font-bold text-white transition-all hover:brightness-105"
            >
              <Zap className="h-3.5 w-3.5" />
              Log First Forecast
            </Link>
          </div>
        </Card>
      ) : (
        <>
          <Card
            icon={TrendingUp}
            title="Persisted Forecasts vs. Observed Actuals"
            subtitle="Click '+ Log Actual' in any ledger row below to record observed smart-meter consumption and compute absolute error"
          >
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F0EDF9" />
                  <XAxis dataKey="id" stroke="#8E8D9C" fontSize={11} />
                  <YAxis stroke="#8E8D9C" fontSize={11} unit=" kWh" width={60} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    name="Calibrated Forecast (kWh)"
                    stroke="#31109F"
                    strokeWidth={2.3}
                  />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Observed Actual (kWh)"
                    stroke="#7C3AED"
                    strokeWidth={2.3}
                    strokeDasharray="5 5"
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#F1EEF9] bg-[#FAF9FE] text-[#6E6D7A]">
                    <th className="py-3.5 pl-6 pr-3 font-semibold">ID</th>
                    <th className="py-3.5 pr-3 font-semibold">Timestamp (UTC)</th>
                    <th className="py-3.5 pr-3 font-semibold">Causal Inputs Summary</th>
                    <th className="py-3.5 pr-3 font-semibold text-right">Predicted</th>
                    <th className="py-3.5 pr-3 font-semibold text-right">Observed Actual</th>
                    <th className="py-3.5 pr-3 font-semibold text-right">Abs Error</th>
                    <th className="py-3.5 pr-3 font-semibold">Window</th>
                    <th className="py-3.5 pr-6 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5F2FC]">
                  {records.map((r) => (
                    <tr
                      key={r.id}
                      className="transition-colors hover:bg-[#FAF9FE]"
                    >
                      <td className="py-3.5 pl-6 pr-3 font-mono font-semibold tabular-nums text-[#6E6D7A]">
                        #{r.id}
                      </td>
                      <td className="py-3.5 pr-3 font-mono tabular-nums text-[#6E6D7A]">
                        {new Date(r.created_at).toLocaleString()}
                      </td>
                      <td className="py-3.5 pr-3 text-[#3F3E4D]">
                        <span className="font-mono font-semibold">
                          {String(r.input_features.hour).padStart(2, '0')}:00
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono">{r.input_features.temp}°C</span>
                        <span aria-hidden="true"> · </span>
                        <span>{r.input_features.price_band}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{r.input_features.acorn_group}</span>
                      </td>
                      <td className="py-3.5 pr-3 font-mono font-bold tabular-nums text-right text-[#5E2AE5]">
                        {r.predicted_kwh.toFixed(4)} kWh
                      </td>
                      <td className="py-3.5 pr-3 font-mono tabular-nums text-right">
                        {editingId === r.id ? (
                          <div className="inline-flex items-center justify-end gap-1">
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              value={actualInput}
                              onChange={(e) => setActualInput(e.target.value)}
                              className="w-20 rounded-lg border border-[#D4C8FA] bg-white px-2 py-1 text-right font-mono text-xs text-[#11111C]"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveActual(r.id)}
                              className="rounded-lg bg-[#15803D] p-1 text-white hover:bg-emerald-700"
                              title="Save actual kWh"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-lg p-1 text-[#6E6D7A] hover:bg-[#EFEAFF]"
                              title="Cancel"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : r.actual_kwh !== null ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(r.id);
                              setActualInput(String(r.actual_kwh));
                            }}
                            className="font-bold text-[#15803D] hover:underline"
                          >
                            {r.actual_kwh.toFixed(4)} kWh
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(r.id);
                              setActualInput(String(r.predicted_kwh));
                            }}
                            className="font-sans text-xs font-bold text-[#5E2AE5] hover:underline"
                          >
                            + Log Actual
                          </button>
                        )}
                      </td>
                      <td className="py-3.5 pr-3 font-mono font-semibold tabular-nums text-right text-[#11111C]">
                        {r.absolute_error !== null ? `${r.absolute_error.toFixed(4)} kWh` : '—'}
                      </td>
                      <td className="py-3.5 pr-3">
                        <StatusBadge status={r.is_peak_period ? 'Peak' : 'Off-Peak'} />
                      </td>
                      <td className="py-3.5 pr-6 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          title="Delete record"
                          className="rounded-lg p-1.5 text-[#8E8D9C] hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-[#F1EEF9] px-6 py-4 text-xs text-[#6E6D7A]">
              <span className="font-mono tabular-nums">
                Page {page + 1} of {totalPages} ({total} total records)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="rounded-xl border border-[#E4DFF3] bg-white px-3.5 py-1.5 font-bold text-[#1D1C2B] hover:bg-[#FAF8FF] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-xl border border-[#E4DFF3] bg-white px-3.5 py-1.5 font-bold text-[#1D1C2B] hover:bg-[#FAF8FF] disabled:opacity-40"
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
