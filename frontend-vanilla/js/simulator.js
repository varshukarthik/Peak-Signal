/**
 * PeakSignal What-If Scenario Simulator Page
 * Module: js/simulator.js
 *
 * Combines counterfactual slider sensitivity (POST /predict + POST /predict/batch),
 * named scenario simulations (POST /api/scenarios/run) with explicit
 * "Manual planner adjustment (not ML)" labels beside ML baselines,
 * and a paginated scenario audit log.
 *
 * Zero hardcoded hex literals; all colors read via tokens.css and charts.js.
 */

const BASELINE_SIM = {
  lag_24: 0.72, lag_48: 0.68, lag_168: 0.75, rolling_mean_24: 0.54,
  is_weekend: 0, holiday: 0, temp: 7.5, apparent_temp: 5.5,
  humidity: 0.8, is_tou: 0, hour: 18, dayofweek: 2,
  price_band: "Flat", acorn_group: "Comfortable",
};

const SCENARIO_BASE_INPUT = {
  lag_24: 0.425, lag_48: 0.38, lag_168: 0.45, rolling_mean_24: 0.365,
  is_weekend: 0, holiday: 0, temp: 10.0, apparent_temp: 8.0,
  humidity: 0.75, is_tou: 1, hour: 18, dayofweek: 2,
  price_band: "High", acorn_group: "Comfortable",
};

const SCENARIO_PRESETS = [
  { type: "normal", label: "Normal conditions", manual: false, desc: "ML baseline with standard inputs." },
  { type: "rainy", label: "Rainy weather", manual: true, desc: "Manual planner adjustment (not ML) preset." },
  { type: "hot", label: "Hot / heatwave", manual: true, desc: "Manual planner adjustment (not ML) preset." },
  { type: "cold", label: "Cold weather", manual: false, desc: "ML counterfactual with sub-zero temp." },
  { type: "festival", label: "Festival period", manual: true, desc: "Manual planner adjustment (not ML): +% surge." },
  { type: "weekend", label: "Weekend / holiday", manual: true, desc: "Manual planner adjustment (not ML) preset." },
  { type: "custom", label: "Custom ML vector", manual: false, desc: "Configure weather/calendar manually for ML." },
  { type: "capacity", label: "Alt. capacity sizing", manual: true, desc: "Manual planner adjustment (not ML) kW check." },
  { type: "reduction", label: "Demand management", manual: true, desc: "Manual planner adjustment (not ML): -% shave." },
  { type: "scaling", label: "Portfolio scaling", manual: true, desc: "Manual planner adjustment (not ML): +homes." },
];

const HOURS_24_LABELS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

const simState = {
  modified: { ...BASELINE_SIM, temp: 1.5, apparent_temp: -1.0, lag_24: 0.95, is_tou: 1, price_band: "High" },
  origPred: null,
  modPred: null,
  origHourly: [],
  modHourly: [],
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
  scenBaselineHourly: [],
  scenOutcomeHourly: [],
  scenarioError: null,
  historyRuns: [],
  historyTotal: 0,
  historyPage: 0,
  expandedRunIds: new Set(),
  sliderChart: null,
  scenarioChart: null,
};

function buildHourlyBatchRecords(baseVector) {
  return Array.from({ length: 24 }, (_, h) => ({ ...baseVector, hour: h }));
}

function getUtilizationEval(pct) {
  if (pct > 85) return { status: "Poor", textClass: "text-red" };
  if (pct >= 70) return { status: "Watch", textClass: "text-amber" };
  return { status: "Good", textClass: "text-green" };
}

function formatTimestamp(ts) {
  if (!ts) return "-";
  const raw = String(ts);
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  if (m) return `${m[1]} ${m[2]}`;
  return raw.slice(0, 16);
}

function compute24hPeakCaption(baseVals, scenVals, scenName = "Scenario", extraNote = "") {
  if (!baseVals || !baseVals.length || !scenVals || !scenVals.length) {
    return "Run a comparison to compute 24-hour peak impact.";
  }
  let scenPeakIdx = 0;
  let basePeakIdx = 0;
  for (let i = 1; i < scenVals.length; i += 1) {
    if (scenVals[i] > scenVals[scenPeakIdx]) scenPeakIdx = i;
    if (baseVals[i] > baseVals[basePeakIdx]) basePeakIdx = i;
  }
  const scenPeakVal = Number(scenVals[scenPeakIdx]);
  const baseAtPeakVal = Number(baseVals[scenPeakIdx]);
  const peakDelta = scenPeakVal - baseAtPeakVal;
  const peakPct = baseAtPeakVal > 0 ? (peakDelta / baseAtPeakVal) * 100 : 0;

  const ukPeakIndices = [17, 18, 19];
  const baseUkMean = ukPeakIndices.reduce((s, h) => s + Number(baseVals[h] || 0), 0) / ukPeakIndices.length;
  const scenUkMean = ukPeakIndices.reduce((s, h) => s + Number(scenVals[h] || 0), 0) / ukPeakIndices.length;
  const ukDiff = scenUkMean - baseUkMean;
  const ukPct = baseUkMean > 0 ? (ukDiff / baseUkMean) * 100 : 0;

  const sign = peakDelta >= 0 ? "+" : "";
  const ukSign = ukDiff >= 0 ? "+" : "";
  const peakLabel = HOURS_24_LABELS[scenPeakIdx] || `${scenPeakIdx}:00`;
  const basePeakLabel = HOURS_24_LABELS[basePeakIdx] || `${basePeakIdx}:00`;

  const mainText = `${scenName} peaks at ${peakLabel} (${scenPeakVal.toFixed(3)} kWh vs. ${baseAtPeakVal.toFixed(3)} kWh baseline at ${peakLabel}; ${sign}${peakDelta.toFixed(3)} kWh, ${sign}${peakPct.toFixed(1)}%).`;
  const ukText = ` UK peak (17:00-19:00) mean changes by ${ukSign}${ukDiff.toFixed(3)} kWh (${ukSign}${ukPct.toFixed(1)}%); baseline peaks at ${basePeakLabel}.`;
  return `${mainText}${ukText}${extraNote ? ` ${extraNote}` : ""}`;
}

async function initSimulatorPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Initializing what-if simulator and scenario audit log...");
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
    const [oRes, mRes, oBatch, mBatch] = await Promise.all([
      predictDemand(BASELINE_SIM, { saveHistory: false, source: "simulator" }),
      predictDemand(simState.modified, { saveHistory: false, source: "simulator" }),
      predictBatch(buildHourlyBatchRecords(BASELINE_SIM)),
      predictBatch(buildHourlyBatchRecords(simState.modified)),
    ]);
    simState.origPred = oRes;
    simState.modPred = mRes;
    simState.origHourly = (oBatch?.predictions || []).map((p) => Number(p.predicted_kwh));
    simState.modHourly = (mBatch?.predictions || []).map((p) => Number(p.predicted_kwh));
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
      <div class="hero-row">
        <div>
          <h1 class="hero-title">What-if scenario simulator</h1>
          <p class="hero-sub">Compare LightGBM day-ahead counterfactual curves against baseline, or evaluate planner assumptions alongside calibrated ML forecasts.</p>
        </div>
      </div>
      <div class="grid-12">
        <div class="col-span-5">${buildSlidersCard()}</div>
        <div class="col-span-7">${buildSliderOutcomeCard()}</div>
      </div>
      ${buildScenarioSelectorCard()}
      ${buildScenarioHistoryCard()}
      ${createProvenanceFooterHtml({
        dataset: "UKPN / UCI London Smart Meter Trial (180 households, 1,576,800 hourly readings)",
        windowText: "Train Jan-Oct 2013; held-out test Nov-Dec 2013",
        modelText: "Calibrated LightGBM (lags >= 24h) + planner scenario overrides",
        calibrationText: "October hourly residual bias adjustment",
      })}
    </div>
  `;
  bindSimulatorEvents();
  renderSliderChart();
  if (simState.scenarioResult) renderScenarioChart();
  applyRolePermissions();
}

function buildSlidersCard() {
  const m = simState.modified;
  const tempField = `
    <div>
      <div class="field-label" style="justify-content:space-between;">
        <span>Ambient temperature</span>
        <strong id="sim-temp-val" class="tabular-nums text-actual">${Number(m.temp).toFixed(1)} &deg;C</strong>
      </div>
      <input id="sim-temp-range" type="range" min="-5" max="28" step="0.5" value="${m.temp}" />
    </div>`;
  const lagField = `
    <div>
      <div class="field-label" style="justify-content:space-between;">
        <span style="display:inline-flex;align-items:center;gap:6px;">Prior 24h consumption lag ${createGlossaryTip("lag")}</span>
        <strong id="sim-lag-val" class="tabular-nums text-actual">${Number(m.lag_24).toFixed(2)} kWh</strong>
      </div>
      <input id="sim-lag-range" type="range" min="0.05" max="2.00" step="0.05" value="${m.lag_24}" />
    </div>`;

  const touSelect = createFormFieldHtml({
    labelHtml: `Tariff structure ${createGlossaryTip("ToU")}`,
    inputHtml: `
      <select id="sim-tou-select" class="select-control">
        <option value="0" ${m.is_tou === 0 ? "selected" : ""}>Standard Flat (0)</option>
        <option value="1" ${m.is_tou === 1 ? "selected" : ""}>Dynamic ToU (1)</option>
      </select>`,
  });
  const bandSelect = createFormFieldHtml({
    labelHtml: "Price band",
    inputHtml: `
      <select id="sim-band-select" class="select-control">
        <option ${m.price_band === "Low" ? "selected" : ""}>Low</option>
        <option ${m.price_band === "Normal" ? "selected" : ""}>Normal</option>
        <option ${m.price_band === "Flat" ? "selected" : ""}>Flat</option>
        <option ${m.price_band === "High" ? "selected" : ""}>High</option>
      </select>`,
  });

  return createCardHtml({
    title: "Counterfactual sensitivity sliders",
    subtitle: "Perturb ambient temperature, 24h lag, or tariff inputs (ML counterfactual)",
    icon: "sliders",
    actionHtml: `<button type="button" id="match-baseline-btn" class="btn btn-secondary btn-sm">Reset to baseline</button>`,
    bodyHtml: `
      <div class="page-stack" style="gap:14px;">
        ${createFormGroupHtml({
          title: "Weather & prior-day load",
          bodyHtml: `<div class="page-stack" style="gap:12px;">${tempField}${lagField}</div>`,
        })}
        ${createFormGroupHtml({
          title: "Tariff & price band",
          bodyHtml: `<div class="grid-2" style="gap:12px;">${touSelect}${bandSelect}</div>`,
        })}
        <button type="button" id="run-slider-sim-btn" class="btn btn-primary" style="width:100%;">Run ML counterfactual comparison</button>
      </div>`,
  });
}

function buildSliderOutcomeCard() {
  const o = simState.origPred ? Number(simState.origPred.predicted_kwh) : 0;
  const m = simState.modPred ? Number(simState.modPred.predicted_kwh) : 0;
  const diff = m - o;
  const pct = o > 0 ? (diff / o) * 100 : 0;
  const errHtml = simState.sliderError
    ? `<div class="alert-banner alert-err" style="margin-bottom:10px;">${getIconSvg("alert")}<span>${escapeHtml(simState.sliderError)}</span></div>`
    : "";

  const legendHtml = createChartLegendHtml([
    { kind: "baseline", label: "Baseline ML (kWh)" },
    { kind: "forecast", label: "Modified counterfactual (kWh)" },
    { kind: "box", label: "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);

  const caption = compute24hPeakCaption(
    simState.origHourly,
    simState.modHourly,
    "Modified counterfactual"
  );

  return createCardHtml({
    title: "24-hour baseline vs. modified counterfactual",
    subtitle: `Calibrated ${createGlossaryTip("calibration")} LightGBM day-ahead curve across hours 00:00-23:00 (read-only preview)`,
    icon: "trend",
    primary: true,
    bodyHtml: `
      ${errHtml}
      <div class="grid-3" style="gap:10px;margin-bottom:12px;">
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">Baseline ML (18:00)</span>
          <p class="tabular-nums text-baseline" style="font-size:18px;font-weight:800;margin-top:2px;">${o.toFixed(3)} kWh</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">Modified ML (18:00)</span>
          <p class="tabular-nums text-forecast" style="font-size:18px;font-weight:800;margin-top:2px;">${m.toFixed(3)} kWh</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">Peak-hour delta (18:00)</span>
          <p class="tabular-nums" style="font-size:18px;font-weight:800;margin-top:2px;color:var(--text);">${diff >= 0 ? "+" : ""}${diff.toFixed(3)} kWh (${diff >= 0 ? "+" : ""}${pct.toFixed(1)}%)</p>
        </div>
      </div>
      <div class="chart-box chart-box-md"><canvas id="sim-slider-chart"></canvas></div>
      ${legendHtml}
      <p class="chart-caption">${escapeHtml(caption)}</p>`,
  });
}

function buildScenarioSelectorCard() {
  const presetBtns = SCENARIO_PRESETS.map((p) => {
    const tag = p.manual
      ? createStatusBadge("Manual", "Manual (not ML)")
      : createStatusBadge("Forecast", "ML model");
    return createScenarioCardHtml({
      title: p.label,
      desc: p.desc,
      attrName: "data-scen-type",
      attrVal: p.type,
      active: simState.selectedType === p.type,
      tag,
    });
  }).join("");

  const r = simState.scenarioResult;
  const errHtml = simState.scenarioError
    ? `<div class="alert-banner alert-err" style="margin-bottom:12px;">${getIconSvg("alert")}<span>${escapeHtml(simState.scenarioError)}</span></div>`
    : "";
  const resHtml = r ? buildScenarioResultHtml(r) : "";

  return createCardHtml({
    title: "Planner scenario presets & audit runs",
    subtitle: `Evaluate ML weather/calendar runs and manual planner adjustments alongside coincident peak ${createGlossaryTip("coincident peak")} and headroom ${createGlossaryTip("headroom")}.`,
    icon: "sliders",
    bodyHtml: `
      ${errHtml}
      <div class="preset-grid" id="scen-presets-grid" style="margin-bottom:16px;">${presetBtns}</div>
      ${buildScenarioInputsHtml()}
      <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;margin-top:14px;">
        <button type="button" id="run-scen-preview-btn" class="btn btn-secondary">Preview only</button>
        <button type="button" id="run-scen-save-btn" class="btn btn-primary" data-write-action>Run and save to audit log</button>
      </div>
      ${resHtml}`,
  });
}

function buildScenarioInputsHtml() {
  const t = simState.selectedType;
  let extraFields = "";
  if (t === "festival") {
    extraFields = [
      createFormFieldHtml({
        labelHtml: "Festival / event name",
        inputHtml: `<input id="scen-fest-name" class="input-control" value="${escapeHtml(simState.festivalName)}" />`,
      }),
      createFormFieldHtml({
        labelHtml: "Manual adjustment % (+ / -)",
        inputHtml: `<input id="scen-fest-pct" type="number" step="1" class="input-control tabular-nums" value="${simState.festivalAdj}" />`,
      }),
    ].join("");
  } else if (t === "capacity") {
    extraFields = createFormFieldHtml({
      labelHtml: "Alternative capacity (kW)",
      inputHtml: `<input id="scen-alt-cap" type="number" step="5" min="5" class="input-control tabular-nums" value="${simState.altCapacityKw}" />`,
    });
  } else if (t === "reduction") {
    extraFields = createFormFieldHtml({
      labelHtml: "Manual demand reduction %",
      inputHtml: `<input id="scen-red-pct" type="number" step="1" min="1" max="50" class="input-control tabular-nums" value="${simState.reductionPct}" />`,
    });
  } else if (t === "scaling") {
    extraFields = createFormFieldHtml({
      labelHtml: "Additional households (+)",
      inputHtml: `<input id="scen-scale-add" type="number" step="5" min="1" max="120" class="input-control tabular-nums" value="${simState.scalingAdd}" />`,
    });
  } else {
    extraFields = [
      createFormFieldHtml({
        labelHtml: "Scenario temp (&deg;C)",
        inputHtml: `<input id="scen-temp" type="number" step="0.5" class="input-control tabular-nums" value="${simState.temp}" />`,
      }),
      createFormFieldHtml({
        labelHtml: "Humidity (0 - 1)",
        inputHtml: `<input id="scen-hum" type="number" step="0.05" min="0" max="1" class="input-control tabular-nums" value="${simState.humidity}" />`,
      }),
    ].join("");
  }

  const labelField = createFormFieldHtml({
    labelHtml: "Scenario label",
    inputHtml: `<input id="scen-name-input" class="input-control" placeholder="e.g. Winter peak stress test" value="${escapeHtml(simState.scenarioName)}" />`,
  });
  const hourField = createFormFieldHtml({
    labelHtml: "Target UK clock hour (0-23)",
    inputHtml: `<input id="scen-hour-input" type="number" min="0" max="23" class="input-control tabular-nums" value="${simState.hour}" />`,
  });

  return createFormGroupHtml({
    title: "Scenario parameters",
    bodyHtml: `<div class="grid-3" style="gap:12px;">${labelField}${hourField}${extraFields}</div>`,
  });
}

function buildScenarioResultHtml(r) {
  const manualNotice = r.is_festival_adjustment
    ? `<div class="alert-banner alert-warn" style="margin-top:14px;">${getIconSvg("alert")}<span><strong>Manual planner adjustment (not ML):</strong> ${escapeHtml(r.festival_note || "")}</span></div>`
    : `<div class="alert-banner alert-info" style="margin-top:14px;">${getIconSvg("info")}<span>${escapeHtml(r.festival_note || "")}</span></div>`;

  const utilPct = Number(r.scenario_utilization_pct);
  const utilEval = getUtilizationEval(utilPct);
  const utilBadge = createStatusBadge(utilEval.status, `${utilEval.status} (${utilPct.toFixed(1)}%)`);
  const targetHourLabel = HOURS_24_LABELS[Number(r.hour)] || `${r.hour}:00`;
  const diff = Number(r.absolute_difference_kwh);
  const pct = Number(r.percentage_difference);

  const legendHtml = createChartLegendHtml([
    { kind: "baseline", label: "Baseline ML (kWh)" },
    { kind: "forecast", label: r.is_festival_adjustment ? "Scenario adjustment (kWh)" : "Scenario ML forecast (kWh)" },
    { kind: "box", label: "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);

  const extraCapNote = `At ${targetHourLabel}, portfolio utilization is ${utilPct.toFixed(1)}% (${utilEval.status}) against ${Number(r.effective_capacity_kw).toFixed(0)} kW allocated capacity (${Number(r.scenario_headroom_kw).toFixed(2)} kW headroom).`;
  const caption = compute24hPeakCaption(
    simState.scenBaselineHourly,
    simState.scenOutcomeHourly,
    r.scenario_name || "Scenario",
    extraCapNote
  );

  return `
    <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--border-subtle);">
      ${manualNotice}
      <div class="grid-4" style="gap:12px;margin-top:12px;margin-bottom:14px;">
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">ML baseline (${targetHourLabel})</span>
          <p class="tabular-nums text-baseline" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(r.baseline_prediction_kwh).toFixed(3)} kWh</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">${r.is_festival_adjustment ? "Adjusted value (manual)" : "Scenario ML prediction"}</span>
          <p class="tabular-nums text-forecast" style="font-size:18px;font-weight:800;margin-top:4px;">${Number(r.scenario_prediction_kwh).toFixed(3)} kWh</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">Difference (${targetHourLabel})</span>
          <p class="tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;color:var(--text);">${diff >= 0 ? "+" : ""}${diff.toFixed(3)} kWh (${diff >= 0 ? "+" : ""}${pct.toFixed(1)}%)</p>
        </div>
        <div class="soft-tile">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span class="text-muted" style="font-size:13px;">Capacity utilization</span>
            ${utilBadge}
          </div>
          <p class="tabular-nums" style="font-size:16px;font-weight:700;margin-top:6px;color:var(--text);">${Number(r.effective_capacity_kw).toFixed(0)} kW &middot; Headroom ${Number(r.scenario_headroom_kw).toFixed(2)} kW</p>
        </div>
      </div>
      <div class="chart-box chart-box-md"><canvas id="scen-result-chart"></canvas></div>
      ${legendHtml}
      <p class="chart-caption">${escapeHtml(caption)}</p>
    </div>`;
}

function buildScenarioHistoryCard() {
  const rowsHtml = simState.historyRuns.map((run) => {
    const isExp = simState.expandedRunIds.has(run.id);
    const manualTag = run.is_festival_adjustment
      ? createStatusBadge("Manual", "Manual (not ML)")
      : createStatusBadge("Forecast", "ML model");
    const baseVal = Number(run.baseline_prediction);
    const scenVal = Number(run.scenario_prediction);
    const diff = run.absolute_difference !== undefined ? Number(run.absolute_difference) : scenVal - baseVal;
    const pct = run.percentage_difference !== undefined
      ? Number(run.percentage_difference)
      : (baseVal > 0 ? (diff / baseVal) * 100 : 0);

    const utilRaw = run.result_metadata && run.result_metadata.scenario_utilization_pct !== undefined
      ? Number(run.result_metadata.scenario_utilization_pct)
      : null;
    const utilCell = utilRaw !== null
      ? createStatusBadge(getUtilizationEval(utilRaw).status, `${getUtilizationEval(utilRaw).status} (${utilRaw.toFixed(1)}%)`)
      : `<span class="text-muted">Not recorded</span>`;

    const detailRow = isExp
      ? `<tr>
           <td colspan="7" style="background:var(--bg);padding:12px 14px;">
             <div style="display:flex;flex-direction:column;gap:6px;font-size:13px;">
               <div><strong>Note:</strong> ${escapeHtml(run.festival_note || "Standard ML counterfactual run.")}</div>
               <div class="tabular-nums"><strong>Parameters:</strong> ${escapeHtml(JSON.stringify(run.scenario_parameters || {}))}</div>
               <div class="tabular-nums"><strong>Metrics:</strong> ${escapeHtml(JSON.stringify(run.result_metadata || {}))}</div>
             </div>
           </td>
         </tr>`
      : "";

    return `
      <tr>
        <td><span class="mono-ts">${escapeHtml(formatTimestamp(run.created_at))}</span></td>
        <td>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
            <strong style="font-size:13px;color:var(--text);">${escapeHtml(run.scenario_name)}</strong>
            <span class="badge badge-neutral">${escapeHtml(run.scenario_type)}</span>
            ${manualTag}
          </div>
        </td>
        <td class="num tabular-nums">${baseVal.toFixed(3)}</td>
        <td class="num tabular-nums">${scenVal.toFixed(3)}</td>
        <td class="num tabular-nums">${diff >= 0 ? "+" : ""}${diff.toFixed(3)} (${diff >= 0 ? "+" : ""}${pct.toFixed(1)}%)</td>
        <td>${utilCell}</td>
        <td>
          <div style="display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" data-toggle-run="${run.id}">${isExp ? "Hide" : "Details"}</button>
            <button type="button" class="btn btn-danger btn-sm" data-delete-run="${run.id}" data-write-action>Delete</button>
          </div>
        </td>
      </tr>
      ${detailRow}`;
  }).join("");

  const historyContent = simState.historyRuns.length
    ? `<div class="table-wrap">
         <table class="data-table">
           <thead>
             <tr>
               <th>Timestamp</th>
               <th>Scenario</th>
               <th class="num">Baseline (kWh)</th>
               <th class="num">Scenario (kWh)</th>
               <th class="num">Delta</th>
               <th>Utilization (&lt;70 / 70-85 / &gt;85%)</th>
               <th style="text-align:right;">Actions</th>
             </tr>
           </thead>
           <tbody>${rowsHtml}</tbody>
         </table>
       </div>`
    : createEmptyStateHtml({
        title: "No saved scenario runs yet",
        message: "Select a preset above and choose \"Run and save to audit log\" to store a scenario simulation.",
      });

  const maxPage = Math.max(0, Math.ceil(simState.historyTotal / 10) - 1);
  return createCardHtml({
    title: `Scenario simulation audit log (${simState.historyTotal})`,
    subtitle: "Persisted scenario runs with baseline comparison, parameters, and capacity utilization outcomes",
    icon: "history",
    bodyHtml: `
      <div id="scen-history-list">${historyContent}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;">
        <span class="text-muted tabular-nums" style="font-size:13px;">Page ${simState.historyPage + 1} of ${maxPage + 1}</span>
        <div style="display:flex;gap:8px;">
          <button type="button" id="scen-prev-btn" class="btn btn-secondary btn-sm" ${simState.historyPage === 0 ? "disabled" : ""}>Previous</button>
          <button type="button" id="scen-next-btn" class="btn btn-secondary btn-sm" ${simState.historyPage >= maxPage ? "disabled" : ""}>Next</button>
        </div>
      </div>`,
  });
}

function syncScenarioInputsToState() {
  const nameEl = document.getElementById("scen-name-input");
  const hourEl = document.getElementById("scen-hour-input");
  if (nameEl) simState.scenarioName = nameEl.value;
  if (hourEl && hourEl.value !== "") simState.hour = Number(hourEl.value);

  const festNameEl = document.getElementById("scen-fest-name");
  const festPctEl = document.getElementById("scen-fest-pct");
  const altCapEl = document.getElementById("scen-alt-cap");
  const redPctEl = document.getElementById("scen-red-pct");
  const scaleAddEl = document.getElementById("scen-scale-add");
  const tempEl = document.getElementById("scen-temp");
  const humEl = document.getElementById("scen-hum");

  if (festNameEl) simState.festivalName = festNameEl.value;
  if (festPctEl && festPctEl.value !== "") simState.festivalAdj = Number(festPctEl.value);
  if (altCapEl && altCapEl.value !== "") simState.altCapacityKw = Number(altCapEl.value);
  if (redPctEl && redPctEl.value !== "") simState.reductionPct = Number(redPctEl.value);
  if (scaleAddEl && scaleAddEl.value !== "") simState.scalingAdd = Number(scaleAddEl.value);
  if (tempEl && tempEl.value !== "") simState.temp = Number(tempEl.value);
  if (humEl && humEl.value !== "") simState.humidity = Number(humEl.value);
}

function bindSimulatorEvents() {
  const tempRange = document.getElementById("sim-temp-range");
  const lagRange = document.getElementById("sim-lag-range");
  if (tempRange) {
    tempRange.addEventListener("input", (e) => {
      simState.modified.temp = Number(e.target.value);
      simState.modified.apparent_temp = Number(e.target.value) - 2.0;
      const valEl = document.getElementById("sim-temp-val");
      if (valEl) valEl.textContent = `${simState.modified.temp.toFixed(1)} °C`;
    });
  }
  if (lagRange) {
    lagRange.addEventListener("input", (e) => {
      simState.modified.lag_24 = Number(e.target.value);
      const valEl = document.getElementById("sim-lag-val");
      if (valEl) valEl.textContent = `${simState.modified.lag_24.toFixed(2)} kWh`;
    });
  }

  const touSelect = document.getElementById("sim-tou-select");
  const bandSelect = document.getElementById("sim-band-select");
  if (touSelect) touSelect.addEventListener("change", (e) => { simState.modified.is_tou = Number(e.target.value); });
  if (bandSelect) bandSelect.addEventListener("change", (e) => { simState.modified.price_band = e.target.value; });

  const resetBtn = document.getElementById("match-baseline-btn");
  if (resetBtn) resetBtn.addEventListener("click", () => { simState.modified = { ...BASELINE_SIM }; runSliderSimulation(true); });

  const runSliderBtn = document.getElementById("run-slider-sim-btn");
  if (runSliderBtn) runSliderBtn.addEventListener("click", () => runSliderSimulation(true));

  const presetsGrid = document.getElementById("scen-presets-grid");
  if (presetsGrid) {
    presetsGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-scen-type]");
      if (!btn) return;
      syncScenarioInputsToState();
      simState.selectedType = btn.getAttribute("data-scen-type");
      if (simState.selectedType === "rainy") { simState.temp = 8; simState.humidity = 0.94; }
      else if (simState.selectedType === "hot") { simState.temp = 29; simState.humidity = 0.45; }
      else if (simState.selectedType === "cold") { simState.temp = -2; simState.humidity = 0.85; }
      renderSimulatorPage();
    });
  }

  const previewBtn = document.getElementById("run-scen-preview-btn");
  const saveBtn = document.getElementById("run-scen-save-btn");
  if (previewBtn) previewBtn.addEventListener("click", () => executeNamedScenario(false));
  if (saveBtn) saveBtn.addEventListener("click", () => executeNamedScenario(true));

  const historyList = document.getElementById("scen-history-list");
  if (historyList) {
    historyList.addEventListener("click", async (e) => {
      const tog = e.target.closest("button[data-toggle-run]");
      if (tog) {
        syncScenarioInputsToState();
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
  }

  const prevBtn = document.getElementById("scen-prev-btn");
  const nextBtn = document.getElementById("scen-next-btn");
  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      if (simState.historyPage > 0) {
        simState.historyPage -= 1;
        loadScenarioHistoryData(simState.historyPage * 10, true);
      }
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      simState.historyPage += 1;
      loadScenarioHistoryData(simState.historyPage * 10, true);
    });
  }
}

async function executeNamedScenario(saveToHistory) {
  syncScenarioInputsToState();
  const t = simState.selectedType;
  const trimmedName = (simState.scenarioName || "").trim();
  const hourVal = Number.isFinite(simState.hour) ? Math.max(0, Math.min(23, simState.hour)) : 18;
  simState.hour = hourVal;

  const payload = {
    scenario_name: trimmedName || `${t.toUpperCase()} Scenario`,
    scenario_type: t,
    hour: hourVal,
    save_to_history: saveToHistory,
  };
  if (t === "festival") {
    payload.festival_name = simState.festivalName;
    payload.festival_adjustment_pct = simState.festivalAdj;
  } else if (t === "capacity") {
    payload.scenario_capacity_kw = simState.altCapacityKw;
  } else if (t === "reduction") {
    payload.demand_reduction_pct = simState.reductionPct;
  } else if (t === "scaling") {
    payload.additional_household_count = simState.scalingAdd;
  } else {
    payload.scenario_temp = simState.temp;
    payload.scenario_apparent_temp = simState.temp - 2;
    payload.scenario_humidity = simState.humidity;
    if (t === "weekend") payload.scenario_is_weekend = 1;
  }

  try {
    simState.scenarioError = null;
    const basePromise = predictBatch(buildHourlyBatchRecords(SCENARIO_BASE_INPUT));
    const isWeatherBatch = !["festival", "capacity", "reduction", "scaling"].includes(t);
    const scenVector = {
      ...SCENARIO_BASE_INPUT,
      temp: simState.temp,
      apparent_temp: simState.temp - 2,
      humidity: simState.humidity,
      is_weekend: t === "weekend" ? 1 : SCENARIO_BASE_INPUT.is_weekend,
    };
    const scenBatchPromise = isWeatherBatch
      ? predictBatch(buildHourlyBatchRecords(scenVector))
      : Promise.resolve(null);

    const [scenRes, baseBatch, scenBatch] = await Promise.all([
      runScenario(payload),
      basePromise,
      scenBatchPromise,
    ]);

    simState.scenarioResult = scenRes;
    const base24 = (baseBatch?.predictions || []).map((p) => Number(p.predicted_kwh));
    simState.scenBaselineHourly = base24;

    if (scenBatch && scenBatch.predictions) {
      simState.scenOutcomeHourly = scenBatch.predictions.map((p) => Number(p.predicted_kwh));
    } else if (t === "festival") {
      const factor = 1 + (Number(simState.festivalAdj) || 0) / 100;
      simState.scenOutcomeHourly = base24.map((v) => Number((v * factor).toFixed(4)));
    } else if (t === "reduction") {
      const factor = 1 - (Number(simState.reductionPct) || 0) / 100;
      simState.scenOutcomeHourly = base24.map((v) => Number((v * factor).toFixed(4)));
    } else if (t === "scaling") {
      const baseAtHr = Number(scenRes.baseline_prediction_kwh);
      const scenAtHr = Number(scenRes.scenario_prediction_kwh);
      const scaleFactor = baseAtHr > 0 ? scenAtHr / baseAtHr : 1;
      simState.scenOutcomeHourly = base24.map((v) => Number((v * scaleFactor).toFixed(4)));
    } else {
      simState.scenOutcomeHourly = [...base24];
    }

    if (saveToHistory) await loadScenarioHistoryData(0, false);
    renderSimulatorPage();
  } catch (err) {
    simState.scenarioError = extractApiError(err);
    renderSimulatorPage();
  }
}

function renderSliderChart() {
  const canvas = document.getElementById("sim-slider-chart");
  if (!canvas || !simState.origHourly.length || !simState.modHourly.length) return;
  if (simState.sliderChart) simState.sliderChart.destroy();

  simState.sliderChart = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels: HOURS_24_LABELS,
      datasets: [
        {
          label: "Baseline ML (kWh)",
          shortLabel: "Baseline",
          data: simState.origHourly,
          ...getDatasetStyle("baseline"),
        },
        {
          label: "Modified counterfactual (kWh)",
          shortLabel: "Modified",
          data: simState.modHourly,
          ...getDatasetStyle("forecast"),
        },
      ],
    },
    options: getBaseChartOptions({
      yTitle: "Demand (kWh)",
      xMaxTicks: 8,
      showLegend: false,
      topPad: 28,
      rightPad: 76,
      ukPeakBand: { enabled: true, label: "UK peak" },
      directLabels: { enabled: true, lineLabels: true },
      extraScales: {
        y: { suggestedMax: Math.ceil((Math.max(...simState.origHourly, ...simState.modHourly) + 0.16) * 10) / 10 },
      },
    }),
  });
}

function renderScenarioChart() {
  const canvas = document.getElementById("scen-result-chart");
  if (!canvas || !simState.scenarioResult) return;
  if (simState.scenarioChart) simState.scenarioChart.destroy();

  const r = simState.scenarioResult;
  const baseSeries = simState.scenBaselineHourly.length ? simState.scenBaselineHourly : [Number(r.baseline_prediction_kwh)];
  const scenSeries = simState.scenOutcomeHourly.length ? simState.scenOutcomeHourly : [Number(r.scenario_prediction_kwh)];
  const labels = baseSeries.length === 24 ? HOURS_24_LABELS : [HOURS_24_LABELS[Number(r.hour)] || `${r.hour}:00`];

  simState.scenarioChart = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Baseline ML (kWh)",
          shortLabel: "Baseline",
          data: baseSeries,
          ...getDatasetStyle("baseline"),
        },
        {
          label: r.is_festival_adjustment ? "Scenario adjustment (kWh)" : "Scenario ML forecast (kWh)",
          shortLabel: "Scenario",
          data: scenSeries,
          ...getDatasetStyle("forecast"),
        },
      ],
    },
    options: getBaseChartOptions({
      yTitle: "Demand (kWh)",
      xMaxTicks: 8,
      showLegend: false,
      topPad: 28,
      rightPad: 76,
      ukPeakBand: { enabled: true, label: "UK peak" },
      directLabels: { enabled: true, lineLabels: true },
      extraScales: {
        y: { suggestedMax: Math.ceil((Math.max(...baseSeries, ...scenSeries) + 0.16) * 10) / 10 },
      },
    }),
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), initSimulatorPage);
  initSimulatorPage();
});
