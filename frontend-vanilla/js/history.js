/**
 * PeakSignal Prediction & Scenario Audit Log Page (Clarity Design System)
 * Module: js/history.js
 *
 * Provides search, peak-only filtering, pagination, inline Actual kWh updates
 * (PATCH), row deletion, Clear All confirmation, CSV export, accuracy chart,
 * and Scenario Simulation Audit Log management.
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
  confirmClear: false,
  errorMsg: null,
  chart: null,
  scenarioRecords: [],
  scenarioTotal: 0,
  scenarioPage: 0,
  scenarioPageSize: 10,
  scenarioError: null,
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
  if (/^MAC\d+/i.test(hhId)) {
    return `${escapeHtml(srcStr)} <span class="mono-id" style="color:var(--text-2);">(${escapeHtml(hhId)})</span>`;
  }
  if (/^MAC\d+/i.test(srcStr)) {
    return `<span class="mono-id">${escapeHtml(srcStr)}</span>`;
  }
  return escapeHtml(srcStr);
}

async function loadHistoryPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Loading prediction and scenario audit logs...");
  try {
    const [predRes, scenRes] = await Promise.allSettled([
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
      historyState.scenarioError = scenRes.status === "rejected" ? extractApiError(scenRes.reason) : null;
    }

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
  const dirText = diff >= 0 ? "over-predicted" : "under-predicted";
  return `Across ${withActual.length} verified forecast${withActual.length === 1 ? "" : "s"} on this page, mean absolute error is ${meanAbs.toFixed(4)} kWh; largest deviation on entry #${worst.id} (${dirText} by ${Math.abs(diff).toFixed(4)} kWh).`;
}

function renderHistoryPage() {
  const root = document.getElementById("page-root");
  const withActual = historyState.records.filter((r) => r.actual_kwh !== null);
  const meanErr = withActual.length
    ? withActual.reduce((s, r) => s + (r.absolute_error || 0), 0) / withActual.length
    : null;
  const maxPage = Math.max(0, Math.ceil(historyState.total / historyState.pageSize) - 1);
  const scenMaxPage = Math.max(0, Math.ceil(historyState.scenarioTotal / historyState.scenarioPageSize) - 1);

  const chartCardHtml = withActual.length
    ? createChartCardHtml({
        title: "Predicted vs. observed actual trajectory",
        subtitle: "Page comparison between day-ahead LightGBM forecast and entered ground-truth kWh",
        canvasId: "history-accuracy-chart",
        chartBoxClass: "chart-box-md",
        legendHtml: createChartLegendHtml([
          { kind: "actual", label: "Observed actual (kWh)" },
          { kind: "forecast", label: "Predicted (kWh)" },
        ]),
        caption: computeHistoryChartCaption(withActual),
      })
    : "";

  root.innerHTML = `
    <div class="page-stack">
      <div class="hero-row">
        <div>
          <h1 class="hero-title">Prediction &amp; scenario audit log</h1>
          <p class="hero-sub">Review saved day-ahead forecasts, record observed meter actuals, and audit scenario simulations.</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <a href="simulator.html" class="btn btn-secondary">Scenario simulator</a>
          <a href="forecast.html" class="btn btn-primary">+ New forecast</a>
        </div>
      </div>

      ${buildToolbarCardHtml()}

      <div class="grid-4">
        ${createKpiCardHtml({
          title: "Logged forecasts",
          value: String(historyState.total.toLocaleString()),
          subtitle: "Prediction audit records",
        })}
        ${createKpiCardHtml({
          title: "Actuals recorded (page)",
          value: String(withActual.length),
          unit: `/ ${historyState.records.length}`,
          subtitle: "Verified ground-truth entries",
        })}
        ${createKpiCardHtml({
          title: "Mean abs error (page)",
          value: meanErr !== null ? meanErr.toFixed(4) : "—",
          unit: meanErr !== null ? "kWh" : "",
          subtitle: "Across verified predictions",
        })}
        ${createKpiCardHtml({
          title: "Scenario audit runs",
          value: String(historyState.scenarioTotal.toLocaleString()),
          subtitle: "What-if & capacity simulations",
        })}
      </div>

      ${chartCardHtml}
      ${buildLedgerTableCard(maxPage)}
      ${buildScenarioAuditCard(scenMaxPage)}
      ${createProvenanceFooterHtml()}
    </div>
  `;

  bindHistoryEvents();
  if (withActual.length) renderHistoryChart();
  applyRolePermissions();
}

function buildToolbarCardHtml() {
  const clearHtml = historyState.confirmClear
    ? `<button type="button" id="hist-confirm-clear-btn" class="btn btn-danger btn-sm" data-write-action>Confirm clear all</button>
       <button type="button" id="hist-cancel-clear-btn" class="btn btn-secondary btn-sm">Cancel</button>`
    : `<button type="button" id="hist-clear-btn" class="btn btn-danger btn-sm" data-write-action ${historyState.total === 0 ? "disabled" : ""}>Clear all</button>`;

  const errHtml = historyState.errorMsg
    ? `<div class="alert-banner alert-err" style="margin-top:12px;">${getIconSvg("alert")}<span>${escapeHtml(historyState.errorMsg)}</span></div>`
    : "";

  return createCardHtml({
    title: "Audit log filters & export",
    subtitle: `Search saved forecasts by ${createGlossaryTip("ACORN", "ACORN segment")}, ${createGlossaryTip("ToU", "tariff band")}, or source, and record observed actuals`,
    icon: "history",
    primary: true,
    bodyHtml: `
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
        <input id="hist-search-input" class="input-control" style="flex:1;min-width:220px;" placeholder="Search segment, tariff, source..." value="${escapeHtml(historyState.search)}" />
        <button type="button" id="hist-search-btn" class="btn btn-secondary btn-sm">Search</button>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;cursor:pointer;color:var(--text);">
          <input id="hist-peak-cb" type="checkbox" ${historyState.peakOnly ? "checked" : ""} /> UK peak only (17:00-19:00)
        </label>
        <button type="button" id="hist-export-btn" class="btn btn-tint btn-sm" ${historyState.records.length === 0 ? "disabled" : ""}>Export CSV</button>
        ${clearHtml}
      </div>
      ${errHtml}`,
  });
}

function buildLedgerTableCard(maxPage) {
  const canWrite = isPlannerRole();
  const rows = historyState.records
    .map((r) => {
      const demandEval = classifyDemand(Number(r.predicted_kwh), 0.65, 0.85);
      const actualCell =
        historyState.editingId === r.id
          ? `<div style="display:flex;gap:4px;justify-content:flex-end;align-items:center;">
               <input id="edit-actual-input" type="number" step="0.001" min="0" class="input-control tabular-nums" style="width:92px;padding:5px 8px;" value="${r.actual_kwh ?? ""}" />
               <button type="button" class="btn btn-primary btn-sm" data-save-actual="${r.id}" data-write-action>Save</button>
               <button type="button" class="btn btn-secondary btn-sm" data-cancel-actual>Cancel</button>
             </div>`
          : r.actual_kwh !== null
          ? `<span class="tabular-nums">${Number(r.actual_kwh).toFixed(4)}</span> <button type="button" class="btn btn-secondary btn-sm" data-edit-actual="${r.id}" data-write-action ${!canWrite ? "disabled" : ""}>Edit</button>`
          : `<button type="button" class="btn btn-tint btn-sm" data-edit-actual="${r.id}" data-write-action ${!canWrite ? "disabled" : ""}>Record actual</button>`;

      const windowLabel = r.is_peak_period
        ? `<span class="badge badge-neutral">17:00-19:00</span>`
        : `<span class="text-muted">Off-peak</span>`;

      return `
        <tr>
          <td class="tabular-nums">${r.id}</td>
          <td class="mono-ts">${escapeHtml(formatAuditTimestamp(r.created_at))}</td>
          <td>${renderSourceOrMac(r.source, r.input_features)}</td>
          <td class="tabular-nums">${String(r.input_features.hour).padStart(2, "0")}:00</td>
          <td>${escapeHtml(r.input_features.acorn_group)} / ${escapeHtml(r.input_features.price_band)}</td>
          <td class="num tabular-nums"><strong>${Number(r.predicted_kwh).toFixed(4)}</strong></td>
          <td class="num">${actualCell}</td>
          <td class="num tabular-nums">${r.absolute_error !== null ? Number(r.absolute_error).toFixed(4) : "—"}</td>
          <td>${createStatusBadge(demandEval.status)}</td>
          <td>${windowLabel}</td>
          <td><button type="button" class="btn btn-danger btn-sm" data-delete-pred="${r.id}" data-write-action ${!canWrite ? "disabled" : ""}>Delete</button></td>
        </tr>`;
    })
    .join("");

  const emptyMessage =
    historyState.search.trim() || historyState.peakOnly
      ? "No saved forecasts match your current search or UK peak filter."
      : "No saved forecasts in the audit log yet. Run and save a forecast to begin tracking accuracy.";

  const emptyRow = `
    <tr>
      <td colspan="11" style="padding:12px 0;border:0;">
        ${createEmptyStateHtml({
          title: "No prediction records found",
          message: emptyMessage,
          actionHtml:
            historyState.search.trim() || historyState.peakOnly
              ? `<button type="button" id="hist-reset-filters-btn" class="btn btn-secondary btn-sm">Clear filters</button>`
              : `<a href="forecast.html" class="btn btn-primary btn-sm">Run day-ahead forecast</a>`,
        })}
      </td>
    </tr>`;

  return createCardHtml({
    title: `Prediction audit log (${historyState.total.toLocaleString()})`,
    subtitle: `Demand thresholds: &lt;0.65 kWh Good, 0.65-0.85 kWh Watch, &ge;0.85 kWh Poor · ${createGlossaryTip("calibration", "Hourly bias calibration")}`,
    icon: "chart",
    bodyHtml: `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Timestamp</th>
              <th>Source</th>
              <th>Hour</th>
              <th>Segment / Band</th>
              <th class="num">Predicted (kWh)</th>
              <th class="num">Actual (kWh)</th>
              <th class="num">Abs error</th>
              <th>Demand status</th>
              <th>Window</th>
              <th>Action</th>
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
  const canWrite = isPlannerRole();
  const rows = historyState.scenarioRecords
    .map((run) => {
      const demandEval = classifyDemand(Number(run.scenario_prediction), 0.65, 0.85);
      const deltaPct = Number(run.percentage_difference || 0);
      const deltaText = `${deltaPct >= 0 ? "+" : ""}${deltaPct.toFixed(1)}%`;
      const methodLabel = run.is_festival_adjustment
        ? `<span class="badge badge-neutral">Manual adjustment</span>`
        : `<span class="badge badge-forecast">ML counterfactual</span>`;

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
          <td>${createStatusBadge(demandEval.status)}</td>
          <td><button type="button" class="btn btn-danger btn-sm" data-delete-scen="${run.id}" data-write-action ${!canWrite ? "disabled" : ""}>Delete</button></td>
        </tr>`;
    })
    .join("");

  const emptyRow = `
    <tr>
      <td colspan="10" style="padding:12px 0;border:0;">
        ${createEmptyStateHtml({
          title: "No scenario runs logged",
          message: historyState.scenarioError
            ? historyState.scenarioError
            : "Run and save a scenario in the What-If Simulator to log counterfactual comparisons here.",
          actionHtml: `<a href="simulator.html" class="btn btn-secondary btn-sm">Open scenario simulator</a>`,
        })}
      </td>
    </tr>`;

  const errBanner = historyState.scenarioError
    ? `<div class="alert-banner alert-err" style="margin-bottom:12px;">${getIconSvg("alert")}<span>${escapeHtml(historyState.scenarioError)}</span></div>`
    : "";

  return createCardHtml({
    title: `Scenario audit log (${historyState.scenarioTotal.toLocaleString()})`,
    subtitle: "Saved weather, ToU tariff, festival, and portfolio capacity counterfactual simulations",
    icon: "sliders",
    bodyHtml: `
      ${errBanner}
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Timestamp</th>
              <th>Scenario name</th>
              <th>Category</th>
              <th>Basis</th>
              <th class="num">Baseline (kWh)</th>
              <th class="num">Scenario (kWh)</th>
              <th class="num">Delta</th>
              <th>Demand status</th>
              <th>Action</th>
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

  const clearBtn = document.getElementById("hist-clear-btn");
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      historyState.confirmClear = true;
      renderHistoryPage();
    });
  }
  const cancelClear = document.getElementById("hist-cancel-clear-btn");
  if (cancelClear) {
    cancelClear.addEventListener("click", () => {
      historyState.confirmClear = false;
      renderHistoryPage();
    });
  }
  const confirmClear = document.getElementById("hist-confirm-clear-btn");
  if (confirmClear) {
    confirmClear.addEventListener("click", async () => {
      try {
        await clearPredictionHistory();
        historyState.confirmClear = false;
        historyState.page = 0;
        await loadHistoryPage();
      } catch (err) {
        historyState.errorMsg = extractApiError(err);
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
      try {
        await deleteScenarioRun(id);
        await loadHistoryPage();
      } catch (err) {
        historyState.scenarioError = extractApiError(err);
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
    if (Number.isNaN(val) || val < 0) return;
    try {
      await updatePredictionActual(id, val);
      historyState.editingId = null;
      await loadHistoryPage();
    } catch (err) {
      historyState.errorMsg = extractApiError(err);
      renderHistoryPage();
    }
    return;
  }

  const delBtn = e.target.closest("button[data-delete-pred]");
  if (delBtn) {
    if (!isPlannerRole()) return;
    const id = Number(delBtn.getAttribute("data-delete-pred"));
    try {
      await deletePredictionRecord(id);
      await loadHistoryPage();
    } catch (err) {
      historyState.errorMsg = extractApiError(err);
      renderHistoryPage();
    }
  }
}

function renderHistoryChart() {
  const canvas = document.getElementById("history-accuracy-chart");
  if (!canvas) return;
  if (historyState.chart) historyState.chart.destroy();
  const ordered = [...historyState.records].reverse();

  historyState.chart = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels: ordered.map((r) => `#${r.id}`),
      datasets: [
        {
          label: "Observed actual (kWh)",
          shortLabel: "Actual",
          data: ordered.map((r) => r.actual_kwh),
          ...getDatasetStyle("actual", { spanGaps: true, pointRadius: 3 }),
        },
        {
          label: "Predicted (kWh)",
          shortLabel: "Forecast",
          data: ordered.map((r) => r.predicted_kwh),
          ...getDatasetStyle("forecast", { pointRadius: 3 }),
        },
      ],
    },
    options: getBaseChartOptions({
      yTitle: "Demand (kWh)",
      xMaxTicks: 10,
      showLegend: false,
      rightPad: 68,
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
