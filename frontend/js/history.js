/**
 * PeakSignal Prediction History Ledger Page
 * Module: js/history.js
 *
 * Provides search, peak-only filtering, pagination, inline Actual kWh updates
 * (PATCH), row deletion, Clear All confirmation, CSV export, and accuracy chart.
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
};

async function loadHistoryPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Loading MySQL prediction history ledger...");
  try {
    const res = await getPredictionHistory({
      limit: historyState.pageSize,
      offset: historyState.page * historyState.pageSize,
      search: historyState.search,
      peak_only: historyState.peakOnly,
    });
    historyState.records = res.records || [];
    historyState.total = res.total || 0;
    historyState.errorMsg = null;
    renderHistoryPage();
  } catch (err) {
    showError(root, extractApiError(err), loadHistoryPage);
  }
}

function renderHistoryPage() {
  const root = document.getElementById("page-root");
  const withActual = historyState.records.filter((r) => r.actual_kwh !== null);
  const meanErr = withActual.length
    ? withActual.reduce((s, r) => s + (r.absolute_error || 0), 0) / withActual.length
    : null;
  const maxPage = Math.max(0, Math.ceil(historyState.total / historyState.pageSize) - 1);

  root.innerHTML = `
    <div class="page-stack">
      ${buildToolbarCardHtml()}
      <div class="grid-3">
        ${createKpiCardHtml({ title: "Total Logged Forecasts", value: String(historyState.total), subtitle: "Stored in MySQL prediction_history", icon: "history", accentColor: "purple" })}
        ${createKpiCardHtml({ title: "Actuals Recorded (Page)", value: String(withActual.length), unit: `/ ${historyState.records.length}`, subtitle: "Observed ground-truth entries", icon: "shield", accentColor: "green" })}
        ${createKpiCardHtml({ title: "Mean Abs Error (Page)", value: meanErr !== null ? meanErr.toFixed(4) : "—", unit: meanErr !== null ? "kWh" : "", subtitle: "Across verified predictions", icon: "trend", accentColor: "blue" })}
      </div>
      ${withActual.length ? createCardHtml({ title: "Predicted vs. Observed Actual Trajectory", icon: "trend", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="history-accuracy-chart"></canvas></div>` }) : ""}
      ${buildLedgerTableCard(maxPage)}
    </div>
  `;

  bindHistoryEvents();
  if (withActual.length) renderHistoryChart();
  applyRolePermissions();
}

function buildToolbarCardHtml() {
  const clearHtml = historyState.confirmClear
    ? `<button type="button" id="hist-confirm-clear-btn" class="btn btn-danger btn-sm" data-write-action>Confirm Clear All</button>
       <button type="button" id="hist-cancel-clear-btn" class="btn btn-secondary btn-sm">Cancel</button>`
    : `<button type="button" id="hist-clear-btn" class="btn btn-danger btn-sm" data-write-action ${historyState.total === 0 ? "disabled" : ""}>Clear All</button>`;

  const errHtml = historyState.errorMsg ? `<div class="alert-banner alert-err" style="margin-top:12px;"><span>${escapeHtml(historyState.errorMsg)}</span></div>` : "";

  return createCardHtml({
    title: "Prediction History Ledger",
    subtitle: "Search stored day-ahead forecasts, record observed actual kWh for error tracking, or export CSV",
    icon: "history",
    actionHtml: `<a href="forecast.html" class="btn btn-primary btn-sm">+ New Forecast</a>`,
    bodyHtml: `
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
        <input id="hist-search-input" class="input-control" style="flex:1;min-width:200px;" placeholder="Search segment, tariff, source..." value="${escapeHtml(historyState.search)}" />
        <button type="button" id="hist-search-btn" class="btn btn-secondary btn-sm">Search</button>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;cursor:pointer;">
          <input id="hist-peak-cb" type="checkbox" ${historyState.peakOnly ? "checked" : ""} /> Peak Window Only (17-19h)
        </label>
        <button type="button" id="hist-export-btn" class="btn btn-tint btn-sm" ${historyState.records.length === 0 ? "disabled" : ""}>Export CSV</button>
        ${clearHtml}
      </div>
      ${errHtml}`,
  });
}

function buildLedgerTableCard(maxPage) {
  const rows = historyState.records.map((r) => {
    const actualCell = historyState.editingId === r.id
      ? `<div style="display:flex;gap:4px;justify-content:flex-end;">
           <input id="edit-actual-input" type="number" step="0.001" min="0" class="input-control font-mono" style="width:84px;padding:4px 6px;" value="${r.actual_kwh ?? ""}" />
           <button type="button" class="btn btn-primary btn-sm" data-save-actual="${r.id}" data-write-action>Save</button>
           <button type="button" class="btn btn-secondary btn-sm" data-cancel-actual>X</button>
         </div>`
      : r.actual_kwh !== null
      ? `<span class="font-mono">${Number(r.actual_kwh).toFixed(4)}</span> <button type="button" class="btn btn-secondary btn-sm" data-edit-actual="${r.id}" data-write-action>Edit</button>`
      : `<button type="button" class="btn btn-tint btn-sm" data-edit-actual="${r.id}" data-write-action>Record Actual</button>`;

    return `
      <tr>
        <td class="font-mono">#${r.id}</td>
        <td>${escapeHtml(r.source)}</td>
        <td class="font-mono">${String(r.input_features.hour).padStart(2, "0")}:00</td>
        <td>${escapeHtml(r.input_features.acorn_group)} / ${escapeHtml(r.input_features.price_band)}</td>
        <td class="num"><strong>${Number(r.predicted_kwh).toFixed(4)}</strong></td>
        <td class="num">${actualCell}</td>
        <td class="num">${r.absolute_error !== null ? Number(r.absolute_error).toFixed(4) : "—"}</td>
        <td>${r.is_peak_period ? createStatusBadge("Peak") : createStatusBadge("Off-Peak")}</td>
        <td><button type="button" class="btn btn-danger btn-sm" data-delete-pred="${r.id}" data-write-action>Delete</button></td>
      </tr>`;
  }).join("");

  return createCardHtml({
    title: `Saved Forecasts (${historyState.total})`,
    icon: "chart",
    bodyHtml: `
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>ID</th><th>Source</th><th>Hour</th><th>Segment / Band</th><th class="num">Predicted</th><th class="num">Actual kWh</th><th class="num">Abs Error</th><th>Window</th><th>Action</th></tr></thead>
          <tbody id="hist-tbody">${rows || '<tr><td colspan="9" class="text-muted">No saved forecasts yet. Run a forecast on forecast.html!</td></tr>'}</tbody>
        </table>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;">
        <span class="text-muted" style="font-size:12px;">Page ${historyState.page + 1} of ${maxPage + 1}</span>
        <div style="display:flex;gap:8px;">
          <button type="button" id="hist-prev-btn" class="btn btn-secondary btn-sm" ${historyState.page === 0 ? "disabled" : ""}>Previous</button>
          <button type="button" id="hist-next-btn" class="btn btn-secondary btn-sm" ${historyState.page >= maxPage ? "disabled" : ""}>Next</button>
        </div>
      </div>`,
  });
}

function bindHistoryEvents() {
  document.getElementById("hist-search-btn").addEventListener("click", () => {
    historyState.search = document.getElementById("hist-search-input").value;
    historyState.page = 0;
    loadHistoryPage();
  });
  document.getElementById("hist-peak-cb").addEventListener("change", (e) => {
    historyState.peakOnly = e.target.checked;
    historyState.page = 0;
    loadHistoryPage();
  });
  document.getElementById("hist-export-btn").addEventListener("click", () => {
    downloadCsv("peaksignal_prediction_history.csv", historyState.records.map((r) => ({ id: r.id, created_at: r.created_at, source: r.source, predicted_kwh: r.predicted_kwh, actual_kwh: r.actual_kwh ?? "", absolute_error: r.absolute_error ?? "", hour: r.input_features.hour, acorn_group: r.input_features.acorn_group })));
  });

  const clearBtn = document.getElementById("hist-clear-btn");
  if (clearBtn) clearBtn.addEventListener("click", () => { historyState.confirmClear = true; renderHistoryPage(); });
  const cancelClear = document.getElementById("hist-cancel-clear-btn");
  if (cancelClear) cancelClear.addEventListener("click", () => { historyState.confirmClear = false; renderHistoryPage(); });
  const confirmClear = document.getElementById("hist-confirm-clear-btn");
  if (confirmClear) {
    confirmClear.addEventListener("click", async () => {
      try { await clearPredictionHistory(); historyState.confirmClear = false; historyState.page = 0; await loadHistoryPage(); }
      catch (err) { historyState.errorMsg = extractApiError(err); renderHistoryPage(); }
    });
  }

  document.getElementById("hist-tbody").addEventListener("click", handleTableAction);
  document.getElementById("hist-prev-btn").addEventListener("click", () => { if (historyState.page > 0) { historyState.page -= 1; loadHistoryPage(); } });
  document.getElementById("hist-next-btn").addEventListener("click", () => { historyState.page += 1; loadHistoryPage(); });
}

async function handleTableAction(e) {
  const editBtn = e.target.closest("button[data-edit-actual]");
  if (editBtn) { historyState.editingId = Number(editBtn.getAttribute("data-edit-actual")); renderHistoryPage(); return; }
  if (e.target.closest("button[data-cancel-actual]")) { historyState.editingId = null; renderHistoryPage(); return; }

  const saveBtn = e.target.closest("button[data-save-actual]");
  if (saveBtn) {
    const id = Number(saveBtn.getAttribute("data-save-actual"));
    const val = parseFloat(document.getElementById("edit-actual-input").value);
    if (Number.isNaN(val) || val < 0) return;
    try { await updatePredictionActual(id, val); historyState.editingId = null; await loadHistoryPage(); }
    catch (err) { historyState.errorMsg = extractApiError(err); renderHistoryPage(); }
    return;
  }

  const delBtn = e.target.closest("button[data-delete-pred]");
  if (delBtn) {
    const id = Number(delBtn.getAttribute("data-delete-pred"));
    try { await deletePredictionRecord(id); await loadHistoryPage(); }
    catch (err) { historyState.errorMsg = extractApiError(err); renderHistoryPage(); }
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
        { label: "Predicted (kWh)", data: ordered.map((r) => r.predicted_kwh), borderColor: "#5E2AE5", tension: 0.25 },
        { label: "Observed Actual (kWh)", data: ordered.map((r) => r.actual_kwh), borderColor: "#15803D", borderDash: [4, 4], spanGaps: true, tension: 0.25 },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadHistoryPage);
  loadHistoryPage();
});
