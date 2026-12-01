/**
 * PeakSignal Shared UI Helpers & Navigation Shell
 * Module: js/common.js
 *
 * Renders the top navigation bar, sub-tabs, role switcher (planner/analyst),
 * alert & telemetry popovers, reusable KPI/Card builders, loading/error states,
 * status badges, and CSV download helper.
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

const SVG_ICONS = {
  activity: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/></svg>',
  bell: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  zap: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>',
  chart: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>',
  trend: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>',
  home: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  users: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  gauge: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>',
  sliders: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/></svg>',
  alert: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  shield: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>',
  calendar: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>',
  history: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>',
  file: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>',
};

function getIconSvg(name) {
  return SVG_ICONS[name] || SVG_ICONS.activity;
}

/**
 * Escape untrusted strings before inserting into HTML templates.
 */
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

/**
 * Enable or disable write buttons tagged with [data-write-action] based on active role.
 */
function applyRolePermissions() {
  const planner = isPlannerRole();
  document.querySelectorAll("[data-write-action]").forEach((el) => {
    el.disabled = !planner;
    el.title = planner ? "" : "Read-only Analyst mode: switch to Planner to modify data.";
  });
  const banner = document.getElementById("analyst-readonly-banner");
  if (banner) {
    banner.classList.toggle("hidden", planner);
  }
}

/**
 * Build the ambient lavender wave, top navbar, role selector, popovers, and sub-tabs.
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
    ? `<div class="subnav-wrap no-print"><div class="subnav">${activeTab.subTabs
        .map((s) => `<a class="subnav-link ${pageFile === s.href ? "active" : ""}" href="${s.href}">${escapeHtml(s.label)}</a>`)
        .join("")}</div></div>`
    : "";

  shell.innerHTML = `
    <div class="ambient-wave no-print" aria-hidden="true">
      <svg viewBox="0 0 1440 420" fill="none" preserveAspectRatio="none">
        <path d="M720 310C900 310 990 85 1150 55C1280 30 1370 115 1440 75V420H720V310Z" fill="url(#lavenderWaveGrad)"/>
        <defs>
          <linearGradient id="lavenderWaveGrad" x1="1150" y1="40" x2="1150" y2="390" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#E6DEFF" stop-opacity="0.72"/>
            <stop offset="65%" stop-color="#EFEAFF" stop-opacity="0.4"/>
            <stop offset="100%" stop-color="#FAF9FE" stop-opacity="0"/>
          </linearGradient>
        </defs>
      </svg>
    </div>
    <header class="topbar no-print">
      <a class="brand-link" href="index.html">
        <div class="brand-badge">${getIconSvg("activity")}</div>
        <span class="brand-name">PeakSignal</span>
      </a>
      <nav class="topnav">${navHtml}</nav>
      <div class="topbar-actions">
        <select id="role-switcher" aria-label="Active User Role" class="role-select ${role === "analyst" ? "is-analyst" : ""}">
          <option value="planner" ${role === "planner" ? "selected" : ""}>Planner (Full CRUD)</option>
          <option value="analyst" ${role === "analyst" ? "selected" : ""}>Analyst (Read-Only)</option>
        </select>
        <div class="popover-wrap" id="alerts-wrap">
          <button type="button" id="alerts-btn" class="icon-btn" aria-label="Peak demand alerts">
            ${getIconSvg("bell")}<span class="bell-dot"></span>
          </button>
          <div id="alerts-popover" class="popover-panel hidden">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border-divider);padding-bottom:8px;">
              <strong style="font-size:12px;">Evening Peak Alerts (17:00-19:00)</strong>
              <a href="peak-load.html" style="font-size:12px;font-weight:700;color:var(--primary);">Thresholds &rarr;</a>
            </div>
            <div id="alerts-popover-body" style="margin-top:10px;display:flex;flex-direction:column;gap:8px;font-size:12px;color:var(--text-muted);">Loading alerts...</div>
          </div>
        </div>
        <div class="popover-wrap" id="profile-wrap">
          <button type="button" id="profile-btn" class="avatar-btn" aria-label="Workspace telemetry status">V</button>
          <div id="profile-popover" class="popover-panel hidden" style="width:280px;">
            <div style="border-bottom:1px solid var(--border-divider);padding-bottom:10px;">
              <strong style="font-size:12px;">PeakSignal Day-Ahead Engine</strong>
              <p style="font-size:11px;color:var(--text-muted);margin-top:2px;">UK Power Networks Smart Meter Trial</p>
            </div>
            <div id="profile-telemetry-body" style="margin-top:10px;font-size:12px;display:flex;flex-direction:column;gap:6px;">
              <div style="display:flex;justify-content:space-between;"><span class="text-muted">API Status</span><strong id="telemetry-status">Checking...</strong></div>
              <div style="display:flex;justify-content:space-between;"><span class="text-muted">Active Model</span><strong id="telemetry-model">Calibrated LightGBM</strong></div>
            </div>
            <button type="button" id="refresh-telemetry-btn" class="btn btn-tint btn-sm" style="width:100%;margin-top:12px;">Refresh Telemetry</button>
          </div>
        </div>
      </div>
    </header>
    ${subHtml}
    <div class="subnav-wrap no-print ${role === "analyst" ? "" : "hidden"}" id="analyst-readonly-banner">
      <div class="alert-banner alert-warn">
        ${getIconSvg("alert")}
        <span><strong>Analyst Mode (Read-Only):</strong> Create, update, and delete actions are disabled in the UI and return HTTP 403 from the API.</span>
      </div>
    </div>
  `;

  bindShellEvents(onRoleChange, onRefreshClick);
  refreshShellTelemetry();
}

function bindShellEvents(onRoleChange, onRefreshClick) {
  const roleSelect = document.getElementById("role-switcher");
  const alertsBtn = document.getElementById("alerts-btn");
  const profileBtn = document.getElementById("profile-btn");
  const alertsPop = document.getElementById("alerts-popover");
  const profilePop = document.getElementById("profile-popover");
  const refreshBtn = document.getElementById("refresh-telemetry-btn");

  roleSelect.addEventListener("change", (e) => {
    const newRole = e.target.value;
    localStorage.setItem("peaksignal_role", newRole);
    localStorage.setItem("peaksignal_user_id", newRole === "analyst" ? "2" : "1");
    roleSelect.classList.toggle("is-analyst", newRole === "analyst");
    applyRolePermissions();
    if (typeof onRoleChange === "function") onRoleChange(newRole);
  });

  alertsBtn.addEventListener("click", () => {
    alertsPop.classList.toggle("hidden");
    profilePop.classList.add("hidden");
  });

  profileBtn.addEventListener("click", () => {
    profilePop.classList.toggle("hidden");
    alertsPop.classList.add("hidden");
  });

  refreshBtn.addEventListener("click", () => {
    profilePop.classList.add("hidden");
    refreshShellTelemetry();
    if (typeof onRefreshClick === "function") onRefreshClick();
  });

  document.addEventListener("click", (e) => {
    const aWrap = document.getElementById("alerts-wrap");
    const pWrap = document.getElementById("profile-wrap");
    if (aWrap && !aWrap.contains(e.target)) alertsPop.classList.add("hidden");
    if (pWrap && !pWrap.contains(e.target)) profilePop.classList.add("hidden");
  });
}

async function refreshShellTelemetry() {
  const statusEl = document.getElementById("telemetry-status");
  const modelEl = document.getElementById("telemetry-model");
  const alertsBody = document.getElementById("alerts-popover-body");
  try {
    const [health, info, peakData] = await Promise.all([
      getHealth(),
      getModelInfo().catch(() => null),
      getPeakLoadAnalytics({ elevated_threshold: 0.65, critical_threshold: 0.85 }).catch(() => null),
    ]);
    if (statusEl) {
      statusEl.textContent = health.database_connected ? "Connected (MySQL 8)" : "Degraded";
      statusEl.className = health.database_connected ? "text-green" : "text-red";
    }
    if (modelEl && info && info.model_name) modelEl.textContent = `Calibrated ${info.model_name}`;
    if (alertsBody && peakData && peakData.high_demand_alerts) {
      const list = peakData.high_demand_alerts.slice(0, 4);
      alertsBody.innerHTML = list.length
        ? list.map((a) => `<div style="display:flex;justify-content:space-between;align-items:center;background:var(--bg-page);padding:8px 10px;border-radius:10px;"><div><strong class="font-mono" style="color:var(--text-main);">${escapeHtml(a.date)}</strong><div style="font-size:11px;">Peak Avg: ${Number(a.peak_period_kwh).toFixed(3)} kWh</div></div>${createStatusBadge(a.severity)}</div>`).join("")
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

/* ---------------- Reusable UI Component Builders ---------------- */
function createCardHtml({ title, subtitle, kicker, icon, actionHtml, bodyHtml, extraClass = "" }) {
  const headerNeeded = title || subtitle || kicker || actionHtml || icon;
  const headerHtml = headerNeeded
    ? `<div class="card-header">
         <div class="card-title-group">
           ${icon ? `<div class="card-icon-box">${getIconSvg(icon)}</div>` : ""}
           <div>
             ${kicker ? `<p class="card-kicker">${escapeHtml(kicker)}</p>` : ""}
             ${title ? `<h2 class="card-title">${escapeHtml(title)}</h2>` : ""}
             ${subtitle ? `<p class="card-subtitle">${escapeHtml(subtitle)}</p>` : ""}
           </div>
         </div>
         ${actionHtml ? `<div>${actionHtml}</div>` : ""}
       </div>`
    : "";
  return `<section class="card print-card ${extraClass}">${headerHtml}<div>${bodyHtml}</div></section>`;
}

function createKpiCardHtml({ title, value, unit = "", subtitle = "", icon = "", accentColor = "", trend = null }) {
  const toneMap = { amber: "text-amber", red: "text-red", green: "text-green", purple: "text-purple", blue: "text-purple", cyan: "text-purple" };
  const toneClass = toneMap[accentColor] || "";
  const trendHtml = trend
    ? `<span class="badge ${trend.positive ? "badge-normal" : "badge-elevated"} tabular-nums">${escapeHtml(trend.value)}</span>`
    : "";
  const footerHtml = subtitle || trend
    ? `<div class="kpi-footer">${trendHtml}<span>${escapeHtml(subtitle)}</span></div>`
    : "";

  return `
    <div class="kpi-card print-card">
      <div>
        <div class="kpi-top">
          ${icon ? `<div class="kpi-icon-sm">${getIconSvg(icon)}</div>` : ""}
          <p class="kpi-label">${escapeHtml(title)}</p>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value tabular-nums ${toneClass}">${escapeHtml(value)}</span>
          ${unit ? `<span class="kpi-unit">${escapeHtml(unit)}</span>` : ""}
        </div>
      </div>
      ${footerHtml}
    </div>`;
}

function createStatusBadge(status, label) {
  const text = label || status;
  const clsMap = {
    Critical: "badge-critical",
    Offline: "badge-offline",
    Exceeded: "badge-exceeded",
    Elevated: "badge-elevated",
    Peak: "badge-peak",
    "Limited Headroom": "badge-warning",
    Normal: "badge-normal",
    Online: "badge-online",
    Sufficient: "badge-sufficient",
  };
  return `<span class="badge ${clsMap[status] || "badge-offpeak"}">${escapeHtml(text)}</span>`;
}

function showLoading(container, message = "Loading PeakSignal telemetry...") {
  container.innerHTML = `<div class="state-card"><div class="spinner"></div><p class="text-muted" style="font-size:14px;font-weight:500;">${escapeHtml(message)}</p></div>`;
}

function showError(container, message, onRetry) {
  const retryId = `retry-btn-${Date.now()}`;
  container.innerHTML = `
    <div class="state-card error">
      <div style="color:var(--red-text);">${getIconSvg("alert")}</div>
      <div>
        <p style="font-size:14px;font-weight:700;">Telemetry Request Failed</p>
        <p class="text-muted" style="max-width:520px;font-size:12px;margin-top:4px;">${escapeHtml(message)}</p>
      </div>
      ${onRetry ? `<button type="button" id="${retryId}" class="btn btn-secondary btn-sm">Retry Request</button>` : ""}
    </div>`;
  if (onRetry) {
    const btn = document.getElementById(retryId);
    if (btn) btn.addEventListener("click", onRetry);
  }
}

function classifyDemand(kwh, elevatedThreshold = 0.65, criticalThreshold = 0.85) {
  if (kwh >= criticalThreshold) return { label: "Critical", color: "#DC2626", textClass: "text-red" };
  if (kwh >= elevatedThreshold) return { label: "Elevated", color: "#D97706", textClass: "text-amber" };
  return { label: "Normal", color: "#15803D", textClass: "text-green" };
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
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
