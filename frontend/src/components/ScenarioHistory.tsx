import React, { useEffect, useState, useCallback } from 'react';
import { History, Trash2, ChevronDown, ChevronUp, AlertTriangle } from 'lucide-react';
import { Card } from './Card';
import { getScenarioHistory, deleteScenarioRun } from '../services/portfolioApi';
import type { ScenarioRun } from '../types/portfolio';

const TYPE_LABELS: Record<string, string> = {
  normal: 'Normal',
  rainy: 'Rainy',
  hot: 'Hot / Heatwave',
  cold: 'Cold',
  festival: 'Festival',
  weekend: 'Weekend / Holiday',
  custom: 'Custom',
};

const TYPE_COLORS: Record<string, string> = {
  normal: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rainy: 'bg-blue-50 text-blue-700 border-blue-200',
  hot: 'bg-orange-50 text-orange-700 border-orange-200',
  cold: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  festival: 'bg-amber-50 text-amber-700 border-amber-200',
  weekend: 'bg-purple-50 text-purple-700 border-purple-200',
  custom: 'bg-[#F0EBFF] text-[#5E2AE5] border-[#DCD3FA]',
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

const RunRow: React.FC<{ run: ScenarioRun; onDelete: (id: number) => void }> = ({
  run,
  onDelete,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!confirm('Delete this scenario run?')) return;
    setDeleting(true);
    try {
      await deleteScenarioRun(run.id);
      onDelete(run.id);
    } catch {
      setDeleting(false);
    }
  };

  const delta = run.absolute_difference;
  const pct = run.percentage_difference;
  const badgeClass = TYPE_COLORS[run.scenario_type] ?? 'bg-[#F0EBFF] text-[#5E2AE5] border-[#DCD3FA]';
  const typeLabel = TYPE_LABELS[run.scenario_type] ?? run.scenario_type;

  return (
    <div className="rounded-2xl border border-[#ECE8F8] bg-white overflow-hidden">
      {/* Summary row */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        {/* Type badge */}
        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badgeClass}`}>
          {typeLabel}
        </span>

        {/* Festival illustrative badge */}
        {run.is_festival_adjustment && (
          <span className="shrink-0 flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
            <AlertTriangle className="h-3 w-3" />
            Illustrative
          </span>
        )}

        {/* Name */}
        <span className="flex-1 min-w-0 truncate text-sm font-semibold text-[#11111C]">
          {run.scenario_name}
        </span>

        {/* Delta */}
        <span
          className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
            delta > 0 ? 'text-amber-600' : delta < 0 ? 'text-emerald-600' : 'text-[#6E6D7A]'
          }`}
        >
          {delta >= 0 ? '+' : ''}{delta.toFixed(4)} kWh ({pct >= 0 ? '+' : ''}{pct.toFixed(1)}%)
        </span>

        {/* Peak badge */}
        {run.is_peak_period && (
          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">
            Peak
          </span>
        )}

        {/* Date */}
        <span className="shrink-0 text-[11px] text-[#6E6D7A]">{formatDate(run.created_at)}</span>

        {/* Expand / Delete */}
        <button
          onClick={() => setExpanded((x) => !x)}
          className="shrink-0 rounded-lg p-1 text-[#6E6D7A] hover:bg-[#F7F5FF] hover:text-[#5E2AE5] transition"
        >
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        <button
          onClick={handleDelete}
          disabled={deleting}
          className="shrink-0 rounded-lg p-1 text-[#6E6D7A] hover:bg-red-50 hover:text-red-600 transition disabled:opacity-40"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-[#F1EEF9] bg-[#FAFAFA] px-4 py-4 space-y-3">
          {/* Festival disclaimer expanded */}
          {run.is_festival_adjustment && run.festival_note && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <p className="font-bold mb-1">⚠ Festival Scenario Disclaimer</p>
              <p>{run.festival_note}</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
            <div>
              <span className="font-semibold text-[#6E6D7A]">Baseline Prediction</span>
              <p className="font-mono font-bold text-[#11111C] tabular-nums">
                {run.baseline_prediction.toFixed(4)} kWh
              </p>
            </div>
            <div>
              <span className="font-semibold text-[#6E6D7A]">Scenario Prediction</span>
              <p className="font-mono font-bold text-[#5E2AE5] tabular-nums">
                {run.scenario_prediction.toFixed(4)} kWh
              </p>
            </div>
          </div>

          {/* Parameters */}
          {Object.keys(run.scenario_parameters).length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-widest text-[#6E6D7A]">
                Scenario Parameters
              </p>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs font-mono text-[#5A5968]">
                {Object.entries(run.scenario_parameters).map(([k, v]) => (
                  <span key={k}>
                    <span className="font-semibold text-[#11111C]">{k}:</span>{' '}
                    {typeof v === 'number' ? v.toFixed(typeof v === 'number' && v < 2 ? 3 : 1) : String(v)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Result metadata */}
          {Object.keys(run.result_metadata).length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-widest text-[#6E6D7A]">
                Context
              </p>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs font-mono text-[#5A5968]">
                {Object.entries(run.result_metadata).map(([k, v]) => (
                  <span key={k}>
                    <span className="font-semibold text-[#11111C]">{k}:</span> {String(v)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const ScenarioHistory: React.FC = () => {
  const [runs, setRuns] = useState<ScenarioRun[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 10;

  const load = useCallback(async (offset: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await getScenarioHistory(PAGE_SIZE, offset);
      setRuns(res.records);
      setTotal(res.total);
    } catch {
      setError('Failed to load scenario history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(page * PAGE_SIZE);
  }, [load, page]);

  const handleDelete = (id: number) => {
    setRuns((prev) => prev.filter((r) => r.id !== id));
    setTotal((t) => t - 1);
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <Card
      kicker="Residential Manager"
      title="Scenario History"
      subtitle={`${total} saved scenario run${total !== 1 ? 's' : ''}`}
      icon={History}
    >
      {loading ? (
        <p className="text-sm text-[#6E6D7A]">Loading history…</p>
      ) : error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : runs.length === 0 ? (
        <div className="flex min-h-[120px] items-center justify-center rounded-2xl border border-dashed border-[#DFD8F5] bg-[#FAF9FE]">
          <p className="text-sm text-[#6E6D7A]">
            No scenario runs yet. Use the simulator above to create your first run.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {runs.map((run) => (
            <RunRow key={run.id} run={run} onDelete={handleDelete} />
          ))}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs">
              <span className="text-[#6E6D7A]">
                Page {page + 1} of {totalPages} ({total} total)
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="rounded-xl border border-[#ECE8F8] bg-white px-3 py-1.5 font-semibold text-[#11111C] hover:bg-[#F7F5FF] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                  className="rounded-xl border border-[#ECE8F8] bg-white px-3 py-1.5 font-semibold text-[#11111C] hover:bg-[#F7F5FF] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
};
