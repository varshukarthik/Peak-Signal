import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  BrainCircuit,
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileText,
  Flame,
  History,
  Info,
  LayoutDashboard,
  Menu,
  RefreshCw,
  Sliders,
  X,
  Zap,
} from 'lucide-react';
import { getHealth } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/forecast', label: 'Live Forecast', icon: Zap },
  { to: '/explorer', label: 'Demand Explorer', icon: BarChart3 },
  { to: '/peak-load', label: 'Peak Load Analysis', icon: Flame },
  { to: '/model-insights', label: 'Model Insights', icon: BrainCircuit },
  { to: '/simulator', label: 'What-If Simulator', icon: Sliders },
  { to: '/history', label: 'Prediction History', icon: History },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/about', label: 'About Project', icon: Info },
];

export const DashboardLayout: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [modelName, setModelName] = useState<string>('LightGBM');
  const [checking, setChecking] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const location = useLocation();

  const checkApiHealth = async () => {
    setChecking(true);
    try {
      const h = await getHealth();
      setApiOnline(h.status === 'healthy' && h.model_loaded);
      setModelName(`LightGBM (${h.features_count} features)`);
    } catch {
      setApiOnline(false);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkApiHealth();
    const timer = setInterval(checkApiHealth, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const currentNav = NAV_ITEMS.find((n) => n.to === location.pathname) ?? NAV_ITEMS[0];

  const handleGlobalRefresh = () => {
    checkApiHealth();
    setRefreshTick((t) => t + 1);
  };

  return (
    <div className="flex min-h-screen bg-[#0B1220] text-[#F8FAFC]">
      {/* Mobile Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-slate-800/80 bg-[#101A2B] transition-all duration-200 lg:static ${
          collapsed ? 'w-[72px]' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-4">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#3B82F6]/15 text-[#22D3EE] ring-1 ring-[#3B82F6]/30">
              <Activity className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="truncate">
                <div className="text-sm font-bold tracking-tight text-[#F8FAFC]">
                  PeakSignal
                </div>
                <div className="text-[11px] text-[#94A3B8]">
                  Energy Intelligence
                </div>
              </div>
            )}
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-[#94A3B8] hover:bg-slate-800 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              title={collapsed ? label : undefined}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-[#3B82F6]/15 text-[#22D3EE] ring-1 ring-[#3B82F6]/30'
                    : 'text-[#94A3B8] hover:bg-[#142238] hover:text-[#F8FAFC]'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{label}</span>}
            </NavLink>
          ))}
        </nav>

        {/* Sidebar Footer Collapse Toggle */}
        <div className="hidden border-t border-slate-800/80 p-3 lg:block">
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-800 bg-[#142238]/70 px-3 py-2 text-xs font-medium text-[#94A3B8] transition hover:border-slate-700 hover:text-[#F8FAFC]"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4" />
                <span>Collapse Sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-800/80 bg-[#0B1220]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-800 bg-[#142238] p-2 text-[#94A3B8] hover:text-[#F8FAFC] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-[#F8FAFC] sm:text-lg">
                {currentNav.label}
              </h1>
              <p className="hidden truncate text-xs text-[#94A3B8] sm:block">
                London Smart Meter Trial · {modelName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-[#101A2B] px-3 py-1.5 text-xs text-[#94A3B8] md:flex">
              <Calendar className="h-3.5 w-3.5 text-[#22D3EE]" />
              <span>Dataset: Jan – Dec 2013</span>
            </div>

            <StatusBadge
              status={apiOnline === true ? 'Online' : apiOnline === false ? 'Offline' : 'Elevated'}
              label={
                apiOnline === true
                  ? 'API Connected'
                  : apiOnline === false
                  ? 'API Offline'
                  : 'Checking API...'
              }
            />

            <button
              onClick={handleGlobalRefresh}
              disabled={checking}
              title="Refresh API status & view"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#142238] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] transition hover:border-[#3B82F6] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">
            <Outlet context={{ refreshTick, apiOnline }} />
          </div>
        </main>
      </div>
    </div>
  );
};
