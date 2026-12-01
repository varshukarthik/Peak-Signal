/**
 * PeakSignal Peak Load Thresholds Page
 * Module: js/peak-load.js
 *
 * Calibrates Elevated/Critical kWh thresholds, plots 24h diurnal risk and
 * 30-day evening stress charts, and lists top coincident peak contributors
 * and high-demand alerts.
 */

const peakState = {
  elevated: 0.65,
  critical: 0.85,
  data: null,
  contributors: null,
  hourlyChart: null,
  dailyChart: null,
};

async function loadPeakLoadPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Calculating peak load thresholds & evening feeder stress...");
  try {
    const [peakData, contribData] = await Promise.all([
      getPeakLoadAnalytics({ elevated_threshold: peakState.elevated, critical_threshold: Math.max(peakState.critical, peakState.elevated + 0.05) }),
      getPeakContributors().catch(() => null),
    ]);
    peakState.data = peakData;
    peakState.contributors = contribData;
    renderPeakLoadPage();
  } catch (err) {
    showError(root, extractApiError(err), loadPeakLoadPage);
  }
}

function renderPeakLoadPage() {
  const root = document.getElementById("page-root");
  const s = peakState.data.summary;
  root.innerHTML = `
    <div class="page-stack">
      ${buildThresholdControlsHtml()}
      <div class="grid-4">
        ${createKpiCardHtml({ title: "Peak Hour Avg", value: Number(s.peak_hour_avg_kwh).toFixed(3), unit: "kWh", subtitle: `Peak at ${String(s.peak_hour).padStart(2, "0")}:00`, icon: "zap", accentColor: "purple" })}
        ${createKpiCardHtml({ title: "Lowest Baseload Avg", value: Number(s.lowest_hour_avg_kwh).toFixed(3), unit: "kWh", subtitle: `Min at ${String(s.lowest_hour).padStart(2, "0")}:00`, icon: "trend", accentColor: "green" })}
        ${createKpiCardHtml({ title: "Critical Stress Days", value: String(s.critical_days_count), subtitle: `>= ${s.critical_threshold.toFixed(2)} kWh threshold`, icon: "alert", accentColor: "red" })}
        ${createKpiCardHtml({ title: "Single Meter Max", value: Number(s.single_meter_max_kwh).toFixed(2), unit: "kWh", subtitle: `${s.elevated_days_count} elevated days`, icon: "gauge", accentColor: "amber" })}
      </div>
      <div class="grid-2">
        ${createCardHtml({ title: "24-Hour Diurnal Risk Profile", subtitle: "Color-coded by Normal / Elevated / Critical thresholds", icon: "chart", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="peak-hourly-chart"></canvas></div>` })}
        ${createCardHtml({ title: "Recent 30-Day Evening Peak (17:00-19:00)", subtitle: "Daily winter peak-period kWh against configured limits", icon: "chart", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="peak-daily-chart"></canvas></div>` })}
      </div>
      ${buildContributorsCard()}
      ${buildAlertsTableCard()}
    </div>
  `;
  bindPeakEvents();
  renderPeakCharts();
  applyRolePermissions();
}

function buildThresholdControlsHtml() {
  return createCardHtml({
    title: "Peak Load & Configurable Alert Thresholds",
    subtitle: "Calibrate Elevated and Critical kWh/household thresholds to classify 24-hour diurnal risk",
    icon: "sliders",
    actionHtml: `<button type="button" id="recalc-peak-btn" class="btn btn-primary btn-sm">Recalculate Alerts</button>`,
    bodyHtml: `
      <div class="grid-2" style="gap:20px;">
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;"><span>Elevated Load Threshold</span><strong id="elev-val-label" class="font-mono text-purple">${peakState.elevated.toFixed(2)} kWh</strong></div>
          <input id="elev-slider" type="range" min="0.35" max="1.00" step="0.05" value="${peakState.elevated}" />
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;"><span>Critical Stress Threshold</span><strong id="crit-val-label" class="font-mono text-red">${peakState.critical.toFixed(2)} kWh</strong></div>
          <input id="crit-slider" type="range" min="0.50" max="1.40" step="0.05" value="${peakState.critical}" />
        </div>
      </div>`,
  });
}

function buildContributorsCard() {
  const c = peakState.contributors;
  if (!c || !c.contributors || !c.contributors.length) return "";
  const rows = c.contributors.map((row) => `
    <tr>
      <td class="font-mono">#${row.rank}</td>
      <td class="font-mono" style="font-weight:700;">${escapeHtml(row.household_id)}</td>
      <td>${escapeHtml(row.acorn_group)}</td>
      <td>${escapeHtml(row.tariff)}</td>
      <td class="num">${Number(row.peak_draw_kw).toFixed(3)} kW</td>
      <td class="num">${Number(row.portfolio_peak_share_pct).toFixed(2)}%</td>
      <td class="num">${Number(row.peak_to_average_ratio).toFixed(2)}x</td>
    </tr>`).join("");

  return createCardHtml({
    title: `Top Coincident Peak Contributors (${c.portfolio_name})`,
    subtitle: `Ranked evening peak contributors across ${c.total_households} monitored households`,
    icon: "users",
    bodyHtml: `<div class="table-wrap"><table class="data-table"><thead><tr><th>Rank</th><th>Household ID</th><th>ACORN</th><th>Tariff</th><th class="num">Peak Draw</th><th class="num">Portfolio Share</th><th class="num">Peak/Avg</th></tr></thead><tbody>${rows}</tbody></table></div>`,
  });
}

function buildAlertsTableCard() {
  const alerts = peakState.data.high_demand_alerts || [];
  const rows = alerts.map((a) => `
    <tr>
      <td class="font-mono" style="font-weight:600;">${escapeHtml(a.date)}</td>
      <td class="num">${Number(a.peak_period_kwh).toFixed(4)} kWh</td>
      <td class="num">${Number(a.daily_mean_kwh).toFixed(4)} kWh</td>
      <td>${createStatusBadge(a.severity)}</td>
    </tr>`).join("");

  return createCardHtml({
    title: "High-Demand Evening Stress Events",
    subtitle: "Top days exceeding Elevated or Critical peak-period thresholds",
    icon: "alert",
    bodyHtml: `<div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th class="num">Peak Period Avg</th><th class="num">24h Mean</th><th>Severity</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="text-muted">No events exceed threshold.</td></tr>'}</tbody></table></div>`,
  });
}

function bindPeakEvents() {
  document.getElementById("elev-slider").addEventListener("input", (e) => {
    peakState.elevated = Number(e.target.value);
    document.getElementById("elev-val-label").textContent = `${peakState.elevated.toFixed(2)} kWh`;
  });
  document.getElementById("crit-slider").addEventListener("input", (e) => {
    peakState.critical = Number(e.target.value);
    document.getElementById("crit-val-label").textContent = `${peakState.critical.toFixed(2)} kWh`;
  });
  document.getElementById("recalc-peak-btn").addEventListener("click", loadPeakLoadPage);
}

function statusBarColor(status) {
  if (status === "Critical") return "#DC2626";
  if (status === "Elevated") return "#5E2AE5";
  return "#C4B5FD";
}

function renderPeakCharts() {
  const d = peakState.data;
  if (peakState.hourlyChart) peakState.hourlyChart.destroy();
  peakState.hourlyChart = new Chart(document.getElementById("peak-hourly-chart").getContext("2d"), {
    type: "bar",
    data: {
      labels: d.hourly_profile.map((x) => x.label),
      datasets: [{ label: "Hourly Mean kWh", data: d.hourly_profile.map((x) => x.mean_kwh), backgroundColor: d.hourly_profile.map((x) => statusBarColor(x.status)), borderRadius: 5 }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
  });

  if (peakState.dailyChart) peakState.dailyChart.destroy();
  peakState.dailyChart = new Chart(document.getElementById("peak-daily-chart").getContext("2d"), {
    type: "bar",
    data: {
      labels: d.daily_peaks_recent.map((x) => x.date),
      datasets: [{ label: "Evening Peak kWh", data: d.daily_peaks_recent.map((x) => x.peak_period_kwh), backgroundColor: d.daily_peaks_recent.map((x) => statusBarColor(x.status)), borderRadius: 4 }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadPeakLoadPage);
  loadPeakLoadPage();
});
