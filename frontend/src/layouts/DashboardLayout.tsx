import React, { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  Eye,
  FileDown,
  Flame,
  History,
  Info,
  RefreshCw,
  Sparkles,
  Zap,
} from 'lucide-react';
import { getHealth, getModelInfo, getPeakLoadAnalytics } from '../services/api';
import { ElectricGrid3DBackground } from '../components/ElectricGrid3DBackground';
import { ElectricCursorOverlay } from '../components/ElectricCursorOverlay';

const TOP_TABS = [
  {
    id: 'overview',
    label: 'Overview',
    to: '/',
    matchPaths: ['/'],
  },
  {
    id: 'forecast',
    label: 'Forecast',
    to: '/forecast',
    matchPaths: ['/forecast'],
  },
  {
    id: 'simulator',
    label: 'Simulator',
    to: '/simulator',
    matchPaths: ['/simulator'],
  },
  {
    id: 'analysis',
    label: 'Analysis',
    to: '/explorer',
    matchPaths: ['/explorer', '/peak-load', '/model-insights'],
    subTabs: [
      { to: '/explorer', label: 'Demand Explorer', icon: BarChart3 },
      { to: '/peak-load', label: 'Peak Load Thresholds', icon: Flame },
      { to: '/model-insights', label: 'Model Insights & Benchmarks', icon: BrainCircuit },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    to: '/reports',
    matchPaths: ['/reports', '/history', '/about'],
    subTabs: [
      { to: '/reports', label: 'Exportable CSV & PDF Reports', icon: FileDown },
      { to: '/history', label: 'Prediction History Ledger', icon: History },
      { to: '/about', label: 'Architecture & Methodology', icon: Info },
    ],
  },
];

export const DashboardLayout: React.FC = () => {
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [modelName, setModelName] = useState<string>('Calibrated LightGBM');
  const [checking, setChecking] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [showAlertsPopover, setShowAlertsPopover] = useState(false);
  const [showProfilePopover, setShowProfilePopover] = useState(false);
  const [alerts, setAlerts] = useState<
    Array<{ date: string; peak_period_kwh: number; severity: string }>
  >([]);

  // 3D Grid & Electric Cursor Interactive Controls
  const [loadIntensity, setLoadIntensity] = useState<number>(1.0);
  const [cursorElectricEnabled, setCursorElectricEnabled] = useState<boolean>(true);
  const [cameraView, setCameraView] = useState<'horizon' | 'aerial' | 'substation'>('horizon');
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(true);
  const [zen3DMode, setZen3DMode] = useState<boolean>(false);

  const location = useLocation();
  const alertsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const checkBackend = async () => {
    setChecking(true);
    try {
      const [health, info, peakData] = await Promise.all([
        getHealth(),
        getModelInfo().catch(() => null),
        getPeakLoadAnalytics({ elevated_threshold: 0.65, critical_threshold: 0.85 }).catch(
          () => null
        ),
      ]);
      setApiOnline(health.status === 'healthy' && health.model_loaded);
      if (info?.model_name) setModelName(`Calibrated ${info.model_name}`);
      if (peakData?.high_demand_alerts) {
        setAlerts(peakData.high_demand_alerts.slice(0, 4));
      }
    } catch {
      setApiOnline(false);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkBackend();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) {
        setShowAlertsPopover(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setShowProfilePopover(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleGlobalRefresh = () => {
    checkBackend();
    setRefreshTick((t) => t + 1);
  };

  const activeTopTab =
    TOP_TABS.find((t) =>
      t.matchPaths.some((p) =>
        p === '/' ? location.pathname === '/' : location.pathname.startsWith(p)
      )
    ) ?? TOP_TABS[0];

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#FAF9FE] text-[#11111C]">
      {/* Full-Bleed Interactive Three.js 3D Smart-Grid Substation & Demand Wave Background */}
      <ElectricGrid3DBackground
        loadIntensity={loadIntensity}
        cursorArcsEnabled={cursorElectricEnabled}
        cameraView={cameraView}
      />

      {/* Interactive High-Voltage Electric Lightning Cursor Overlay */}
      <ElectricCursorOverlay enabled={cursorElectricEnabled} />

      {/* Soft Lavender Wave Ambient Backdrop at Top Right (Matches Screenshot) */}
      <div
        className="pointer-events-none absolute top-0 right-0 z-0 h-[420px] w-full overflow-hidden"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 1440 420"
          fill="none"
          xmlns="http://www.w3.org/4000/svg"
          className="h-full w-full preserve-3d object-cover"
          preserveAspectRatio="none"
        >
          <path
            d="M720 310C900 310 990 85 1150 55C1280 30 1370 115 1440 75V420H720V310Z"
            fill="url(#lavenderWaveGrad)"
          />
          <defs>
            <linearGradient
              id="lavenderWaveGrad"
              x1="1150"
              y1="40"
              x2="1150"
              y2="390"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#E6DEFF" stopOpacity="0.65" />
              <stop offset="65%" stopColor="#EFEAFF" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#FAF9FE" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* Top Navigation Bar (Matches Screenshot Exactly) */}
      <header className="no-print relative z-30 mx-auto flex h-20 max-w-[1320px] items-center justify-between gap-4 px-5 sm:px-8">
        {/* Left: Rounded Violet Waveform Icon + PeakSignal Wordmark */}
        <Link
          to="/"
          className="flex items-center gap-3 whitespace-nowrap shrink-0"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#5E2AE5] text-white shadow-[0_4px_14px_rgba(94,42,229,0.35)]">
            <Activity className="h-5 w-5" strokeWidth={2.25} />
          </div>
          <span className="font-display text-[20px] font-extrabold tracking-tight text-[#11111C]">
            PeakSignal
          </span>
        </Link>

        {/* Center: 5 Top Navigation Tabs (Active Tab has Soft Lavender Pill) */}
        <nav className="flex items-center gap-1 sm:gap-2 overflow-x-auto py-1">
          {TOP_TABS.map((tab) => {
            const isActive = activeTopTab.id === tab.id;
            return (
              <Link
                key={tab.id}
                to={tab.to}
                onClick={() => setZen3DMode(false)}
                className={`rounded-full px-4 sm:px-5 py-2 text-[14px] transition-all duration-150 whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#EFEAFF] font-bold text-[#5E2AE5]'
                    : 'font-semibold text-[#3F3E4D] hover:bg-[#F3F0FC] hover:text-[#11111C]'
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Notification Bell with Purple Dot + Circular 'V' Avatar */}
        <div className="flex items-center gap-3.5 shrink-0">
          {/* Interactive High-Demand Alerts Bell */}
          <div className="relative" ref={alertsRef}>
            <button
              type="button"
              onClick={() => {
                setShowAlertsPopover((v) => !v);
                setShowProfilePopover(false);
              }}
              aria-label="Peak demand alerts"
              className="relative flex h-10 w-10 items-center justify-center rounded-full text-[#2D2C3A] transition-colors hover:bg-[#EFEAFF]"
            >
              <Bell className="h-5 w-5" strokeWidth={1.9} />
              <span className="absolute top-2 right-2.5 h-2.5 w-2.5 rounded-full border-2 border-[#FAF9FE] bg-[#5E2AE5]" />
            </button>

            {showAlertsPopover && (
              <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#ECE8F8] bg-white p-4 shadow-[0_12px_36px_rgba(17,17,28,0.1)] z-50">
                <div className="flex items-center justify-between border-b border-[#F1EEF9] pb-2.5">
                  <span className="text-xs font-bold text-[#11111C]">
                    High-Demand Peak Alerts (17:00–19:00)
                  </span>
                  <Link
                    to="/peak-load"
                    onClick={() => setShowAlertsPopover(false)}
                    className="text-xs font-semibold text-[#5E2AE5] hover:underline"
                  >
                    Thresholds →
                  </Link>
                </div>
                <div className="mt-3 space-y-2.5">
                  {alerts.length === 0 ? (
                    <p className="text-xs text-[#6E6D7A]">
                      No critical peak alerts recorded.
                    </p>
                  ) : (
                    alerts.map((a) => (
                      <div
                        key={a.date}
                        className="flex items-center justify-between rounded-xl bg-[#FAF9FE] px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-mono font-semibold text-[#11111C]">{a.date}</p>
                          <p className="text-[11px] text-[#6E6D7A]">
                            Evening Peak Avg: {a.peak_period_kwh.toFixed(3)} kWh
                          </p>
                        </div>
                        <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-600">
                          {a.severity}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Interactive Circular 'V' User Avatar */}
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => {
                setShowProfilePopover((v) => !v);
                setShowAlertsPopover(false);
              }}
              aria-label="Workspace telemetry status"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EFEAFF] font-display text-sm font-bold text-[#2D2C3A] transition-transform hover:scale-105"
            >
              V
            </button>

            {showProfilePopover && (
              <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-[#ECE8F8] bg-white p-4 shadow-[0_12px_36px_rgba(17,17,28,0.1)] z-50">
                <div className="border-b border-[#F1EEF9] pb-3">
                  <p className="text-xs font-bold text-[#11111C]">
                    PeakSignal Inference Engine
                  </p>
                  <p className="mt-0.5 text-xs text-[#6E6D7A]">
                    UK Power Networks Smart Meter Trial
                  </p>
                </div>

                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#6E6D7A]">API Status</span>
                    <span
                      className={`font-semibold ${
                        apiOnline ? 'text-[#15803D]' : 'text-red-600'
                      }`}
                    >
                      {apiOnline ? 'Connected (SQLite)' : 'Offline'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6E6D7A]">Active Model</span>
                    <span className="font-semibold text-[#11111C]">{modelName}</span>
                  </div>
                </div>

                <div className="mt-3.5 flex items-center gap-2 border-t border-[#F1EEF9] pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      handleGlobalRefresh();
                      setShowProfilePopover(false);
                    }}
                    disabled={checking}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#EFEAFF] px-3 py-2 text-xs font-bold text-[#5E2AE5] hover:bg-[#E4DCFF]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                    Refresh Telemetry
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Secondary Sub-Navigation Bar when inside 'Analysis' or 'Reports' */}
      {activeTopTab.subTabs && !zen3DMode && (
        <div className="no-print relative z-20 mx-auto max-w-[1320px] px-5 sm:px-8 pt-1 pb-2">
          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#ECE8F8] bg-white p-1.5 shadow-2xs">
            {activeTopTab.subTabs.map(({ to, label, icon: Icon }) => {
              const isSubActive = location.pathname.startsWith(to);
              return (
                <Link
                  key={to}
                  to={to}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    isSubActive
                      ? 'bg-[#5E2AE5] text-white shadow-2xs'
                      : 'text-[#5A5968] hover:bg-[#F5F2FF] hover:text-[#11111C]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content Container (Can be hidden temporarily via 3D Grid Inspect Zen Mode in bottom dock) */}
      <main
        className={`relative z-10 mx-auto max-w-[1320px] px-5 pt-4 pb-20 sm:px-8 transition-opacity duration-300 ${
          zen3DMode ? 'pointer-events-none opacity-0' : 'opacity-100'
        }`}
      >
        <Outlet context={{ refreshTick, apiOnline, isDark: false }} />
      </main>

      {/* Compact Collapsible Bottom-Center 3D Grid & Electric Cursor Control Dock (Zero backdrop-filter over WebGL) */}
      <div
        className="no-print fixed bottom-3 left-1/2 z-40 -translate-x-1/2 flex flex-col items-center"
        style={{ maxWidth: 'min(820px, 94vw)' }}
      >
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DAF8] bg-white px-3.5 py-1 text-[11px] font-bold text-[#5E2AE5] shadow-[0_4px_14px_rgba(94,42,229,0.12)] transition-transform hover:scale-105 whitespace-nowrap shrink-0"
        >
          <Zap className="h-3 w-3" strokeWidth={2.3} />
          <span>3D Smart Grid &amp; Electric Cursor</span>
          {dockCollapsed ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>

        {!dockCollapsed && (
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-4 rounded-2xl border border-[#E2DAF8] bg-white px-4 py-2.5 shadow-[0_10px_30px_rgba(94,42,229,0.14)] text-xs">
            {/* Load Frequency Slider */}
            <div className="flex items-center gap-2.5">
              <span className="font-bold text-[#3F3E4D] whitespace-nowrap">
                Grid Surge
              </span>
              <input
                type="range"
                min="0.5"
                max="2.2"
                step="0.1"
                value={loadIntensity}
                onChange={(e) => setLoadIntensity(Number(e.target.value))}
                className="w-24"
              />
              <span className="font-mono font-bold text-[#5E2AE5] tabular-nums">
                {(loadIntensity * 50).toFixed(0)} Hz
              </span>
            </div>

            <span className="h-4 w-px bg-[#ECE8F8]" aria-hidden="true" />

            {/* Camera View Selector */}
            <div className="flex items-center gap-1 rounded-xl bg-[#F5F3FB] p-1">
              {(['horizon', 'aerial', 'substation'] as const).map((view) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => setCameraView(view)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold capitalize transition-colors whitespace-nowrap shrink-0 ${
                    cameraView === view
                      ? 'bg-[#5E2AE5] text-white'
                      : 'text-[#5A5968] hover:text-[#11111C]'
                  }`}
                >
                  {view}
                </button>
              ))}
            </div>

            <span className="h-4 w-px bg-[#ECE8F8]" aria-hidden="true" />

            {/* Electric Cursor Toggle */}
            <button
              type="button"
              onClick={() => setCursorElectricEnabled((e) => !e)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                cursorElectricEnabled
                  ? 'bg-[#EFEAFF] text-[#5E2AE5]'
                  : 'bg-[#F5F3FB] text-[#6E6D7A]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {cursorElectricEnabled ? 'Cursor Arcs: ON' : 'Cursor Arcs: OFF'}
            </button>

            {/* Inspect 3D Canvas Zen Mode Toggle */}
            <button
              type="button"
              onClick={() => setZen3DMode((z) => !z)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                zen3DMode
                  ? 'bg-[#5E2AE5] text-white'
                  : 'border border-[#E4DFF3] bg-white text-[#1D1C2B] hover:bg-[#FAF8FF]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {zen3DMode ? 'Show Dashboard' : 'Inspect 3D Grid'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
