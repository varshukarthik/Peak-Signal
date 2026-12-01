/**
 * PeakSignal Historical Demand Explorer Page
 * Module: js/explorer.js
 *
 * Slices 2013 smart-meter aggregations by date, tariff, and ACORN segment,
 * renders 4 Chart.js visualizations, a 7x24 heatmap grid, and individual
 * household diurnal comparison against the active portfolio.
 */

const explorerState = {
  startDate: "2013-01-01",
  endDate: "2013-12-31",
  tariff: "all",
  acorn: "all",
  data: null,
  portfolioHouseholds: [],
  selectedHousehold: "",
  hhSearch: "",
  hhProfile: null,
  charts: {},
};

async function initExplorerPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Querying MySQL historical smart-meter aggregations...");
  try {
    const [expData, port] = await Promise.all([
      getExplorerAnalytics({ start_date: explorerState.startDate, end_date: explorerState.endDate, tariff: explorerState.tariff, acorn: explorerState.acorn }),
      getPortfolio().catch(() => ({ household_ids: [] })),
    ]);
    explorerState.data = expData;
    explorerState.portfolioHouseholds = port.household_ids || [];
    if (!explorerState.selectedHousehold && explorerState.portfolioHouseholds.length) {
      explorerState.selectedHousehold = explorerState.portfolioHouseholds[0];
      explorerState.hhProfile = await getHouseholdDemandProfile(explorerState.selectedHousehold).catch(() => null);
    }
    renderExplorerPage();
  } catch (err) {
    showError(root, extractApiError(err), initExplorerPage);
  }
}

function renderExplorerPage() {
  const root = document.getElementById("page-root");
  const d = explorerState.data;
  const insightsHtml = (d.insights || []).map((i) => `<li style="padding:4px 0;font-size:12px;">&bull; ${escapeHtml(i)}</li>`).join("");

  root.innerHTML = `
    <div class="page-stack">
      ${buildFilterCardHtml()}
      <div class="grid-2">
        ${createCardHtml({ title: "24-Hour Diurnal Load Curve", subtitle: "Mean hourly demand (kWh/household)", icon: "trend", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="exp-hourly-chart"></canvas></div>` })}
        ${createCardHtml({ title: "Weekday vs. Weekend Profile", subtitle: "Morning ramp shift on non-working days", icon: "chart", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="exp-wdwe-chart"></canvas></div>` })}
        ${createCardHtml({ title: "Daily Mean Trajectory", subtitle: "Seasonal winter heating trend across 2013", icon: "trend", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="exp-daily-chart"></canvas></div>` })}
        ${createCardHtml({ title: "Monthly Average Consumption", subtitle: "Mean kWh per household by month", icon: "chart", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="exp-monthly-chart"></canvas></div>` })}
      </div>
      ${createCardHtml({ title: "7 x 24 Day-of-Week & Hour Heatmap (kWh)", subtitle: "Darker violet cells highlight evening peak stress", icon: "chart", bodyHtml: buildHeatmapHtml(d.heatmap || []) })}
      ${createCardHtml({ title: "Slice Insights", icon: "sliders", bodyHtml: `<ul>${insightsHtml}</ul>` })}
      ${buildHouseholdSectionHtml()}
    </div>
  `;

  bindExplorerEvents();
  renderAllExplorerCharts();
  applyRolePermissions();
}

function buildFilterCardHtml() {
  return createCardHtml({
    title: "Historical Demand Explorer (2013 Trial)",
    subtitle: "Slice 1,576,800 hourly smart-meter readings by date window, Time-of-Use tariff, and ACORN segment",
    icon: "sliders",
    actionHtml: `<button type="button" id="exp-reset-btn" class="btn btn-secondary btn-sm">Reset Filters</button>`,
    bodyHtml: `
      <div class="grid-4" style="gap:12px;align-items:end;">
        <div><label class="field-label">Start Date</label><input id="exp-start" type="date" class="input-control" value="${explorerState.startDate}" /></div>
        <div><label class="field-label">End Date</label><input id="exp-end" type="date" class="input-control" value="${explorerState.endDate}" /></div>
        <div>
          <label class="field-label">Tariff Contract</label>
          <select id="exp-tariff" class="select-control">
            <option value="all" ${explorerState.tariff === "all" ? "selected" : ""}>All Tariffs</option>
            <option value="tou" ${explorerState.tariff === "tou" ? "selected" : ""}>Dynamic ToU</option>
            <option value="flat" ${explorerState.tariff === "flat" ? "selected" : ""}>Standard Flat</option>
          </select>
        </div>
        <div>
          <label class="field-label">ACORN Segment</label>
          <div style="display:flex;gap:8px;">
            <select id="exp-acorn" class="select-control">
              <option value="all" ${explorerState.acorn === "all" ? "selected" : ""}>All Segments</option>
              <option value="Affluent" ${explorerState.acorn === "Affluent" ? "selected" : ""}>Affluent</option>
              <option value="Comfortable" ${explorerState.acorn === "Comfortable" ? "selected" : ""}>Comfortable</option>
            </select>
            <button type="button" id="exp-apply-btn" class="btn btn-primary btn-sm">Apply</button>
          </div>
        </div>
      </div>`,
  });
}

function buildHeatmapHtml(cells) {
  if (!cells.length) return `<p class="text-muted">No heatmap data.</p>`;
  const vals = cells.map((c) => c.mean_kwh);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const map = new Map(cells.map((c) => [`${c.dayofweek}-${c.hour}`, c.mean_kwh]));

  let html = `<div class="table-wrap"><div class="heatmap-grid"><div></div>`;
  for (let h = 0; h < 24; h++) html += `<div style="text-align:center;font-weight:700;color:var(--text-muted);">${String(h).padStart(2, "0")}</div>`;
  days.forEach((day, dIdx) => {
    html += `<div style="font-weight:700;display:flex;align-items:center;">${day}</div>`;
    for (let h = 0; h < 24; h++) {
      const v = map.get(`${dIdx}-${h}`) || 0;
      const ratio = max > min ? (v - min) / (max - min) : 0;
      const bg = ratio > 0.8 ? "#5E2AE5" : ratio > 0.6 ? "#7C3AED" : ratio > 0.4 ? "#A78BFA" : ratio > 0.2 ? "#DDD6FE" : "#F3F0FF";
      const fg = ratio > 0.4 ? "#FFFFFF" : "#31109F";
      html += `<div class="heatmap-cell" style="background:${bg};color:${fg};" title="${day} ${h}:00 — ${v.toFixed(3)} kWh">${v.toFixed(2)}</div>`;
    }
  });
  return html + `</div></div>`;
}

function buildHouseholdSectionHtml() {
  if (!explorerState.portfolioHouseholds.length) return "";
  const q = explorerState.hhSearch.toLowerCase();
  const opts = explorerState.portfolioHouseholds
    .filter((id) => !q || id.toLowerCase().includes(q))
    .map((id) => `<option value="${escapeHtml(id)}" ${id === explorerState.selectedHousehold ? "selected" : ""}>${escapeHtml(id)}</option>`)
    .join("");
  const p = explorerState.hhProfile;
  const profHtml = p && p.found
    ? `<div class="grid-4" style="gap:10px;margin:14px 0;">
         <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Daily Mean</span><p class="font-mono" style="font-weight:800;">${Number(p.stats.daily_mean_kwh).toFixed(3)} kWh</p></div>
         <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Peak Hour Mean</span><p class="font-mono text-purple" style="font-weight:800;">${Number(p.stats.peak_kwh).toFixed(3)} kWh</p></div>
         <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Peak-to-Mean</span><p class="font-mono" style="font-weight:800;">${p.stats.peak_to_mean_ratio}x</p></div>
         <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Segment / Tariff</span><p style="font-weight:700;font-size:12px;">${escapeHtml(p.acorn_group)} &middot; ${escapeHtml(p.tariff)}</p></div>
       </div>
       <div class="chart-box chart-box-md"><canvas id="exp-hh-chart"></canvas></div>`
    : `<p class="text-muted" style="margin-top:12px;">Select a household to inspect its 24-hour profile.</p>`;

  return createCardHtml({
    title: "Individual Household Demand Profile",
    subtitle: "Compare one monitored household's 24-hour curve against the active portfolio mean",
    icon: "home",
    bodyHtml: `
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:end;">
        <div style="width:190px;"><label class="field-label">Search ID</label><input id="exp-hh-search" class="input-control" placeholder="Search MAC..." value="${escapeHtml(explorerState.hhSearch)}" /></div>
        <div style="flex:1;min-width:200px;"><label class="field-label">Household (${explorerState.portfolioHouseholds.length} in portfolio)</label><select id="exp-hh-select" class="select-control">${opts}</select></div>
        <button type="button" id="exp-hh-load-btn" class="btn btn-primary btn-sm">Load Profile</button>
      </div>
      ${profHtml}`,
  });
}

function bindExplorerEvents() {
  document.getElementById("exp-apply-btn").addEventListener("click", () => {
    explorerState.startDate = document.getElementById("exp-start").value;
    explorerState.endDate = document.getElementById("exp-end").value;
    explorerState.tariff = document.getElementById("exp-tariff").value;
    explorerState.acorn = document.getElementById("exp-acorn").value;
    initExplorerPage();
  });
  document.getElementById("exp-reset-btn").addEventListener("click", () => {
    explorerState.startDate = "2013-01-01";
    explorerState.endDate = "2013-12-31";
    explorerState.tariff = "all";
    explorerState.acorn = "all";
    initExplorerPage();
  });
  const hhSearch = document.getElementById("exp-hh-search");
  if (hhSearch) {
    hhSearch.addEventListener("input", (e) => { explorerState.hhSearch = e.target.value; renderExplorerPage(); });
    document.getElementById("exp-hh-select").addEventListener("change", (e) => { explorerState.selectedHousehold = e.target.value; });
    document.getElementById("exp-hh-load-btn").addEventListener("click", async () => {
      explorerState.selectedHousehold = document.getElementById("exp-hh-select").value;
      explorerState.hhProfile = await getHouseholdDemandProfile(explorerState.selectedHousehold).catch(() => null);
      renderExplorerPage();
    });
  }
}

function destroyChart(key) {
  if (explorerState.charts[key]) { explorerState.charts[key].destroy(); delete explorerState.charts[key]; }
}

function renderAllExplorerCharts() {
  const d = explorerState.data;
  if (!d) return;
  makeLineOrArea("exp-hourly-chart", d.hourly.map((x) => x.label), [{ label: "Mean kWh", data: d.hourly.map((x) => x.mean_kwh), borderColor: "#5E2AE5", backgroundColor: "rgba(94,42,229,0.16)", fill: true, tension: 0.35, pointRadius: 0 }]);
  makeLineOrArea("exp-wdwe-chart", d.weekday_vs_weekend.map((x) => x.label), [
    { label: "Weekday", data: d.weekday_vs_weekend.map((x) => x.weekday_kwh), borderColor: "#5E2AE5", tension: 0.3, pointRadius: 0 },
    { label: "Weekend", data: d.weekday_vs_weekend.map((x) => x.weekend_kwh), borderColor: "#0EA5E9", borderDash: [4, 4], tension: 0.3, pointRadius: 0 },
  ]);
  makeLineOrArea("exp-daily-chart", d.daily.map((x) => x.date), [{ label: "Daily Mean kWh", data: d.daily.map((x) => x.mean_kwh), borderColor: "#7C3AED", tension: 0.25, pointRadius: 0 }]);

  destroyChart("exp-monthly-chart");
  const mCan = document.getElementById("exp-monthly-chart");
  if (mCan) {
    explorerState.charts["exp-monthly-chart"] = new Chart(mCan.getContext("2d"), {
      type: "bar",
      data: { labels: d.monthly.map((x) => x.month), datasets: [{ label: "Monthly Mean kWh", data: d.monthly.map((x) => x.mean_kwh), backgroundColor: "#8B5CF6", borderRadius: 5 }] },
      options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
    });
  }

  if (explorerState.hhProfile && explorerState.hhProfile.found) {
    const hp = explorerState.hhProfile.hourly_profile;
    makeLineOrArea("exp-hh-chart", hp.map((x) => x.label), [
      { label: explorerState.selectedHousehold, data: hp.map((x) => x.household_kwh), borderColor: "#5E2AE5", tension: 0.3, pointRadius: 2 },
      { label: "Portfolio Avg", data: hp.map((x) => x.portfolio_avg_kwh), borderColor: "#94A3B8", borderDash: [4, 4], tension: 0.3, pointRadius: 0 },
    ]);
  }
}

function makeLineOrArea(canvasId, labels, datasets) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  explorerState.charts[canvasId] = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: { labels, datasets },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, scales: { y: { beginAtZero: true } } },
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), initExplorerPage);
  initExplorerPage();
});
