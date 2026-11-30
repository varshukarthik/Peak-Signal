import React, { useEffect, useState } from 'react';
import { Home, Zap, Users, TrendingUp, BarChart2, ShieldCheck, ListFilter, Activity, AlertTriangle } from 'lucide-react';
import { KpiCard } from '../components/KpiCard';
import { Card } from '../components/Card';
import { LoadingState, ErrorState } from '../components/LoadingState';
import { PortfolioConfigPanel } from '../components/PortfolioConfigPanel';
import { getPortfolioInsights, getPortfolio, getCapacityAdequacy } from '../services/portfolioApi';
import type { PortfolioInsights, PortfolioConfig, CapacityAdequacyResponse } from '../types/portfolio';

export const PortfolioPage: React.FC = () => {
  const [insights, setInsights] = useState<PortfolioInsights | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioConfig | null>(null);
  const [capacity, setCapacity] = useState<CapacityAdequacyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ins, port, cap] = await Promise.all([
        getPortfolioInsights(),
        getPortfolio(),
        getCapacityAdequacy().catch(() => null),
      ]);
      setInsights(ins);
      setPortfolio(port);
      setCapacity(cap);
    } catch {
      setError('Failed to load portfolio metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return <LoadingState message="Loading household portfolio & capacity telemetry..." />;
  }

  if (error || !insights) {
    return <ErrorState message={error ?? 'Failed to load portfolio.'} onRetry={loadData} />;
  }

  const monitoredCount = portfolio?.configured ? portfolio.household_count : insights.total_available;
  const householdList = portfolio?.household_ids ?? [];

  return (
    <div className="space-y-6 pb-20">
      {/* Page Header */}
      <div className="space-y-1.5 pt-2">
        <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5E2AE5]">
          RESIDENTIAL MANAGER
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#11111C]">
          Household Portfolio &amp; Capacity Management
        </h1>
        <p className="text-sm text-[#5C5B6B]">
          Configure monitored residential smart meters, analyze aggregate peak demand, and evaluate microgrid capacity limits.
        </p>
      </div>

      {/* Capacity Adequacy Intelligence Banner */}
      {capacity && (
        <Card
          kicker="Microgrid Sizing & Safety Margin"
          title="Residential Capacity Adequacy Analysis"
          subtitle={capacity.status_description}
          icon={Activity}
          action={
            <span
              className={`rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wider ${
                capacity.status === 'Exceeded'
                  ? 'bg-red-100 text-red-700 border border-red-200'
                  : capacity.status === 'Limited Headroom'
                  ? 'bg-amber-100 text-amber-700 border border-amber-200'
                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
              }`}
            >
              {capacity.status}
            </span>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-2xl border border-[#ECE8F8] bg-[#FAF9FE] p-4">
                <span className="text-xs font-semibold text-[#6E6D7A]">Allocated Capacity</span>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#11111C] tabular-nums">
                  {capacity.allocated_capacity_kw.toFixed(1)} <span className="text-sm font-semibold">kW</span>
                </p>
                <span className="text-[11px] text-[#6E6D7A]">Manager configured</span>
              </div>

              <div className="rounded-2xl border border-[#ECE8F8] bg-[#FAF9FE] p-4">
                <span className="text-xs font-semibold text-[#6E6D7A]">Coincident Peak</span>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#5E2AE5] tabular-nums">
                  {capacity.coincident_peak_kw.toFixed(1)} <span className="text-sm font-semibold">kW</span>
                </p>
                <span className="text-[11px] text-[#6E6D7A]">Simultaneous evening draw</span>
              </div>

              <div className="rounded-2xl border border-[#ECE8F8] bg-[#FAF9FE] p-4">
                <span className="text-xs font-semibold text-[#6E6D7A]">Remaining Headroom</span>
                <p
                  className={`mt-1 font-display text-2xl font-extrabold tabular-nums ${
                    capacity.headroom_kw < 0 ? 'text-red-600' : 'text-emerald-600'
                  }`}
                >
                  {capacity.headroom_kw >= 0 ? '+' : ''}{capacity.headroom_kw.toFixed(1)}{' '}
                  <span className="text-sm font-semibold">kW</span>
                </p>
                <span className="text-[11px] text-[#6E6D7A]">Safety margin (H = C - P)</span>
              </div>

              <div className="rounded-2xl border border-[#ECE8F8] bg-[#FAF9FE] p-4">
                <span className="text-xs font-semibold text-[#6E6D7A]">Capacity Utilization</span>
                <p
                  className={`mt-1 font-display text-2xl font-extrabold tabular-nums ${
                    capacity.utilization_pct > 100
                      ? 'text-red-600'
                      : capacity.utilization_pct >= 85
                      ? 'text-amber-600'
                      : 'text-[#11111C]'
                  }`}
                >
                  {capacity.utilization_pct.toFixed(1)}<span className="text-sm font-semibold">%</span>
                </p>
                <span className="text-[11px] text-[#6E6D7A]">U = (P / C) × 100</span>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-[#6E6D7A]">
                <span>Microgrid Capacity Loading</span>
                <span className="font-semibold text-[#11111C]">{capacity.utilization_pct}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFEAFF]">
                <div
                  className={`h-full transition-all duration-300 ${
                    capacity.utilization_pct > 100
                      ? 'bg-red-600'
                      : capacity.utilization_pct >= 85
                      ? 'bg-amber-500'
                      : 'bg-[#5E2AE5]'
                  }`}
                  style={{ width: `${Math.min(100, capacity.utilization_pct)}%` }}
                />
              </div>
            </div>

            {/* Active Alerts */}
            {capacity.alerts && capacity.alerts.length > 0 && (
              <div className="space-y-2 pt-1">
                {capacity.alerts.map((alt, i) => (
                  <div
                    key={i}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                      alt.severity === 'Critical'
                        ? 'border-red-200 bg-red-50 text-red-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">{alt.message}</p>
                      {alt.remedy && <p className="mt-0.5 text-[11px] opacity-90">{alt.remedy}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="text-[11px] text-[#8E8D9C] italic">
              {capacity.measurement_note} Coincident demand is computed by summing simultaneous smart-meter readings at identical timestamps, preventing non-coincident peak inflation.
            </p>
          </div>
        </Card>
      )}

      {/* KPI Cards */}
      {insights && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            title="Monitored Households"
            value={String(insights.monitored_households)}
            unit={`/ ${insights.total_available}`}
            subtitle={`${insights.coverage_pct}% of total dataset`}
            icon={Home}
            accentColor="purple"
          />
          <KpiCard
            title="Est. Aggregate Peak"
            value={insights.est_aggregate_peak_kwh.toFixed(1)}
            unit="kWh"
            subtitle="5:00–8:00 PM evening peak"
            icon={Zap}
            accentColor="amber"
          />
          <KpiCard
            title="Portfolio Coverage"
            value={`${insights.coverage_pct}`}
            unit="%"
            subtitle={insights.portfolio_name}
            icon={Users}
            accentColor="green"
          />
          <KpiCard
            title="Per-Household Peak Avg"
            value={insights.per_hh_peak_avg_kwh.toFixed(3)}
            unit="kWh"
            subtitle="Mean peak hour demand"
            icon={TrendingUp}
            accentColor="blue"
          />
        </div>
      )}

      {/* Configuration Section */}
      <PortfolioConfigPanel onPortfolioUpdated={loadData} />

      {/* Operational Insights */}
      {insights?.insights && insights.insights.length > 0 && (
        <Card
          kicker="Capacity Intelligence"
          title="Portfolio Operational Insights"
          subtitle="Real calculations scaled from historical residential smart-meter readings"
          icon={BarChart2}
        >
          <ul className="space-y-2.5 text-sm text-[#3F3E4D]">
            {insights.insights.map((insight, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#5E2AE5] shrink-0" />
                <span>{insight}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Selected Households Population List */}
      <Card
        kicker="Deterministic Population Allocation"
        title={`Assigned Household Identifiers (${householdList.length > 0 ? householdList.length : monitoredCount})`}
        subtitle="Individual London Smart Meter Trial households assigned to this portfolio"
        icon={ListFilter}
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-[#6E6D7A]">
            <ShieldCheck className="h-4 w-4 text-[#5E2AE5]" />
            <span>
              All aggregate demand and capacity computations scale precisely to these {householdList.length > 0 ? householdList.length : monitoredCount} households.
            </span>
          </div>
          {householdList.length > 0 ? (
            <div className="flex flex-wrap gap-2 max-h-56 overflow-y-auto p-1 rounded-xl border border-[#ECE8F8] bg-[#FAF9FE]">
              {householdList.map((hid, index) => (
                <span
                  key={hid}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E5E0F5] bg-white px-2.5 py-1 text-xs font-mono font-medium text-[#11111C]"
                >
                  <span className="text-[10px] text-[#8E8D9C]">#{index + 1}</span>
                  {hid}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#6E6D7A]">
              Save a portfolio configuration above to inspect the allocated household IDs.
            </p>
          )}
        </div>
      </Card>
    </div>
  );
};
