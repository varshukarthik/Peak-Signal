/**
 * PeakSignal Exportable CSV & PDF Reports Page (Clarity Design System)
 * Module: js/reports.js
 *
 * Compiles 5 downloadable CSV datasets and renders a printable Residential
 * Portfolio Capacity Planning Brief (Option C) with dynamic KPI summaries.
 * Zero hardcoded hex literals permitted in this file.
 */

const reportsState = {
  overview: null,
  insights: null,
  peakLoad: null,
  history: [],
  capacityReport: null,
};

async function loadReportsPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Compiling exportable datasets and portfolio capacity telemetry...");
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

function getUtilizationEvaluation(pct) {
  if (pct > 85) return { status: "Poor", barVar: "var(--poor)", note: "Above 85% critical band" };
  if (pct >= 70) return { status: "Watch", barVar: "var(--watch)", note: "70-85% watch band" };
  return { status: "Good", barVar: "var(--good)", note: "Below 70% healthy band" };
}

function computeReportInsightTiles() {
  const { overview, insights, peakLoad, history, capacityReport } = reportsState;
  const tiles = [];

  if (capacityReport && capacityReport.portfolio) {
    const p = capacityReport.portfolio;
    const utilPct = Number(p.utilization_pct);
    const evalInfo = getUtilizationEvaluation(utilPct);
    tiles.push(
      createInsightTileHtml({
        label: "Portfolio coincident peak",
        value: `${Number(p.coincident_peak_kw).toFixed(2)} kW`,
        detail: `${p.monitored_households} households · ${evalInfo.status} (${utilPct.toFixed(1)}% of ${Number(p.allocated_capacity_kw).toFixed(0)} kW)`,
      })
    );
  } else if (overview && overview.kpis) {
    tiles.push(
      createInsightTileHtml({
        label: "Dataset baseline mean",
        value: `${Number(overview.kpis.dataset_mean_kwh).toFixed(4)} kWh`,
        detail: `${Number(overview.kpis.dataset_households).toLocaleString()} monitored households`,
      })
    );
  }

  const dist = (overview && overview.hourly_distribution) || [];
  if (dist.length) {
    const peakPt = dist.reduce((best, cur) => (cur.mean_kwh > (best ? best.mean_kwh : -1) ? cur : best), null);
    const lowPt = dist.reduce((best, cur) => (cur.mean_kwh < (best ? best.mean_kwh : Infinity) ? cur : best), null);
    if (peakPt && lowPt) {
      const ratio = Number(peakPt.mean_kwh) / Math.max(0.001, Number(lowPt.mean_kwh));
      tiles.push(
        createInsightTileHtml({
          label: "Diurnal peak vs. overnight low",
          value: `${Number(peakPt.mean_kwh).toFixed(3)} kWh`,
          detail: `Peaks at ${peakPt.label} (${ratio.toFixed(1)}x the ${lowPt.label} low of ${Number(lowPt.mean_kwh).toFixed(3)} kWh)`,
        })
      );
    }
  }

  const testRows = (insights && insights.test_benchmark) || [];
  if (testRows.length) {
    const bestTest = testRows.reduce(
      (best, cur) => (Number(cur.peak_wape) < Number(best.peak_wape) ? cur : best),
      testRows[0]
    );
    const testR2 = Number(bestTest.house_r2 ?? bestTest.r2);
    const testMae = Number(bestTest.house_mae ?? bestTest.mae);
    tiles.push(
      createInsightTileHtml({
        label: "Best held-out peak WAPE",
        value: `${Number(bestTest.peak_wape).toFixed(2)}%`,
        detail: `${bestTest.model} · R2 ${testR2.toFixed(3)} · MAE ${testMae.toFixed(4)} kWh`,
      })
    );
  }

  const plSummary = (peakLoad && peakLoad.summary) || peakLoad || {};
  const critCount = Number(plSummary.critical_days_count || 0);
  const elevCount = Number(plSummary.elevated_days_count || 0);
  tiles.push(
    createInsightTileHtml({
      label: "Audit log & peak stress days",
      value: `${history.length.toLocaleString()} forecasts`,
      detail: `${critCount} critical & ${elevCount} elevated evening-peak days in 2013`,
    })
  );

  return tiles.join("");
}

function renderReportsPage() {
  const root = document.getElementById("page-root");
  const { overview, insights, peakLoad, history, capacityReport } = reportsState;

  const evalCount =
    ((insights && insights.validation_leaderboard && insights.validation_leaderboard.length) || 0) +
    ((insights && insights.test_benchmark && insights.test_benchmark.length) || 0);
  const peakDaysCount = (peakLoad && peakLoad.daily_peaks_recent && peakLoad.daily_peaks_recent.length) || 0;
  const hourlyCount = (overview && overview.hourly_distribution && overview.hourly_distribution.length) || 0;

  const rows = [
    {
      key: "capacity",
      idx: "01",
      title: "Residential portfolio capacity plan",
      count: capacityReport ? `${capacityReport.portfolio.monitored_households} households` : "Unavailable",
      descHtml: `Active portfolio capacity allocation, ${createGlossaryTip("coincident peak", "coincident peak demand")}, ${createGlossaryTip("headroom", "headroom")}, and top household contributors.`,
      disabled: !capacityReport,
    },
    {
      key: "history",
      idx: "02",
      title: "Prediction audit log",
      count: `${history.length.toLocaleString()} rows`,
      descHtml: "Saved day-ahead forecasts, 14 causal inputs, hourly calibration offsets, and observed actual errors.",
      disabled: history.length === 0,
    },
    {
      key: "hourly",
      idx: "03",
      title: "24-hour diurnal demand profile",
      count: `${hourlyCount} hours`,
      descHtml: `Hourly mean, median, and peak electricity demand across ${Number((overview && overview.kpis && overview.kpis.dataset_households) || 180).toLocaleString()} households (2013).`,
      disabled: hourlyCount === 0,
    },
    {
      key: "eval",
      idx: "04",
      title: "Model evaluation benchmarks",
      count: `${evalCount} benchmark rows`,
      descHtml: `October validation and Nov-Dec ${createGlossaryTip("held-out", "held-out test")} metrics including MAE, RMSE, R2, and ${createGlossaryTip("WAPE", "WAPE")}.`,
      disabled: evalCount === 0,
    },
    {
      key: "peak",
      idx: "05",
      title: "Recent evening peak stress report",
      count: `${peakDaysCount} winter days`,
      descHtml: "Daily evening peak (17:00-19:00) averages and threshold classifications (0.65 / 0.85 kWh).",
      disabled: peakDaysCount === 0,
    },
  ];

  const listHtml = rows
    .map(
      (r) => `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;">
        <div style="min-width:0;flex:1;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="tabular-nums text-actual" style="font-size:13px;font-weight:700;">${r.idx}.</span>
            <strong style="font-size:14px;color:var(--text);">${escapeHtml(r.title)}</strong>
            <span class="tabular-nums text-muted" style="font-size:13px;">(${escapeHtml(r.count)})</span>
          </div>
          <p class="text-muted" style="font-size:13px;margin-top:4px;">${r.descHtml}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm no-print" data-export-key="${r.key}" ${r.disabled ? "disabled" : ""}>Download CSV</button>
      </div>`
    )
    .join("");

  const kpis = (overview && overview.kpis) || {};
  const datasetText = kpis.dataset_households
    ? `UKPN / UCI London Smart Meter Trial (${Number(kpis.dataset_households).toLocaleString()} households, ${Number(kpis.dataset_rows).toLocaleString()} hourly readings)`
    : undefined;

  root.innerHTML = `
    <div class="page-stack">
      <div class="hero-row no-print">
        <div>
          <h1 class="hero-title">Exportable reports &amp; capacity brief</h1>
          <p class="hero-sub">Download verified CSV tables or print the residential portfolio capacity planning brief.</p>
        </div>
      </div>

      ${createCardHtml({
        title: "Exportable intelligence datasets",
        subtitle: "Structured CSV exports computed from active portfolio telemetry and evaluation splits",
        icon: "file",
        primary: true,
        actionHtml: `<button type="button" id="print-report-btn" class="btn btn-primary btn-sm no-print">Print executive summary</button>`,
        bodyHtml: `<div class="divider-list" id="reports-export-list">${listHtml}</div>`,
      })}

      <div class="grid-4 print-card">${computeReportInsightTiles()}</div>

      ${capacityReport ? buildCapacityBriefHtml(capacityReport) : ""}

      ${createProvenanceFooterHtml({
        dataset: datasetText,
        windowText: "Train Jan-Oct 2013; held-out test Nov-Dec 2013",
        modelText: "Calibrated LightGBM (lags >= 24h)",
        calibrationText: "October hourly residual bias adjustment",
      })}
    </div>
  `;
  bindReportEvents();
  applyRolePermissions();
}

function buildCapacityBriefHtml(cap) {
  const p = cap.portfolio;
  const utilPct = Number(p.utilization_pct);
  const utilEval = getUtilizationEvaluation(utilPct);
  const fillPct = Math.min(Math.max(utilPct, 0), 100);
  const contribs = (cap.peak_analysis && (cap.peak_analysis.contributors || cap.peak_analysis.top_contributors)) || [];

  const trs = contribs.length
    ? contribs
        .map(
          (c) => `
      <tr>
        <td class="tabular-nums">${Number(c.rank)}</td>
        <td class="mono-id" style="font-weight:700;">${escapeHtml(c.household_id)}</td>
        <td>${escapeHtml(c.acorn_group || "-")}</td>
        <td>${escapeHtml(c.tariff || "-")}</td>
        <td class="num tabular-nums">${Number(c.peak_draw_kw).toFixed(3)} kW</td>
        <td class="num tabular-nums">${Number(c.portfolio_peak_share_pct).toFixed(2)}%</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="6" style="padding:0;border:0;">${createEmptyStateHtml({
        title: "No household peak contributors available",
        message: "Select or activate a household portfolio to inspect top coincident peak contributors.",
      })}</td></tr>`;

  const recentScenarios = cap.recent_scenarios || [];
  const scenariosHtml = recentScenarios.length
    ? `
      <div style="margin-top:16px;">
        <p style="font-size:13px;font-weight:700;color:var(--text);margin-bottom:8px;">Recent logged scenario runs (${recentScenarios.length})</p>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Scenario</th><th>Type</th><th class="num">Baseline</th><th class="num">Scenario</th><th class="num">Delta</th><th>Basis</th></tr></thead>
            <tbody>
              ${recentScenarios
                .map(
                  (s) => `
                <tr>
                  <td><strong>${escapeHtml(s.name)}</strong></td>
                  <td>${escapeHtml(s.type)}</td>
                  <td class="num tabular-nums">${Number(s.baseline_kwh).toFixed(3)} kWh</td>
                  <td class="num tabular-nums">${Number(s.scenario_kwh).toFixed(3)} kWh</td>
                  <td class="num tabular-nums">${Number(s.delta_pct) >= 0 ? "+" : ""}${Number(s.delta_pct).toFixed(1)}%</td>
                  <td>${s.is_illustrative ? "Manual adjustment (not ML)" : "ML counterfactual"}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>`
    : "";

  return createCardHtml({
    title: "Residential portfolio capacity planning report",
    subtitle: `Decision-support brief for "${escapeHtml(p.portfolio_name)}" &middot; Generated <span class="mono-ts">${escapeHtml(cap.generated_at)}</span>`,
    icon: "gauge",
    actionHtml: createStatusBadge(utilEval.status, `${utilEval.status} (${utilPct.toFixed(1)}% used)`),
    bodyHtml: `
      <div class="grid-6" style="margin-bottom:14px;">
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Meters</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(p.monitored_households).toLocaleString()}</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Allocated</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(p.allocated_capacity_kw).toFixed(1)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Coincident peak</span><p class="font-display tabular-nums text-actual" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(p.coincident_peak_kw).toFixed(2)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Headroom</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(p.headroom_kw).toFixed(2)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Utilisation</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${utilPct.toFixed(1)}%</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Coverage</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(p.coverage_pct).toFixed(1)}%</p></div>
      </div>
      <div style="margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:13px;color:var(--text-2);margin-bottom:6px;">
          <span>Capacity utilisation thresholds: &lt;70% good, 70-85% watch, &gt;85% poor</span>
          <strong class="tabular-nums">${utilPct.toFixed(1)}% of ${Number(p.allocated_capacity_kw).toFixed(0)} kW (${escapeHtml(utilEval.note)})</strong>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${fillPct}%;background:${utilEval.barVar};"></div></div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Rank</th><th>Household ID</th><th>ACORN</th><th>Tariff</th><th class="num">Peak draw</th><th class="num">Peak share</th></tr></thead>
          <tbody>${trs}</tbody>
        </table>
      </div>
      ${scenariosHtml}
      ${cap.methodology ? `<div class="alert-banner alert-info" style="margin-top:14px;">
        ${getIconSvg("info")}
        <span><strong>Methodology:</strong> ${escapeHtml(cap.methodology.coincident_aggregation || "")}. ${escapeHtml(cap.methodology.interval || "")}.</span>
      </div>` : ""}`,
  });
}

function bindReportEvents() {
  const printBtn = document.getElementById("print-report-btn");
  if (printBtn) {
    printBtn.addEventListener("click", () => window.print());
  }
  const exportList = document.getElementById("reports-export-list");
  if (exportList) {
    exportList.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-export-key]");
      if (!btn) return;
      handleCsvExport(btn.getAttribute("data-export-key"));
    });
  }
}

function handleCsvExport(key) {
  const { overview, insights, peakLoad, history, capacityReport } = reportsState;
  if (key === "history") {
    downloadCsv(
      "peaksignal_prediction_history.csv",
      history.map((r) => ({
        id: r.id,
        created_at: r.created_at,
        source: r.source,
        predicted_kwh: r.predicted_kwh,
        raw_model_prediction: r.raw_model_prediction,
        hour_correction_applied: r.hour_correction_applied,
        actual_kwh: r.actual_kwh ?? "",
        absolute_error: r.absolute_error ?? "",
        hour: r.input_features ? r.input_features.hour : "",
        temp: r.input_features ? r.input_features.temp : "",
        price_band: r.input_features ? r.input_features.price_band : "",
        acorn_group: r.input_features ? r.input_features.acorn_group : "",
      }))
    );
  } else if (key === "hourly" && overview) {
    downloadCsv("peaksignal_hourly_demand_summary.csv", overview.hourly_distribution || []);
  } else if (key === "eval" && insights) {
    downloadCsv("peaksignal_model_evaluation.csv", [
      ...(insights.validation_leaderboard || []).map((r) => ({ split: "October Validation", ...r })),
      ...(insights.test_benchmark || []).map((r) => ({ split: "Nov-Dec Test", ...r })),
    ]);
  } else if (key === "peak" && peakLoad) {
    downloadCsv("peaksignal_peak_demand_events.csv", peakLoad.daily_peaks_recent || []);
  } else if (key === "capacity" && capacityReport) {
    const contribs =
      (capacityReport.peak_analysis &&
        (capacityReport.peak_analysis.contributors || capacityReport.peak_analysis.top_contributors)) ||
      [];
    downloadCsv(
      "peaksignal_residential_capacity_plan.csv",
      contribs.map((c) => ({
        portfolio_name: capacityReport.portfolio.portfolio_name,
        allocated_capacity_kw: capacityReport.portfolio.allocated_capacity_kw,
        coincident_peak_kw: capacityReport.portfolio.coincident_peak_kw,
        headroom_kw: capacityReport.portfolio.headroom_kw,
        rank: c.rank,
        household_id: c.household_id,
        peak_draw_kw: c.peak_draw_kw,
        peak_share_pct: c.portfolio_peak_share_pct,
      }))
    );
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadReportsPage);
  loadReportsPage();
});
