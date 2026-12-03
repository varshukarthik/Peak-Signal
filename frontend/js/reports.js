/**
 * PeakSignal Reports & Capacity Brief Page (Addendum v3 — Simple & Detailed)
 * Module: js/reports.js
 *
 * Compiles 5 downloadable CSV datasets and renders a live, printable Residential
 * Portfolio Capacity Planning Brief (Option C) using the shared capacity rule
 * (<80% OK, 80-100% Getting close, >100% Over limit).
 * Zero hardcoded hex literals permitted in this file.
 */

const reportsState = {
  overview: null,
  insights: null,
  peakLoad: null,
  history: [],
  capacityReport: null,
  showModelPerformance: new URLSearchParams(window.location.search).get("showModelPerf") === "1",
};

async function loadReportsPage(fromCreateAction = false) {
  const root = document.getElementById("page-root");
  if (!fromCreateAction) {
    showLoading(root, "Compiling report summary and exportable datasets...");
  } else {
    const createBtn = document.getElementById("create-report-btn");
    if (createBtn) {
      createBtn.disabled = true;
      createBtn.textContent = "Updating...";
    }
  }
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
    if (fromCreateAction) {
      showActionConfirmation({
        message: "Report summary updated and ready to print or save as PDF.",
      });
    }
  } catch (err) {
    showError(root, extractApiError(err), () => loadReportsPage(false));
  }
}

function formatPlainTariff(tariff) {
  const s = String(tariff || "");
  if (/tou|time/i.test(s)) return "Time-based rate";
  if (/flat|std|standard/i.test(s)) return "Standard rate";
  return s || "-";
}

function computeReportInsightTiles() {
  const { overview, insights, peakLoad, history, capacityReport } = reportsState;
  const simple = isSimpleMode();
  const tiles = [];

  if (capacityReport && capacityReport.portfolio) {
    const p = capacityReport.portfolio;
    const peakKw = Number(p.coincident_peak_kw);
    const limitKw = Number(p.allocated_capacity_kw);
    const evalInfo = formatCapacityDisplay(p);
    tiles.push(
      createInsightTileHtml({
        label: simple ? "Highest group use" : "Portfolio coincident peak",
        value: `${peakKw.toFixed(2)} kW`,
        detail: `${p.monitored_households} ${simple ? "homes" : "households"} · ${evalInfo.label} (${evalInfo.pct.toFixed(1)}% of ${limitKw.toFixed(0)} kW)`,
      })
    );
  } else if (overview && overview.kpis) {
    tiles.push(
      createInsightTileHtml({
        label: simple ? "Average hourly use" : "Dataset baseline mean",
        value: `${Number(overview.kpis.dataset_mean_kwh).toFixed(4)} kWh`,
        detail: `${Number(overview.kpis.dataset_households).toLocaleString()} monitored homes`,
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
          label: simple ? "Busiest vs. quietest hour" : "Diurnal peak vs. overnight low",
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
        label: simple ? "Average forecast error" : "Best held-out peak WAPE",
        value: `${Number(bestTest.peak_wape).toFixed(2)}%`,
        detail: simple
          ? `${bestTest.model} · average gap ${testMae.toFixed(4)} kWh`
          : `${bestTest.model} · R2 ${testR2.toFixed(3)} · MAE ${testMae.toFixed(4)} kWh`,
      })
    );
  }

  const plSummary = (peakLoad && peakLoad.summary) || peakLoad || {};
  const critCount = Number(plSummary.critical_days_count || 0);
  const elevCount = Number(plSummary.elevated_days_count || 0);
  tiles.push(
    createInsightTileHtml({
      label: simple ? "Saved forecasts & busy days" : "Audit log & peak stress days",
      value: `${history.length.toLocaleString()} forecasts`,
      detail: simple
        ? `${critCount} very busy & ${elevCount} busy evenings in 2013`
        : `${critCount} critical & ${elevCount} elevated evening-peak days in 2013`,
    })
  );

  return tiles.join("");
}

function buildModelPerformanceCardHtml(insights) {
  if (!insights) return "";
  const testRows = insights.test_benchmark || [];
  const valRows = insights.validation_leaderboard || [];
  if (!testRows.length && !valRows.length) return "";

  const bestTest =
    testRows.find((r) => String(r.model || "").includes("Calibration")) ||
    testRows.reduce((best, cur) => (Number(cur.peak_wape) < Number(best.peak_wape) ? cur : best), testRows[0]) ||
    valRows[0];

  const r2Val = Number(bestTest.house_r2 ?? bestTest.r2 ?? 0);
  const rmseVal = Number(bestTest.house_rmse ?? bestTest.rmse ?? 0);
  const maeVal = Number(bestTest.house_mae ?? bestTest.mae ?? 0);
  const peakWapeVal = Number(bestTest.peak_wape ?? 0);
  const groupWapeVal = Number(bestTest.group_wape ?? 0);

  const statTilesHtml = `
    <div class="grid-4" style="margin-bottom:16px;">
      ${createInsightTileHtml({
        label: "R² Score",
        value: r2Val.toFixed(4),
        detail: `${escapeHtml(bestTest.model || "Selected model")} (higher is better)`,
      })}
      ${createInsightTileHtml({
        label: "RMSE",
        value: `${rmseVal.toFixed(4)} kWh`,
        detail: "Root Mean Squared Error",
      })}
      ${createInsightTileHtml({
        label: "MAE",
        value: `${maeVal.toFixed(4)} kWh`,
        detail: "Mean Absolute Error",
      })}
      ${createInsightTileHtml({
        label: "Peak / Group WAPE",
        value: `${peakWapeVal.toFixed(2)}%`,
        detail: `Evening peak WAPE · Group WAPE ${groupWapeVal.toFixed(2)}%`,
      })}
    </div>`;

  const renderRows = (rows, highlightMatch) =>
    (rows || [])
      .map((r) => {
        const win = highlightMatch && String(r.model || "").includes(highlightMatch);
        const style = win ? "background:var(--tint);color:var(--actual);font-weight:700;" : "";
        return `
          <tr style="${style}">
            <td>${escapeHtml(r.model)}</td>
            <td class="num tabular-nums">${Number(r.house_r2 ?? r.r2 ?? 0).toFixed(4)}</td>
            <td class="num tabular-nums">${Number(r.house_rmse ?? r.rmse ?? 0).toFixed(4)}</td>
            <td class="num tabular-nums">${Number(r.house_mae ?? r.mae ?? 0).toFixed(4)}</td>
            <td class="num tabular-nums">${Number(r.group_wape ?? 0).toFixed(2)}%</td>
            <td class="num tabular-nums">${Number(r.peak_wape ?? 0).toFixed(2)}%</td>
          </tr>`;
      })
      .join("");

  const testTableHtml = testRows.length
    ? `
      <div class="table-wrap" style="margin-bottom:16px;">
        <table class="data-table">
          <caption>Held-out test benchmark (Nov–Dec 2013)</caption>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col" class="num">R&sup2; Score</th>
              <th scope="col" class="num">RMSE (kWh)</th>
              <th scope="col" class="num">MAE (kWh)</th>
              <th scope="col" class="num">Group WAPE</th>
              <th scope="col" class="num">Peak WAPE</th>
            </tr>
          </thead>
          <tbody>${renderRows(testRows, "Calibration")}</tbody>
        </table>
      </div>`
    : "";

  const valTableHtml = valRows.length
    ? `
      <div class="table-wrap">
        <table class="data-table">
          <caption>Validation leaderboard (Oct 2013)</caption>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col" class="num">R&sup2; Score</th>
              <th scope="col" class="num">RMSE (kWh)</th>
              <th scope="col" class="num">MAE (kWh)</th>
              <th scope="col" class="num">Group WAPE</th>
              <th scope="col" class="num">Peak WAPE</th>
            </tr>
          </thead>
          <tbody>${renderRows(valRows, insights.selected_model || "LightGBM")}</tbody>
        </table>
      </div>`
    : "";

  return createCardHtml({
    title: "Model performance & statistics",
    subtitle: `Evaluation metrics for ${escapeHtml(insights.selected_model || "LightGBM")} across validation (Oct 2013) and held-out test (Nov–Dec 2013)`,
    icon: "shield",
    bodyHtml: `${statTilesHtml}${testTableHtml}${valTableHtml}`,
  });
}

function buildFallbackMeetingVerdictHtml() {
  const { overview, history } = reportsState;
  const kpis = (overview && overview.kpis) || {};
  const homes = Number(kpis.dataset_households || 60);
  const meanKwh = Number(kpis.dataset_mean_kwh || 0);
  return `
    <section class="verdict-card print-card" aria-label="Meeting preview">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px;">
        <div style="flex:1;min-width:260px;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:10px;">
            ${createStatusBadge("Neutral", "Preview ready")}
          </div>
          <p class="verdict-sentence">
            Summary compiled for <span class="tabular-nums">${homes.toLocaleString()}</span> monitored homes (average hourly use <span class="tabular-nums">${meanKwh.toFixed(3)}</span> kWh, <span class="tabular-nums">${history.length.toLocaleString()}</span> saved forecasts).
          </p>
        </div>
      </div>
    </section>`;
}

function buildCapacityBriefHtml(cap) {
  const simple = isSimpleMode();
  if (!cap || cap.configured === false || !cap.portfolio) {
    return createCardHtml({
      title: simple ? "Group power limit & top homes" : "Residential portfolio capacity plan",
      subtitle: simple ? "No home group is active right now." : "No active portfolio configured.",
      icon: "activity",
      bodyHtml: createEmptyStateHtml({
        title: simple ? "No group selected" : "No portfolio configured",
        message: simple
          ? "Open My Homes to create or restore a group of homes before generating a capacity report."
          : "Create or restore a household portfolio in My Homes to generate the capacity plan brief and CSV export.",
        actionHtml: `<a href="portfolio.html" class="btn btn-primary btn-sm">Open My Homes</a>`,
      }),
    });
  }
  const p = cap.portfolio;
  const homes = Number(p.monitored_households || 0);
  const peakKw = Number(p.coincident_peak_kw || 0);
  const limitKw = Number(p.allocated_capacity_kw || 50);
  const utilEval = formatCapacityDisplay(p);
  const fillPct = Math.min(Math.max(utilEval.pct, 0), 100);
  const badgeText = simple ? utilEval.simpleBadge : utilEval.detailedBadge;
  const spareAbs = Math.abs(utilEval.spare).toFixed(1);
  const spareDetail =
    utilEval.spare >= 0
      ? `${utilEval.label} — ${spareAbs} kW spare`
      : `${utilEval.label} — ${spareAbs} kW over limit`;

  const verdictHtml = `
    <div class="verdict-card" style="margin-bottom:16px;">
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:10px;">
        ${createStatusBadge(utilEval.status, badgeText)}
        <span class="text-muted tabular-nums" style="font-size:15px;font-weight:600;">${utilEval.pct.toFixed(0)}% of limit used (${escapeHtml(utilEval.ruleText)})</span>
      </div>
      <p class="verdict-sentence">
        Your <span class="tabular-nums">${homes.toLocaleString()}</span> homes use up to <span class="tabular-nums">${peakKw.toFixed(1)}</span> kilowatts (kW) out of <span class="tabular-nums">${limitKw.toFixed(0)}</span> kilowatts (kW) (${escapeHtml(spareDetail)}).
      </p>
    </div>`;

  // Simple mode keeps <= 6 headline bold numbers visible without expanding; Detailed shows all 6 capacity tiles.
  const headlineTilesHtml = simple
    ? `
      <div class="grid-4" style="margin-bottom:14px;">
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Homes in group</span><p class="font-display tabular-nums" style="font-size:20px;font-weight:800;margin-top:4px;">${homes.toLocaleString()}</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Highest group use</span><p class="font-display tabular-nums text-actual" style="font-size:20px;font-weight:800;margin-top:4px;">${peakKw.toFixed(1)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Power limit</span><p class="font-display tabular-nums" style="font-size:20px;font-weight:800;margin-top:4px;">${limitKw.toFixed(0)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Spare capacity</span><p class="font-display tabular-nums" style="font-size:20px;font-weight:800;margin-top:4px;">${utilEval.spare >= 0 ? utilEval.spare.toFixed(1) : "-" + spareAbs} kW</p></div>
      </div>`
    : `
      <div class="grid-6" style="margin-bottom:14px;">
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Meters ${createGlossaryTip("MAC")}</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${homes.toLocaleString()}</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Allocated</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${limitKw.toFixed(1)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Coincident peak ${createGlossaryTip("coincident peak")}</span><p class="font-display tabular-nums text-actual" style="font-size:18px;font-weight:800;margin-top:4px;">${peakKw.toFixed(2)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Headroom ${createGlossaryTip("headroom")}</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(p.headroom_kw).toFixed(2)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Utilisation</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${utilEval.pct.toFixed(1)}%</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Coverage</span><p class="font-display tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(p.coverage_pct).toFixed(1)}%</p></div>
      </div>`;

  const contribs = (cap.peak_analysis && (cap.peak_analysis.contributors || cap.peak_analysis.top_contributors)) || [];
  const visibleContribs = simple ? contribs.slice(0, 6) : contribs;

  const trs = visibleContribs.length
    ? visibleContribs
        .map(
          (c) => `
      <tr>
        <td class="tabular-nums">${Number(c.rank)}</td>
        <td class="mono-id" style="font-weight:700;">${escapeHtml(c.household_id)}</td>
        <td>${escapeHtml(c.acorn_group || "-")}</td>
        <td>${escapeHtml(simple ? formatPlainTariff(c.tariff) : (c.tariff || "-"))}</td>
        <td class="num tabular-nums">${Number(c.peak_draw_kw).toFixed(3)} kW</td>
        <td class="num tabular-nums">${Number(c.portfolio_peak_share_pct).toFixed(2)}%</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="6" style="padding:0;border:0;">${createEmptyStateHtml({
        title: simple ? "No home readings available" : "No household peak contributors available",
        message: simple
          ? "Open My Homes and select at least one home to see which homes use the most power."
          : "Select or activate a household portfolio to inspect top coincident peak contributors.",
        actionHtml: `<a href="portfolio.html" class="btn btn-secondary btn-sm">Open My Homes</a>`,
      })}</td></tr>`;

  const recentScenarios = cap.recent_scenarios || [];
  const scenariosHtml = recentScenarios.length
    ? `
      <div style="margin-top:16px;">
        <h3 style="font-size:16px;font-weight:700;color:var(--text);margin-bottom:8px;">${simple ? `Recent saved what-if plans (${recentScenarios.length})` : `Recent logged scenario runs (${recentScenarios.length})`}</h3>
        <div class="table-wrap">
          <table class="data-table">
            <caption>${simple ? "Recent saved what-if plans included in this meeting report" : "Recent logged counterfactual and manual scenario runs"}</caption>
            <thead>
              <tr>
                <th scope="col">${simple ? "Plan name" : "Scenario"}</th>
                <th scope="col">${simple ? "Category" : "Type"}</th>
                <th scope="col" class="num">${simple ? "Normal use" : "Baseline"}</th>
                <th scope="col" class="num">${simple ? "What-if use" : "Scenario"}</th>
                <th scope="col" class="num">${simple ? "Change" : "Delta"}</th>
                <th scope="col">${simple ? "How calculated" : "Basis"}</th>
              </tr>
            </thead>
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
                  <td>${s.is_illustrative ? (simple ? "Rule of thumb (manual)" : "Manual adjustment (not ML)") : (simple ? "Computer model" : "ML counterfactual")}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>`
    : "";

  const methodologyNote =
    !simple && cap.methodology
      ? `<div class="alert-banner alert-info" style="margin-top:14px;">
          ${getIconSvg("info")}
          <span><strong>Methodology:</strong> ${escapeHtml(cap.methodology.coincident_aggregation || "")}. ${escapeHtml(cap.methodology.interval || "")}.</span>
        </div>`
      : "";

  return createCardHtml({
    title: simple ? "Meeting preview: Group capacity summary" : "Residential portfolio capacity planning report",
    subtitle: simple
      ? `Live summary for "${escapeHtml(p.portfolio_name)}" &middot; Updated <span class="mono-ts">${escapeHtml(cap.generated_at)}</span>`
      : `Decision-support brief for "${escapeHtml(p.portfolio_name)}" &middot; Generated <span class="mono-ts">${escapeHtml(cap.generated_at)}</span>`,
    icon: "gauge",
    primary: true,
    actionHtml: "",
    bodyHtml: `
      ${verdictHtml}
      ${headlineTilesHtml}
      <div style="margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:13px;color:var(--text-2);margin-bottom:6px;">
          <span>Limit rule: OK under 80% &middot; Getting close 80–100% &middot; Over limit over 100%</span>
          <strong class="tabular-nums">${utilEval.pct.toFixed(1)}% of ${limitKw.toFixed(0)} kW (${escapeHtml(utilEval.label)})</strong>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${fillPct}%;background:${utilEval.barVar};"></div></div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <caption>${simple ? `Top ${visibleContribs.length} homes using the most power during evening peak hours` : "Top household contributors to coincident portfolio peak demand"}</caption>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">${simple ? "Meter ID" : `Household ID ${createGlossaryTip("MAC")}`}</th>
              <th scope="col">${simple ? "Household group" : `ACORN ${createGlossaryTip("ACORN")}`}</th>
              <th scope="col">${simple ? "Electricity rate" : `Tariff ${createGlossaryTip("ToU")}`}</th>
              <th scope="col" class="num">${simple ? "Peak use (kW)" : "Peak draw"}</th>
              <th scope="col" class="num">${simple ? "Share of total" : "Peak share"}</th>
            </tr>
          </thead>
          <tbody>${trs}</tbody>
        </table>
      </div>
      ${scenariosHtml}
      ${methodologyNote}`,
  });
}

function renderReportsPage() {
  const root = document.getElementById("page-root");
  const simple = isSimpleMode();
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
      title: simple ? "Group power limit & top homes" : "Residential portfolio capacity plan",
      count: capacityReport && capacityReport.configured !== false && capacityReport.portfolio ? `${capacityReport.portfolio.monitored_households} ${simple ? "homes" : "households"}` : (simple ? "No group active" : "Not configured"),
      descHtml: simple
        ? "Your active homes, power limit in kilowatts (kW), spare capacity, and highest-use Meter IDs."
        : `Active portfolio capacity allocation, ${createGlossaryTip("coincident peak", "coincident peak demand")}, ${createGlossaryTip("headroom", "headroom")}, and top household contributors.`,
      disabled: !capacityReport || capacityReport.configured === false || !capacityReport.portfolio,
    },
    {
      key: "history",
      idx: "02",
      title: simple ? "Saved forecast log" : "Prediction audit log",
      count: `${history.length.toLocaleString()} rows`,
      descHtml: simple
        ? "All saved forecasts, weather inputs, and real meter readings you entered."
        : "Saved day-ahead forecasts, 14 causal inputs, hourly calibration offsets, and observed actual errors.",
      disabled: history.length === 0,
    },
    {
      key: "hourly",
      idx: "03",
      title: simple ? "24-hour daily usage summary" : "24-hour diurnal demand profile",
      count: `${hourlyCount} hours`,
      descHtml: simple
        ? `Average electricity use for each hour across ${Number((overview && overview.kpis && overview.kpis.dataset_households) || 180).toLocaleString()} homes in 2013.`
        : `Hourly mean, median, and peak electricity demand across ${Number((overview && overview.kpis && overview.kpis.dataset_households) || 180).toLocaleString()} households (2013).`,
      disabled: hourlyCount === 0,
    },
    {
      key: "eval",
      idx: "04",
      title: simple ? "Forecast accuracy benchmarks" : "Model evaluation benchmarks",
      count: `${evalCount} benchmark rows`,
      descHtml: simple
        ? "Average forecast error and accuracy comparisons across the 2013 test period."
        : `October validation and Nov-Dec ${createGlossaryTip("held-out", "held-out test")} metrics including MAE, RMSE, R2, and ${createGlossaryTip("WAPE", "WAPE")}.`,
      disabled: evalCount === 0,
    },
    {
      key: "peak",
      idx: "05",
      title: simple ? "Busy evening days report" : "Recent evening peak stress report",
      count: `${peakDaysCount} winter days`,
      descHtml: simple
        ? "Daily evening peak (5–7 pm) averages and whether days were normal, busy, or very busy."
        : "Daily evening peak (17:00-19:00) averages and threshold classifications (0.65 / 0.85 kWh).",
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
          <div class="text-muted" style="font-size:14px;margin-top:4px;">${r.descHtml}</div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm no-print" data-export-key="${r.key}" ${r.disabled ? "disabled" : ""}>Download CSV</button>
      </div>`
    )
    .join("");

  const csvCardHtml = createCardHtml({
    title: simple ? "Spreadsheet exports (CSV)" : "Exportable intelligence datasets",
    subtitle: simple
      ? "Download raw numbers in spreadsheet format for committee or analyst review"
      : "Structured CSV exports computed from active portfolio telemetry and evaluation splits",
    icon: "file",
    bodyHtml: `<div class="divider-list" id="reports-export-list">${listHtml}</div>`,
  });

  const extraInsightsHtml = `<div class="grid-4 print-card">${computeReportInsightTiles()}</div>`;

  const modelPerfCardHtml = buildModelPerformanceCardHtml(insights);

  const kpis = (overview && overview.kpis) || {};
  const datasetText = kpis.dataset_households
    ? `UKPN / UCI London Smart Meter Trial (${Number(kpis.dataset_households).toLocaleString()} households, ${Number(kpis.dataset_rows).toLocaleString()} hourly readings)`
    : undefined;

  const headerActions = `
    <button type="button" id="create-report-btn" class="btn btn-primary no-print">Create report</button>
    <button type="button" id="print-report-btn" class="btn btn-secondary no-print">Print or Save PDF</button>`;

  root.innerHTML = `
    <div class="page-stack">
      ${buildPageHeaderHtml({ pageFile: "reports.html", actionHtml: headerActions })}

      ${capacityReport ? buildCapacityBriefHtml(capacityReport) : buildFallbackMeetingVerdictHtml()}

      ${extraInsightsHtml}
      <div id="reports-model-perf-wrap" class="${reportsState.showModelPerformance ? "" : "hidden"}">
        ${modelPerfCardHtml}
      </div>
      ${csvCardHtml}

      ${buildPageHelpDetailsHtml("reports.html")}

      ${createProvenanceFooterHtml({
        dataset: datasetText,
        windowText: "Train Jan-Oct 2013; held-out test Nov-Dec 2013",
        modelText: "Calibrated LightGBM (lags >= 24h)",
        calibrationText: "October hourly residual bias adjustment",
      })}
    </div>
  `;
  bindReportEvents();
  syncModelPerfButtonState();
  applyRolePermissions();
}

function syncModelPerfButtonState() {
  const btn = document.getElementById("subnav-model-perf-btn");
  if (!btn) return;
  const open = Boolean(reportsState.showModelPerformance);
  btn.classList.toggle("active", open);
  btn.setAttribute("aria-expanded", open ? "true" : "false");
}

window.toggleReportsModelPerformance = function toggleReportsModelPerformance() {
  reportsState.showModelPerformance = !reportsState.showModelPerformance;
  const wrap = document.getElementById("reports-model-perf-wrap");
  if (wrap) {
    wrap.classList.toggle("hidden", !reportsState.showModelPerformance);
    if (reportsState.showModelPerformance) {
      wrap.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
  syncModelPerfButtonState();
};

function bindReportEvents() {
  const createBtn = document.getElementById("create-report-btn");
  if (createBtn) {
    createBtn.addEventListener("click", () => loadReportsPage(true));
  }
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
        utilization_pct: capacityReport.portfolio.utilization_pct,
        status: capacityReport.portfolio.status,
        warn_threshold_pct: (capacityReport.thresholds || capacityReport.portfolio.thresholds || {}).warn_pct ?? 80,
        limit_threshold_pct: (capacityReport.thresholds || capacityReport.portfolio.thresholds || {}).limit_pct ?? 100,
        rank: c.rank,
        household_id: c.household_id,
        peak_draw_kw: c.peak_draw_kw,
        peak_share_pct: c.portfolio_peak_share_pct,
      }))
    );
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), () => loadReportsPage(false));
  loadReportsPage(false);
});
