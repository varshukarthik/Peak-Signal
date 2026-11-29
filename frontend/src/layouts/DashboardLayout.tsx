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
      setModelName(`LightGBM · ${h.features_count} features`);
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
    <div className="flex min-h-screen bg-[#141415] text-[#ededed]">
      {/* Mobile Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-white/[0.08] bg-[#0f0f10] transition-transform duration-200 lg:static ${
          collapsed ? 'w-[72px]' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between border-b border-white/[0.08] px-4">
          <div className="flex items-center gap-3 overflow-hidden">
            <Activity className="h-4 w-4 shrink-0 text-[#f59e0b]" strokeWidth={1.5} />
            {!collapsed && (
              <div className="truncate">
                <div className="text-[15px] font-medium leading-none tracking-tight text-[#ededed]">
                  PeakSignal
                </div>
                <div className="mt-1 text-xs leading-none text-[#85858b]">
                  Energy telemetry
                </div>
              </div>
            )}
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-[#85858b] transition-colors duration-150 hover:bg-[#232325] hover:text-[#ededed] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              title={collapsed ? label : undefined}
              className={({ isActive }) =>
                `group flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-normal transition-colors duration-150 ${
                  isActive
                    ? 'bg-[#232325] font-medium text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'text-[#a1a1a6] hover:bg-[#19191b] hover:text-[#ededed]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-[#f59e0b]' : 'text-[#85858b] group-hover:text-[#a1a1a6]'
                    }`}
                    strokeWidth={1.5}
                  />
                  {!collapsed && <span className="truncate">{label}</span>}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Sidebar Footer Collapse Toggle */}
        <div className="hidden border-t border-white/[0.08] p-3 lg:block">
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="flex h-8 w-full items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs font-normal text-[#a1a1a6] transition-colors duration-150 hover:bg-[#232325] hover:text-[#ededed]"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#141415]/95 px-6 backdrop-blur-sm">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-white/[0.08] bg-[#19191b] p-2 text-[#a1a1a6] transition-colors duration-150 hover:text-[#ededed] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-medium leading-6 text-[#ededed]">
                {currentNav.label}
              </h1>
              <p className="hidden truncate text-xs leading-4 text-[#85858b] sm:block">
                London Smart Meter Trial · {modelName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-lg border border-white/[0.08] bg-[#19191b] px-3 py-1.5 font-mono text-xs text-[#a1a1a6] md:flex">
              <Calendar className="h-3.5 w-3.5 text-[#85858b]" strokeWidth={1.5} />
              <span>Jan – Dec 2013</span>
            </div>

            <StatusBadge
              status={apiOnline === true ? 'Online' : apiOnline === false ? 'Offline' : 'Elevated'}
              label={
                apiOnline === true
                  ? 'API connected'
                  : apiOnline === false
                  ? 'API offline'
                  : 'Checking API'
              }
            />

            <button
              onClick={handleGlobalRefresh}
              disabled={checking}
              title="Refresh API status & view"
              className="inline-flex h-8 items-center gap-2 rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs font-medium text-[#ededed] transition-colors duration-150 hover:bg-[#232325] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#a1a1a6] ${checking ? 'animate-spin' : ''}`} strokeWidth={1.5} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-6">
          <div className="mx-auto max-w-[1440px]">
            <Outlet context={{ refreshTick, apiOnline }} />
          </div>
        </main>
      </div>
    </div>
  );
};
