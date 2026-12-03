/**
 * PeakSignal Saved Log / Prediction & Scenario Audit Log Page (Addendum v3)
 * Module: js/history.js
 *
 * Provides search, peak-only filtering, pagination, inline Actual kWh updates
 * (PATCH), safe confirmation before permanent DELETEs, CSV export, accuracy chart
 * with "Show as table" toggle, and Scenario Audit Log management.
 * Zero hardcoded hex literals permitted in this file.
 */

const historyState = {
  records: [],
  total: 0,
  search: "",
  peakOnly: false,
  page: 0,
  pageSize: 15,
  editingId: null,
  errorMsg: null,
  chart: null,
  showAsTable: false,
  scenarioRecords: [],
  scenarioTotal: 0,
  scenarioPage: 0,
  scenarioPageSize: 10,
  scenarioError: null,
  recentlyDeleted: { predictions: [], prediction_batches: [], scenarios: [] },
};

function formatAuditTimestamp(ts) {
  if (!ts) return "—";
  const raw = String(ts).trim();
  const normalized = raw.replace("T", " ");
  return normalized.length >= 16 ? normalized.slice(0, 16) : normalized;
}

function renderSourceOrMac(source, inputFeatures) {
  const hhId = inputFeatures && inputFeatures.household_id ? String(inputFeatures.household_id) : "";
  const srcStr = String(source || "live_forecast");
  const friendlySource = isSimpleMode() && srcStr === "live_forecast" ? "Forecast tool" : srcStr;
  if (/^MAC\d+/i.test(hhId)) {
    return `${escapeHtml(friendlySource)} <span class="mono-id" style="color:var(--text-2);">(${escapeHtml(hhId)})</span>`;
  }
  if (/^MAC\d+/i.test(srcStr)) {
    return `<span class="mono-id">${escapeHtml(srcStr)}</span>`;
  }
  return escapeHtml(friendlySource);
}

function formatSegmentRateLabel(acornGroup, priceBand) {
  const rawGroup = String(acornGroup || "-");
  const rawBand = String(priceBand || "-");
  if (!isSimpleMode()) {
    return `${escapeHtml(rawGroup)} / ${escapeHtml(rawBand)}`;
  }
  const simpleGroup = /^comfort$/i.test(rawGroup)
    ? "Household type"
    : /^comfortable$/i.test(rawGroup)
    ? "Comfortable"
    : /^affluent$/i.test(rawGroup)
    ? "Affluent"
    : /^adversity$/i.test(rawGroup)
    ? "Budget-conscious"
    : rawGroup;

  const simpleBand = /^(flat|std|standard)$/i.test(rawBand)
    ? "Standard rate"
    : /^(tou|dtou)$/i.test(rawBand)
    ? "Time-based rate"
    : /^high$/i.test(rawBand)
    ? "High rate"
    : /^low$/i.test(rawBand)
    ? "Low rate"
    : /^normal$/i.test(rawBand)
    ? "Normal rate"
    : rawBand;

  return `${escapeHtml(simpleGroup)} / ${escapeHtml(simpleBand)}`;
}

function renderDemandBadgeForMode(kwhVal) {
  const kwh = Number(kwhVal) || 0;
  if (!isSimpleMode()) {
    const demandEval = classifyDemand(kwh, 0.65, 0.85);
    return createStatusBadge(demandEval.status);
  }
  if (kwh >= 0.85) return createStatusBadge("Poor", "Very busy");
  if (kwh >= 0.65) return createStatusBadge("Watch", "Busy");
  if (kwh >= 0.25) return createStatusBadge("Good", "Normal");
  return createStatusBadge("Good", "Quiet");
}

async function loadHistoryPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Loading saved forecasts and plans...");
  try {
    const [predRes, scenRes, delRes] = await Promise.allSettled([
      getPredictionHistory({
        limit: historyState.pageSize,
        offset: historyState.page * historyState.pageSize,
        search: historyState.search,
        peak_only: historyState.peakOnly,
      }),
      getScenarioHistory(
        historyState.scenarioPageSize,
        historyState.scenarioPage * historyState.scenarioPageSize
      ),
      getRecentlyDeleted(10),
    ]);

    if (predRes.status !== "fulfilled") throw predRes.reason;
    const res = predRes.value;
    historyState.records = res.records || [];
    historyState.total = res.total || 0;
    historyState.errorMsg = null;

    if (scenRes.status === "fulfilled" && scenRes.value) {
      historyState.scenarioRecords = scenRes.value.records || [];
      historyState.scenarioTotal = scenRes.value.total || 0;
      historyState.scenarioError = null;
    } else {
      historyState.scenarioRecords = [];
      historyState.scenarioTotal = 0;
      historyState.scenarioError = scenRes.status === "rejected" ? formatFriendlyError(extractApiError(scenRes.reason)) : null;
    }

    historyState.recentlyDeleted =
      delRes.status === "fulfilled" && delRes.value
        ? delRes.value
        : { predictions: [], prediction_batches: [], scenarios: [] };

    renderHistoryPage();
  } catch (err) {
    showError(root, extractApiError(err), loadHistoryPage);
  }
}

function computeHistoryChartCaption(withActual) {
  if (!withActual.length) {
    return "Record observed actual kWh values in the table below to evaluate prediction error.";
  }
  const meanAbs =
    withActual.reduce((sum, r) => sum + Math.abs(Number(r.predicted_kwh) - Number(r.actual_kwh)), 0) /
    withActual.length;
  const worst = withActual.reduce((best, cur) => {
    const curAbs = Math.abs(Number(cur.predicted_kwh) - Number(cur.actual_kwh));
    const bestAbs = best ? Math.abs(Number(best.predicted_kwh) - Number(best.actual_kwh)) : -1;
    return curAbs > bestAbs ? cur : best;
  }, null);
  const diff = Number(worst.predicted_kwh) - Number(worst.actual_kwh);
  if (isSimpleMode()) {
    const higherLower = diff >= 0 ? "higher than recorded" : "lower than recorded";
    return `Across ${withActual.length} checked forecast${withActual.length === 1 ? "" : "s"} on this page, the average difference is ${meanAbs.toFixed(4)} kWh. Largest difference was entry #${worst.id} (${Math.abs(diff).toFixed(4)} kWh ${higherLower}).`;
  }
  const dirText = diff >= 0 ? "over-predicted" : "under-predicted";
  return `Across ${withActual.length} verified forecast${withActual.length === 1 ? "" : "s"} on this page, mean absolute error is ${meanAbs.toFixed(4)} kWh; largest deviation on entry #${worst.id} (${dirText} by ${Math.abs(diff).toFixed(4)} kWh).`;
}

function buildAccuracyChartOrTableHtml(withActual) {
  if (!withActual.length) return "";
  const simple = isSimpleMode();
  const caption = computeHistoryChartCaption(withActual);
  const toggleBtnHtml = `<button type="button" id="history-chart-table-toggle" class="btn btn-secondary btn-sm">${historyState.showAsTable ? "Show as chart" : "Show as table"}</button>`;
  const title = simple ? "Expected vs. recorded use" : "Predicted vs. observed actual trajectory";
  const subtitle = simple
    ? "Compares what the forecast expected against real meter readings you entered on this page"
    : "Page comparison between day-ahead LightGBM forecast and entered ground-truth kWh";

  if (!historyState.showAsTable) {
    return createChartCardHtml({
      title,
      subtitle,
      actionHtml: toggleBtnHtml,
      canvasId: "history-accuracy-chart",
      chartBoxClass: "chart-box-md",
      legendHtml: createChartLegendHtml([
        { kind: "actual", label: simple ? "Recorded use (kWh)" : "Observed actual (kWh)" },
        { kind: "forecast", label: simple ? "Expected use (kWh)" : "Predicted (kWh)" },
      ]),
      caption,
    });
  }

  const ordered = [...withActual].reverse();
  const tableRows = ordered
    .map((r) => {
      const diff = Number(r.predicted_kwh) - Number(r.actual_kwh);
      return `
        <tr>
          <td class="tabular-nums">#${r.id}</td>
          <td class="tabular-nums">${String(r.input_features.hour).padStart(2, "0")}:00</td>
          <td class="num tabular-nums">${Number(r.predicted_kwh).toFixed(4)} kWh</td>
          <td class="num tabular-nums">${Number(r.actual_kwh).toFixed(4)} kWh</td>
          <td class="num tabular-nums">${diff >= 0 ? "+" : ""}${diff.toFixed(4)} kWh</td>
        </tr>`;
    })
    .join("");

  return createCardHtml({
    title,
    subtitle,
    icon: "chart",
    actionHtml: toggleBtnHtml,
    bodyHtml: `
      <div class="table-wrap" style="max-height:280px;overflow-y:auto;">
        <table class="data-table">
          <caption>${simple ? "Comparison of expected use and recorded meter readings on this page" : "Page comparison of predicted versus observed actual kWh"}</caption>
          <thead>
            <tr>
              <th scope="col">ID</th>
              <th scope="col">Hour</th>
              <th scope="col" class="num">${simple ? "Expected use" : "Predicted (kWh)"}</th>
              <th scope="col" class="num">${simple ? "Recorded use" : "Actual (kWh)"}</th>
              <th scope="col" class="num">Difference</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
      <p class="chart-caption">${escapeHtml(caption)}</p>`,
  });
}

function renderHistoryPage() {
  const root = document.getElementById("page-root");
  const simple = isSimpleMode();
  const withActual = historyState.records.filter((r) => r.actual_kwh !== null);
  const meanErr = withActual.length
    ? withActual.reduce((s, r) => s + (r.absolute_error || 0), 0) / withActual.length
    : null;
  const maxPage = Math.max(0, Math.ceil(historyState.total / historyState.pageSize) - 1);
  const scenMaxPage = Math.max(0, Math.ceil(historyState.scenarioTotal / historyState.scenarioPageSize) - 1);

  const headerActions = `
    <a href="simulator.html" class="btn btn-secondary">${simple ? "Try a what-if" : "Scenario simulator"}</a>
    <a href="forecast.html" class="btn btn-primary">${simple ? "Run a forecast" : "+ New forecast"}</a>`;

  root.innerHTML = `
    <div class="page-stack">
      ${buildPageHeaderHtml({ pageFile: "history.html", actionHtml: headerActions })}

      ${buildToolbarCardHtml()}

      <div class="grid-4">
        ${createKpiCardHtml({
          title: simple ? "Saved forecasts" : "Logged forecasts",
          value: String(historyState.total.toLocaleString()),
          subtitle: simple ? "Total saved entries" : "Prediction audit records",
        })}
        ${createKpiCardHtml({
          title: simple ? "Checked actuals (this page)" : "Actuals recorded (page)",
          value: String(withActual.length),
          unit: `/ ${historyState.records.length}`,
          subtitle: simple ? "With real meter reading" : "Verified ground-truth entries",
        })}
        ${createKpiCardHtml({
          title: simple ? "Average difference (this page)" : "Mean abs error (page)",
          value: meanErr !== null ? meanErr.toFixed(4) : "—",
          unit: meanErr !== null ? "kWh" : "",
          subtitle: simple ? "Across checked entries" : "Across verified predictions",
        })}
        ${createKpiCardHtml({
          title: simple ? "Saved what-if plans" : "Scenario audit runs",
          value: String(historyState.scenarioTotal.toLocaleString()),
          subtitle: simple ? "Weather & limit tests" : "What-if & capacity simulations",
        })}
      </div>

      ${buildAccuracyChartOrTableHtml(withActual)}
      ${buildLedgerTableCard(maxPage)}
      ${buildScenarioAuditCard(scenMaxPage)}
      ${buildRecentlyDeletedHistoryHtml()}
      ${buildPageHelpDetailsHtml("history.html")}
      ${createProvenanceFooterHtml()}
    </div>
  `;

  bindHistoryEvents();
  if (withActual.length && !historyState.showAsTable) renderHistoryChart();
  applyRolePermissions();
}

function buildToolbarCardHtml() {
  const simple = isSimpleMode();
  const errHtml = historyState.errorMsg
    ? `<div class="alert-banner alert-err" style="margin-top:12px;">${getIconSvg("alert")}<span>${escapeHtml(historyState.errorMsg)}</span></div>`
    : "";

  return createCardHtml({
    title: simple ? "Filter & download saved log" : "Audit log filters & export",
    subtitle: simple
      ? "Search by household type, electricity rate, or meter. Record real meter readings later."
      : `Search saved forecasts by ${createGlossaryTip("ACORN", "ACORN segment")}, ${createGlossaryTip("ToU", "tariff band")}, or source, and record observed actuals.`,
    icon: "history",
    primary: true,
    bodyHtml: `
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
        <input id="hist-search-input" class="input-control" style="flex:1;min-width:220px;" placeholder="${simple ? "Search household type, rate, or meter..." : "Search segment, tariff, source..."}" value="${escapeHtml(historyState.search)}" aria-label="Search saved forecasts" />
        <button type="button" id="hist-search-btn" class="btn btn-secondary btn-sm">Search</button>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:600;cursor:pointer;color:var(--text);">
          <input id="hist-peak-cb" type="checkbox" ${historyState.peakOnly ? "checked" : ""} /> ${simple ? "Evening peak only (5–7 pm)" : "UK peak only (17:00-19:00)"}
        </label>
        <button type="button" id="hist-export-btn" class="btn btn-tint btn-sm" ${historyState.records.length === 0 ? "disabled" : ""}>${simple ? "Download CSV" : "Export CSV"}</button>
        <button type="button" id="hist-clear-btn" class="btn btn-danger btn-sm" data-write-action ${historyState.total === 0 ? "disabled" : ""}>Clear all</button>
      </div>
      ${errHtml}`,
  });
}

function buildLedgerTableCard(maxPage) {
  const simple = isSimpleMode();
  const canWrite = isPlannerRole();
  const rows = historyState.records
    .map((r) => {
      const actualCell =
        historyState.editingId === r.id
          ? `<div style="display:flex;gap:4px;justify-content:flex-end;align-items:center;">
               <input id="edit-actual-input" type="number" step="0.001" min="0" class="input-control tabular-nums" style="width:92px;padding:5px 8px;" value="${r.actual_kwh ?? ""}" aria-label="Recorded actual kilowatt-hours" />
               <button type="button" class="btn btn-primary btn-sm" data-save-actual="${r.id}" data-write-action>Save</button>
               <button type="button" class="btn btn-secondary btn-sm" data-cancel-actual>Cancel</button>
             </div>`
          : r.actual_kwh !== null
          ? `<span class="tabular-nums">${Number(r.actual_kwh).toFixed(4)}</span> <button type="button" class="btn btn-secondary btn-sm" data-edit-actual="${r.id}" data-write-action ${!canWrite ? "disabled" : ""}>Edit</button>`
          : `<button type="button" class="btn btn-tint btn-sm" data-edit-actual="${r.id}" data-write-action ${!canWrite ? "disabled" : ""}>${simple ? "Add actual" : "Record actual"}</button>`;

      const windowLabel = r.is_peak_period
        ? `<span class="badge badge-neutral">${simple ? "5–7 pm peak" : "17:00-19:00"}</span>`
        : `<span class="text-muted">Off-peak</span>`;

      return `
        <tr>
          <td class="tabular-nums">${r.id}</td>
          <td class="mono-ts">${escapeHtml(formatAuditTimestamp(r.created_at))}</td>
          <td>${renderSourceOrMac(r.source, r.input_features)}</td>
          <td class="tabular-nums">${String(r.input_features.hour).padStart(2, "0")}:00</td>
          <td>${formatSegmentRateLabel(r.input_features.acorn_group, r.input_features.price_band)}</td>
          <td class="num tabular-nums"><strong>${Number(r.predicted_kwh).toFixed(4)}</strong></td>
          <td class="num">${actualCell}</td>
          <td class="num tabular-nums">${r.absolute_error !== null ? Number(r.absolute_error).toFixed(4) : "—"}</td>
          <td>${renderDemandBadgeForMode(r.predicted_kwh)}</td>
          <td>${windowLabel}</td>
          <td><button type="button" class="btn btn-danger btn-sm" data-delete-pred="${r.id}" data-delete-id="${r.id}" data-write-action ${!canWrite ? "disabled" : ""}>Delete</button></td>
        </tr>`;
    })
    .join("");

  const hasFilters = Boolean(historyState.search.trim() || historyState.peakOnly);
  const emptyMessage = hasFilters
    ? "No saved forecasts match your current search or evening peak filter."
    : "No saved forecasts yet. Run a forecast and save it to track how close it was to real meter readings.";

  const emptyRow = `
    <tr>
      <td colspan="11" style="padding:12px 0;border:0;">
        ${createEmptyStateHtml({
          title: simple ? "No saved forecasts yet" : "No prediction records found",
          message: emptyMessage,
          actionHtml: hasFilters
            ? `<button type="button" id="hist-reset-filters-btn" class="btn btn-secondary btn-sm">Clear filters</button>`
            : `<a href="forecast.html" class="btn btn-primary btn-sm">Run a forecast</a>`,
        })}
      </td>
    </tr>`;

  return createCardHtml({
    title: `${simple ? "Saved forecasts" : "Prediction audit log"} (${historyState.total.toLocaleString()})`,
    subtitle: simple
      ? "Each row is one saved hour forecast. Deleting a row asks for confirmation first."
      : `Demand thresholds: &lt;0.65 kWh Good, 0.65-0.85 kWh Watch, &ge;0.85 kWh Poor · ${createGlossaryTip("calibration", "Hourly bias calibration")}`,
    icon: "chart",
    bodyHtml: `
      <div class="table-wrap">
        <table class="data-table">
          <caption>${simple ? "Saved hour-by-hour electricity forecasts and recorded meter readings" : "Saved day-ahead prediction audit records"}</caption>
          <thead>
            <tr>
              <th scope="col">ID</th>
              <th scope="col">${simple ? "Saved at" : "Timestamp"}</th>
              <th scope="col">Source</th>
              <th scope="col">Hour</th>
              <th scope="col">${simple ? "Household type / Rate" : "Segment / Band"}</th>
              <th scope="col" class="num">${simple ? "Expected use (kWh)" : "Predicted (kWh)"}</th>
              <th scope="col" class="num">${simple ? "Recorded use (kWh)" : "Actual (kWh)"}</th>
              <th scope="col" class="num">${simple ? "Difference" : "Abs error"}</th>
              <th scope="col">${simple ? "How busy" : "Demand status"}</th>
              <th scope="col">${simple ? "Time" : "Window"}</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody id="hist-tbody">${rows || emptyRow}</tbody>
        </table>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;">
        <span class="text-muted tabular-nums" style="font-size:13px;">Page ${historyState.page + 1} of ${maxPage + 1}</span>
        <div style="display:flex;gap:8px;">
          <button type="button" id="hist-prev-btn" class="btn btn-secondary btn-sm" ${historyState.page === 0 ? "disabled" : ""}>Previous</button>
          <button type="button" id="hist-next-btn" class="btn btn-secondary btn-sm" ${historyState.page >= maxPage ? "disabled" : ""}>Next</button>
        </div>
      </div>`,
  });
}

function buildScenarioAuditCard(scenMaxPage) {
  const simple = isSimpleMode();
  const canWrite = isPlannerRole();
  const rows = historyState.scenarioRecords
    .map((run) => {
      const deltaPct = Number(run.percentage_difference || 0);
      const deltaText = `${deltaPct >= 0 ? "+" : ""}${deltaPct.toFixed(1)}%`;
      const methodLabel = run.is_festival_adjustment
        ? `<span class="badge badge-neutral">${simple ? "Rule of thumb (manual)" : "Manual adjustment"}</span>`
        : `<span class="badge badge-forecast">${simple ? "Computer model" : "ML counterfactual"}</span>`;

      return `
        <tr>
          <td class="tabular-nums">${run.id}</td>
          <td class="mono-ts">${escapeHtml(formatAuditTimestamp(run.created_at))}</td>
          <td><strong>${escapeHtml(run.scenario_name)}</strong></td>
          <td>${escapeHtml(run.scenario_type)}</td>
          <td>${methodLabel}</td>
          <td class="num tabular-nums">${Number(run.baseline_prediction).toFixed(3)}</td>
          <td class="num tabular-nums"><strong>${Number(run.scenario_prediction).toFixed(3)}</strong></td>
          <td class="num tabular-nums">${deltaText}</td>
          <td>${renderDemandBadgeForMode(run.scenario_prediction)}</td>
          <td><button type="button" class="btn btn-danger btn-sm" data-delete-scen="${run.id}" data-write-action ${!canWrite ? "disabled" : ""}>Delete</button></td>
        </tr>`;
    })
    .join("");

  const emptyRow = `
    <tr>
      <td colspan="10" style="padding:12px 0;border:0;">
        ${createEmptyStateHtml({
          title: simple ? "No saved what-if plans yet" : "No scenario runs logged",
          message: historyState.scenarioError
            ? historyState.scenarioError
            : "Test a weather or power limit change in What If? and save it to compare later.",
          actionHtml: `<a href="simulator.html" class="btn btn-secondary btn-sm">Try a what-if</a>`,
        })}
      </td>
    </tr>`;

  const errBanner = historyState.scenarioError
    ? `<div class="alert-banner alert-err" style="margin-bottom:12px;">${getIconSvg("alert")}<span>${escapeHtml(historyState.scenarioError)}</span></div>`
    : "";

  return createCardHtml({
    title: `${simple ? "Saved what-if plans" : "Scenario audit log"} (${historyState.scenarioTotal.toLocaleString()})`,
    subtitle: simple
      ? "Weather, rate, and special event tests saved from What If?"
      : "Saved weather, ToU tariff, festival, and portfolio capacity counterfactual simulations",
    icon: "sliders",
    bodyHtml: `
      ${errBanner}
      <div class="table-wrap">
        <table class="data-table">
          <caption>${simple ? "Saved what-if plans and their change from normal electricity use" : "Saved scenario counterfactual audit log"}</caption>
          <thead>
            <tr>
              <th scope="col">ID</th>
              <th scope="col">${simple ? "Saved at" : "Timestamp"}</th>
              <th scope="col">${simple ? "Plan name" : "Scenario name"}</th>
              <th scope="col">Category</th>
              <th scope="col">${simple ? "Method" : "Basis"}</th>
              <th scope="col" class="num">${simple ? "Normal use (kWh)" : "Baseline (kWh)"}</th>
              <th scope="col" class="num">${simple ? "What-if use (kWh)" : "Scenario (kWh)"}</th>
              <th scope="col" class="num">${simple ? "Change" : "Delta"}</th>
              <th scope="col">${simple ? "How busy" : "Demand status"}</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody id="scen-audit-tbody">${rows || emptyRow}</tbody>
        </table>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;">
        <span class="text-muted tabular-nums" style="font-size:13px;">Page ${historyState.scenarioPage + 1} of ${scenMaxPage + 1}</span>
        <div style="display:flex;gap:8px;">
          <button type="button" id="scen-audit-prev-btn" class="btn btn-secondary btn-sm" ${historyState.scenarioPage === 0 ? "disabled" : ""}>Previous</button>
          <button type="button" id="scen-audit-next-btn" class="btn btn-secondary btn-sm" ${historyState.scenarioPage >= scenMaxPage ? "disabled" : ""}>Next</button>
        </div>
      </div>`,
  });
}

function buildRecentlyDeletedHistoryHtml() {
  const rd = historyState.recentlyDeleted || {};
  const preds = rd.predictions || [];
  const batches = rd.prediction_batches || [];
  const scens = rd.scenarios || [];
  const totalCount = preds.length + batches.length + scens.length;
  if (!totalCount) return "";

  const rows = [
    ...batches.map(
      (b) => `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);">
        <span><strong>Cleared batch</strong> (${Number(b.count)} forecasts)</span>
        <button type="button" class="btn btn-tint btn-sm" data-restore-batch="${escapeHtml(b.batch_id)}" data-write-action>Restore batch</button>
      </div>`
    ),
    ...preds.map(
      (p) => `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);">
        <span><strong>Forecast #${p.id}</strong> (${Number(p.predicted_kwh).toFixed(3)} kWh)</span>
        <button type="button" class="btn btn-tint btn-sm" data-restore-pred="${p.id}" data-write-action>Restore</button>
      </div>`
    ),
    ...scens.map(
      (s) => `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);">
        <span><strong>Plan #${s.id}: ${escapeHtml(s.scenario_name)}</strong> (${escapeHtml(s.scenario_type)})</span>
        <button type="button" class="btn btn-tint btn-sm" data-restore-scen="${s.id}" data-write-action>Restore</button>
      </div>`
    ),
  ].join("");

  return `
    <details class="help-card" id="recently-deleted-history" open>
      <summary><span>Recently deleted items (${totalCount})</span><span style="font-size:13px;font-weight:600;">Restore within 30 days</span></summary>
      <div style="margin-top:10px;">${rows}</div>
    </details>`;
}

function bindHistoryEvents() {
  const searchBtn = document.getElementById("hist-search-btn");
  const searchInput = document.getElementById("hist-search-input");
  if (searchBtn && searchInput) {
    const triggerSearch = () => {
      historyState.search = searchInput.value;
      historyState.page = 0;
      loadHistoryPage();
    };
    searchBtn.addEventListener("click", triggerSearch);
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        triggerSearch();
      }
    });
  }

  const resetFiltersBtn = document.getElementById("hist-reset-filters-btn");
  if (resetFiltersBtn) {
    resetFiltersBtn.addEventListener("click", () => {
      historyState.search = "";
      historyState.peakOnly = false;
      historyState.page = 0;
      loadHistoryPage();
    });
  }

  const peakCb = document.getElementById("hist-peak-cb");
  if (peakCb) {
    peakCb.addEventListener("change", (e) => {
      historyState.peakOnly = e.target.checked;
      historyState.page = 0;
      loadHistoryPage();
    });
  }

  const exportBtn = document.getElementById("hist-export-btn");
  if (exportBtn) {
    exportBtn.addEventListener("click", () => {
      downloadCsv(
        "peaksignal_prediction_history.csv",
        historyState.records.map((r) => ({
          id: r.id,
          created_at: r.created_at,
          source: r.source,
          predicted_kwh: r.predicted_kwh,
          actual_kwh: r.actual_kwh ?? "",
          absolute_error: r.absolute_error ?? "",
          hour: r.input_features ? r.input_features.hour : "",
          acorn_group: r.input_features ? r.input_features.acorn_group : "",
        }))
      );
    });
  }

  const tableToggleBtn = document.getElementById("history-chart-table-toggle");
  if (tableToggleBtn) {
    tableToggleBtn.addEventListener("click", () => {
      historyState.showAsTable = !historyState.showAsTable;
      renderHistoryPage();
    });
  }

  const clearBtn = document.getElementById("hist-clear-btn");
  if (clearBtn) {
    clearBtn.addEventListener("click", async () => {
      if (!isPlannerRole()) return;
      const confirmed = await confirmPlainAction({
        title: "Clear all saved forecasts?",
        message: `Remove all ${historyState.total.toLocaleString()} saved forecasts from view? You can restore this batch with Undo.`,
        confirmLabel: "Yes, clear all",
        destructive: true,
      });
      if (!confirmed) return;
      try {
        const res = await clearPredictionHistory();
        historyState.page = 0;
        await loadHistoryPage();
        if (res && res.batch_id) {
          savePendingUndo("pred_batch", { batch_id: res.batch_id, count: res.deleted_count });
          showUndoToast({
            message: `Cleared ${Number(res.deleted_count || 0).toLocaleString()} saved forecasts.`,
            durationMs: 12000,
            onUndo: async () => {
              await restorePredictionBatch(res.batch_id);
              clearPendingUndo("pred_batch");
              await loadHistoryPage();
              showActionConfirmation({ message: "Restored cleared forecast history." });
            },
          });
        } else {
          showActionConfirmation({ message: "All saved forecasts were cleared." });
        }
      } catch (err) {
        historyState.errorMsg = formatFriendlyError(extractApiError(err));
        renderHistoryPage();
      }
    });
  }

  const tbody = document.getElementById("hist-tbody");
  if (tbody) tbody.addEventListener("click", handleTableAction);

  const prevBtn = document.getElementById("hist-prev-btn");
  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      if (historyState.page > 0) {
        historyState.page -= 1;
        loadHistoryPage();
      }
    });
  }
  const nextBtn = document.getElementById("hist-next-btn");
  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      historyState.page += 1;
      loadHistoryPage();
    });
  }

  const scenTbody = document.getElementById("scen-audit-tbody");
  if (scenTbody) {
    scenTbody.addEventListener("click", async (e) => {
      const delBtn = e.target.closest("button[data-delete-scen]");
      if (!delBtn || !isPlannerRole()) return;
      const id = Number(delBtn.getAttribute("data-delete-scen"));
      const confirmed = await confirmPlainAction({
        title: "Delete saved plan?",
        message: `Remove saved what-if plan #${id} from the log? You can restore it with Undo.`,
        confirmLabel: "Yes, delete",
        destructive: true,
      });
      if (!confirmed) return;
      try {
        await deleteScenarioRun(id);
        await loadHistoryPage();
        showUndoToast({
          message: `Saved plan #${id} was deleted.`,
          durationMs: 12000,
          onUndo: async () => {
            await restoreScenarioRun(id);
            await loadHistoryPage();
            showActionConfirmation({ message: `Restored saved plan #${id}.` });
          },
        });
      } catch (err) {
        historyState.scenarioError = formatFriendlyError(extractApiError(err));
        renderHistoryPage();
      }
    });
  }

  const scenPrevBtn = document.getElementById("scen-audit-prev-btn");
  if (scenPrevBtn) {
    scenPrevBtn.addEventListener("click", () => {
      if (historyState.scenarioPage > 0) {
        historyState.scenarioPage -= 1;
        loadHistoryPage();
      }
    });
  }
  const scenNextBtn = document.getElementById("scen-audit-next-btn");
  if (scenNextBtn) {
    scenNextBtn.addEventListener("click", () => {
      historyState.scenarioPage += 1;
      loadHistoryPage();
    });
  }

  const rdBox = document.getElementById("recently-deleted-history");
  if (rdBox) {
    rdBox.addEventListener("click", async (e) => {
      if (!isPlannerRole()) return;
      const bBtn = e.target.closest("button[data-restore-batch]");
      if (bBtn) {
        await restorePredictionBatch(bBtn.getAttribute("data-restore-batch"));
        await loadHistoryPage();
        showActionConfirmation({ message: "Restored cleared forecast batch." });
        return;
      }
      const pBtn = e.target.closest("button[data-restore-pred]");
      if (pBtn) {
        const id = Number(pBtn.getAttribute("data-restore-pred"));
        await restorePredictionRecord(id);
        await loadHistoryPage();
        showActionConfirmation({ message: `Restored forecast #${id}.` });
        return;
      }
      const sBtn = e.target.closest("button[data-restore-scen]");
      if (sBtn) {
        const id = Number(sBtn.getAttribute("data-restore-scen"));
        await restoreScenarioRun(id);
        await loadHistoryPage();
        showActionConfirmation({ message: `Restored saved plan #${id}.` });
      }
    });
  }
}

async function handleTableAction(e) {
  const editBtn = e.target.closest("button[data-edit-actual]");
  if (editBtn) {
    if (!isPlannerRole()) return;
    historyState.editingId = Number(editBtn.getAttribute("data-edit-actual"));
    renderHistoryPage();
    return;
  }
  if (e.target.closest("button[data-cancel-actual]")) {
    historyState.editingId = null;
    renderHistoryPage();
    return;
  }

  const saveBtn = e.target.closest("button[data-save-actual]");
  if (saveBtn) {
    if (!isPlannerRole()) return;
    const id = Number(saveBtn.getAttribute("data-save-actual"));
    const input = document.getElementById("edit-actual-input");
    const val = input ? parseFloat(input.value) : NaN;
    if (Number.isNaN(val) || val < 0) {
      historyState.errorMsg = "Please enter a meter reading of 0 kWh or higher.";
      renderHistoryPage();
      return;
    }
    try {
      await updatePredictionActual(id, val);
      historyState.editingId = null;
      await loadHistoryPage();
      showActionConfirmation({
        message: `Recorded actual use (${val.toFixed(3)} kWh) for forecast #${id}.`,
      });
    } catch (err) {
      historyState.errorMsg = formatFriendlyError(extractApiError(err));
      renderHistoryPage();
    }
    return;
  }

  const delBtn = e.target.closest("button[data-delete-pred], button[data-delete-id]");
  if (delBtn) {
    if (!isPlannerRole()) return;
    const id = Number(delBtn.getAttribute("data-delete-pred") || delBtn.getAttribute("data-delete-id"));
    const confirmed = await confirmPlainAction({
      title: "Delete saved forecast?",
      message: `Remove forecast #${id} from the saved log? You can restore it with Undo.`,
      confirmLabel: "Yes, delete",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await deletePredictionRecord(id);
      await loadHistoryPage();
      showUndoToast({
        message: `Forecast #${id} was deleted.`,
        durationMs: 12000,
        onUndo: async () => {
          await restorePredictionRecord(id);
          await loadHistoryPage();
          showActionConfirmation({ message: `Restored forecast #${id}.` });
        },
      });
    } catch (err) {
      historyState.errorMsg = formatFriendlyError(extractApiError(err));
      renderHistoryPage();
    }
  }
}

function renderHistoryChart() {
  const canvas = document.getElementById("history-accuracy-chart");
  if (!canvas) return;
  if (historyState.chart) historyState.chart.destroy();
  const simple = isSimpleMode();
  const ordered = [...historyState.records].reverse();

  historyState.chart = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels: ordered.map((r) => `#${r.id}`),
      datasets: [
        {
          label: simple ? "Recorded use (kWh)" : "Observed actual (kWh)",
          shortLabel: simple ? "Recorded" : "Actual",
          data: ordered.map((r) => r.actual_kwh),
          ...getDatasetStyle("actual", { spanGaps: true, pointRadius: 3 }),
        },
        {
          label: simple ? "Expected use (kWh)" : "Predicted (kWh)",
          shortLabel: simple ? "Expected" : "Forecast",
          data: ordered.map((r) => r.predicted_kwh),
          ...getDatasetStyle("forecast", { pointRadius: 3 }),
        },
      ],
    },
    options: getBaseChartOptions({
      yTitle: "Electricity use (kWh)",
      xMaxTicks: 10,
      showLegend: false,
      rightPad: 76,
      directLabels: { enabled: true, lineLabels: true },
    }),
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => {
    renderHistoryPage();
  }, loadHistoryPage);
  loadHistoryPage();
});
