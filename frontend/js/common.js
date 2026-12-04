/**
 * PeakSignal Shared UI Helpers & Navigation Shell (Clarity + Addendum v3 Manager UX)
 * Module: js/common.js
 *
 * Preserves all existing DOM hook IDs and helper exports while adding:
 * - Simple | Detailed view mode toggle (session-persisted, default Simple)
 * - Plain-language manager navigation labels & Detailed technical subtitles
 * - Consumes backend capacity status & thresholds (OK / Getting close / Over limit)
 * - Persistent Demo-data banner ("Demo data: December 2013 test period")
 * - Page Help panel ("What is this page for?", 3 bullets, "What do kW and kWh mean?")
 * - Safe confirmation modal, authentic Undo toast (>= 8s), friendly errors, 5-step Tour
 *
 * Zero hardcoded hex literals permitted in this file.
 */

const WAPE_BADGE_THRESHOLDS = Object.freeze({
  status: "proposed",
  goodMaxPct: 6.0,
  watchMaxPct: 8.0,
  baselineNaiveLastWeekPct: 6.26,
});

const TOP_TABS = [
  { id: "overview", label: "Home", detailedName: "Overview", icon: "home", href: "index.html", pages: ["index.html"] },
  { id: "portfolio", label: "My Homes", detailedName: "Portfolio", icon: "home", href: "portfolio.html", pages: ["portfolio.html"] },
  { id: "forecast", label: "Predict Demand", detailedName: "Forecast", icon: "chart", href: "forecast.html", pages: ["forecast.html"] },
  { id: "simulator", label: "What If?", detailedName: "Simulator", icon: "sparkles", href: "simulator.html", pages: ["simulator.html"] },
  {
    id: "analysis",
    label: "Past Usage",
    detailedName: "Analysis",
    icon: "history",
    href: "explorer.html",
    pages: ["explorer.html", "peak-load.html", "model-insights.html"],
    subTabs: [
      { href: "explorer.html", label: "Daily patterns", detailedLabel: "Demand Explorer" },
      { href: "peak-load.html", label: "Peak hours and limits", detailedLabel: "Peak Load Thresholds" },
      { href: "model-insights.html", label: "How accurate is the forecast?", detailedLabel: "Model Insights & Benchmarks" },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    detailedName: "Reports",
    icon: "file",
    href: "reports.html",
    pages: ["reports.html", "history.html", "about.html"],
    subTabs: [
      { href: "reports.html", label: "Reports", detailedLabel: "Exportable CSV & PDF Reports" },
      { href: "history.html", label: "Saved log", detailedLabel: "Prediction History Ledger" },
      { href: "about.html", label: "How it works", detailedLabel: "Architecture & Methodology" },
    ],
  },
];

const PAGE_HELP_CONFIG = {
  "index.html": {
    simpleTitle: "Home",
    detailedTitle: "Overview · Household demand & day-ahead telemetry",
    forWhat: "See if your 60 homes stay below the 50 kilowatt limit.",
    detailedForWhat: "Out-of-sample household load monitoring and day-ahead LightGBM forecast accuracy.",
    bullets: [
      "Read the top answer first to check if your group is safe.",
      "Scan the 24-hour strip to spot quiet and very busy hours.",
      "Pick one of the three big tiles below to take action.",
    ],
  },
  "portfolio.html": {
    simpleTitle: "My Homes",
    detailedTitle: "Portfolio · Household portfolio & capacity configuration",
    forWhat: "Add or remove homes and check how full your limit is.",
    detailedForWhat: "Configure monitored residential smart meters, review coincident peak draw, and manage portfolio limits.",
    bullets: [
      "See which homes use the most power during evening peak hours.",
      "Add or remove homes, change your power limit, and save changes.",
      "Use the Undo button right after saving if you make a mistake.",
    ],
  },
  "forecast.html": {
    simpleTitle: "Predict Demand",
    detailedTitle: "Forecast · Day-ahead household demand inference",
    forWhat: "Check how much power one home may need in an hour.",
    detailedForWhat: "Run LightGBM day-ahead inference from 14 causal lag, weather, calendar, and tariff features.",
    bullets: [
      "Pick a home and sample hour, or choose a day and time.",
      "Pick the weather, then press Check expected use for the result.",
      "Save a forecast to your audit log if you want to keep it.",
    ],
  },
  "simulator.html": {
    simpleTitle: "What If?",
    detailedTitle: "Simulator · Counterfactual weather, tariff & capacity simulator",
    forWhat: "Test how weather or events change your group's evening electricity use.",
    detailedForWhat: "Compare calibrated LightGBM counterfactual curves and planner heuristic scenarios against baseline.",
    bullets: [
      "Tap Normal, Rainy, Heatwave, or Cold to test right away.",
      "See whether the forecast uses the computer model or a rule of thumb.",
      "Save useful plans so you can find them later under Saved plans.",
    ],
  },
  "explorer.html": {
    simpleTitle: "Daily patterns",
    detailedTitle: "Demand Explorer · Historical 2013 trial analysis",
    forWhat: "See which hours and days your homes use the most electricity.",
    detailedForWhat: "Slice 1,576,800 smart-meter readings by date window, Time-of-Use tariff, and ACORN segment.",
    bullets: [
      "Look at the sentence below each chart for the main takeaway.",
      "Switch any chart to a plain number table using Show as table.",
      "Check the color grid at the bottom: darker squares mean busier hours.",
    ],
  },
  "peak-load.html": {
    simpleTitle: "Peak hours and limits",
    detailedTitle: "Peak Load Thresholds · Coincident peak stress & alert limits",
    forWhat: "Spot busy evening hours and see how close demand gets to limits.",
    detailedForWhat: "Calibrate Elevated and Critical kWh limits across 180 households and inspect top peak meters.",
    bullets: [
      "Check the busiest hour against your warning and danger limits.",
      "Adjust the two sliders and recalculate to test stricter limits.",
      "Switch charts to tables anytime for exact hourly numbers.",
    ],
  },
  "model-insights.html": {
    simpleTitle: "How accurate is the forecast?",
    detailedTitle: "Model Insights & Benchmarks · Chronological validation & calibration",
    forWhat: "Check how accurate the electricity forecast was on unseen 2013 data.",
    detailedForWhat: "Chronological Jan–Dec 2013 validation, LightGBM benchmarks (WAPE), feature gains, and residual bias.",
    bullets: [
      "Compare our main forecast method against simple past-week guesses.",
      "See how small the average forecast mistake was during peak hours.",
      "Turn on Detailed view at the top to see all technical model tables.",
    ],
  },
  "reports.html": {
    simpleTitle: "Reports",
    detailedTitle: "Reports · Exportable CSV datasets & residential capacity brief",
    forWhat: "Create a clean summary page to print or share at a meeting.",
    detailedForWhat: "Compile 5 verified CSV datasets and print the residential portfolio capacity planning brief.",
    bullets: [
      "Press Create report to update your preview with live group figures.",
      "Press Print or Save PDF to bring a clear summary to your meeting.",
      "Download spreadsheet files if someone asks for raw numbers.",
    ],
  },
  "history.html": {
    simpleTitle: "Saved log",
    detailedTitle: "Prediction & scenario audit ledger",
    forWhat: "Look up saved forecasts and plans, or remove old entries safely.",
    detailedForWhat: "Review logged single-hour predictions, record observed meter actuals, and inspect scenario runs.",
    bullets: [
      "Search by home type or check the evening peak box to narrow rows.",
      "Enter the actual meter reading later to compare forecast vs real use.",
      "Deleting any saved row always asks you to confirm first.",
    ],
  },
  "about.html": {
    simpleTitle: "How it works",
    detailedTitle: "Architecture & Methodology · UKPN Smart Meter Trial",
    forWhat: "Understand the 2013 trial data, plain words, and safety checks.",
    detailedForWhat: "Dataset provenance, causal >=24h feature leakage prevention, October calibration, and glossary.",
    bullets: [
      "All numbers come from 180 real London homes across 2013.",
      "Read simple explanations of kilowatts, kilowatt-hours, and test periods.",
      "Use the Simple or Detailed toggle at the top to switch complexity.",
    ],
  },
};

const GLOSSARY_TERMS = {
  lag: "Past electricity use from at least 24 hours earlier (yesterday, 2 days ago, or 7 days ago), keeping forecasts honest.",
  ToU: "Time-based electricity price where power costs more during busy evening hours and less overnight.",
  ACORN: "Household type group used in the UK trial (for example Affluent vs Comfortable homes).",
  "coincident peak": "Highest total use at one moment when all homes in your group are added together.",
  headroom: "Spare capacity left before hitting your group limit (limit minus highest total use).",
  WAPE: "Average forecast error percentage (lower is better), weighted toward busier hours.",
  MAC: "Unique anonymous Meter ID assigned to each home in the 2013 London trial (for example MAC000010).",
  calibration: "Small hourly adjustment learned from October 2013 data to keep winter evening forecasts accurate.",
  "held-out": "Test period (November–December 2013) that the computer forecast had never seen while learning.",
};

const TOUR_STEPS = [
  {
    title: "Step 1 of 5 · Home verdict",
    page: "Home (this screen)",
    text: "Start with the big sentence at the top of Home. It tells you your group's highest expected use, your 50 kW limit, and how much spare capacity is left.",
    href: "index.html",
  },
  {
    title: "Step 2 of 5 · My Homes",
    page: "My Homes",
    text: "Go to My Homes to see which homes use the most power, add or remove homes, change your kilowatt limit, and undo edits if needed.",
    href: "portfolio.html",
  },
  {
    title: "Step 3 of 5 · Predict Demand",
    page: "Predict Demand",
    text: "Use Predict Demand in 3 quick steps (which home, day and hour, and weather) to check expected use for one home.",
    href: "forecast.html",
  },
  {
    title: "Step 4 of 5 · What If?",
    page: "What If?",
    text: "Test situations like Heatwave, Cold, or Rainy weather on What If? and save plans safely with clear confirmation.",
    href: "simulator.html",
  },
  {
    title: "Step 5 of 5 · Reports",
    page: "Reports",
    text: "Open Reports when you need a clean one-page meeting summary to print, save as PDF, or share with committee members.",
    href: "reports.html",
  },
];

const SVG_ICONS = {
  activity: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/></svg>',
  bell: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  palette: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>',
  help: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>',
  zap: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>',
  chart: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>',
  trend: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>',
  home: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  users: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  gauge: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>',
  sliders: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/></svg>',
  alert: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  shield: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>',
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
  calendar: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>',
  history: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>',
  file: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>',
  sparkles: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>',
  layers: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></svg>',
  target: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
  grid: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg>',
  lightbulb: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>',
  info: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
};

function getIconSvg(name) {
  return SVG_ICONS[name] || SVG_ICONS.activity;
}

function escapeHtml(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCurrentPageFile() {
  const path = window.location.pathname.split("/").pop();
  return path && path.endsWith(".html") ? path : "index.html";
}

/**
 * Simple | Detailed view state (sessionStorage; defaults to "simple").
 * Supports optional ?view=simple|detailed URL parameter for QA verification.
 */
function getViewMode() {
  const urlParam = new URLSearchParams(window.location.search).get("view");
  if (urlParam === "simple" || urlParam === "detailed") {
    sessionStorage.setItem("peaksignal_view_mode", urlParam);
    return urlParam;
  }
  const stored = sessionStorage.getItem("peaksignal_view_mode");
  return stored === "detailed" ? "detailed" : "simple";
}

function isSimpleMode() {
  return getViewMode() === "simple";
}

function setViewMode(mode, onViewChange) {
  const normalized = mode === "detailed" ? "detailed" : "simple";
  sessionStorage.setItem("peaksignal_view_mode", normalized);
  document.documentElement.setAttribute("data-view-mode", normalized);
  syncViewToggleUi(normalized);
  if (typeof onViewChange === "function") onViewChange(normalized);
}

function syncViewToggleUi(mode) {
  const wrap = document.getElementById("view-mode-switch");
  if (!wrap) return;
  wrap.querySelectorAll("button[data-view-mode]").forEach((btn) => {
    const active = btn.getAttribute("data-view-mode") === mode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function tView(simpleText, detailedText) {
  return isSimpleMode() ? simpleText : detailedText;
}

function isPlannerRole() {
  return true;
}

function applyRolePermissions() {
  const planner = isPlannerRole();
  document.querySelectorAll("[data-write-action]").forEach((el) => {
    el.disabled = !planner;
    el.title = planner ? "" : "Read-only Analyst mode: switch to Manager (can edit) to make changes.";
  });
  const banner = document.getElementById("analyst-readonly-banner");
  if (banner) banner.classList.toggle("hidden", planner);
}

/**
 * Format backend-computed capacity status & thresholds for UI display.
 * Backend is the single source of truth for status ("OK" | "Getting close" | "Over limit")
 * and thresholds ({ warn_pct, limit_pct }).
 */
function formatCapacityDisplay(data) {
  const d = data || {};
  const label = d.status || "OK";
  const pct = Number(
    d.utilization_pct !== undefined
      ? d.utilization_pct
      : d.scenario_utilization_pct !== undefined
      ? d.scenario_utilization_pct
      : 0
  );
  const limit = Number(d.allocated_capacity_kw || d.effective_capacity_kw || 50);
  const spare = Number(
    d.headroom_kw !== undefined
      ? d.headroom_kw
      : d.scenario_headroom_kw !== undefined
      ? d.scenario_headroom_kw
      : 0
  );
  const th = d.thresholds || {};
  const warnPct = th.warn_pct !== undefined ? Number(th.warn_pct) : 80;
  const limitPct = th.limit_pct !== undefined ? Number(th.limit_pct) : 100;
  const norm = String(label).toLowerCase();

  if (norm === "over limit" || norm === "exceeded" || norm === "poor") {
    return {
      status: "Poor",
      label,
      simpleBadge: label,
      detailedBadge: `${label} (${pct.toFixed(1)}% used)`,
      pct,
      spare,
      warnPct,
      limitPct,
      barVar: "var(--poor)",
      ruleText: `${label}: above ${limitPct}% of limit`,
    };
  }
  if (norm === "getting close" || norm === "watch") {
    return {
      status: "Watch",
      label,
      simpleBadge: label,
      detailedBadge: `${label} (${pct.toFixed(1)}% used)`,
      pct,
      spare,
      warnPct,
      limitPct,
      barVar: "var(--watch)",
      ruleText: `${label}: ${warnPct}% to ${limitPct}% of limit`,
    };
  }
  return {
    status: "Good",
    label,
    simpleBadge: label,
    detailedBadge: `${label} (${pct.toFixed(1)}% used)`,
    pct,
    spare,
    warnPct,
    limitPct,
    barVar: "var(--good)",
    ruleText: `${label}: below ${warnPct}% of limit`,
  };
}

/**
 * Compute quartiles from loaded hourly values and label hours Quiet / Normal / Busy / Very busy.
 */
function computeHourlyQuartileCutoffs(values) {
  const sorted = (values || []).map(Number).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return { min: 0, q1: 0.35, q2: 0.5, q3: 0.65, max: 1 };
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)))];
  return { min: sorted[0], q1: at(0.25), q2: at(0.5), q3: at(0.75), max: sorted[sorted.length - 1] };
}

function classifyHourlyBand(value, cutoffs) {
  const v = Number(value) || 0;
  const span = Math.max(0.001, (cutoffs.max || 1) - (cutoffs.min || 0));
  const ratio = Math.min(1, Math.max(0, (v - (cutoffs.min || 0)) / span));
  const style = typeof getLoadIntensityStyle === "function" ? getLoadIntensityStyle(ratio) : { bg: "var(--bg)", fg: "var(--text)" };
  if (v >= cutoffs.q3) return { band: "Very busy", status: "Poor", ratio, style };
  if (v >= cutoffs.q2) return { band: "Busy", status: "Watch", ratio, style };
  if (v >= cutoffs.q1) return { band: "Normal", status: "Neutral", ratio, style };
  return { band: "Quiet", status: "Good", ratio, style };
}

function formatHourShortAmPm(hourNum) {
  const h = Number(hourNum) % 24;
  if (h === 0) return "12 am";
  if (h === 12) return "12 pm";
  return h < 12 ? `${h} am` : `${h - 12} pm`;
}

function createGlossaryTip(termKey, displayText = null) {
  const def = GLOSSARY_TERMS[termKey];
  if (!def) return displayText ? escapeHtml(displayText) : "";
  const id = `tip-${termKey.replace(/[^a-z0-9]/gi, "-")}-${Math.random().toString(36).slice(2, 6)}`;
  return `
    ${displayText ? `<span>${escapeHtml(displayText)}</span>` : ""}
    <span class="glossary-wrap">
      <button type="button" class="glossary-btn" aria-label="Definition of ${escapeHtml(termKey)}" aria-expanded="false" aria-controls="${id}" data-glossary-toggle="${id}">?</button>
      <span id="${id}" role="tooltip" class="glossary-tip hidden"><strong>${escapeHtml(termKey)}:</strong> ${escapeHtml(def)}</span>
    </span>`;
}

function buildKwVsKwhCardHtml() {
  return `
    <div class="soft-tile" style="margin-top:10px;">
      <strong style="font-size:16px;color:var(--text);">What do kilowatts (kW) and kilowatt-hours (kWh) mean?</strong>
      <p style="font-size:16px;color:var(--text-2);margin-top:6px;line-height:1.5;">
        Think of a car. <strong>Kilowatts (kW)</strong> is your speed right now. It shows power pulled at one moment.
        <strong>Kilowatt-hours (kWh)</strong> is the distance traveled. It is total electricity used over an hour.
      </p>
    </div>`;
}

function buildPageHelpDetailsHtml(pageFile) {
  const cfg = PAGE_HELP_CONFIG[pageFile] || PAGE_HELP_CONFIG["index.html"];
  const bullets = cfg.bullets.map((b) => `<li style="margin-top:4px;">&#8226; ${escapeHtml(b)}</li>`).join("");
  return `
    <section class="help-card no-print" id="page-help-panel" aria-label="Help and quick guide">
      <div style="font-weight:700;font-size:16px;color:var(--actual);">Help &amp; quick guide: What can I do here?</div>
      <div style="padding-top:10px;border-top:1px solid var(--border-subtle);margin-top:8px;">
        <p style="font-size:16px;color:var(--text);"><strong>What is this page for?</strong> ${escapeHtml(cfg.forWhat)}</p>
        <p style="font-size:16px;font-weight:700;color:var(--text);margin-top:10px;">What can you do here?</p>
        <ul style="font-size:16px;color:var(--text-2);">${bullets}</ul>
        ${buildKwVsKwhCardHtml()}
        <div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
          <button type="button" class="btn btn-tint btn-sm" id="panel-replay-tour-btn">Show 5-step guide tour</button>
          <a href="about.html" class="btn btn-secondary btn-sm">Open full word guide</a>
        </div>
      </div>
    </section>`;
}

function buildPageHeaderHtml({ pageFile, simpleTitle, detailedTitle, actionHtml = "" }) {
  const cfg = PAGE_HELP_CONFIG[pageFile || getCurrentPageFile()] || PAGE_HELP_CONFIG["index.html"];
  const title = isSimpleMode() ? (simpleTitle || cfg.simpleTitle) : (detailedTitle || cfg.detailedTitle || cfg.simpleTitle);
  const sub = isSimpleMode()
    ? cfg.forWhat
    : `${cfg.forWhat} (${cfg.detailedTitle || ""})`;
  return `
    <div class="hero-row">
      <div>
        <h1 class="hero-title">${escapeHtml(title)}</h1>
        <p class="hero-sub">${escapeHtml(sub)}</p>
      </div>
      ${actionHtml ? `<div style="display:flex;flex-wrap:wrap;gap:10px;">${actionHtml}</div>` : ""}
    </div>`;
}

function buildColourKeyPopoverHtml() {
  return `
    <div style="border-bottom:1px solid var(--border-subtle);padding-bottom:8px;margin-bottom:10px;">
      <strong style="font-size:15px;">Colour key</strong>
      <p class="text-muted" style="font-size:14px;margin-top:2px;">Every color means the same thing on every page</p>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;font-size:14px;">
      <div class="legend-item"><span class="swatch-solid"></span><span><strong>Blue (solid):</strong> Measured power &amp; buttons</span></div>
      <div class="legend-item"><span class="swatch-dashed"></span><span><strong>Orange (dashed):</strong> Computer forecast only</span></div>
      <div class="legend-item"><span class="swatch-dotted"></span><span><strong>Teal (dotted):</strong> Comparison group (e.g. weekend)</span></div>
      <div class="legend-item"><span class="swatch-baseline"></span><span><strong>Grey:</strong> Normal baseline reference</span></div>
      <div style="border-top:1px solid var(--border-subtle);padding-top:8px;display:flex;flex-wrap:wrap;gap:6px;">
        ${createStatusBadge("Good", "OK (<80%)")}
        ${createStatusBadge("Watch", "Getting close (80-100%)")}
        ${createStatusBadge("Poor", "Over limit (>100%)")}
      </div>
      <div style="border-top:1px solid var(--border-subtle);padding-top:8px;">
        <div style="font-weight:600;margin-bottom:4px;">How busy is each hour? (Darker = busier)</div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="swatch-box" style="background:var(--load-offpeak);" title="Quiet"></span><span>Quiet</span>
          <span class="swatch-box" style="background:var(--load-low);" title="Normal"></span><span>Normal</span>
          <span class="swatch-box" style="background:var(--load-mid);" title="Mid"></span><span>Moderate</span>
          <span class="swatch-box" style="background:var(--load-high);" title="Busy"></span><span>Busy</span>
          <span class="swatch-box" style="background:var(--load-peak);" title="Very busy"></span><span>Very busy</span>
        </div>
      </div>
    </div>`;
}

function buildHelpModalBodyHtml(pageFile) {
  const cfg = PAGE_HELP_CONFIG[pageFile] || PAGE_HELP_CONFIG["index.html"];
  const bullets = cfg.bullets.map((b) => `<li style="margin-top:6px;">&#8226; ${escapeHtml(b)}</li>`).join("");
  return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid var(--border-subtle);padding-bottom:12px;">
      <h2 style="font-size:20px;font-weight:800;">Help &amp; plain guide</h2>
      <button type="button" id="help-modal-close" class="btn btn-secondary btn-sm">Close</button>
    </div>
    <div style="margin-top:14px;display:flex;flex-direction:column;gap:12px;max-height:72vh;overflow-y:auto;">
      <div class="soft-tile">
        <p style="font-size:16px;font-weight:700;color:var(--text);">What is this page for?</p>
        <p style="font-size:16px;color:var(--text-2);margin-top:4px;">${escapeHtml(cfg.forWhat)}</p>
        <p style="font-size:16px;font-weight:700;color:var(--text);margin-top:12px;">What can I do here?</p>
        <ul style="font-size:16px;color:var(--text-2);margin-top:4px;">${bullets}</ul>
      </div>
      ${buildKwVsKwhCardHtml()}
      <div class="soft-tile">
        <strong style="font-size:15px;">Status rules (every page)</strong>
        <p style="font-size:15px;color:var(--text-2);margin-top:4px;"><strong>OK:</strong> under 80% of limit · <strong>Getting close:</strong> 80% to 100% of limit · <strong>Over limit:</strong> over 100% of limit.</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;">
        <a href="about.html" class="btn btn-secondary btn-sm">Open word dictionary</a>
        <button type="button" id="help-start-tour-btn" class="btn btn-primary btn-sm">Start 5-step guide tour</button>
      </div>
    </div>`;
}

/**
 * Render clean top navigation, Simple|Detailed toggle, Help button, Role switcher,
 * alerts bell, Demo-data badge, and modals/tour containers.
 */
function initAppShell(onRoleChange, onRefreshClick) {
  const pageFile = getCurrentPageFile();
  const activeTab = TOP_TABS.find((t) => t.pages.includes(pageFile)) || TOP_TABS[0];
  const shell = document.getElementById("app-shell-header");
  if (!shell) return;

  const viewMode = getViewMode();
  document.documentElement.setAttribute("data-view-mode", viewMode);

  const role = localStorage.getItem("peaksignal_role") || "planner";
  const isHomePage = pageFile === "index.html";
  const navHtml = TOP_TABS.map((t) => {
    const cls = t.id === activeTab.id ? "nav-link active" : "nav-link";
    const tipTitle = viewMode === "detailed" ? t.detailedName : t.label;
    const iconHtml = t.icon ? `<span class="nav-link-icon">${getIconSvg(t.icon)}</span>` : "";
    return `<a class="${cls}" href="${t.href}" title="${escapeHtml(tipTitle)}">${iconHtml}<span>${escapeHtml(t.label)}</span></a>`;
  }).join("");

  const subItemsHtml = activeTab.subTabs
    ? activeTab.subTabs
        .map((s) => {
          const text = viewMode === "simple" ? s.label : `${s.label} (${s.detailedLabel})`;
          return `<a class="subnav-link ${pageFile === s.href ? "active" : ""}" href="${s.href}">${escapeHtml(text)}</a>`;
        })
        .join("")
    : "";

  const modelPerfSubBtn =
    activeTab.id === "reports"
      ? `<button type="button" id="subnav-model-perf-btn" class="subnav-link" aria-expanded="false">Model performance</button>`
      : "";

  const subHtml = activeTab.subTabs
    ? `<div class="subnav-wrap no-print"><div class="subnav" role="navigation" aria-label="Section pages">${subItemsHtml}${modelPerfSubBtn}</div></div>`
    : "";

  const detailedSubBanner =
    viewMode === "detailed" && activeTab.detailedName && activeTab.detailedName !== activeTab.label
      ? `<span class="text-muted" style="font-size:14px;">Detailed label: ${escapeHtml(activeTab.detailedName)}</span>`
      : "";

  const ambientWaveHtml = isHomePage
    ? ""
    : `<div class="ambient-wave no-print" aria-hidden="true">
      <svg viewBox="0 0 1440 440" fill="none" preserveAspectRatio="none">
        <defs>
          <linearGradient id="clarityWaveGrad" x1="1120" y1="0" x2="1120" y2="410" gradientUnits="userSpaceOnUse">
            <stop offset="0%" style="stop-color:var(--load-offpeak);stop-opacity:0.95;"/>
            <stop offset="55%" style="stop-color:var(--tint);stop-opacity:0.75;"/>
            <stop offset="100%" style="stop-color:var(--bg);stop-opacity:0;"/>
          </linearGradient>
        </defs>
        <path d="M640 310 C850 310 960 90 1140 52 C1285 22 1375 95 1440 48 V440 H640 Z" fill="url(#clarityWaveGrad)"/>
        <path d="M640 310 C850 310 960 90 1140 52 C1285 22 1375 95 1440 48" fill="none" style="stroke:var(--load-low);stroke-opacity:0.55;" stroke-width="1.5"/>
      </svg>
    </div>`;

  const demoBannerHtml =
    !isHomePage && detailedSubBanner
      ? `<div class="demo-banner-wrap no-print" id="demo-data-banner">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px;">
            ${detailedSubBanner}
          </div>
        </div>`
      : "";

  shell.innerHTML = `
    <a href="#page-root" class="skip-link">Skip to main content</a>
    ${ambientWaveHtml}
    <div class="topbar-wrap no-print">
      <header class="topbar">
        <a class="brand-link" href="index.html" aria-label="PeakSignal Home">
          <div class="brand-badge">${getIconSvg("activity")}</div>
          <span class="brand-name">PeakSignal</span>
        </a>
        <nav class="topnav" aria-label="Primary navigation">${navHtml}</nav>
        <div class="topbar-actions">
          <button type="button" id="help-btn" class="icon-btn" aria-haspopup="dialog" aria-controls="help-modal">
            ${getIconSvg("help")}<span>Help</span>
          </button>
          <div class="popover-wrap" id="alerts-wrap">
            <button type="button" id="alerts-btn" class="icon-btn" aria-label="Busy evening alerts" aria-expanded="false" aria-controls="alerts-popover">
              ${getIconSvg("bell")}<span id="alerts-count" class="bell-count hidden">0</span>
            </button>
            <div id="alerts-popover" class="popover-panel hidden">
              <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border-subtle);padding-bottom:8px;">
                <strong style="font-size:14px;">Busiest evenings (5–7 pm)</strong>
                <a href="peak-load.html" style="font-size:14px;font-weight:700;color:var(--actual);">See limits &rarr;</a>
              </div>
              <div id="alerts-popover-body" style="margin-top:10px;display:flex;flex-direction:column;gap:8px;font-size:14px;color:var(--text-2);">Loading alerts...</div>
            </div>
          </div>
          <div class="popover-wrap" id="profile-wrap">
            <button type="button" id="profile-btn" class="avatar-btn" aria-label="System connection status" aria-expanded="false" aria-controls="profile-popover">M</button>
            <div id="profile-popover" class="popover-panel hidden" style="width:300px;">
              <div style="border-bottom:1px solid var(--border-subtle);padding-bottom:10px;">
                <strong style="font-size:15px;">PeakSignal Home Planner</strong>
                <p style="font-size:14px;color:var(--text-2);margin-top:2px;">London Smart Meter Trial (2013)</p>
              </div>
              <div id="profile-telemetry-body" style="margin-top:10px;font-size:14px;display:flex;flex-direction:column;gap:6px;">
                <div style="display:flex;justify-content:space-between;"><span class="text-muted">System status</span><strong id="telemetry-status">Checking...</strong></div>
                <div style="display:flex;justify-content:space-between;"><span class="text-muted">Forecast engine</span><strong id="telemetry-model">Calibrated LightGBM</strong></div>
              </div>
              <button type="button" id="refresh-telemetry-btn" class="btn btn-tint btn-sm" style="width:100%;margin-top:12px;">Refresh data</button>
            </div>
          </div>
        </div>
      </header>
    </div>
    ${demoBannerHtml}
    ${subHtml}
    <div class="subnav-wrap no-print ${role === "analyst" ? "" : "hidden"}" id="analyst-readonly-banner">
      <div class="alert-banner alert-warn">
        ${getIconSvg("alert")}
        <span><strong>Read-only Analyst view:</strong> Saving, adding, or deleting items is locked. Switch back to "Viewing as: Manager (can edit)" to save changes.</span>
      </div>
    </div>
    <div id="tour-slot" class="subnav-wrap no-print"></div>
    <div id="help-modal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-label="Page Help">
      <div class="confirm-dialog" style="max-width:620px;">${buildHelpModalBodyHtml(pageFile)}</div>
    </div>
    <div id="confirm-modal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-label="Confirm action">
      <div class="confirm-dialog" id="confirm-dialog-box"></div>
    </div>
    <div id="toast-stack" class="toast-stack no-print" aria-live="polite"></div>
  `;

  bindShellEvents(onRoleChange, onRefreshClick);
  refreshShellTelemetry();
}

function bindShellEvents(onRoleChange, onRefreshClick) {
  const roleSelect = document.getElementById("role-switcher");
  const keyBtn = document.getElementById("colour-key-btn");
  const keyPop = document.getElementById("colour-key-popover");
  const alertsBtn = document.getElementById("alerts-btn");
  const alertsPop = document.getElementById("alerts-popover");
  const profileBtn = document.getElementById("profile-btn");
  const profilePop = document.getElementById("profile-popover");
  const refreshBtn = document.getElementById("refresh-telemetry-btn");
  const helpBtn = document.getElementById("help-btn");
  const helpModal = document.getElementById("help-modal");
  const helpCloseBtn = document.getElementById("help-modal-close");
  const helpTourBtn = document.getElementById("help-start-tour-btn");
  const viewSwitch = document.getElementById("view-mode-switch");
  const modelPerfSubBtn = document.getElementById("subnav-model-perf-btn");

  if (modelPerfSubBtn) {
    modelPerfSubBtn.addEventListener("click", () => {
      if (getCurrentPageFile() === "reports.html" && typeof window.toggleReportsModelPerformance === "function") {
        window.toggleReportsModelPerformance();
      } else {
        window.location.href = "reports.html?showModelPerf=1";
      }
    });
  }

  function closeAllPopovers() {
    [keyPop, alertsPop, profilePop].forEach((p) => p && p.classList.add("hidden"));
    [keyBtn, alertsBtn, profileBtn].forEach((b) => b && b.setAttribute("aria-expanded", "false"));
  }

  if (viewSwitch) {
    viewSwitch.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-view-mode]");
      if (!btn) return;
      const newMode = btn.getAttribute("data-view-mode");
      if (newMode === getViewMode()) return;
      setViewMode(newMode, () => {
        initAppShell(onRoleChange, onRefreshClick);
        if (typeof onRefreshClick === "function") onRefreshClick();
      });
    });
  }

  if (helpBtn && helpModal) {
    helpBtn.addEventListener("click", () => {
      closeAllPopovers();
      helpModal.classList.remove("hidden");
      if (helpCloseBtn) helpCloseBtn.focus();
    });
  }
  if (helpCloseBtn && helpModal) {
    helpCloseBtn.addEventListener("click", () => helpModal.classList.add("hidden"));
  }
  if (helpModal) {
    helpModal.addEventListener("click", (e) => {
      if (e.target === helpModal) helpModal.classList.add("hidden");
    });
  }
  if (helpTourBtn && helpModal) {
    helpTourBtn.addEventListener("click", () => {
      helpModal.classList.add("hidden");
      startFirstRunTour(true);
    });
  }

  if (roleSelect) {
    roleSelect.addEventListener("change", (e) => {
      const newRole = e.target.value;
      localStorage.setItem("peaksignal_role", newRole);
      localStorage.setItem("peaksignal_user_id", newRole === "analyst" ? "2" : "1");
      roleSelect.classList.toggle("is-analyst", newRole === "analyst");
      applyRolePermissions();
      if (typeof onRoleChange === "function") onRoleChange(newRole);
    });
  }

  [
    [keyBtn, keyPop],
    [alertsBtn, alertsPop],
    [profileBtn, profilePop],
  ].forEach(([btn, pop]) => {
    if (!btn || !pop) return;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = pop.classList.contains("hidden");
      closeAllPopovers();
      if (willOpen) {
        pop.classList.remove("hidden");
        btn.setAttribute("aria-expanded", "true");
      }
    });
  });

  if (refreshBtn) {
    refreshBtn.addEventListener("click", () => {
      closeAllPopovers();
      refreshShellTelemetry();
      if (typeof onRefreshClick === "function") onRefreshClick();
    });
  }

  if (!window.__peaksignalGlobalListenersBound) {
    window.__peaksignalGlobalListenersBound = true;
    document.addEventListener("click", (e) => {
      const kWrap = document.getElementById("colour-key-wrap");
      const aWrap = document.getElementById("alerts-wrap");
      const pWrap = document.getElementById("profile-wrap");
      const kPopEl = document.getElementById("colour-key-popover");
      const aPopEl = document.getElementById("alerts-popover");
      const pPopEl = document.getElementById("profile-popover");
      if (kWrap && !kWrap.contains(e.target) && kPopEl) kPopEl.classList.add("hidden");
      if (aWrap && !aWrap.contains(e.target) && aPopEl) aPopEl.classList.add("hidden");
      if (pWrap && !pWrap.contains(e.target) && pPopEl) pPopEl.classList.add("hidden");

      const replayTourBtn = e.target.closest("#panel-replay-tour-btn");
      if (replayTourBtn) {
        startFirstRunTour(true);
        return;
      }

      const gBtn = e.target.closest("button[data-glossary-toggle]");
      document.querySelectorAll(".glossary-tip").forEach((tip) => {
        if (!gBtn || tip.id !== gBtn.getAttribute("data-glossary-toggle")) {
          tip.classList.add("hidden");
        }
      });
      document.querySelectorAll("button[data-glossary-toggle]").forEach((b) => {
        if (b !== gBtn) b.setAttribute("aria-expanded", "false");
      });
      if (gBtn) {
        e.stopPropagation();
        const tip = document.getElementById(gBtn.getAttribute("data-glossary-toggle"));
        if (tip) {
          const open = tip.classList.contains("hidden");
          tip.classList.toggle("hidden", !open);
          gBtn.setAttribute("aria-expanded", open ? "true" : "false");
        }
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const helpModalEl = document.getElementById("help-modal");
        const helpWasOpen = helpModalEl && !helpModalEl.classList.contains("hidden");
        document.querySelectorAll(".popover-panel, .glossary-tip, #help-modal").forEach((el) => el.classList.add("hidden"));
        document.querySelectorAll("[aria-expanded='true']").forEach((el) => el.setAttribute("aria-expanded", "false"));
        if (helpWasOpen) {
          document.getElementById("help-btn")?.focus();
        }
      }
    });
  }
}

async function refreshShellTelemetry() {
  const statusEl = document.getElementById("telemetry-status");
  const modelEl = document.getElementById("telemetry-model");
  const alertsBody = document.getElementById("alerts-popover-body");
  const alertsCountEl = document.getElementById("alerts-count");
  try {
    const [health, info, peakData] = await Promise.all([
      getHealth(),
      getModelInfo().catch(() => null),
      getPeakLoadAnalytics({ elevated_threshold: 0.65, critical_threshold: 0.85 }).catch(() => null),
    ]);
    if (statusEl) {
      const ok = Boolean(health.database_connected);
      statusEl.textContent = ok ? "Online (MySQL)" : health.status === "healthy" ? "API Online (DB Offline)" : "Degraded";
      statusEl.className = ok ? "text-green" : "text-red";
    }
    if (modelEl && info && info.model_name) modelEl.textContent = `Calibrated ${info.model_name}`;
    if (alertsBody && peakData && peakData.high_demand_alerts) {
      const total = peakData.high_demand_alerts.length;
      const list = peakData.high_demand_alerts.slice(0, 4);
      if (alertsCountEl) {
        alertsCountEl.textContent = String(total);
        alertsCountEl.classList.toggle("hidden", total === 0);
      }
      alertsBody.innerHTML = list.length
        ? `<div class="text-muted" style="font-size:13px;">Showing top ${list.length} of ${total} busy evenings</div>` +
          list
            .map(
              (a) =>
                `<div style="display:flex;justify-content:space-between;align-items:center;background:var(--bg);padding:8px 10px;border-radius:8px;border:1px solid var(--border-subtle);"><div><strong class="mono-ts" style="color:var(--text);">${escapeHtml(a.date)}</strong><div style="font-size:14px;">Evening peak: ${Number(a.peak_period_kwh).toFixed(2)} kWh</div></div>${createStatusBadge("Poor", "High")}</div>`
            )
            .join("")
        : "<p>No busy evening alerts recorded.</p>";
    }
  } catch {
    if (statusEl) {
      statusEl.textContent = "Offline";
      statusEl.className = "text-red";
    }
    if (alertsBody) alertsBody.innerHTML = "<p>Cannot connect to the data server. Make sure it is running and click Refresh data.</p>";
  }
}

/* ---------------- Safe Actions: Confirm Modal, Undo Toast, Friendly Errors ---------------- */

function confirmPlainAction({ title, message, confirmLabel = "Yes, delete", cancelLabel = "Cancel", destructive = true }) {
  return new Promise((resolve) => {
    const modal = document.getElementById("confirm-modal");
    const box = document.getElementById("confirm-dialog-box");
    if (!modal || !box) {
      resolve(window.confirm(`${title}\n\n${message}`));
      return;
    }
    box.innerHTML = `
      <h2 style="font-size:20px;font-weight:800;color:var(--text);">${escapeHtml(title)}</h2>
      <p style="font-size:16px;color:var(--text-2);margin-top:10px;line-height:1.5;">${escapeHtml(message)}</p>
      <div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;margin-top:20px;">
        <button type="button" id="confirm-cancel-btn" class="btn btn-secondary">${escapeHtml(cancelLabel)}</button>
        <button type="button" id="confirm-ok-btn" class="btn ${destructive ? "btn-danger" : "btn-primary"}">${escapeHtml(confirmLabel)}</button>
      </div>`;
    modal.classList.remove("hidden");

    const cancelBtn = document.getElementById("confirm-cancel-btn");
    const okBtn = document.getElementById("confirm-ok-btn");
    const finish = (val) => {
      modal.classList.add("hidden");
      document.removeEventListener("keydown", onEsc);
      resolve(val);
    };
    const onEsc = (e) => {
      if (e.key === "Escape") finish(false);
    };
    document.addEventListener("keydown", onEsc);
    cancelBtn.focus();
    cancelBtn.addEventListener("click", () => finish(false));
    okBtn.addEventListener("click", () => finish(true));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) finish(false);
    }, { once: true });
  });
}

function showUndoToast({ message, onUndo = null, undoLabel = "Undo", nextLabel = "", nextHref = "", durationMs = 9500 }) {
  const stack = document.getElementById("toast-stack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = "undo-toast";
  el.setAttribute("role", "status");
  el.innerHTML = `
    <div style="flex:1;min-width:190px;">
      <strong style="font-size:15px;color:var(--text);">${escapeHtml(message)}</strong>
      ${nextLabel && nextHref ? `<div style="margin-top:4px;"><a href="${escapeHtml(nextHref)}" style="font-size:14px;font-weight:700;color:var(--actual);text-decoration:underline;">${escapeHtml(nextLabel)} &rarr;</a></div>` : ""}
    </div>
    <div style="display:flex;align-items:center;gap:8px;">
      ${typeof onUndo === "function" ? `<button type="button" class="btn btn-tint btn-sm toast-undo-btn">${escapeHtml(undoLabel)}</button>` : ""}
      <button type="button" class="btn btn-secondary btn-sm toast-close-btn" aria-label="Dismiss notification">Close</button>
    </div>`;
  stack.appendChild(el);
  const timer = setTimeout(() => el.remove(), Math.max(8500, durationMs));
  const undoBtn = el.querySelector(".toast-undo-btn");
  if (undoBtn && typeof onUndo === "function") {
    undoBtn.addEventListener("click", async () => {
      clearTimeout(timer);
      undoBtn.disabled = true;
      undoBtn.textContent = "Undoing...";
      try {
        await onUndo();
      } finally {
        el.remove();
      }
    });
  }
  const closeBtn = el.querySelector(".toast-close-btn");
  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      clearTimeout(timer);
      el.remove();
    });
  }
}

function showActionConfirmation({ message, nextLabel = "", nextHref = "" }) {
  showUndoToast({ message, nextLabel, nextHref, durationMs: 8500 });
}

function savePendingUndo(key, payload) {
  try {
    sessionStorage.setItem(`peaksignal_undo_${key}`, JSON.stringify(payload));
  } catch (_e) {
    // Ignore storage quota errors
  }
}

function readPendingUndo(key) {
  try {
    const raw = sessionStorage.getItem(`peaksignal_undo_${key}`);
    return raw ? JSON.parse(raw) : null;
  } catch (_e) {
    return null;
  }
}

function clearPendingUndo(key) {
  try {
    sessionStorage.removeItem(`peaksignal_undo_${key}`);
  } catch (_e) {
    // Ignore storage errors
  }
}

function formatFriendlyError(err) {
  const raw = typeof err === "string" ? err : (err && err.message) || String(err || "");
  if (/network|failed to fetch|timed out|offline/i.test(raw)) {
    return "Could not reach the forecast service. Check that the local app server is running and press Try again.";
  }
  if (/403|forbidden|analyst/i.test(raw)) {
    return "Changes are locked in Analyst view. Switch 'Viewing as' at the top right to Manager (can edit).";
  }
  if (/humidity/i.test(raw)) {
    return "Humidity should be between 0% and 100%. Try 75%.";
  }
  if (/temp|temperature/i.test(raw)) {
    return "Temperature looks out of range. Try a normal UK temperature between -10 and 35 degrees C.";
  }
  if (/capacity|limit/i.test(raw)) {
    return "Please enter a kilowatt limit greater than zero (for example 50).";
  }
  if (/household|empty/i.test(raw)) {
    return "Please pick at least one home before saving this group.";
  }
  return "Something went wrong with that request. Check your numbers and try again.";
}

/* ---------------- 5-Step Guided Tour (Skippable & Re-openable from Help) ---------------- */

function renderTourBannerIfNeeded(forceStep = null) {
  const slot = document.getElementById("tour-slot");
  if (!slot) return;
  const pageFile = getCurrentPageFile();
  const isHome = pageFile === "index.html";
  const dismissed = localStorage.getItem("peaksignal_tour_done") === "1";

  // Only show unobtrusive 1-click prompt on first visit to Home unless actively opened via Help
  if (forceStep === null && (dismissed || !isHome)) {
    slot.innerHTML = "";
    return;
  }

  const activeIdx = forceStep === null ? Number(sessionStorage.getItem("peaksignal_tour_step") || "-1") : forceStep;
  if (activeIdx < 0) {
    slot.innerHTML = `
      <div class="tour-banner">
        <div>
          <strong style="font-size:16px;color:var(--text);">New here? Take a quick 5-step guide tour</strong>
          <p class="text-muted" style="font-size:15px;margin-top:2px;">Learn where to check your 50 kilowatt (kW) limit, view top homes, test weather what-ifs, and print reports.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="tour-skip-btn" class="btn btn-secondary btn-sm">Skip</button>
          <button type="button" id="tour-begin-btn" class="btn btn-tint btn-sm">Start 5-step tour</button>
        </div>
      </div>`;
    document.getElementById("tour-skip-btn")?.addEventListener("click", () => {
      localStorage.setItem("peaksignal_tour_done", "1");
      sessionStorage.removeItem("peaksignal_tour_step");
      slot.innerHTML = "";
    });
    document.getElementById("tour-begin-btn")?.addEventListener("click", () => renderTourBannerIfNeeded(0));
    return;
  }

  const step = TOUR_STEPS[Math.min(TOUR_STEPS.length - 1, Math.max(0, activeIdx))];
  const isLast = activeIdx >= TOUR_STEPS.length - 1;
  slot.innerHTML = `
    <div class="tour-banner" role="region" aria-label="Guided tour step">
      <div style="flex:1;min-width:260px;">
        <span class="badge badge-neutral">${escapeHtml(step.title)}</span>
        <p style="font-size:16px;color:var(--text);margin-top:8px;">${escapeHtml(step.text)}</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <a href="${escapeHtml(step.href)}" class="btn btn-secondary btn-sm">Open ${escapeHtml(step.page.split(" ")[0])}</a>
        ${activeIdx > 0 ? `<button type="button" id="tour-prev-btn" class="btn btn-secondary btn-sm">Back</button>` : ""}
        <button type="button" id="tour-skip-btn" class="btn btn-secondary btn-sm">Skip</button>
        <button type="button" id="tour-next-btn" class="btn btn-tint btn-sm">${isLast ? "Finish tour" : "Next step"}</button>
      </div>
    </div>`;

  document.getElementById("tour-skip-btn")?.addEventListener("click", () => {
    localStorage.setItem("peaksignal_tour_done", "1");
    sessionStorage.removeItem("peaksignal_tour_step");
    slot.innerHTML = "";
  });
  document.getElementById("tour-prev-btn")?.addEventListener("click", () => {
    const prev = Math.max(0, activeIdx - 1);
    sessionStorage.setItem("peaksignal_tour_step", String(prev));
    renderTourBannerIfNeeded(prev);
  });
  document.getElementById("tour-next-btn")?.addEventListener("click", () => {
    if (isLast) {
      localStorage.setItem("peaksignal_tour_done", "1");
      sessionStorage.removeItem("peaksignal_tour_step");
      slot.innerHTML = "";
      showActionConfirmation({ message: "Tour complete. You can open it again anytime from Help." });
    } else {
      const next = activeIdx + 1;
      sessionStorage.setItem("peaksignal_tour_step", String(next));
      renderTourBannerIfNeeded(next);
    }
  });
}

function startFirstRunTour(fromHelp = false) {
  if (fromHelp) {
    sessionStorage.setItem("peaksignal_tour_step", "0");
    renderTourBannerIfNeeded(0);
  } else {
    renderTourBannerIfNeeded(null);
  }
}

/* ---------------- Reusable Component Builders ---------------- */

function createCardHtml({ title, subtitle, kicker, icon = "", actionHtml = "", bodyHtml, extraClass = "", primary = false }) {
  const headerNeeded = title || subtitle || kicker || actionHtml;
  const headerHtml = headerNeeded
    ? `<div class="card-header">
         <div class="card-title-group">
           ${icon ? `<span class="card-icon-semantic">${getIconSvg(icon)}</span>` : ""}
           <div>
             ${kicker ? `<p class="card-kicker">${escapeHtml(kicker)}</p>` : ""}
             ${title ? `<h2 class="card-title">${title}</h2>` : ""}
             ${subtitle ? `<p class="card-subtitle" style="font-size:15px;">${subtitle}</p>` : ""}
           </div>
         </div>
         ${actionHtml ? `<div>${actionHtml}</div>` : ""}
       </div>`
    : "";
  return `<section class="card print-card ${primary ? "card-primary" : ""} ${extraClass}">${headerHtml}<div style="flex:1;display:flex;flex-direction:column;">${bodyHtml}</div></section>`;
}

function createKpiCardHtml({ title, value, unit = "", subtitle = "", statusBadgeHtml = "", deltaHtml = "", glossaryKey = "" }) {
  const tip = glossaryKey ? ` ${createGlossaryTip(glossaryKey)}` : "";
  return `
    <div class="kpi-card print-card">
      <div class="kpi-top">
        <span class="kpi-label" style="font-size:14px;">${escapeHtml(title)}${tip}</span>
        ${statusBadgeHtml}
      </div>
      <div class="kpi-value-row">
        <span class="kpi-value tabular-nums">${escapeHtml(value)}</span>
        ${unit ? `<span class="kpi-unit">${escapeHtml(unit)}</span>` : ""}
      </div>
      ${deltaHtml ? `<div style="margin-top:6px;font-size:14px;">${deltaHtml}</div>` : ""}
      ${subtitle ? `<div class="kpi-footer" style="font-size:14px;">${escapeHtml(subtitle)}</div>` : ""}
    </div>`;
}

function createStatusBadge(status, label) {
  const text = label || status || "Normal";
  const norm = String(status || "Neutral").toLowerCase();
  let cls = "badge-neutral";
  let icon = "info";
  if (["good", "normal", "online", "ok"].includes(norm)) {
    cls = "badge-good";
    icon = "check";
  } else if (["watch", "elevated", "peak", "warning", "getting close"].includes(norm)) {
    cls = "badge-watch";
    icon = "alert";
  } else if (["poor", "critical", "offline", "exceeded", "over limit", "high"].includes(norm)) {
    cls = "badge-poor";
    icon = "alert";
  } else if (norm === "forecast") {
    cls = "badge-forecast";
    icon = "trend";
  }
  return `<span class="badge ${cls}" style="font-size:14px;">${getIconSvg(icon)}<span>${escapeHtml(text)}</span></span>`;
}

function createChartLegendHtml(items) {
  const spans = (items || [])
    .map((item) => {
      if (item.kind === "actual") return `<span class="legend-item"><span class="swatch-solid"></span><span>${escapeHtml(item.label)}</span></span>`;
      if (item.kind === "forecast") return `<span class="legend-item"><span class="swatch-dashed"></span><span>${escapeHtml(item.label)}</span></span>`;
      if (item.kind === "compare") return `<span class="legend-item"><span class="swatch-dotted"></span><span>${escapeHtml(item.label)}</span></span>`;
      if (item.kind === "baseline") return `<span class="legend-item"><span class="swatch-baseline"></span><span>${escapeHtml(item.label)}</span></span>`;
      return `<span class="legend-item"><span class="swatch-box" style="background:${item.tokenVar || "var(--tint)"};"></span><span>${escapeHtml(item.label)}</span></span>`;
    })
    .join("");
  return `<div class="chart-legend-custom">${spans}</div>`;
}

function createChartCardHtml({
  title,
  subtitle = "",
  actionHtml = "",
  canvasId,
  chartBoxClass = "",
  legendHtml = "",
  caption = "",
  primary = false,
  extraClass = "",
}) {
  const captionId = `${canvasId}-caption`;
  return createCardHtml({
    title,
    subtitle,
    actionHtml,
    primary,
    extraClass,
    bodyHtml: `
      <div class="chart-box ${chartBoxClass}">
        <canvas id="${escapeHtml(canvasId)}" role="img" aria-label="${escapeHtml(String(title).replace(/<[^>]+>/g, ""))}" aria-describedby="${caption ? escapeHtml(captionId) : ""}"></canvas>
      </div>
      ${legendHtml}
      ${caption ? `<p id="${escapeHtml(captionId)}" class="chart-caption">${escapeHtml(caption)}</p>` : ""}
    `,
  });
}

function createInsightTileHtml({ label, value, detail = "" }) {
  return `
    <div class="insight-tile">
      <div class="text-muted" style="font-size:14px;font-weight:600;">${escapeHtml(label)}</div>
      <div class="kpi-value tabular-nums" style="font-size:22px;margin-top:4px;">${escapeHtml(value)}</div>
      ${detail ? `<div class="text-muted" style="font-size:14px;margin-top:4px;">${escapeHtml(detail)}</div>` : ""}
    </div>`;
}

function createFormFieldHtml({ labelHtml, inputHtml, helper = "" }) {
  return `
    <div>
      <label class="field-label">${labelHtml}</label>
      ${inputHtml}
      ${helper ? `<p class="field-helper">${escapeHtml(helper)}</p>` : ""}
    </div>`;
}

function createFormGroupHtml({ title, bodyHtml }) {
  return `
    <fieldset class="form-group">
      <legend class="form-group-title" style="padding:0 6px;">${escapeHtml(title)}</legend>
      ${bodyHtml}
    </fieldset>`;
}

function createEmptyStateHtml({ title, message, actionHtml = "" }) {
  return `
    <div class="empty-state">
      <p style="font-size:17px;font-weight:700;color:var(--text);">${escapeHtml(title)}</p>
      <p style="max-width:480px;font-size:16px;color:var(--text-2);">${escapeHtml(message)}</p>
      ${actionHtml}
    </div>`;
}

function createSegmentedControlHtml({ id, items, activeValue, label = "View options" }) {
  const btns = items
    .map((item) => {
      if (item.href) {
        return `<a class="segmented-btn" href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a>`;
      }
      const isActive = String(item.value) === String(activeValue);
      return `<button type="button" class="segmented-btn ${isActive ? "active" : ""}" aria-pressed="${isActive}" data-seg-val="${escapeHtml(item.value)}">${escapeHtml(item.label)}</button>`;
    })
    .join("");
  return `<div id="${escapeHtml(id)}" class="segmented" role="group" aria-label="${escapeHtml(label)}">${btns}</div>`;
}

function createScenarioCardHtml({ title, desc, attrName, attrVal, active = false, tag = "" }) {
  return `
    <button type="button" class="scenario-card ${active ? "active" : ""}" ${attrName}="${escapeHtml(attrVal)}" aria-pressed="${active}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;">
        <strong style="font-size:15px;color:var(--text);">${escapeHtml(title)}</strong>
        ${active ? `<span aria-hidden="true" style="color:var(--actual);font-weight:800;">&#10003;</span>` : ""}
      </div>
      ${desc ? `<span style="font-size:14px;color:var(--text-2);margin-top:6px;">${escapeHtml(desc)}</span>` : ""}
      ${tag ? `<div style="margin-top:8px;">${tag}</div>` : ""}
    </button>`;
}

function createProvenanceFooterHtml({
  dataset = "UKPN / UCI London Smart Meter Trial (180 homes, 1,576,800 hourly readings)",
  windowText = "Train Jan–Oct 2013; test period Nov–Dec 2013",
  modelText = "Next-day LightGBM forecast",
  calibrationText = "October hourly adjustment",
} = {}) {
  const text = isSimpleMode()
    ? `Source: 2013 London smart-meter trial (180 homes) · Test period: Nov–Dec 2013`
    : `${dataset} · ${windowText} · ${modelText} · ${calibrationText}`;
  return `
    <footer class="provenance-footer no-print">
      <span><strong>${isSimpleMode() ? "Data source" : "Provenance"}:</strong> ${escapeHtml(text)}</span>
    </footer>`;
}

function showLoading(container, message = "Loading your home electricity numbers...") {
  container.innerHTML = `<div class="state-card"><div class="spinner" aria-hidden="true"></div><p class="text-muted" style="font-size:16px;font-weight:500;">${escapeHtml(message)}</p></div>`;
}

function showError(container, message, onRetry) {
  const retryId = `retry-btn-${Date.now()}`;
  const friendly = formatFriendlyError(message);
  container.innerHTML = `
    <div class="state-card error">
      <div style="color:var(--poor);">${getIconSvg("alert")}</div>
      <div>
        <p style="font-size:17px;font-weight:700;color:var(--text);">Could not load this screen</p>
        <p class="text-muted" style="max-width:520px;font-size:16px;margin-top:4px;">${escapeHtml(friendly)}</p>
      </div>
      ${onRetry ? `<button type="button" id="${retryId}" class="btn btn-secondary">Try again</button>` : ""}
    </div>`;
  if (onRetry) {
    const btn = document.getElementById(retryId);
    if (btn) btn.addEventListener("click", onRetry);
  }
}

function classifyDemand(kwh, elevatedThreshold = 0.65, criticalThreshold = 0.85) {
  const t = typeof getClarityTokens === "function" ? getClarityTokens() : {};
  if (kwh >= criticalThreshold) return { label: "Very busy", detailedLabel: "Critical", status: "Poor", color: t.poor || "", textClass: "text-red" };
  if (kwh >= elevatedThreshold) return { label: "Busy", detailedLabel: "Elevated", status: "Watch", color: t.watch || "", textClass: "text-amber" };
  return { label: "Normal", detailedLabel: "Normal", status: "Good", color: t.good || "", textClass: "text-green" };
}

function downloadCsv(filename, rows) {
  if (!rows || !rows.length) return;
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.join(","),
    ...rows.map((row) =>
      headers
        .map((h) => {
          const val = row[h] === null || row[h] === undefined ? "" : String(row[h]);
          return val.includes(",") || val.includes('"') || val.includes("\n") ? `"${val.replace(/"/g, '""')}"` : val;
        })
        .join(",")
    ),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
