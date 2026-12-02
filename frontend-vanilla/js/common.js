/**
 * PeakSignal Shared UI Helpers & Navigation Shell (Clarity Design System)
 * Module: js/common.js
 *
 * Preserves all shell element IDs and public helper signatures while providing:
 * - Clarity top navigation, Colour Key popover, functional alerts count badge
 * - Glossary "?" tooltips (9 required technical terms)
 * - Reusable KPI card, Status badge (icon + word), Chart card + provenance footer,
 *   Chart legend, Insight tile, Form field/group, Empty state, Segmented control,
 *   Scenario card, and CSV download helper.
 *
 * Zero hardcoded hex literals permitted in this file.
 */

const TOP_TABS = [
  { id: "overview", label: "Overview", href: "index.html", pages: ["index.html"] },
  { id: "portfolio", label: "Portfolio", href: "portfolio.html", pages: ["portfolio.html"] },
  { id: "forecast", label: "Forecast", href: "forecast.html", pages: ["forecast.html"] },
  { id: "simulator", label: "Simulator", href: "simulator.html", pages: ["simulator.html"] },
  {
    id: "analysis",
    label: "Analysis",
    href: "explorer.html",
    pages: ["explorer.html", "peak-load.html", "model-insights.html"],
    subTabs: [
      { href: "explorer.html", label: "Demand Explorer" },
      { href: "peak-load.html", label: "Peak Load Thresholds" },
      { href: "model-insights.html", label: "Model Insights & Benchmarks" },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    href: "reports.html",
    pages: ["reports.html", "history.html", "about.html"],
    subTabs: [
      { href: "reports.html", label: "Exportable CSV & PDF Reports" },
      { href: "history.html", label: "Prediction History Ledger" },
      { href: "about.html", label: "Architecture & Methodology" },
    ],
  },
];

const GLOSSARY_TERMS = {
  lag: "Past electricity consumption from at least 24 hours earlier (yesterday, 2 days ago, 7 days ago), preventing same-day data leakage.",
  ToU: "Time-of-Use tariff where per-kWh pricing changes by time of day (higher during evening peak, lower overnight).",
  ACORN: "A Classification of Residential Neighbourhoods: UK demographic segmentation (Affluent vs Comfortable households).",
  "coincident peak": "Combined power draw (kW) of all portfolio households measured at the exact same hour, rather than summing separate individual peaks.",
  headroom: "Remaining capacity margin between allocated capacity (C) and coincident peak draw (P): H = C - P.",
  WAPE: "Weighted Absolute Percentage Error: sum of absolute errors divided by total actual consumption (%), emphasizing high-demand hours.",
  MAC: "Unique anonymous smart-meter identifier assigned to each participating London household (e.g., MAC000010).",
  calibration: "Hourly mean residual correction learned on October validation data to offset winter evening bias.",
  "held-out": "Unseen November-December 2013 test data reserved strictly for final out-of-sample evaluation.",
};

const SVG_ICONS = {
  activity: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/></svg>',
  bell: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  palette: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>',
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
  file: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>',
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

function isPlannerRole() {
  return (localStorage.getItem("peaksignal_role") || "planner") === "planner";
}

function applyRolePermissions() {
  const planner = isPlannerRole();
  document.querySelectorAll("[data-write-action]").forEach((el) => {
    el.disabled = !planner;
    el.title = planner ? "" : "Read-only Analyst mode: switch to Planner to modify data.";
  });
  const banner = document.getElementById("analyst-readonly-banner");
  if (banner) banner.classList.toggle("hidden", planner);
}

/**
 * Render inline "?" glossary tooltip for any required domain term.
 */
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

/**
 * Build the Colour Key popover body explaining all Clarity palette semantics.
 */
function buildColourKeyPopoverHtml() {
  return `
    <div style="border-bottom:1px solid var(--border-subtle);padding-bottom:8px;margin-bottom:10px;">
      <strong style="font-size:13px;">Clarity Colour Key</strong>
      <p class="text-muted" style="font-size:13px;margin-top:2px;">Same encoding across all pages</p>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;">
      <div class="legend-item"><span class="swatch-solid"></span><span><strong>Blue (solid):</strong> Actual measured load &amp; interactive controls</span></div>
      <div class="legend-item"><span class="swatch-dashed"></span><span><strong>Orange (dashed):</strong> Model forecast only</span></div>
      <div class="legend-item"><span class="swatch-dotted"></span><span><strong>Teal (dotted):</strong> Comparison observed series</span></div>
      <div class="legend-item"><span class="swatch-baseline"></span><span><strong>Slate:</strong> Baselines &amp; reference levels</span></div>
      <div style="border-top:1px solid var(--border-subtle);padding-top:8px;display:flex;flex-wrap:wrap;gap:6px;">
        ${createStatusBadge("Good", "Good")}
        ${createStatusBadge("Watch", "Watch")}
        ${createStatusBadge("Poor", "Poor")}
      </div>
      <div style="border-top:1px solid var(--border-subtle);padding-top:8px;">
        <div style="font-weight:600;margin-bottom:4px;">Load-intensity scale</div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="swatch-box" style="background:var(--load-offpeak);" title="Off-peak"></span><span>Off-peak</span>
          <span class="swatch-box" style="background:var(--load-low);" title="Low"></span><span>Low</span>
          <span class="swatch-box" style="background:var(--load-mid);" title="Mid"></span><span>Mid</span>
          <span class="swatch-box" style="background:var(--load-high);" title="High"></span><span>High</span>
          <span class="swatch-box" style="background:var(--load-peak);" title="Peak"></span><span>Peak</span>
        </div>
      </div>
    </div>`;
}

/**
 * Render clean Clarity top navigation, Colour key popover, role switcher,
 * functional alert bell (with count), telemetry popover, and sub-tabs.
 */
function initAppShell(onRoleChange, onRefreshClick) {
  const pageFile = getCurrentPageFile();
  const activeTab = TOP_TABS.find((t) => t.pages.includes(pageFile)) || TOP_TABS[0];
  const shell = document.getElementById("app-shell-header");
  if (!shell) return;

  const role = localStorage.getItem("peaksignal_role") || "planner";
  const navHtml = TOP_TABS.map((t) => {
    const cls = t.id === activeTab.id ? "nav-link active" : "nav-link";
    return `<a class="${cls}" href="${t.href}">${escapeHtml(t.label)}</a>`;
  }).join("");

  const subHtml = activeTab.subTabs
    ? `<div class="subnav-wrap no-print"><div class="subnav" role="navigation" aria-label="Analysis and reports tabs">${activeTab.subTabs
        .map((s) => `<a class="subnav-link ${pageFile === s.href ? "active" : ""}" href="${s.href}">${escapeHtml(s.label)}</a>`)
        .join("")}</div></div>`
    : "";

  shell.innerHTML = `
    <div class="ambient-wave no-print" aria-hidden="true">
      <svg viewBox="0 0 1440 400" fill="none" preserveAspectRatio="none">
        <defs>
          <linearGradient id="clarityWaveGrad" x1="1120" y1="0" x2="1120" y2="390" gradientUnits="userSpaceOnUse">
            <stop offset="0%" style="stop-color:var(--load-offpeak);stop-opacity:0.88;"/>
            <stop offset="55%" style="stop-color:var(--tint);stop-opacity:0.65;"/>
            <stop offset="100%" style="stop-color:var(--bg);stop-opacity:0;"/>
          </linearGradient>
        </defs>
        <path d="M560 320 C760 320 930 78 1130 42 C1285 14 1375 95 1440 52 V400 H560 Z" fill="url(#clarityWaveGrad)"/>
        <path d="M560 320 C760 320 930 78 1130 42 C1285 14 1375 95 1440 52" fill="none" style="stroke:var(--load-low);stroke-opacity:0.55;" stroke-width="1.5"/>
      </svg>
    </div>
    <div class="topbar-wrap no-print">
      <header class="topbar">
        <a class="brand-link" href="index.html">
          <div class="brand-badge">${getIconSvg("activity")}</div>
          <span class="brand-name">PeakSignal</span>
        </a>
        <nav class="topnav" aria-label="Primary navigation">${navHtml}</nav>
        <div class="topbar-actions">
          <div class="popover-wrap" id="colour-key-wrap">
            <button type="button" id="colour-key-btn" class="icon-btn" aria-expanded="false" aria-controls="colour-key-popover">
              ${getIconSvg("palette")}<span>Colour key</span>
            </button>
            <div id="colour-key-popover" class="popover-panel hidden" style="width:330px;">
              ${buildColourKeyPopoverHtml()}
            </div>
          </div>
          <select id="role-switcher" aria-label="Active User Role" class="role-select ${role === "analyst" ? "is-analyst" : ""}">
            <option value="planner" ${role === "planner" ? "selected" : ""}>Planner &middot; can edit</option>
            <option value="analyst" ${role === "analyst" ? "selected" : ""}>Analyst (Read-Only)</option>
          </select>
          <div class="popover-wrap" id="alerts-wrap">
            <button type="button" id="alerts-btn" class="icon-btn" aria-label="Peak demand alerts" aria-expanded="false" aria-controls="alerts-popover">
              ${getIconSvg("bell")}<span id="alerts-count" class="bell-count hidden">0</span>
            </button>
            <div id="alerts-popover" class="popover-panel hidden">
              <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border-subtle);padding-bottom:8px;">
                <strong style="font-size:13px;">UK peak alerts (17:00-19:00)</strong>
                <a href="peak-load.html" style="font-size:13px;font-weight:700;color:var(--actual);">Thresholds &rarr;</a>
              </div>
              <div id="alerts-popover-body" style="margin-top:10px;display:flex;flex-direction:column;gap:8px;font-size:13px;color:var(--text-2);">Loading alerts...</div>
            </div>
          </div>
          <div class="popover-wrap" id="profile-wrap">
            <button type="button" id="profile-btn" class="avatar-btn" aria-label="Workspace telemetry status" aria-expanded="false" aria-controls="profile-popover">V</button>
            <div id="profile-popover" class="popover-panel hidden" style="width:290px;">
              <div style="border-bottom:1px solid var(--border-subtle);padding-bottom:10px;">
                <strong style="font-size:13px;">PeakSignal Day-Ahead Engine</strong>
                <p style="font-size:13px;color:var(--text-2);margin-top:2px;">UK Power Networks Smart Meter Trial</p>
              </div>
              <div id="profile-telemetry-body" style="margin-top:10px;font-size:13px;display:flex;flex-direction:column;gap:6px;">
                <div style="display:flex;justify-content:space-between;"><span class="text-muted">API Status</span><strong id="telemetry-status">Checking...</strong></div>
                <div style="display:flex;justify-content:space-between;"><span class="text-muted">Active Model</span><strong id="telemetry-model">Calibrated LightGBM</strong></div>
              </div>
              <button type="button" id="refresh-telemetry-btn" class="btn btn-tint btn-sm" style="width:100%;margin-top:12px;">Refresh telemetry</button>
            </div>
          </div>
        </div>
      </header>
    </div>
    ${subHtml}
    <div class="subnav-wrap no-print ${role === "analyst" ? "" : "hidden"}" id="analyst-readonly-banner">
      <div class="alert-banner alert-warn">
        ${getIconSvg("alert")}
        <span><strong>Analyst mode (read-only):</strong> Create, edit, and delete actions are disabled in the UI and return HTTP 403 from the API.</span>
      </div>
    </div>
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

  function closeAllPopovers() {
    [keyPop, alertsPop, profilePop].forEach((p) => p && p.classList.add("hidden"));
    [keyBtn, alertsBtn, profileBtn].forEach((b) => b && b.setAttribute("aria-expanded", "false"));
  }

  roleSelect.addEventListener("change", (e) => {
    const newRole = e.target.value;
    localStorage.setItem("peaksignal_role", newRole);
    localStorage.setItem("peaksignal_user_id", newRole === "analyst" ? "2" : "1");
    roleSelect.classList.toggle("is-analyst", newRole === "analyst");
    applyRolePermissions();
    if (typeof onRoleChange === "function") onRoleChange(newRole);
  });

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

  refreshBtn.addEventListener("click", () => {
    closeAllPopovers();
    refreshShellTelemetry();
    if (typeof onRefreshClick === "function") onRefreshClick();
  });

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
        document.querySelectorAll(".popover-panel, .glossary-tip").forEach((el) => el.classList.add("hidden"));
        document.querySelectorAll("[aria-expanded='true']").forEach((el) => el.setAttribute("aria-expanded", "false"));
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
      const ok = Boolean(health.database_connected || (health.status === "healthy" && health.model_loaded));
      statusEl.textContent = health.database_connected ? "Connected (MySQL 8)" : ok ? "Connected (SQLite)" : "Degraded";
      statusEl.className = ok ? "text-green" : "text-red";
    }
    if (modelEl && info && info.model_name) modelEl.textContent = `Calibrated ${info.model_name}`;
    if (alertsBody && peakData && peakData.high_demand_alerts) {
      const list = peakData.high_demand_alerts.slice(0, 4);
      if (alertsCountEl) {
        alertsCountEl.textContent = String(peakData.high_demand_alerts.length);
        alertsCountEl.classList.toggle("hidden", peakData.high_demand_alerts.length === 0);
      }
      alertsBody.innerHTML = list.length
        ? list.map((a) => `<div style="display:flex;justify-content:space-between;align-items:center;background:var(--bg);padding:8px 10px;border-radius:8px;border:1px solid var(--border-subtle);"><div><strong class="mono-ts" style="color:var(--text);">${escapeHtml(a.date)}</strong><div style="font-size:13px;">Peak avg: ${Number(a.peak_period_kwh).toFixed(3)} kWh</div></div>${createStatusBadge(a.severity)}</div>`).join("")
        : "<p>No critical peak alerts recorded.</p>";
    }
  } catch {
    if (statusEl) {
      statusEl.textContent = "Offline";
      statusEl.className = "text-red";
    }
    if (alertsBody) alertsBody.innerHTML = "<p>Backend offline.</p>";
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
             ${subtitle ? `<p class="card-subtitle">${subtitle}</p>` : ""}
           </div>
         </div>
         ${actionHtml ? `<div>${actionHtml}</div>` : ""}
       </div>`
    : "";
  return `<section class="card print-card ${primary ? "card-primary" : ""} ${extraClass}">${headerHtml}<div style="flex:1;display:flex;flex-direction:column;">${bodyHtml}</div></section>`;
}

function createKpiCardHtml({ title, value, unit = "", subtitle = "", statusBadgeHtml = "", deltaHtml = "", glossaryKey = "" }) {
  const titleMarkup = glossaryKey ? createGlossaryTip(glossaryKey, title) : escapeHtml(title);
  const footerParts = [deltaHtml, subtitle ? `<span>${escapeHtml(subtitle)}</span>` : ""].filter(Boolean).join("");
  return `
    <div class="kpi-card print-card">
      <div>
        <div class="kpi-top">
          <p class="kpi-label">${titleMarkup}</p>
          ${statusBadgeHtml}
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value tabular-nums">${escapeHtml(value)}</span>
          ${unit ? `<span class="kpi-unit">${escapeHtml(unit)}</span>` : ""}
        </div>
      </div>
      ${footerParts ? `<div class="kpi-footer">${footerParts}</div>` : ""}
    </div>`;
}

function createStatusBadge(status, label) {
  const text = label || status;
  const map = {
    Good: { cls: "badge-good", icon: "check" },
    Normal: { cls: "badge-good", icon: "check" },
    Online: { cls: "badge-good", icon: "check" },
    Sufficient: { cls: "badge-good", icon: "check" },
    Watch: { cls: "badge-watch", icon: "alert" },
    Elevated: { cls: "badge-watch", icon: "alert" },
    Peak: { cls: "badge-watch", icon: "alert" },
    "Limited Headroom": { cls: "badge-watch", icon: "alert" },
    Poor: { cls: "badge-poor", icon: "alert" },
    Critical: { cls: "badge-poor", icon: "alert" },
    Offline: { cls: "badge-poor", icon: "alert" },
    Exceeded: { cls: "badge-poor", icon: "alert" },
    Forecast: { cls: "badge-forecast", icon: "trend" },
  };
  const cfg = map[status] || { cls: "badge-neutral", icon: "info" };
  return `<span class="badge ${cfg.cls}">${getIconSvg(cfg.icon)}<span>${escapeHtml(text)}</span></span>`;
}

function createChartLegendHtml(items) {
  return `<div class="chart-legend-custom">${items
    .map((item) => {
      if (item.kind === "actual") return `<span class="legend-item"><span class="swatch-solid"></span><span>${escapeHtml(item.label)}</span></span>`;
      if (item.kind === "forecast") return `<span class="legend-item"><span class="swatch-dashed"></span><span>${escapeHtml(item.label)}</span></span>`;
      if (item.kind === "compare") return `<span class="legend-item"><span class="swatch-dotted"></span><span>${escapeHtml(item.label)}</span></span>`;
      if (item.kind === "baseline") return `<span class="legend-item"><span class="swatch-baseline"></span><span>${escapeHtml(item.label)}</span></span>`;
      return `<span class="legend-item"><span class="swatch-box" style="background:${item.tokenVar || "var(--tint)"};"></span><span>${escapeHtml(item.label)}</span></span>`;
    })
    .join("")}</div>`;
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
  return createCardHtml({
    title,
    subtitle,
    actionHtml,
    primary,
    extraClass,
    bodyHtml: `
      <div class="chart-box ${chartBoxClass}"><canvas id="${escapeHtml(canvasId)}"></canvas></div>
      ${legendHtml}
      ${caption ? `<p class="chart-caption">${escapeHtml(caption)}</p>` : ""}`,
  });
}

function createInsightTileHtml({ label, value, detail = "" }) {
  return `
    <div class="insight-tile">
      <div style="font-size:13px;font-weight:600;color:var(--text-2);">${escapeHtml(label)}</div>
      <div class="font-display tabular-nums" style="font-size:20px;font-weight:800;margin-top:4px;color:var(--text);">${escapeHtml(value)}</div>
      ${detail ? `<div style="font-size:13px;color:var(--text-2);margin-top:4px;">${escapeHtml(detail)}</div>` : ""}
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
      <legend class="form-group-title">${escapeHtml(title)}</legend>
      ${bodyHtml}
    </fieldset>`;
}

function createEmptyStateHtml({ title, message, actionHtml = "" }) {
  return `
    <div class="empty-state">
      <p style="font-size:15px;font-weight:700;color:var(--text);">${escapeHtml(title)}</p>
      <p style="max-width:480px;font-size:13px;color:var(--text-2);">${escapeHtml(message)}</p>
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
        <strong style="font-size:13px;color:var(--text);">${escapeHtml(title)}</strong>
        ${active ? `<span aria-hidden="true" style="color:var(--actual);font-weight:800;">&#10003;</span>` : ""}
      </div>
      ${desc ? `<span style="font-size:13px;color:var(--text-2);margin-top:6px;">${escapeHtml(desc)}</span>` : ""}
      ${tag ? `<div style="margin-top:8px;">${tag}</div>` : ""}
    </button>`;
}

function createProvenanceFooterHtml({
  dataset = "UCI / UKPN London Smart Meter Trial (180 households, 1,576,800 hourly readings)",
  windowText = "Train Jan-Oct 2013; held-out test Nov-Dec 2013",
  modelText = "Day-ahead LightGBM (lags >= 24h)",
  calibrationText = "October hourly residual calibration",
} = {}) {
  return `
    <footer class="provenance-footer no-print">
      <span><strong>Provenance:</strong> ${escapeHtml(dataset)} &middot; ${escapeHtml(windowText)} &middot; ${escapeHtml(modelText)} &middot; ${escapeHtml(calibrationText)}</span>
    </footer>`;
}

function showLoading(container, message = "Loading PeakSignal telemetry...") {
  container.innerHTML = `<div class="state-card"><div class="spinner" aria-hidden="true"></div><p class="text-muted" style="font-size:14px;font-weight:500;">${escapeHtml(message)}</p></div>`;
}

function showError(container, message, onRetry) {
  const retryId = `retry-btn-${Date.now()}`;
  container.innerHTML = `
    <div class="state-card error">
      <div style="color:var(--poor);">${getIconSvg("alert")}</div>
      <div>
        <p style="font-size:15px;font-weight:700;color:var(--text);">Telemetry request failed</p>
        <p class="text-muted" style="max-width:520px;font-size:13px;margin-top:4px;">${escapeHtml(message)}</p>
      </div>
      ${onRetry ? `<button type="button" id="${retryId}" class="btn btn-secondary btn-sm">Retry request</button>` : ""}
    </div>`;
  if (onRetry) {
    const btn = document.getElementById(retryId);
    if (btn) btn.addEventListener("click", onRetry);
  }
}

function classifyDemand(kwh, elevatedThreshold = 0.65, criticalThreshold = 0.85) {
  const t = typeof getClarityTokens === "function" ? getClarityTokens() : {};
  if (kwh >= criticalThreshold) return { label: "Critical", status: "Poor", color: t.poor || "", textClass: "text-red" };
  if (kwh >= elevatedThreshold) return { label: "Elevated", status: "Watch", color: t.watch || "", textClass: "text-amber" };
  return { label: "Normal", status: "Good", color: t.good || "", textClass: "text-green" };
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
