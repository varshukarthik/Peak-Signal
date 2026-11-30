import React, { useEffect, useState, useMemo } from 'react';
import {
  Settings,
  Users,
  CheckCircle,
  AlertCircle,
  Search,
  X,
  CheckSquare,
  Square,
  ListFilter,
  Filter,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import { Card } from './Card';
import {
  getPortfolio,
  getAllPortfolios,
  activatePortfolio,
  deletePortfolio,
  savePortfolio,
  getAvailableHouseholds,
} from '../services/portfolioApi';
import type { PortfolioConfig, PortfolioSummary, AvailableHousehold } from '../types/portfolio';

interface PortfolioConfigPanelProps {
  onPortfolioUpdated?: () => void;
}

export const PortfolioConfigPanel: React.FC<PortfolioConfigPanelProps> = ({ onPortfolioUpdated }) => {
  const [portfolio, setPortfolio] = useState<PortfolioConfig | null>(null);
  const [allPortfolios, setAllPortfolios] = useState<PortfolioSummary[]>([]);
  const [availableHouseholds, setAvailableHouseholds] = useState<AvailableHousehold[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [name, setName] = useState('Default Portfolio');
  const [capacityKw, setCapacityKw] = useState<number>(50.0);
  const [firstNInput, setFirstNInput] = useState<string>('60');
  const [searchQuery, setSearchQuery] = useState('');
  const [acornFilter, setAcornFilter] = useState<'all' | 'Affluent' | 'Comfortable'>('all');
  const [tariffFilter, setTariffFilter] = useState<'all' | 'tou' | 'flat'>('all');
  const [showSelectedChips, setShowSelectedChips] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [activeP, listP, allHh] = await Promise.all([
        getPortfolio(),
        getAllPortfolios().catch(() => []),
        getAvailableHouseholds().catch(() => []),
      ]);
      setPortfolio(activeP);
      setAllPortfolios(listP);
      setAvailableHouseholds(allHh);

      if (activeP.configured && activeP.household_ids && activeP.household_ids.length > 0) {
        setName(activeP.portfolio_name);
        setSelectedIds(new Set(activeP.household_ids));
        setFirstNInput(String(activeP.household_ids.length));
        setCapacityKw(activeP.allocated_capacity_kw ?? 50.0);
      } else if (allHh.length > 0) {
        const initial = allHh.slice(0, Math.min(60, allHh.length)).map((h) => h.household_id);
        setSelectedIds(new Set(initial));
        setFirstNInput(String(initial.length));
        setCapacityKw(50.0);
      }
    } catch {
      setError('Failed to load portfolio or household list.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const totalAvailable = availableHouseholds.length || portfolio?.total_available || 180;

  // Filtered available households based on search & filters
  const filteredHouseholds = useMemo(() => {
    return availableHouseholds.filter((h) => {
      if (searchQuery.trim() && !h.household_id.toLowerCase().includes(searchQuery.trim().toLowerCase())) {
        return false;
      }
      if (acornFilter !== 'all' && h.acorn_group !== acornFilter) {
        return false;
      }
      if (tariffFilter === 'tou' && h.is_tou !== 1) {
        return false;
      }
      if (tariffFilter === 'flat' && h.is_tou !== 0) {
        return false;
      }
      return true;
    });
  }, [availableHouseholds, searchQuery, acornFilter, tariffFilter]);

  // Portfolio Switching
  const handleSwitchPortfolio = async (id: number) => {
    setSwitching(true);
    setError(null);
    setSuccess(null);
    try {
      await activatePortfolio(id);
      await loadData();
      setSuccess('Switched active portfolio successfully.');
      if (onPortfolioUpdated) onPortfolioUpdated();
    } catch {
      setError('Failed to switch portfolio.');
    } finally {
      setSwitching(false);
    }
  };

  // Start a new portfolio
  const handleStartNewPortfolio = () => {
    const newIdx = allPortfolios.length + 1;
    setName(`Residential Block ${String.fromCharCode(64 + newIdx)}`);
    setCapacityKw(50.0);
    const initial = availableHouseholds.slice(0, 60).map((h) => h.household_id);
    setSelectedIds(new Set(initial));
    setFirstNInput('60');
    setPortfolio(null);
    setSuccess('Ready to configure new named portfolio. Select households and click Save.');
  };

  // Delete portfolio
  const handleDeletePortfolio = async () => {
    if (!portfolio?.id) return;
    if (!confirm(`Are you sure you want to delete portfolio "${portfolio.portfolio_name}"?`)) return;
    try {
      await deletePortfolio(portfolio.id);
      await loadData();
      setSuccess('Portfolio deleted.');
      if (onPortfolioUpdated) onPortfolioUpdated();
    } catch {
      setError('Failed to delete portfolio.');
    }
  };

  // Quick Action 1: Select First N
  const handleSelectFirstN = (n: number) => {
    const validN = Math.max(1, Math.min(n, availableHouseholds.length));
    const firstN = availableHouseholds.slice(0, validN).map((h) => h.household_id);
    setSelectedIds(new Set(firstN));
    setSuccess(`Selected first ${validN} households.`);
    setError(null);
  };

  // Quick Action 2: Select All
  const handleSelectAll = () => {
    const all = availableHouseholds.map((h) => h.household_id);
    setSelectedIds(new Set(all));
    setSuccess(`Selected all ${all.length} available households.`);
    setError(null);
  };

  // Quick Action 3: Clear All
  const handleClearAll = () => {
    setSelectedIds(new Set());
    setSuccess(null);
    setError(null);
  };

  // Toggle single household
  const handleToggleHousehold = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setSuccess(null);
  };

  // Exclude single household
  const handleExcludeHousehold = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setSuccess(`Excluded household ${id}.`);
  };

  const handleSave = async () => {
    setError(null);
    setSuccess(null);
    if (selectedIds.size === 0) {
      setError('Please select at least 1 household for the portfolio.');
      return;
    }
    if (selectedIds.size > totalAvailable) {
      setError(`Cannot exceed total available households (${totalAvailable}).`);
      return;
    }
    if (capacityKw <= 0) {
      setError('Allocated capacity must be a positive number in kW.');
      return;
    }
    setSaving(true);
    try {
      const idsArray = Array.from(selectedIds);
      const updated = await savePortfolio(
        name.trim() || 'Default Portfolio',
        idsArray.length,
        portfolio?.configured ? portfolio.id : undefined,
        idsArray,
        capacityKw,
      );
      setPortfolio(updated);
      setSuccess(`Portfolio "${updated.portfolio_name}" saved with ${updated.household_count} households and ${capacityKw} kW capacity.`);
      await loadData();
      if (onPortfolioUpdated) {
        onPortfolioUpdated();
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to save portfolio. Please try again.';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const selectedCount = selectedIds.size;
  const coveragePct = ((selectedCount / totalAvailable) * 100).toFixed(1);

  return (
    <Card
      kicker="Residential Manager"
      title="Household Portfolio &amp; Capacity Configuration"
      subtitle="Select specific smart-meter households, configure microgrid capacity limits (kW), and switch between saved portfolios."
      icon={Settings}
    >
      {loading ? (
        <p className="text-sm text-[#6E6D7A]">Loading household configuration &amp; metadata…</p>
      ) : (
        <div className="space-y-6">
          {/* Portfolio Switcher Ribbon */}
          {allPortfolios.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#ECE8F8] bg-[#F7F5FF] p-3.5">
              <div className="flex items-center gap-2.5">
                <FolderOpen className="h-4 w-4 text-[#5E2AE5]" />
                <span className="text-xs font-bold text-[#11111C]">Saved Portfolios:</span>
                <select
                  value={portfolio?.id ?? ''}
                  onChange={(e) => handleSwitchPortfolio(Number(e.target.value))}
                  disabled={switching}
                  className="rounded-xl border border-[#DCD3FA] bg-white px-3 py-1.5 text-xs font-bold text-[#5E2AE5] focus:outline-none"
                >
                  {allPortfolios.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.portfolio_name} ({p.household_count} households • {p.allocated_capacity_kw} kW) {p.is_active ? '★ Active' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleStartNewPortfolio}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCD3FA] bg-white px-3 py-1.5 text-xs font-bold text-[#5E2AE5] transition hover:bg-[#F0EBFF]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Portfolio
                </button>
                {portfolio?.configured && allPortfolios.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDeletePortfolio}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Status strip */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-full border border-[#ECE8F8] bg-[#F0EBFF] px-4 py-2 text-xs font-bold text-[#5E2AE5]">
              <Users className="h-3.5 w-3.5" />
              <span>{selectedCount} Selected Households</span>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-[#ECE8F8] bg-[#F7F5FF] px-4 py-2 text-xs font-semibold text-[#6E6D7A]">
              Available Dataset: {totalAvailable} households
            </div>
            <div className="flex items-center gap-2 rounded-full border border-[#ECE8F8] bg-[#F0FFF4] px-4 py-2 text-xs font-semibold text-emerald-700">
              Coverage: {coveragePct}%
            </div>
            <div className="flex items-center gap-2 rounded-full border border-[#ECE8F8] bg-[#FEF3C7] px-4 py-2 text-xs font-bold text-amber-800">
              <Zap className="h-3.5 w-3.5 text-amber-600" />
              <span>Allocated Capacity: {capacityKw} kW</span>
            </div>
          </div>

          {/* Portfolio Name, Capacity & Quick Preset Controls */}
          <div className="grid gap-4 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label className="mb-1.5 block text-xs font-semibold text-[#11111C]">
                Portfolio Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Residential Block A (60 HH)"
                className="w-full rounded-xl border border-[#ECE8F8] bg-[#FAFAFA] px-4 py-2.5 text-sm text-[#11111C] placeholder:text-[#ACABBA] focus:border-[#5E2AE5] focus:outline-none focus:ring-2 focus:ring-[#5E2AE5]/20"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1.5 block text-xs font-semibold text-[#11111C]">
                Allocated Capacity <span className="text-[#5E2AE5]">(kW)</span>
              </label>
              <input
                type="number"
                min={1}
                step={0.5}
                value={capacityKw}
                onChange={(e) => setCapacityKw(Number(e.target.value))}
                placeholder="e.g. 50.0"
                className="w-full rounded-xl border border-[#ECE8F8] bg-[#FAFAFA] px-4 py-2.5 text-sm text-[#11111C] focus:border-[#5E2AE5] focus:outline-none focus:ring-2 focus:ring-[#5E2AE5]/20"
              />
            </div>

            {/* Quick Preset: Select First N */}
            <div className="sm:col-span-5 flex flex-col justify-end">
              <label className="mb-1.5 block text-xs font-semibold text-[#11111C]">
                Quick Select First N Households
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={totalAvailable}
                  value={firstNInput}
                  onChange={(e) => setFirstNInput(e.target.value)}
                  className="w-20 rounded-xl border border-[#ECE8F8] bg-[#FAFAFA] px-3 py-2 text-sm text-[#11111C] focus:border-[#5E2AE5] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleSelectFirstN(Number(firstNInput) || 60)}
                  className="rounded-xl border border-[#DCD3FA] bg-[#F7F5FF] px-3 py-2 text-xs font-bold text-[#5E2AE5] transition hover:bg-[#EFEAFF] whitespace-nowrap"
                >
                  Select First {firstNInput || '60'}
                </button>
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="rounded-xl border border-[#ECE8F8] bg-white px-2.5 py-2 text-xs font-semibold text-[#3F3E4D] transition hover:bg-[#FAF8FF] whitespace-nowrap"
                >
                  All ({totalAvailable})
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="rounded-xl border border-[#ECE8F8] bg-white px-2.5 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 whitespace-nowrap"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>

          {/* Active Selection Chips (View, Edit & Exclude Specific IDs) */}
          <div className="rounded-2xl border border-[#ECE8F8] bg-[#FAF9FE] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ListFilter className="h-4 w-4 text-[#5E2AE5]" />
                <span className="text-xs font-bold text-[#11111C]">
                  Active Portfolio Households ({selectedCount})
                </span>
                <span className="text-[11px] text-[#6E6D7A]">
                  Click ✕ on any household to exclude it from the portfolio
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowSelectedChips((v) => !v)}
                className="flex items-center gap-1 text-xs font-semibold text-[#5E2AE5] hover:underline"
              >
                {showSelectedChips ? (
                  <>
                    Collapse <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    Expand <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>

            {showSelectedChips && (
              <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-1 rounded-xl bg-white border border-[#EBE6F8]">
                {selectedCount === 0 ? (
                  <p className="p-3 text-xs text-[#8E8D9C]">
                    No households selected. Use &ldquo;Select First 60&rdquo; above or check specific households below.
                  </p>
                ) : (
                  Array.from(selectedIds).map((hid, index) => (
                    <span
                      key={hid}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E0D7FA] bg-[#F5F2FF] px-2.5 py-1 text-xs font-mono font-semibold text-[#3F2B88]"
                    >
                      <span className="text-[10px] text-[#8E8D9C]">#{index + 1}</span>
                      <span>{hid}</span>
                      <button
                        type="button"
                        onClick={() => handleExcludeHousehold(hid)}
                        title={`Exclude ${hid}`}
                        className="rounded hover:bg-[#E2D8FF] p-0.5 text-[#5E2AE5]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Interactive Household Cherry-Picker & Filter Grid */}
          <div className="space-y-3 rounded-2xl border border-[#ECE8F8] bg-white p-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-[#5E2AE5]" />
                <h4 className="text-xs font-bold text-[#11111C]">
                  Household Cherry-Picker &amp; Exclusion Table
                </h4>
                <span className="text-xs text-[#6E6D7A]">
                  ({filteredHouseholds.length} shown)
                </span>
              </div>

              {/* Search & Filters */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#8E8D9C]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search MAC ID..."
                    className="rounded-xl border border-[#ECE8F8] bg-[#FAFAFA] pl-8 pr-3 py-1.5 text-xs text-[#11111C] focus:border-[#5E2AE5] focus:outline-none"
                  />
                </div>

                <select
                  value={acornFilter}
                  onChange={(e) => setAcornFilter(e.target.value as typeof acornFilter)}
                  className="rounded-xl border border-[#ECE8F8] bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#11111C] focus:border-[#5E2AE5] focus:outline-none"
                >
                  <option value="all">All Demographics</option>
                  <option value="Affluent">Affluent</option>
                  <option value="Comfortable">Comfortable</option>
                </select>

                <select
                  value={tariffFilter}
                  onChange={(e) => setTariffFilter(e.target.value as typeof tariffFilter)}
                  className="rounded-xl border border-[#ECE8F8] bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#11111C] focus:border-[#5E2AE5] focus:outline-none"
                >
                  <option value="all">All Tariffs</option>
                  <option value="tou">Dynamic ToU</option>
                  <option value="flat">Standard Flat</option>
                </select>
              </div>
            </div>

            {/* Households Table / List */}
            <div className="max-h-72 overflow-y-auto rounded-xl border border-[#ECE8F8]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#F5F2FF] text-[#5E2AE5] font-semibold border-b border-[#ECE8F8]">
                  <tr>
                    <th className="py-2.5 px-3 w-12 text-center">Status</th>
                    <th className="py-2.5 px-3 font-mono">Household ID</th>
                    <th className="py-2.5 px-3">Demographic Group</th>
                    <th className="py-2.5 px-3">Tariff Contract</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1EEF9]">
                  {filteredHouseholds.map((hh) => {
                    const isSelected = selectedIds.has(hh.household_id);
                    return (
                      <tr
                        key={hh.household_id}
                        onClick={() => handleToggleHousehold(hh.household_id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#FAF8FF] font-medium' : 'hover:bg-[#FAF9FE]'
                        }`}
                      >
                        <td className="py-2 px-3 text-center">
                          {isSelected ? (
                            <CheckSquare className="h-4 w-4 text-[#5E2AE5] mx-auto" />
                          ) : (
                            <Square className="h-4 w-4 text-[#ACABBA] mx-auto" />
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-[#11111C]">
                          {hh.household_id}
                        </td>
                        <td className="py-2 px-3">
                          <span className="rounded-full bg-[#EFEAFF] px-2 py-0.5 text-[10px] font-semibold text-[#5E2AE5]">
                            {hh.acorn_group}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[#5A5968]">
                          {hh.is_tou === 1 ? 'Dynamic Time-of-Use' : 'Standard Flat'}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleHousehold(hh.household_id);
                            }}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                              isSelected
                                ? 'bg-red-50 text-red-600 hover:bg-red-100'
                                : 'bg-[#EFEAFF] text-[#5E2AE5] hover:bg-[#E3DAFF]'
                            }`}
                          >
                            {isSelected ? 'Exclude' : 'Include'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Validation & Feedback */}
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              <CheckCircle className="h-4 w-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {/* Save Action */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#F1EEF9] pt-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || selectedCount === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#5E2AE5] to-[#7B4FF5] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
              >
                {saving ? 'Saving to Database…' : `Save Configuration (${selectedCount} Households • ${capacityKw} kW)`}
              </button>
              <span className="text-xs text-[#6E6D7A]">
                Persisted to SQLite ledger across restarts.
              </span>
            </div>
            <span className="text-xs font-semibold text-[#5E2AE5]">
              {selectedCount} / {totalAvailable} households active
            </span>
          </div>
        </div>
      )}
    </Card>
  );
};
