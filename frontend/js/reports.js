/**
 * PeakSignal Exportable CSV & PDF Reports Page
 * Module: js/reports.js
 *
 * Compiles 5 downloadable CSV reports from MySQL datasets and renders a
 * printable Executive Capacity Planning Brief (window.print()).
 */

const reportsState = { overview: null, insights: null, peakLoad: null, history: [], capacityReport: null };

async function loadReportsPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Compiling exportable datasets and executive telemetry...");
  try {
    const [ov, mi, pl, hist, cap] = await Promise.all([
      getOverviewAnalytics(),
      getModelInsights(),
      getPeakLoadAnalytics({ elevated_threshold: 0.65, critical_threshold: 0.85 }),
      getPredictionHistory({ limit: 500 }),
      getCapacityPlanningReport().catch(() => null),
    ]);
    reportsState.overview = ov;
    reportsState.insights = mi;
    reportsState.peakLoad = pl;
    reportsState.history = hist.records || [];
    reportsState.capacityReport = cap;
    renderReportsPage();
  } catch (err) {
    showError(root, extractApiError(err), loadReportsPage);
  }
}

function renderReportsPage() {
  const root = document.getElementById("page-root");
  const { overview, history, capacityReport } = reportsState;
  const rows = [
    { key: "capacity", idx: "01", title: "Residential Portfolio Capacity Plan", count: capacityReport ? `${capacityReport.portfolio.monitored_households} households` : "N/A", desc: "Active portfolio capacity allocation, coincident peak demand, headroom, and top contributors.", disabled: !capacityReport },
    { key: "history", idx: "02", title: "Prediction History Ledger", count: `${history.length} rows`, desc: "Saved MySQL forecasts, 14 causal inputs, hour calibrations, and observed actual errors.", disabled: history.length === 0 },
    { key: "hourly", idx: "03", title: "24-Hour Diurnal Demand Profile", count: `${overview.hourly_distribution.length} hours`, desc: "Hourly mean, median, and peak electricity demand across 180 households (2013).", disabled: false },
    { key: "eval", idx: "04", title: "Model Evaluation Benchmarks", count: "9 benchmark rows", desc: "October validation and Nov-Dec held-out test metrics (MAE, RMSE, R2, WAPE).", disabled: false },
    { key: "peak", idx: "05", title: "30-Day Evening Peak Stress Report", count: "30 winter days", desc: "Recent daily evening peak (17:00-19:00) averages and threshold classifications.", disabled: false },
  ];

  const listHtml = rows.map((r) => `
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding:14px 0;">
      <div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="font-mono text-purple" style="font-size:12px;font-weight:700;">${r.idx}.</span>
          <strong style="font-size:14px;">${escapeHtml(r.title)}</strong>
          <span class="font-mono text-purple" style="font-size:12px;">(${escapeHtml(r.count)})</span>
        </div>
        <p class="text-muted" style="font-size:12px;margin-top:4px;">${escapeHtml(r.desc)}</p>
      </div>
      <button type="button" class="btn btn-secondary btn-sm no-print" data-export-key="${r.key}" ${r.disabled ? "disabled" : ""}>Download CSV</button>
    </div>`).join("");

  root.innerHTML = `
    <div class="page-stack">
      ${createCardHtml({
        title: "Exportable Intelligence Reports",
        subtitle: "Download structured CSV datasets directly from MySQL or print an executive PDF summary",
        icon: "file",
        actionHtml: `<button type="button" id="print-report-btn" class="btn btn-primary btn-sm no-print">Print Executive Summary</button>`,
        bodyHtml: `<div class="divider-list" id="reports-export-list">${listHtml}</div>`,
      })}
      ${capacityReport ? buildCapacityBriefHtml(capacityReport) : ""}
    </div>
  `;
  bindReportEvents();
  applyRolePermissions();
}

function buildCapacityBriefHtml(cap) {
  const p = cap.portfolio;
  const contribs = (cap.peak_analysis && (cap.peak_analysis.contributors || cap.peak_analysis.top_contributors)) || [];
  const trs = contribs.map((c) => `
    <tr>
      <td class="font-mono">#${c.rank}</td>
      <td class="font-mono" style="font-weight:700;">${escapeHtml(c.household_id)}</td>
      <td>${escapeHtml(c.acorn_group || "-")}</td>
      <td>${escapeHtml(c.tariff || "-")}</td>
      <td class="num">${Number(c.peak_draw_kw).toFixed(3)} kW</td>
      <td class="num">${Number(c.portfolio_peak_share_pct).toFixed(2)}%</td>
    </tr>`).join("");

  return createCardHtml({
    title: "Residential Portfolio Capacity Planning Report",
    subtitle: `Decision-support brief for "${p.portfolio_name}" (Generated ${cap.generated_at})`,
    icon: "gauge",
    actionHtml: createStatusBadge(p.status),
    bodyHtml: `
      <div class="grid-6" style="margin-bottom:16px;">
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Meters</span><p class="font-display" style="font-weight:800;">${p.monitored_households}</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Allocated</span><p class="font-display" style="font-weight:800;">${Number(p.allocated_capacity_kw).toFixed(1)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Coincident Peak</span><p class="font-display text-purple" style="font-weight:800;">${Number(p.coincident_peak_kw).toFixed(2)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Headroom</span><p class="font-display" style="font-weight:800;">${Number(p.headroom_kw).toFixed(2)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Utilization</span><p class="font-display" style="font-weight:800;">${Number(p.utilization_pct).toFixed(1)}%</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Coverage</span><p class="font-display" style="font-weight:800;">${Number(p.coverage_pct).toFixed(1)}%</p></div>
      </div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Rank</th><th>Household ID</th><th>ACORN</th><th>Tariff</th><th class="num">Peak Draw</th><th class="num">Peak Share</th></tr></thead><tbody>${trs}</tbody></table></div>
      <div class="alert-banner alert-info" style="margin-top:14px;"><span><strong>Methodology:</strong> ${escapeHtml(cap.methodology.coincident_aggregation)}. ${escapeHtml(cap.methodology.interval)}.</span></div>`,
  });
}

function bindReportEvents() {
  document.getElementById("print-report-btn").addEventListener("click", () => window.print());
  document.getElementById("reports-export-list").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-export-key]");
    if (!btn) return;
    handleCsvExport(btn.getAttribute("data-export-key"));
  });
}

function handleCsvExport(key) {
  const { overview, insights, peakLoad, history, capacityReport } = reportsState;
  if (key === "history") {
    downloadCsv("peaksignal_prediction_history.csv", history.map((r) => ({ id: r.id, created_at: r.created_at, source: r.source, predicted_kwh: r.predicted_kwh, raw_model_prediction: r.raw_model_prediction, hour_correction_applied: r.hour_correction_applied, actual_kwh: r.actual_kwh ?? "", absolute_error: r.absolute_error ?? "", hour: r.input_features.hour, temp: r.input_features.temp, price_band: r.input_features.price_band, acorn_group: r.input_features.acorn_group })));
  } else if (key === "hourly") {
    downloadCsv("peaksignal_hourly_demand_summary.csv", overview.hourly_distribution);
  } else if (key === "eval") {
    downloadCsv("peaksignal_model_evaluation.csv", [...insights.validation_leaderboard.map((r) => ({ split: "October Validation", ...r })), ...insights.test_benchmark.map((r) => ({ split: "Nov-Dec Test", ...r }))]);
  } else if (key === "peak") {
    downloadCsv("peaksignal_peak_demand_events.csv", peakLoad.daily_peaks_recent);
  } else if (key === "capacity" && capacityReport) {
    const contribs = capacityReport.peak_analysis.contributors || capacityReport.peak_analysis.top_contributors || [];
    downloadCsv("peaksignal_residential_capacity_plan.csv", contribs.map((c) => ({ portfolio_name: capacityReport.portfolio.portfolio_name, allocated_capacity_kw: capacityReport.portfolio.allocated_capacity_kw, coincident_peak_kw: capacityReport.portfolio.coincident_peak_kw, headroom_kw: capacityReport.portfolio.headroom_kw, rank: c.rank, household_id: c.household_id, peak_draw_kw: c.peak_draw_kw, peak_share_pct: c.portfolio_peak_share_pct })));
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadReportsPage);
  loadReportsPage();
});
