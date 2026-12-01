/**
 * PeakSignal What-If Scenario Simulator Page
 * Module: js/simulator.js
 *
 * Combines counterfactual slider sensitivity (POST /predict),
 * named scenario simulations (POST /api/scenarios/run) with explicit
 * "Manual planner adjustment (not ML)" labels beside ML baselines,
 * and a paginated MySQL scenario audit ledger.
 */

const BASELINE_SIM = {
  lag_24: 0.72, lag_48: 0.68, lag_168: 0.75, rolling_mean_24: 0.54,
  is_weekend: 0, holiday: 0, temp: 7.5, apparent_temp: 5.5,
  humidity: 0.8, is_tou: 0, hour: 18, dayofweek: 2,
  price_band: "Flat", acorn_group: "Comfortable",
};

const SCENARIO_PRESETS = [
  { type: "normal", label: "Normal Conditions", manual: false, desc: "ML baseline with standard inputs." },
  { type: "rainy", label: "Rainy Weather", manual: true, desc: "Manual planner adjustment (not ML) preset." },
  { type: "hot", label: "Hot / Heatwave", manual: true, desc: "Manual planner adjustment (not ML) preset." },
  { type: "cold", label: "Cold Weather", manual: false, desc: "ML counterfactual with sub-zero temp." },
  { type: "festival", label: "Festival Period", manual: true, desc: "Manual planner adjustment (not ML): +% surge." },
  { type: "weekend", label: "Weekend / Holiday", manual: true, desc: "Manual planner adjustment (not ML) preset." },
  { type: "custom", label: "Custom ML Vector", manual: false, desc: "Configure weather/calendar manually for ML." },
  { type: "capacity", label: "Alt. Capacity Sizing", manual: true, desc: "Manual planner adjustment (not ML) kW check." },
  { type: "reduction", label: "Demand Management", manual: true, desc: "Manual planner adjustment (not ML): -% shave." },
  { type: "scaling", label: "Portfolio Scaling", manual: true, desc: "Manual planner adjustment (not ML): +homes." },
];

const simState = {
  modified: { ...BASELINE_SIM, temp: 1.5, apparent_temp: -1.0, lag_24: 0.95, is_tou: 1, price_band: "High" },
  origPred: null,
  modPred: null,
  sliderError: null,
  selectedType: "normal",
  scenarioName: "",
  temp: 10,
  humidity: 0.75,
  isWeekend: 0,
  isHoliday: 0,
  festivalName: "Diwali",
  festivalAdj: 15,
  altCapacityKw: 60,
  reductionPct: 10,
  scalingAdd: 15,
  hour: 18,
  scenarioResult: null,
  scenarioError: null,
  historyRuns: [],
  historyTotal: 0,
  historyPage: 0,
  expandedRunIds: new Set(),
  sliderChart: null,
  scenarioChart: null,
};

async function initSimulatorPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Initializing What-If Simulator & Scenario Ledger...");
  try {
    await Promise.all([runSliderSimulation(false), loadScenarioHistoryData(0, false)]);
    renderSimulatorPage();
  } catch (err) {
    showError(root, extractApiError(err), initSimulatorPage);
  }
}

async function runSliderSimulation(shouldRender = true) {
  simState.sliderError = null;
  try {
    const [oRes, mRes] = await Promise.all([
      predictDemand(BASELINE_SIM, { saveHistory: false, source: "simulator" }),
      predictDemand(simState.modified, { saveHistory: false, source: "simulator" }),
    ]);
    simState.origPred = oRes;
    simState.modPred = mRes;
  } catch (err) {
    simState.sliderError = extractApiError(err);
  }
  if (shouldRender) renderSimulatorPage();
}

async function loadScenarioHistoryData(offset, shouldRender = true) {
  const res = await getScenarioHistory(10, offset);
  simState.historyRuns = res.records || [];
  simState.historyTotal = res.total || 0;
  if (shouldRender) renderSimulatorPage();
}

function renderSimulatorPage() {
  const root = document.getElementById("page-root");
  root.innerHTML = `
    <div class="page-stack">
      <div style="padding-top:8px;">
        <p class="hero-kicker">COUNTERFACTUAL SENSITIVITY LAB</p>
        <h1 class="hero-title" style="margin-top:6px;">What-If Scenario Simulator</h1>
        <p class="hero-sub" style="margin-top:4px;">Compare LightGBM day-ahead sensitivity sliders against baseline, or evaluate planner assumptions alongside ML forecasts.</p>
      </div>
      <div class="grid-12">
        <div class="col-span-6">${buildSlidersCard()}</div>
        <div class="col-span-6">${buildSliderOutcomeCard()}</div>
      </div>
      ${buildScenarioSelectorCard()}
      ${buildScenarioHistoryCard()}
    </div>
  `;
  bindSimulatorEvents();
  renderSliderChart();
  if (simState.scenarioResult) renderScenarioChart();
  applyRolePermissions();
}

function buildSlidersCard() {
  const m = simState.modified;
  return createCardHtml({
    title: "Scenario Perturbation Sliders (ML Counterfactual)",
    subtitle: "Perturb ambient temperature, prior 24h lag, or dynamic ToU tariff",
    icon: "sliders",
    actionHtml: `<button type="button" id="match-baseline-btn" class="btn btn-secondary btn-sm">Match Baseline</button>`,
    bodyHtml: `
      <div class="page-stack" style="gap:14px;">
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;"><span>Ambient Temperature</span><strong id="sim-temp-val" class="font-mono text-purple">${Number(m.temp).toFixed(1)} &deg;C</strong></div>
          <input id="sim-temp-range" type="range" min="-5" max="28" step="0.5" value="${m.temp}" />
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;"><span>Prior 24h Consumption Lag</span><strong id="sim-lag-val" class="font-mono text-purple">${Number(m.lag_24).toFixed(2)} kWh</strong></div>
          <input id="sim-lag-range" type="range" min="0.05" max="2.00" step="0.05" value="${m.lag_24}" />
        </div>
        <div class="grid-2" style="gap:12px;">
          <div>
            <label class="field-label">Tariff Structure</label>
            <select id="sim-tou-select" class="select-control">
              <option value="0" ${m.is_tou === 0 ? "selected" : ""}>Standard Flat (0)</option>
              <option value="1" ${m.is_tou === 1 ? "selected" : ""}>Dynamic ToU (1)</option>
            </select>
          </div>
          <div>
            <label class="field-label">Price Band</label>
            <select id="sim-band-select" class="select-control">
              <option ${m.price_band === "Low" ? "selected" : ""}>Low</option>
              <option ${m.price_band === "Normal" ? "selected" : ""}>Normal</option>
              <option ${m.price_band === "Flat" ? "selected" : ""}>Flat</option>
              <option ${m.price_band === "High" ? "selected" : ""}>High</option>
            </select>
          </div>
        </div>
        <button type="button" id="run-slider-sim-btn" class="btn btn-primary" style="width:100%;">Run ML Counterfactual Comparison</button>
      </div>`,
  });
}

function buildSliderOutcomeCard() {
  const o = simState.origPred ? simState.origPred.predicted_kwh : 0;
  const m = simState.modPred ? simState.modPred.predicted_kwh : 0;
  const diff = m - o;
  const pct = o > 0 ? (diff / o) * 100 : 0;
  const errHtml = simState.sliderError ? `<div class="alert-banner alert-err" style="margin-bottom:10px;"><span>${escapeHtml(simState.sliderError)}</span></div>` : "";
  return createCardHtml({
    title: "Baseline vs. Modified Day-Ahead Demand",
    subtitle: "Read-only ML sensitivity preview (not saved to history)",
    icon: "trend",
    bodyHtml: `
      ${errHtml}
      <div class="grid-3" style="gap:10px;margin-bottom:14px;">
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Baseline ML</span><p class="font-mono" style="font-size:18px;font-weight:800;">${o.toFixed(4)} kWh</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Modified ML</span><p class="font-mono text-purple" style="font-size:18px;font-weight:800;">${m.toFixed(4)} kWh</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Delta</span><p class="font-mono ${diff >= 0 ? "text-amber" : "text-green"}" style="font-size:18px;font-weight:800;">${diff >= 0 ? "+" : ""}${pct.toFixed(1)}%</p></div>
      </div>
      <div class="chart-box chart-box-sm"><canvas id="sim-slider-chart"></canvas></div>`,
  });
}

function buildScenarioSelectorCard() {
  const presetBtns = SCENARIO_PRESETS.map((p) => {
    const active = simState.selectedType === p.type ? "preset-card active" : "preset-card";
    const badge = p.manual ? `<span class="badge badge-elevated" style="font-size:10px;">Manual planner adjustment (not ML)</span>` : `<span class="badge badge-purple" style="font-size:10px;">ML Model</span>`;
    return `
      <button type="button" class="${active}" data-scen-type="${p.type}">
        <strong style="font-size:12px;">${escapeHtml(p.label)}</strong>
        <span class="text-muted" style="font-size:11px;margin:6px 0;">${escapeHtml(p.desc)}</span>
        <div>${badge}</div>
      </button>`;
  }).join("");

  const r = simState.scenarioResult;
  const errHtml = simState.scenarioError ? `<div class="alert-banner alert-err" style="margin-bottom:12px;"><span>${escapeHtml(simState.scenarioError)}</span></div>` : "";
  const resHtml = r ? buildScenarioResultHtml(r) : "";

  return createCardHtml({
    title: "Planner Scenario Presets & Saved Audit Runs",
    subtitle: "Weather/calendar ML runs and manual planner adjustment presets (always compared alongside ML baseline)",
    icon: "sliders",
    bodyHtml: `
      ${errHtml}
      <div class="preset-grid" id="scen-presets-grid" style="margin-bottom:16px;">${presetBtns}</div>
      ${buildScenarioInputsHtml()}
      <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;margin-top:14px;">
        <button type="button" id="run-scen-preview-btn" class="btn btn-secondary">Preview Scenario (No Save)</button>
        <button type="button" id="run-scen-save-btn" class="btn btn-primary" data-write-action>Run &amp; Save to MySQL Ledger</button>
      </div>
      ${resHtml}`,
  });
}

function buildScenarioInputsHtml() {
  const t = simState.selectedType;
  let extra = "";
  if (t === "festival") {
    extra = `
      <div><label class="field-label">Festival / Event Name</label><input id="scen-fest-name" class="input-control" value="${escapeHtml(simState.festivalName)}" /></div>
      <div><label class="field-label">Manual Adjustment % (+ / -)</label><input id="scen-fest-pct" type="number" step="1" class="input-control font-mono" value="${simState.festivalAdj}" /></div>`;
  } else if (t === "capacity") {
    extra = `<div><label class="field-label">Alternative Capacity (kW)</label><input id="scen-alt-cap" type="number" step="5" min="5" class="input-control font-mono" value="${simState.altCapacityKw}" /></div>`;
  } else if (t === "reduction") {
    extra = `<div><label class="field-label">Manual Demand Reduction %</label><input id="scen-red-pct" type="number" step="1" min="1" max="50" class="input-control font-mono" value="${simState.reductionPct}" /></div>`;
  } else if (t === "scaling") {
    extra = `<div><label class="field-label">Additional Households (+)</label><input id="scen-scale-add" type="number" step="5" min="1" max="120" class="input-control font-mono" value="${simState.scalingAdd}" /></div>`;
  } else {
    extra = `
      <div><label class="field-label">Scenario Temp (&deg;C)</label><input id="scen-temp" type="number" step="0.5" class="input-control font-mono" value="${simState.temp}" /></div>
      <div><label class="field-label">Humidity (0 - 1)</label><input id="scen-hum" type="number" step="0.05" min="0" max="1" class="input-control font-mono" value="${simState.humidity}" /></div>`;
  }

  return `
    <div class="grid-3" style="gap:12px;">
      <div><label class="field-label">Scenario Label</label><input id="scen-name-input" class="input-control" placeholder="e.g. Winter Peak Stress Test" value="${escapeHtml(simState.scenarioName)}" /></div>
      <div><label class="field-label">Target UK Clock Hour (0-23)</label><input id="scen-hour-input" type="number" min="0" max="23" class="input-control font-mono" value="${simState.hour}" /></div>
      ${extra}
    </div>`;
}

function buildScenarioResultHtml(r) {
  const manualNotice = r.is_festival_adjustment
    ? `<div class="alert-banner alert-warn" style="margin-top:14px;">${getIconSvg("alert")}<span><strong>Manual planner adjustment (not ML):</strong> ${escapeHtml(r.festival_note || "")}</span></div>`
    : `<div class="alert-banner alert-info" style="margin-top:14px;"><span>${escapeHtml(r.festival_note || "")}</span></div>`;

  return `
    <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--border-divider);">
      ${manualNotice}
      <div class="grid-4" style="gap:12px;margin-top:12px;margin-bottom:14px;">
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">ML Baseline Prediction</span><p class="font-mono" style="font-size:18px;font-weight:800;">${Number(r.baseline_prediction_kwh).toFixed(4)} kWh</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">${r.is_festival_adjustment ? "Adjusted Value (Manual)" : "Scenario ML Prediction"}</span><p class="font-mono text-purple" style="font-size:18px;font-weight:800;">${Number(r.scenario_prediction_kwh).toFixed(4)} kWh</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Difference</span><p class="font-mono" style="font-size:18px;font-weight:800;">${r.absolute_difference_kwh >= 0 ? "+" : ""}${Number(r.absolute_difference_kwh).toFixed(4)} kWh (${Number(r.percentage_difference).toFixed(1)}%)</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Effective Utilization</span><p class="font-mono" style="font-size:18px;font-weight:800;">${Number(r.scenario_utilization_pct).toFixed(1)}% (${Number(r.effective_capacity_kw).toFixed(0)} kW)</p></div>
      </div>
      <div class="chart-box chart-box-sm"><canvas id="scen-result-chart"></canvas></div>
    </div>`;
}

function buildScenarioHistoryCard() {
  const rows = simState.historyRuns.map((run) => {
    const isExp = simState.expandedRunIds.has(run.id);
    const manualTag = run.is_festival_adjustment ? `<span class="badge badge-elevated">Manual planner adjustment (not ML)</span>` : `<span class="badge badge-purple">ML</span>`;
    const detailsHtml = isExp
      ? `<div style="margin-top:8px;padding:10px;border-radius:10px;background:var(--bg-page);font-size:11px;">
           <p><strong>Note:</strong> ${escapeHtml(run.festival_note || "Standard run")}</p>
           <p class="font-mono" style="margin-top:4px;">Params: ${escapeHtml(JSON.stringify(run.scenario_parameters))}</p>
           <p class="font-mono" style="margin-top:4px;">Metrics: ${escapeHtml(JSON.stringify(run.result_metadata))}</p>
         </div>`
      : "";
    return `
      <div style="border:1px solid var(--border-card);border-radius:14px;padding:12px;background:var(--bg-card);">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;justify-content:space-between;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
            <span class="badge badge-offpeak">${escapeHtml(run.scenario_type)}</span>
            ${manualTag}
            <strong style="font-size:13px;">${escapeHtml(run.scenario_name)}</strong>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <span class="font-mono" style="font-size:12px;">ML Base: ${Number(run.baseline_prediction).toFixed(3)} &rarr; ${Number(run.scenario_prediction).toFixed(3)} kWh</span>
            <button type="button" class="btn btn-secondary btn-sm" data-toggle-run="${run.id}">${isExp ? "Hide" : "Details"}</button>
            <button type="button" class="btn btn-danger btn-sm" data-delete-run="${run.id}" data-write-action>Delete</button>
          </div>
        </div>
        ${detailsHtml}
      </div>`;
  }).join("");

  const maxPage = Math.max(0, Math.ceil(simState.historyTotal / 10) - 1);
  return createCardHtml({
    title: `Scenario Simulation Audit Ledger (${simState.historyTotal})`,
    subtitle: "Persisted across normalized MySQL tables: scenario_runs, scenario_parameters, scenario_result_metrics",
    icon: "history",
    bodyHtml: `
      <div class="page-stack" style="gap:10px;" id="scen-history-list">${rows || '<p class="text-muted">No scenario runs saved yet.</p>'}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;">
        <span class="text-muted" style="font-size:12px;">Page ${simState.historyPage + 1} of ${maxPage + 1}</span>
        <div style="display:flex;gap:8px;">
          <button type="button" id="scen-prev-btn" class="btn btn-secondary btn-sm" ${simState.historyPage === 0 ? "disabled" : ""}>Previous</button>
          <button type="button" id="scen-next-btn" class="btn btn-secondary btn-sm" ${simState.historyPage >= maxPage ? "disabled" : ""}>Next</button>
        </div>
      </div>`,
  });
}

function bindSimulatorEvents() {
  const tempRange = document.getElementById("sim-temp-range");
  const lagRange = document.getElementById("sim-lag-range");
  tempRange.addEventListener("input", (e) => {
    simState.modified.temp = Number(e.target.value);
    simState.modified.apparent_temp = Number(e.target.value) - 2.0;
    document.getElementById("sim-temp-val").textContent = `${simState.modified.temp.toFixed(1)} °C`;
  });
  lagRange.addEventListener("input", (e) => {
    simState.modified.lag_24 = Number(e.target.value);
    document.getElementById("sim-lag-val").textContent = `${simState.modified.lag_24.toFixed(2)} kWh`;
  });
  document.getElementById("sim-tou-select").addEventListener("change", (e) => { simState.modified.is_tou = Number(e.target.value); });
  document.getElementById("sim-band-select").addEventListener("change", (e) => { simState.modified.price_band = e.target.value; });
  document.getElementById("match-baseline-btn").addEventListener("click", () => { simState.modified = { ...BASELINE_SIM }; runSliderSimulation(true); });
  document.getElementById("run-slider-sim-btn").addEventListener("click", () => runSliderSimulation(true));

  document.getElementById("scen-presets-grid").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-scen-type]");
    if (!btn) return;
    simState.selectedType = btn.getAttribute("data-scen-type");
    if (simState.selectedType === "rainy") { simState.temp = 8; simState.humidity = 0.94; }
    else if (simState.selectedType === "hot") { simState.temp = 29; simState.humidity = 0.45; }
    else if (simState.selectedType === "cold") { simState.temp = -2; simState.humidity = 0.85; }
    renderSimulatorPage();
  });

  document.getElementById("run-scen-preview-btn").addEventListener("click", () => executeNamedScenario(false));
  document.getElementById("run-scen-save-btn").addEventListener("click", () => executeNamedScenario(true));

  document.getElementById("scen-history-list").addEventListener("click", async (e) => {
    const tog = e.target.closest("button[data-toggle-run]");
    if (tog) {
      const id = Number(tog.getAttribute("data-toggle-run"));
      if (simState.expandedRunIds.has(id)) simState.expandedRunIds.delete(id); else simState.expandedRunIds.add(id);
      renderSimulatorPage();
      return;
    }
    const del = e.target.closest("button[data-delete-run]");
    if (del) {
      const id = Number(del.getAttribute("data-delete-run"));
      if (!window.confirm("Delete this scenario run?")) return;
      try {
        await deleteScenarioRun(id);
        await loadScenarioHistoryData(simState.historyPage * 10, true);
      } catch (err) {
        simState.scenarioError = extractApiError(err);
        renderSimulatorPage();
      }
    }
  });

  document.getElementById("scen-prev-btn").addEventListener("click", () => {
    if (simState.historyPage > 0) {
      simState.historyPage -= 1;
      loadScenarioHistoryData(simState.historyPage * 10, true);
    }
  });
  document.getElementById("scen-next-btn").addEventListener("click", () => {
    simState.historyPage += 1;
    loadScenarioHistoryData(simState.historyPage * 10, true);
  });
}

async function executeNamedScenario(saveToHistory) {
  const t = simState.selectedType;
  simState.scenarioName = document.getElementById("scen-name-input").value.trim();
  simState.hour = Number(document.getElementById("scen-hour-input").value) || 18;
  const payload = {
    scenario_name: simState.scenarioName || `${t.toUpperCase()} Scenario`,
    scenario_type: t,
    hour: simState.hour,
    save_to_history: saveToHistory,
  };
  if (t === "festival") {
    simState.festivalName = document.getElementById("scen-fest-name").value;
    simState.festivalAdj = Number(document.getElementById("scen-fest-pct").value);
    payload.festival_name = simState.festivalName;
    payload.festival_adjustment_pct = simState.festivalAdj;
  } else if (t === "capacity") {
    simState.altCapacityKw = Number(document.getElementById("scen-alt-cap").value);
    payload.scenario_capacity_kw = simState.altCapacityKw;
  } else if (t === "reduction") {
    simState.reductionPct = Number(document.getElementById("scen-red-pct").value);
    payload.demand_reduction_pct = simState.reductionPct;
  } else if (t === "scaling") {
    simState.scalingAdd = Number(document.getElementById("scen-scale-add").value);
    payload.additional_household_count = simState.scalingAdd;
  } else {
    simState.temp = Number(document.getElementById("scen-temp").value);
    simState.humidity = Number(document.getElementById("scen-hum").value);
    payload.scenario_temp = simState.temp;
    payload.scenario_apparent_temp = simState.temp - 2;
    payload.scenario_humidity = simState.humidity;
    if (t === "weekend") payload.scenario_is_weekend = 1;
  }

  try {
    simState.scenarioError = null;
    simState.scenarioResult = await runScenario(payload);
    if (saveToHistory) await loadScenarioHistoryData(0, false);
    renderSimulatorPage();
  } catch (err) {
    simState.scenarioError = extractApiError(err);
    renderSimulatorPage();
  }
}

function renderSliderChart() {
  const canvas = document.getElementById("sim-slider-chart");
  if (!canvas || !simState.origPred || !simState.modPred) return;
  if (simState.sliderChart) simState.sliderChart.destroy();
  simState.sliderChart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: ["Baseline ML", "Modified ML"],
      datasets: [{ label: "kWh", data: [simState.origPred.predicted_kwh, simState.modPred.predicted_kwh], backgroundColor: ["#C4B5FD", "#5E2AE5"], borderRadius: 8 }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
  });
}

function renderScenarioChart() {
  const canvas = document.getElementById("scen-result-chart");
  if (!canvas || !simState.scenarioResult) return;
  if (simState.scenarioChart) simState.scenarioChart.destroy();
  const r = simState.scenarioResult;
  simState.scenarioChart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: ["ML Baseline (kWh)", r.is_festival_adjustment ? "Manual Adjustment (kWh)" : "Scenario ML (kWh)"],
      datasets: [{ label: "kWh", data: [r.baseline_prediction_kwh, r.scenario_prediction_kwh], backgroundColor: ["#A78BFA", "#5E2AE5"], borderRadius: 8 }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), initSimulatorPage);
  initSimulatorPage();
});
