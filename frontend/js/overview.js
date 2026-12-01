/**
 * PeakSignal Overview Page
 * Module: js/overview.js
 *
 * Fetches overview analytics, portfolio insights, and capacity adequacy,
 * then renders the hero day-ahead forecast chart, WAPE ring gauge, 24h bar chart,
 * and monitored portfolio capacity strip.
 */

const overviewState = {
  data: null,
  portfolio: null,
  capacity: null,
  horizonHours: 72,
  heroChart: null,
  hourlyChart: null,
};

async function loadOverviewPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Loading historical telemetry & day-ahead test-window predictions...");
  try {
    const [ovRes, portRes, capRes] = await Promise.allSettled([
      getOverviewAnalytics(),
      getPortfolioInsights(),
      getCapacityAdequacy(),
    ]);
    if (ovRes.status !== "fulfilled") throw ovRes.reason;
    overviewState.data = ovRes.value;
    overviewState.portfolio = portRes.status === "fulfilled" ? portRes.value : null;
    overviewState.capacity = capRes.status === "fulfilled" ? capRes.value : null;
    renderOverviewPage();
  } catch (err) {
    showError(root, extractApiError(err), loadOverviewPage);
  }
}

function renderOverviewPage() {
  const root = document.getElementById("page-root");
  const { data, portfolio, capacity } = overviewState;
  const kpis = data.kpis;

  root.innerHTML = `
    <div class="page-stack">
      ${buildHeroBannerHtml()}
      ${buildHeroChartCardHtml()}
      <div class="grid-12">
        ${buildDayAheadCardHtml(kpis)}
        ${buildWapeGaugeCardHtml(kpis)}
        ${buildHourlyCardHtml()}
      </div>
      ${portfolio ? buildPortfolioStripHtml(portfolio, capacity) : ""}
    </div>
  `;

  bindHorizonButtons();
  renderHeroChart();
  renderHourlyBarChart();
  applyRolePermissions();
}

function buildHeroBannerHtml() {
  return `
    <div class="hero-row" style="padding-top:8px;">
      <div>
        <p class="hero-kicker">UK POWER NETWORKS SMART METER TRIAL</p>
        <h1 class="hero-title" style="margin-top:6px;">Feeder Demand &amp; Day-Ahead Horizon Telemetry</h1>
        <p class="hero-sub" style="margin-top:4px;">Real-time load monitoring and day-ahead demand forecasting using calibrated LightGBM.</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:12px;">
        <a href="simulator.html" class="btn btn-secondary">${getIconSvg("sliders")} Scenario Simulator</a>
        <a href="forecast.html" class="btn btn-primary">${getIconSvg("zap")} Predict Household Hour</a>
      </div>
    </div>`;
}

function buildHeroChartCardHtml() {
  const buttons = [24, 48, 72].map((h) => {
    const cls = overviewState.horizonHours === h ? "pill-btn active" : "pill-btn";
    return `<button type="button" class="${cls}" data-horizon="${h}">${h} Hours</button>`;
  }).join("");

  return `
    <section class="card card-hero print-card">
      <div class="card-header">
        <div class="card-title-group">
          <div class="card-icon-box">${getIconSvg("trend")}</div>
          <div>
            <h2 class="card-title">Actual vs. Calibrated LightGBM Day-Ahead Forecast</h2>
            <p class="card-subtitle">December 2013 held-out test window (MAC000010)</p>
          </div>
        </div>
        <div class="pill-group" id="horizon-controls">
          ${buttons}
          <a href="explorer.html" class="pill-btn">${getIconSvg("calendar")} Custom</a>
        </div>
      </div>
      <div class="chart-box"><canvas id="overview-hero-chart"></canvas></div>
    </section>`;
}

function buildDayAheadCardHtml(kpis) {
  const positive = kpis.demand_change_pct >= 0;
  const sign = positive ? "+" : "";
  return `
    <div class="card print-card col-span-3" style="display:flex;flex-direction:column;justify-content:space-between;">
      <div>
        <div class="kpi-top">
          <div class="kpi-icon-sm">${getIconSvg("calendar")}</div>
          <h3 style="font-size:15px;font-weight:700;">Day-Ahead Forecast</h3>
        </div>
        <div class="kpi-value-row" style="margin-top:24px;">
          <span class="kpi-value tabular-nums" style="font-size:38px;">${Number(kpis.next_hour_forecast_kwh).toFixed(3)}</span>
          <span class="kpi-unit">kWh</span>
        </div>
      </div>
      <div style="margin-top:24px;">
        <span class="badge ${positive ? "badge-normal" : "badge-elevated"} tabular-nums">
          ${sign}${Number(kpis.demand_change_pct).toFixed(1)}% vs prior hour
        </span>
      </div>
    </div>`;
}

function buildWapeGaugeCardHtml(kpis) {
  return `
    <div class="card print-card col-span-5">
      <h3 style="font-size:15px;font-weight:700;">Peak-Period WAPE</h3>
      <div style="margin-top:16px;display:flex;flex-wrap:wrap;align-items:center;gap:24px;">
        <div style="position:relative;width:136px;height:136px;flex-shrink:0;">
          <svg viewBox="0 0 120 120" style="width:100%;height:100%;transform:rotate(-90deg);">
            <circle cx="60" cy="60" r="48" fill="none" stroke="#EFEAFF" stroke-width="11"/>
            <circle cx="60" cy="60" r="48" fill="none" stroke="#5E2AE5" stroke-width="11" stroke-linecap="round" stroke-dasharray="301.59" stroke-dashoffset="170"/>
          </svg>
          <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;">
            <span class="font-display tabular-nums" style="font-size:22px;font-weight:800;">5.74%</span>
            <span class="text-muted" style="font-size:11px;font-weight:600;">WAPE</span>
          </div>
        </div>
        <div class="divider-list" style="flex:1;min-width:190px;font-size:12px;">
          <div style="display:flex;justify-content:space-between;padding:8px 0;"><span class="text-muted">Trial Mean Baseline</span><strong class="font-mono">${Number(kpis.dataset_mean_kwh).toFixed(4)} kWh</strong></div>
          <div style="display:flex;justify-content:space-between;padding:8px 0;"><span class="text-muted">Households</span><strong class="font-mono">${kpis.dataset_households}</strong></div>
          <div style="display:flex;justify-content:space-between;padding:8px 0;"><span class="text-muted">Observations</span><strong class="font-mono">${Number(kpis.dataset_rows).toLocaleString()}</strong></div>
          <div style="display:flex;justify-content:space-between;padding:8px 0;"><span class="text-muted">Model</span><strong>Calibrated LightGBM</strong></div>
        </div>
      </div>
    </div>`;
}

function buildHourlyCardHtml() {
  return `
    <div class="card print-card col-span-4">
      <div class="kpi-top" style="margin-bottom:12px;">
        <div class="kpi-icon-sm">${getIconSvg("chart")}</div>
        <h3 style="font-size:15px;font-weight:700;">Demand by Hour (Daily Avg)</h3>
      </div>
      <div class="chart-box chart-box-sm"><canvas id="overview-hourly-chart"></canvas></div>
    </div>`;
}

function buildPortfolioStripHtml(portfolio, capacity) {
  const capHtml = capacity ? buildCapacityAdequacyHtml(capacity) : "";
  return `
    <section class="page-stack" style="padding-top:12px;border-top:1px solid var(--border-card);">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <p class="hero-kicker">RESIDENTIAL MANAGER</p>
          <h2 style="font-size:20px;font-weight:800;margin-top:2px;">Monitored Portfolio Capacity</h2>
        </div>
        <a href="portfolio.html" class="btn btn-tint btn-sm">${getIconSvg("users")} Manage Household Portfolio (${portfolio.monitored_households} / ${portfolio.total_available}) &rarr;</a>
      </div>
      <div class="grid-4">
        ${createKpiCardHtml({ title: "Monitored Households", value: String(portfolio.monitored_households), unit: `/ ${portfolio.total_available}`, subtitle: `${portfolio.coverage_pct}% of total trial`, icon: "home", accentColor: "purple" })}
        ${createKpiCardHtml({ title: "Est. Aggregate Peak", value: Number(portfolio.est_aggregate_peak_kwh).toFixed(1), unit: "kWh", subtitle: "5:00-8:00 PM peak demand", icon: "zap", accentColor: "amber" })}
        ${createKpiCardHtml({ title: "Portfolio Coverage", value: String(portfolio.coverage_pct), unit: "%", subtitle: portfolio.portfolio_name, icon: "users", accentColor: "green" })}
        ${createKpiCardHtml({ title: "Per-Household Peak Avg", value: Number(portfolio.per_hh_peak_avg_kwh).toFixed(3), unit: "kWh", subtitle: "Per meter peak load", icon: "trend", accentColor: "blue" })}
      </div>
      ${capHtml}
    </section>`;
}

function buildCapacityAdequacyHtml(cap) {
  const barColor = cap.status === "Exceeded" ? "#EF4444" : cap.status === "Limited Headroom" ? "#F59E0B" : "#22C55E";
  const pct = Math.min(Number(cap.utilization_pct), 100);
  const alertsHtml = (cap.alerts || []).map((a) => `<div class="alert-banner alert-warn" style="margin-top:10px;">${getIconSvg("alert")}<span>${escapeHtml(typeof a === "string" ? a : a.message)}</span></div>`).join("");

  return createCardHtml({
    title: "Capacity Adequacy",
    subtitle: cap.portfolio_name,
    icon: "gauge",
    actionHtml: createStatusBadge(cap.status),
    bodyHtml: `
      <div class="grid-4" style="gap:12px;margin-bottom:16px;">
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;font-weight:600;">Allocated Capacity</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(cap.allocated_capacity_kw).toFixed(1)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;font-weight:600;">Coincident Peak</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(cap.coincident_peak_kw).toFixed(2)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;font-weight:600;">Remaining Headroom</span><p class="font-display tabular-nums ${cap.headroom_kw < 0 ? "text-red" : ""}" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(cap.headroom_kw).toFixed(2)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;font-weight:600;">Utilization</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(cap.utilization_pct).toFixed(1)} %</p></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:600;color:var(--text-muted);margin-bottom:6px;">
        <span>Capacity Utilization</span>
        <span>${Number(cap.utilization_pct).toFixed(1)}% of ${Number(cap.allocated_capacity_kw).toFixed(0)} kW</span>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${barColor};"></div></div>
      ${alertsHtml}
    `,
  });
}

function bindHorizonButtons() {
  const wrap = document.getElementById("horizon-controls");
  if (!wrap) return;
  wrap.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-horizon]");
    if (!btn) return;
    overviewState.horizonHours = Number(btn.getAttribute("data-horizon"));
    wrap.querySelectorAll("button[data-horizon]").forEach((b) => {
      b.classList.toggle("active", Number(b.getAttribute("data-horizon")) === overviewState.horizonHours);
    });
    renderHeroChart();
  });
}

function renderHeroChart() {
  const canvas = document.getElementById("overview-hero-chart");
  if (!canvas || !overviewState.data) return;
  if (overviewState.heroChart) overviewState.heroChart.destroy();

  const slice = overviewState.data.actual_vs_predicted.slice(-overviewState.horizonHours);
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 260);
  grad.addColorStop(0, "rgba(109, 40, 217, 0.28)");
  grad.addColorStop(1, "rgba(196, 181, 253, 0.02)");

  overviewState.heroChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: slice.map((r) => r.label),
      datasets: [
        { label: "Actual Load (kWh)", data: slice.map((r) => r.actual_kwh), borderColor: "#31109F", backgroundColor: grad, fill: true, tension: 0.35, pointRadius: 0, borderWidth: 2.3 },
        { label: "Day-Ahead Forecast (LightGBM)", data: slice.map((r) => r.predicted_kwh), borderColor: "#7C3AED", borderDash: [5, 5], fill: false, tension: 0.35, pointRadius: 0, borderWidth: 2.2 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "bottom" } },
      scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { beginAtZero: true } },
    },
  });
}

function renderHourlyBarChart() {
  const canvas = document.getElementById("overview-hourly-chart");
  if (!canvas || !overviewState.data) return;
  if (overviewState.hourlyChart) overviewState.hourlyChart.destroy();

  const dist = overviewState.data.hourly_distribution;
  overviewState.hourlyChart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: dist.map((d) => d.label),
      datasets: [{
        label: "Daily Avg Demand (kWh)",
        data: dist.map((d) => d.mean_kwh),
        backgroundColor: dist.map((d) => (d.is_peak ? "#5E2AE5" : "#B794F4")),
        borderRadius: 5,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { ticks: { maxTicksLimit: 6 } }, y: { beginAtZero: true } },
    },
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadOverviewPage);
  loadOverviewPage();
});
