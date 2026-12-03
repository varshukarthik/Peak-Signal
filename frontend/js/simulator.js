/**
 * PeakSignal What-If Scenario Simulator Page (Addendum v3 Manager & Detailed Dual View)
 * Module: js/simulator.js
 *
 * Combines 4 quick situation cards (Normal, Rainy, Heatwave, Cold), collapsible
 * planner scenarios & counterfactual sensitivity sliders (POST /predict + POST /predict/batch),
 * named scenario evaluations (POST /api/scenarios/run) using the shared capacity STATUS RULE
 * (<80% OK / 80-100% Getting close / >100% Over limit), Chart/Table toggle, and
 * safe saved-plan actions with confirmation dialogs.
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

const PRIMARY_SCENARIO_TYPES = ["normal", "rainy", "hot", "cold"];

const SCENARIO_PRESETS = [
  {
    type: "normal",
    simpleLabel: "Normal",
    label: "Normal conditions",
    manual: false,
    simpleDesc: "Mild day with standard evening settings.",
    desc: "ML baseline with standard inputs.",
  },
  {
    type: "rainy",
    simpleLabel: "Rainy",
    label: "Rainy weather",
    manual: true,
    simpleDesc: "Cool, wet evening (8 °C, 94% humidity).",
    desc: "Manual planner adjustment (not ML) preset.",
  },
  {
    type: "hot",
    simpleLabel: "Heatwave",
    label: "Hot / heatwave",
    manual: true,
    simpleDesc: "Hot summer evening (29 °C, 45% humidity).",
    desc: "Manual planner adjustment (not ML) preset.",
  },
  {
    type: "cold",
    simpleLabel: "Cold",
    label: "Cold weather",
    manual: false,
    simpleDesc: "Freezing winter evening (-2 °C, 85% humidity).",
    desc: "ML counterfactual with sub-zero temp.",
  },
  {
    type: "festival",
    simpleLabel: "Festival or event",
    label: "Festival period",
    manual: true,
    simpleDesc: "Add a manual percentage bump for a big event.",
    desc: "Manual planner adjustment (not ML): +% surge.",
  },
  {
    type: "weekend",
    simpleLabel: "Weekend / holiday",
    label: "Weekend / holiday",
    manual: true,
    simpleDesc: "Test daytime and evening weekend patterns.",
    desc: "Manual planner adjustment (not ML) preset.",
  },
  {
    type: "custom",
    simpleLabel: "Custom weather",
    label: "Custom ML vector",
    manual: false,
    simpleDesc: "Enter your own temperature and humidity.",
    desc: "Configure weather/calendar manually for ML.",
  },
  {
    type: "capacity",
    simpleLabel: "Different power limit",
    label: "Alt. capacity sizing",
    manual: true,
    simpleDesc: "Check a higher or lower kilowatt limit.",
    desc: "Manual planner adjustment (not ML) kW check.",
  },
  {
    type: "reduction",
    simpleLabel: "Cut peak demand",
    label: "Demand management",
    manual: true,
    simpleDesc: "Estimate a percentage drop from energy saving.",
    desc: "Manual planner adjustment (not ML): -% shave.",
  },
  {
    type: "scaling",
    simpleLabel: "Add more homes",
    label: "Portfolio scaling",
    manual: true,
    simpleDesc: "Estimate demand when adding extra homes.",
    desc: "Manual planner adjustment (not ML): +homes.",
  },
];

const HOURS_24_LABELS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

const simState = {
  modified: { ...BASELINE_SIM, temp: 1.5, apparent_temp: -1.0, lag_24: 0.95, is_tou: 1, price_band: "High" },
  origPred: null,
  modPred: null,
  origHourly: [],
  modHourly: [],
  sliderError: null,
  sliderShowAsTable: false,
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
  scenShowAsTable: false,
  moreSituationsOpen: false,
  customSlidersOpen: false,
  activePortfolio: null,
  historyRuns: [],
  historyTotal: 0,
  historyPage: 0,
  expandedRunIds: new Set(),
  deletedScenarios: [],
  sliderChart: null,
  scenarioChart: null,
};

function buildHourlyBatchRecords(baseVector) {
  return Array.from({ length: 24 }, (_, h) => ({ ...baseVector, hour: h }));
}

function formatTimestamp(ts) {
  if (!ts) return "-";
  const raw = String(ts);
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  if (m) return `${m[1]} ${m[2]}`;
  return raw.slice(0, 16);
}

function getPresetMeta(type) {
  return SCENARIO_PRESETS.find((p) => p.type === type) || SCENARIO_PRESETS[0];
}

function getModelTypeLabel(isManual) {
  if (isSimpleMode()) {
    return isManual ? "Rule-of-thumb estimate" : "Computer forecast";
  }
  return isManual ? "Manual (not ML)" : "ML model";
}

function getSituationPhrase(r) {
  const t = r.scenario_type;
  if (t === "normal") return "In normal weather";
  if (t === "rainy") return "In rainy weather";
  if (t === "hot") return "In a heatwave";
  if (t === "cold") return "In cold weather";
  if (t === "festival") {
    const fest = (r.scenario_parameters && r.scenario_parameters.festival_name) || r.scenario_name || "this event";
    return `During ${fest}`;
  }
  if (t === "weekend") return "On a weekend or holiday";
  if (t === "custom") return "With your custom weather";
  if (t === "capacity") return `With a ${Number(r.effective_capacity_kw).toFixed(0)} kW limit`;
  if (t === "reduction") return "With demand cuts";
  if (t === "scaling") return "With more homes added";
  return `In ${r.scenario_name || "this what-if"}`;
}

function buildScenarioVerdict(r, capEval) {
  const baseVal = Number(r.baseline_prediction_kwh);
  const scenVal = Number(r.scenario_prediction_kwh);
  const diff = Number(r.absolute_difference_kwh);
  const absDiff = Math.abs(diff);
  const hour = Number(r.hour);
  const simple = isSimpleMode();

  const timePhrase = hour >= 17 && hour <= 19
    ? (simple ? "evening use" : `peak-hour (${HOURS_24_LABELS[hour] || `${hour}:00`}) use`)
    : `use at ${simple ? formatHourShortAmPm(hour) : (HOURS_24_LABELS[hour] || `${hour}:00`)}`;

  const sitPhrase = getSituationPhrase(r);

  let arrow = "";
  let directionWord = "Same";
  let directionStatus = "Neutral";
  let sentence = "";

  if (r.scenario_type === "capacity") {
    sentence = `${sitPhrase}, ${timePhrase} stays at ${scenVal.toFixed(2)} kWh per home, using ${capEval.pct.toFixed(0)}% of your limit (${capEval.label}).`;
  } else if (absDiff < 0.0005) {
    sentence = `${sitPhrase}, ${timePhrase} stays the same at ${scenVal.toFixed(2)} kWh per home.`;
  } else if (diff > 0) {
    arrow = "\u2191";
    directionWord = "Up";
    directionStatus = "Watch";
    sentence = `${sitPhrase}, ${timePhrase} goes up by ${absDiff.toFixed(2)} kWh (from ${baseVal.toFixed(2)} kWh to ${scenVal.toFixed(2)} kWh).`;
  } else {
    arrow = "\u2193";
    directionWord = "Down";
    directionStatus = "Good";
    sentence = `${sitPhrase}, ${timePhrase} goes down by ${absDiff.toFixed(2)} kWh (from ${baseVal.toFixed(2)} kWh to ${scenVal.toFixed(2)} kWh).`;
  }

  return {
    arrow,
    directionWord,
    directionLabel: arrow ? `${arrow} ${directionWord}` : directionWord,
    directionStatus,
    sentence,
  };
}

function compute24hPeakCaption(baseVals, scenVals, scenName = "Scenario", extraNote = "") {
  if (!baseVals || !baseVals.length || !scenVals || !scenVals.length) {
    return "Test a situation to see the 24-hour comparison.";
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

  if (isSimpleMode()) {
    const peakHourWord = formatHourShortAmPm(scenPeakIdx);
    const dirWord = Math.abs(ukDiff) < 0.001
      ? "stays about the same"
      : ukDiff > 0
      ? `is ${Math.abs(ukDiff).toFixed(2)} kWh higher`
      : `is ${Math.abs(ukDiff).toFixed(2)} kWh lower`;
    const main = `Busiest hour in ${scenName} is ${peakHourWord} (${scenPeakVal.toFixed(2)} kWh per home). Busy evening use (5–7 pm) ${dirWord} than normal.`;
    return extraNote ? `${main} ${extraNote}` : main;
  }

  const sign = peakDelta >= 0 ? "+" : "";
  const ukSign = ukDiff >= 0 ? "+" : "";
  const peakLabel = HOURS_24_LABELS[scenPeakIdx] || `${scenPeakIdx}:00`;
  const basePeakLabel = HOURS_24_LABELS[basePeakIdx] || `${basePeakIdx}:00`;

  const mainText = `${scenName} peaks at ${peakLabel} (${scenPeakVal.toFixed(3)} kWh vs. ${baseAtPeakVal.toFixed(3)} kWh baseline at ${peakLabel}; ${sign}${peakDelta.toFixed(3)} kWh, ${sign}${peakPct.toFixed(1)}%).`;
  const ukText = ` UK peak (17:00-19:00) mean changes by ${ukSign}${ukDiff.toFixed(3)} kWh (${ukSign}${ukPct.toFixed(1)}%); baseline peaks at ${basePeakLabel}.`;
  return `${mainText}${ukText}${extraNote ? ` ${extraNote}` : ""}`;
}

function render24hComparisonTableHtml({ caption, baseLabel, scenLabel, baseSeries, scenSeries, labels }) {
  const rowsHtml = (labels || [])
    .map((lbl, idx) => {
      const b = Number(baseSeries[idx] ?? 0);
      const s = Number(scenSeries[idx] ?? 0);
      const d = s - b;
      const sign = d >= 0 ? "+" : "";
      return `
        <tr>
          <td class="mono-ts">${escapeHtml(lbl)}</td>
          <td class="num tabular-nums">${b.toFixed(3)} kWh</td>
          <td class="num tabular-nums">${s.toFixed(3)} kWh</td>
          <td class="num tabular-nums">${sign}${d.toFixed(3)} kWh</td>
        </tr>`;
    })
    .join("");

  return `
    <div class="table-wrap" style="max-height:300px;overflow-y:auto;">
      <table class="data-table">
        <caption>${escapeHtml(caption)}</caption>
        <thead>
          <tr>
            <th scope="col">Hour</th>
            <th scope="col" class="num">${escapeHtml(baseLabel)}</th>
            <th scope="col" class="num">${escapeHtml(scenLabel)}</th>
            <th scope="col" class="num">Difference</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>`;
}

async function initSimulatorPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Loading what-if situations and saved plans...");
  try {
    const [, , portRes] = await Promise.all([
      runSliderSimulation(false),
      loadScenarioHistoryData(0, false),
      getPortfolio().catch(() => null),
      executeNamedScenario(false, false),
    ]);
    simState.activePortfolio = portRes || simState.activePortfolio;
    renderSimulatorPage();
  } catch (err) {
    showError(root, formatFriendlyError(err), initSimulatorPage);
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
    simState.sliderError = formatFriendlyError(err);
  }
  if (shouldRender) renderSimulatorPage();
}

async function loadScenarioHistoryData(offset, shouldRender = true) {
  const [res, delRes] = await Promise.all([
    getScenarioHistory(10, offset),
    getRecentlyDeleted(10).catch(() => null),
  ]);
  simState.historyRuns = res.records || [];
  simState.historyTotal = res.total || 0;
  simState.deletedScenarios = (delRes && delRes.scenarios) || [];
  if (shouldRender) renderSimulatorPage();
}

function renderSimulatorPage() {
  const root = document.getElementById("page-root");
  root.innerHTML = `
    <div class="page-stack">
      ${buildPageHeaderHtml({ pageFile: "simulator.html" })}
      ${buildScenarioSelectorCard()}
      ${buildCustomSlidersSectionHtml()}
      ${buildScenarioHistoryCard()}
      ${buildRecentlyDeletedScenariosHtml()}
      ${buildPageHelpDetailsHtml("simulator.html")}
      ${createProvenanceFooterHtml({
        dataset: "UKPN / UCI London Smart Meter Trial (180 households, 1,576,800 hourly readings)",
        windowText: "Train Jan–Oct 2013; held-out test Nov–Dec 2013",
        modelText: "Calibrated LightGBM (lags >= 24h) + planner scenario overrides",
        calibrationText: "October hourly residual bias adjustment",
      })}
    </div>
  `;
  bindSimulatorEvents();
  if (simState.scenarioResult && !simState.scenShowAsTable) renderScenarioChart();
  if (!simState.sliderShowAsTable) renderSliderChart();
  applyRolePermissions();
}

function buildScenarioCardItemHtml(p) {
  const simple = isSimpleMode();
  const title = simple ? p.simpleLabel : p.label;
  const desc = simple ? p.simpleDesc : p.desc;
  const badgeKind = p.manual ? "Manual" : "Forecast";
  const badgeText = getModelTypeLabel(p.manual);
  const tag = createStatusBadge(badgeKind, badgeText);
  return createScenarioCardHtml({
    title,
    desc,
    attrName: "data-scen-type",
    attrVal: p.type,
    active: simState.selectedType === p.type,
    tag,
  });
}

function buildScenarioSelectorCard() {
  const simple = isSimpleMode();
  const primaryPresets = SCENARIO_PRESETS.filter((p) => PRIMARY_SCENARIO_TYPES.includes(p.type));
  const morePresets = SCENARIO_PRESETS.filter((p) => !PRIMARY_SCENARIO_TYPES.includes(p.type));

  const primaryBtns = primaryPresets.map(buildScenarioCardItemHtml).join("");
  const moreBtns = morePresets.map(buildScenarioCardItemHtml).join("");
  const isMoreActive = !PRIMARY_SCENARIO_TYPES.includes(simState.selectedType);
  const moreOpenAttr = !simple || simState.moreSituationsOpen || isMoreActive ? "open" : "";

  const r = simState.scenarioResult;
  const errHtml = simState.scenarioError
    ? `<div class="alert-banner alert-err" style="margin-bottom:12px;">${getIconSvg("alert")}<span>${escapeHtml(simState.scenarioError)}</span></div>`
    : "";
  const resHtml = r ? buildScenarioResultHtml(r) : "";

  const previewLabel = simple ? "Test this what-if" : "Preview only";
  const saveLabel = simple ? "Save this plan" : "Run and save to audit log";

  return createCardHtml({
    title: simple ? "Pick a situation to test" : "Planner scenario presets & audit runs",
    subtitle: simple
      ? `Tap Normal, Rainy, Heatwave, or Cold to see how evening use and your group limit ${createGlossaryTip("headroom")} respond.`
      : `Evaluate ML weather/calendar runs and manual planner adjustments alongside coincident peak ${createGlossaryTip("coincident peak")} and headroom ${createGlossaryTip("headroom")}.`,
    icon: "sliders",
    primary: true,
    bodyHtml: `
      ${errHtml}
      <div id="scen-presets-grid">
        <div class="preset-grid" style="margin-bottom:12px;">${primaryBtns}</div>
        <details class="help-card" id="more-situations-details" ${moreOpenAttr} style="margin-bottom:14px;">
          <summary>
            <span>${simple ? "More situations (events, weekend, different limit &amp; saving power)" : "More planner situations (events, weekend, custom vector, capacity, reduction, scaling)"}</span>
            <span style="font-size:14px;font-weight:600;">Open / Close</span>
          </summary>
          <div class="preset-grid" style="margin-top:12px;">${moreBtns}</div>
        </details>
      </div>
      ${buildScenarioInputsHtml()}
      <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;margin-top:14px;">
        <button type="button" id="run-scen-preview-btn" class="btn btn-primary">${previewLabel}</button>
        <button type="button" id="run-scen-save-btn" class="btn btn-secondary" data-write-action>${saveLabel}</button>
      </div>
      ${resHtml}`,
  });
}

function buildScenarioInputsHtml() {
  const t = simState.selectedType;
  const simple = isSimpleMode();
  let extraFields = "";
  if (t === "festival") {
    extraFields = [
      createFormFieldHtml({
        labelHtml: simple ? "Event name" : "Festival / event name",
        inputHtml: `<input id="scen-fest-name" class="input-control" value="${escapeHtml(simState.festivalName)}" />`,
      }),
      createFormFieldHtml({
        labelHtml: simple ? "Extra demand (% + or -)" : "Manual adjustment % (+ / -)",
        inputHtml: `<input id="scen-fest-pct" type="number" step="1" class="input-control tabular-nums" value="${simState.festivalAdj}" />`,
      }),
    ].join("");
  } else if (t === "capacity") {
    extraFields = createFormFieldHtml({
      labelHtml: simple ? "Power limit to test (kW)" : "Alternative capacity (kW)",
      inputHtml: `<input id="scen-alt-cap" type="number" step="5" min="5" class="input-control tabular-nums" value="${simState.altCapacityKw}" />`,
    });
  } else if (t === "reduction") {
    extraFields = createFormFieldHtml({
      labelHtml: simple ? "Demand cut (%)" : "Manual demand reduction %",
      inputHtml: `<input id="scen-red-pct" type="number" step="1" min="1" max="50" class="input-control tabular-nums" value="${simState.reductionPct}" />`,
    });
  } else if (t === "scaling") {
    extraFields = createFormFieldHtml({
      labelHtml: simple ? "Extra homes to add (+)" : "Additional households (+)",
      inputHtml: `<input id="scen-scale-add" type="number" step="5" min="1" max="120" class="input-control tabular-nums" value="${simState.scalingAdd}" />`,
    });
  } else {
    extraFields = [
      createFormFieldHtml({
        labelHtml: simple ? "Temperature (&deg;C)" : "Scenario temp (&deg;C)",
        inputHtml: `<input id="scen-temp" type="number" step="0.5" class="input-control tabular-nums" value="${simState.temp}" />`,
      }),
      createFormFieldHtml({
        labelHtml: "Humidity (0 - 1)",
        inputHtml: `<input id="scen-hum" type="number" step="0.05" min="0" max="1" class="input-control tabular-nums" value="${simState.humidity}" />`,
      }),
    ].join("");
  }

  const labelField = createFormFieldHtml({
    labelHtml: simple ? "Plan name (optional)" : "Scenario label",
    inputHtml: `<input id="scen-name-input" class="input-control" placeholder="e.g. Winter peak stress test" value="${escapeHtml(simState.scenarioName)}" />`,
  });
  const hourField = createFormFieldHtml({
    labelHtml: simple ? "Hour of day (0-23)" : "Target UK clock hour (0-23)",
    inputHtml: `<input id="scen-hour-input" type="number" min="0" max="23" class="input-control tabular-nums" value="${simState.hour}" />`,
  });

  return createFormGroupHtml({
    title: simple ? "What-if settings" : "Scenario parameters",
    bodyHtml: `<div class="grid-3" style="gap:12px;">${labelField}${hourField}${extraFields}</div>`,
  });
}

function buildScenarioResultHtml(r) {
  const simple = isSimpleMode();
  const limitKw = Number(r.effective_capacity_kw || 50);
  const capEval = formatCapacityDisplay(r);
  const capBadgeText = simple ? capEval.simpleBadge : capEval.detailedBadge;
  const capBadge = createStatusBadge(capEval.status, capBadgeText);

  const verdict = buildScenarioVerdict(r, capEval);
  const targetHourLabel = HOURS_24_LABELS[Number(r.hour)] || `${r.hour}:00`;
  const baseVal = Number(r.baseline_prediction_kwh);
  const scenVal = Number(r.scenario_prediction_kwh);
  const diff = Number(r.absolute_difference_kwh);
  const pct = Number(r.percentage_difference);
  const sign = diff >= 0 ? "+" : "";
  const methodBadge = createStatusBadge(r.is_festival_adjustment ? "Manual" : "Forecast", getModelTypeLabel(Boolean(r.is_festival_adjustment)));

  const manualNotice = !simple && r.festival_note
    ? `<div class="alert-banner ${r.is_festival_adjustment ? "alert-warn" : "alert-info"}" style="margin-top:12px;">${getIconSvg(r.is_festival_adjustment ? "alert" : "info")}<span>${r.is_festival_adjustment ? "<strong>Manual planner adjustment (not ML):</strong> " : ""}${escapeHtml(r.festival_note)}</span></div>`
    : (simple && r.is_festival_adjustment
      ? `<div class="alert-banner alert-warn" style="margin-top:12px;">${getIconSvg("alert")}<span><strong>Rule-of-thumb estimate:</strong> This result applies a simple percentage or group rule rather than the full computer forecast.</span></div>`
      : "");

  const baseSeries = simState.scenBaselineHourly.length ? simState.scenBaselineHourly : [baseVal];
  const scenSeries = simState.scenOutcomeHourly.length ? simState.scenOutcomeHourly : [scenVal];
  const chartLabels = baseSeries.length === 24 ? HOURS_24_LABELS : [targetHourLabel];
  const baseLegendLabel = simple ? "Normal (kWh)" : "Baseline ML (kWh)";
  const scenLegendLabel = r.is_festival_adjustment
    ? (simple ? "What-if rule-of-thumb (kWh)" : "Scenario adjustment (kWh)")
    : (simple ? "What-if forecast (kWh)" : "Scenario ML forecast (kWh)");

  const legendHtml = createChartLegendHtml([
    { kind: "baseline", label: baseLegendLabel },
    { kind: "forecast", label: scenLegendLabel },
    { kind: "box", label: simple ? "Busy evening hours (5–7 pm)" : "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);

  const extraCapNote = simple
    ? `Your group uses ${capEval.pct.toFixed(0)}% of the ${limitKw.toFixed(0)} kW limit (${capEval.label}; ${Math.abs(capEval.spare).toFixed(1)} kW ${capEval.spare >= 0 ? "spare" : "over"}).`
    : `At ${targetHourLabel}, portfolio utilization is ${capEval.pct.toFixed(1)}% (${capEval.label}) against ${limitKw.toFixed(0)} kW allocated capacity (${capEval.spare.toFixed(2)} kW headroom).`;

  const presetMeta = getPresetMeta(r.scenario_type);
  const caption = compute24hPeakCaption(
    simState.scenBaselineHourly,
    simState.scenOutcomeHourly,
    simple ? presetMeta.simpleLabel : (r.scenario_name || presetMeta.label),
    extraCapNote
  );

  const chartAreaHtml = simState.scenShowAsTable
    ? render24hComparisonTableHtml({
        caption: `24-hour baseline versus ${r.scenario_name || presetMeta.simpleLabel} electricity use`,
        baseLabel: baseLegendLabel,
        scenLabel: scenLegendLabel,
        baseSeries,
        scenSeries,
        labels: chartLabels,
      })
    : `<div class="chart-box chart-box-md"><canvas id="scen-result-chart" role="img" aria-label="24-hour baseline versus what-if electricity use"></canvas></div>${legendHtml}`;

  return `
    <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--border-subtle);">
      <div class="verdict-card" style="padding:16px 18px;margin-bottom:14px;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:8px;">
          ${createStatusBadge(verdict.directionStatus, verdict.directionLabel)}
          ${capBadge}
          ${methodBadge}
        </div>
        <p class="verdict-sentence" style="font-size:20px;">${escapeHtml(verdict.sentence)}</p>
      </div>
      ${manualNotice}
      <div class="grid-4" style="gap:12px;margin-top:12px;margin-bottom:14px;">
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">${simple ? `Normal (${formatHourShortAmPm(r.hour)})` : `ML baseline (${targetHourLabel})`}</span>
          <p class="tabular-nums text-baseline" style="font-size:18px;font-weight:800;margin-top:4px;">${baseVal.toFixed(simple ? 2 : 3)} kWh</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">${simple ? "What-if use" : (r.is_festival_adjustment ? "Adjusted value (manual)" : "Scenario ML prediction")}</span>
          <p class="tabular-nums text-forecast" style="font-size:18px;font-weight:800;margin-top:4px;">${scenVal.toFixed(simple ? 2 : 3)} kWh</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">${simple ? "Change per home" : `Difference (${targetHourLabel})`}</span>
          <p class="tabular-nums" style="font-size:18px;font-weight:800;margin-top:4px;color:var(--text);">${escapeHtml(verdict.directionLabel)} (${sign}${diff.toFixed(simple ? 2 : 3)} kWh${simple ? "" : `, ${sign}${pct.toFixed(1)}%`})</p>
        </div>
        <div class="soft-tile">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span class="text-muted" style="font-size:13px;">${simple ? "Limit check" : "Capacity status"}</span>
            ${capBadge}
          </div>
          <div class="tabular-nums" style="font-size:15px;font-weight:700;margin-top:6px;color:var(--text);">${limitKw.toFixed(0)} kW limit &middot; ${capEval.spare >= 0 ? "+" : ""}${capEval.spare.toFixed(1)} kW ${simple ? "spare" : "headroom"}</div>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
        <h3 style="font-size:16px;font-weight:700;color:var(--text);">${simple ? "24-hour normal vs. what-if use" : "24-hour baseline vs. scenario curve"}</h3>
        <button type="button" id="scen-table-toggle" class="btn btn-secondary btn-sm">${simState.scenShowAsTable ? "Show as chart" : "Show as table"}</button>
      </div>
      ${chartAreaHtml}
      <p class="chart-caption">${escapeHtml(caption)}</p>
    </div>`;
}

function buildCustomSlidersSectionHtml() {
  const simple = isSimpleMode();
  const openAttr = !simple || simState.customSlidersOpen ? "open" : "";
  return `
    <details class="help-card" id="custom-sliders-details" ${openAttr}>
      <summary>
        <span>${simple ? "Custom: adjust weather, yesterday's usage, and price plan" : "Custom counterfactual sensitivity sliders (24-hour ML curve)"}</span>
        <span style="font-size:14px;font-weight:600;">Open / Close</span>
      </summary>
      <div class="grid-12" style="margin-top:14px;">
        <div class="col-span-5">${buildSlidersCard()}</div>
        <div class="col-span-7">${buildSliderOutcomeCard()}</div>
      </div>
    </details>`;
}

function buildSlidersCard() {
  const m = simState.modified;
  const simple = isSimpleMode();
  const resetLabel = simple ? "Reset to normal" : "Reset to baseline";

  const tempField = `
    <div>
      <div class="field-label" style="justify-content:space-between;">
        <span>${simple ? "Outdoor temperature" : "Ambient temperature"}</span>
        <strong id="sim-temp-val" class="tabular-nums text-actual">${Number(m.temp).toFixed(1)} &deg;C</strong>
      </div>
      <input id="sim-temp-range" type="range" min="-5" max="28" step="0.5" value="${m.temp}" />
    </div>`;
  const lagField = `
    <div>
      <div class="field-label" style="justify-content:space-between;">
        <span style="display:inline-flex;align-items:center;gap:6px;">${simple ? "Yesterday's same-hour use" : "Prior 24h consumption lag"} ${createGlossaryTip("lag")}</span>
        <strong id="sim-lag-val" class="tabular-nums text-actual">${Number(m.lag_24).toFixed(2)} kWh</strong>
      </div>
      <input id="sim-lag-range" type="range" min="0.05" max="2.00" step="0.05" value="${m.lag_24}" />
    </div>`;

  const touSelect = createFormFieldHtml({
    labelHtml: `${simple ? "Time-of-use pricing" : "Tariff structure"} ${createGlossaryTip("ToU")}`,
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
    title: simple ? "Custom weather &amp; tariff sliders" : "Counterfactual sensitivity sliders",
    subtitle: simple
      ? "Move sliders to see how temperature, yesterday's load, or pricing change the 24-hour curve"
      : "Perturb ambient temperature, 24h lag, or tariff inputs (ML counterfactual)",
    icon: "sliders",
    actionHtml: `<button type="button" id="match-baseline-btn" class="btn btn-secondary btn-sm">${resetLabel}</button>`,
    bodyHtml: `
      <div class="page-stack" style="gap:14px;">
        ${createFormGroupHtml({
          title: simple ? "Weather & yesterday's use" : "Weather & prior-day load",
          bodyHtml: `<div class="page-stack" style="gap:12px;">${tempField}${lagField}</div>`,
        })}
        ${createFormGroupHtml({
          title: "Tariff & price band",
          bodyHtml: `<div class="grid-2" style="gap:12px;">${touSelect}${bandSelect}</div>`,
        })}
        <button type="button" id="run-slider-sim-btn" class="btn btn-tint" style="width:100%;">${simple ? "Update custom 24-hour test" : "Run ML counterfactual comparison"}</button>
      </div>`,
  });
}

function buildSliderOutcomeCard() {
  const simple = isSimpleMode();
  const o = simState.origPred ? Number(simState.origPred.predicted_kwh) : 0;
  const m = simState.modPred ? Number(simState.modPred.predicted_kwh) : 0;
  const diff = m - o;
  const pct = o > 0 ? (diff / o) * 100 : 0;
  const errHtml = simState.sliderError
    ? `<div class="alert-banner alert-err" style="margin-bottom:10px;">${getIconSvg("alert")}<span>${escapeHtml(simState.sliderError)}</span></div>`
    : "";

  const baseLegendLabel = simple ? "Normal forecast (kWh)" : "Baseline ML (kWh)";
  const modLegendLabel = simple ? "Custom what-if (kWh)" : "Modified counterfactual (kWh)";

  const legendHtml = createChartLegendHtml([
    { kind: "baseline", label: baseLegendLabel },
    { kind: "forecast", label: modLegendLabel },
    { kind: "box", label: simple ? "Busy evening hours (5–7 pm)" : "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);

  const caption = compute24hPeakCaption(
    simState.origHourly,
    simState.modHourly,
    simple ? "Custom settings" : "Modified counterfactual"
  );

  const sliderVisualHtml = simState.sliderShowAsTable
    ? render24hComparisonTableHtml({
        caption: "24-hour normal versus custom counterfactual hourly electricity use",
        baseLabel: baseLegendLabel,
        scenLabel: modLegendLabel,
        baseSeries: simState.origHourly,
        scenSeries: simState.modHourly,
        labels: HOURS_24_LABELS,
      })
    : `<div class="chart-box chart-box-md"><canvas id="sim-slider-chart" role="img" aria-label="24-hour normal versus custom counterfactual demand"></canvas></div>${legendHtml}`;

  return createCardHtml({
    title: simple ? "24-hour normal vs. custom settings" : "24-hour baseline vs. modified counterfactual",
    subtitle: `Calibrated ${createGlossaryTip("calibration")} LightGBM day-ahead curve across hours 00:00-23:00 (read-only preview)`,
    icon: "trend",
    actionHtml: `<button type="button" id="slider-table-toggle" class="btn btn-secondary btn-sm">${simState.sliderShowAsTable ? "Show as chart" : "Show as table"}</button>`,
    bodyHtml: `
      ${errHtml}
      <div class="grid-3" style="gap:10px;margin-bottom:12px;">
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">${simple ? "Normal (6 pm)" : "Baseline ML (18:00)"}</span>
          <p class="tabular-nums text-baseline" style="font-size:18px;font-weight:800;margin-top:2px;">${o.toFixed(3)} kWh</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">${simple ? "Custom (6 pm)" : "Modified ML (18:00)"}</span>
          <p class="tabular-nums text-forecast" style="font-size:18px;font-weight:800;margin-top:2px;">${m.toFixed(3)} kWh</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">${simple ? "Evening difference (6 pm)" : "Peak-hour delta (18:00)"}</span>
          <p class="tabular-nums" style="font-size:18px;font-weight:800;margin-top:2px;color:var(--text);">${diff >= 0 ? "+" : ""}${diff.toFixed(3)} kWh (${diff >= 0 ? "+" : ""}${pct.toFixed(1)}%)</p>
        </div>
      </div>
      ${sliderVisualHtml}
      <p class="chart-caption">${escapeHtml(caption)}</p>`,
  });
}

function formatRunScopeText(run) {
  const meta = run.result_metadata || {};
  const params = run.scenario_parameters || {};
  const parts = [];
  if (run.portfolio_name) {
    parts.push(run.portfolio_name);
  }
  if (meta.effective_capacity_kw !== undefined) {
    parts.push(`${Number(meta.effective_capacity_kw).toFixed(0)} kW limit`);
  }
  const hh = params.total_households !== undefined
    ? Number(params.total_households)
    : (simState.activePortfolio && simState.activePortfolio.household_count ? Number(simState.activePortfolio.household_count) : null);
  if (hh) parts.push(`${hh} homes`);
  if (meta.hour !== undefined) {
    const h = Number(meta.hour);
    parts.push(isSimpleMode() ? formatHourShortAmPm(h) : (HOURS_24_LABELS[h] || `${h}:00`));
  }
  return parts.length ? parts.join(" · ") : "Not recorded";
}

function buildScenarioHistoryCard() {
  const simple = isSimpleMode();
  const rowsHtml = simState.historyRuns.map((run) => {
    const isExp = simState.expandedRunIds.has(run.id);
    const manualTag = createStatusBadge(
      run.is_festival_adjustment ? "Manual" : "Forecast",
      getModelTypeLabel(Boolean(run.is_festival_adjustment))
    );
    const baseVal = Number(run.baseline_prediction);
    const scenVal = Number(run.scenario_prediction);
    const diff = run.absolute_difference !== undefined ? Number(run.absolute_difference) : scenVal - baseVal;
    const pct = run.percentage_difference !== undefined
      ? Number(run.percentage_difference)
      : (baseVal > 0 ? (diff / baseVal) * 100 : 0);

    const meta = run.result_metadata || {};
    let utilCell = `<span class="text-muted">Not recorded</span>`;
    if (meta.status || run.status || meta.scenario_utilization_pct !== undefined) {
      const capEval = formatCapacityDisplay({
        status: run.status || meta.status,
        utilization_pct: meta.scenario_utilization_pct,
        effective_capacity_kw: meta.effective_capacity_kw,
        scenario_headroom_kw: meta.scenario_headroom_kw,
        thresholds: run.thresholds || meta.thresholds,
      });
      utilCell = createStatusBadge(capEval.status, simple ? capEval.simpleBadge : capEval.detailedBadge);
    }

    const scopeText = formatRunScopeText(run);

    const detailRow = isExp
      ? `<tr>
           <td colspan="8" style="background:var(--bg);padding:12px 14px;">
             <div style="display:flex;flex-direction:column;gap:6px;font-size:13px;">
               <div><strong>Note:</strong> ${escapeHtml(run.festival_note || "Standard computer forecast run.")}</div>
               <div class="tabular-nums"><strong>Settings:</strong> ${escapeHtml(JSON.stringify(run.scenario_parameters || {}))}</div>
               <div class="tabular-nums"><strong>Capacity details:</strong> ${escapeHtml(JSON.stringify(run.result_metadata || {}))}</div>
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
        <td class="tabular-nums">${escapeHtml(scopeText)}</td>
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
           <caption>Saved what-if plans with tested capacity limit, scope, and capacity check</caption>
           <thead>
             <tr>
               <th scope="col">${simple ? "Saved" : "Timestamp"}</th>
               <th scope="col">${simple ? "Plan" : "Scenario"}</th>
               <th scope="col">${simple ? "Tested limit & scope" : "Capacity limit & scope"}</th>
               <th scope="col" class="num">${simple ? "Normal (kWh)" : "Baseline (kWh)"}</th>
               <th scope="col" class="num">${simple ? "What-if (kWh)" : "Scenario (kWh)"}</th>
               <th scope="col" class="num">${simple ? "Change" : "Delta"}</th>
               <th scope="col">${simple ? "Limit check" : "Capacity status (&lt;80 / 80-100 / &gt;100%)"}</th>
               <th scope="col" style="text-align:right;">Actions</th>
             </tr>
           </thead>
           <tbody>${rowsHtml}</tbody>
         </table>
       </div>`
    : createEmptyStateHtml({
        title: simple ? "No saved plans yet" : "No saved scenario runs yet",
        message: simple
          ? "Pick a situation above and press \"Save this plan\" to keep it here for later."
          : "Select a preset above and choose \"Run and save to audit log\" to store a scenario simulation.",
      });

  const maxPage = Math.max(0, Math.ceil(simState.historyTotal / 10) - 1);
  return `
    <div id="scen-audit-log">
      ${createCardHtml({
        title: simple ? `Saved plans (${simState.historyTotal})` : `Scenario simulation audit log (${simState.historyTotal})`,
        subtitle: simple
          ? "Plans you saved, showing the power limit tested and whether your group stayed under it"
          : "Persisted scenario runs with tested capacity limit, scope, baseline comparison, and status (<80% OK / 80-100% Getting close / >100% Over limit)",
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
      })}
    </div>`;
}

function buildRecentlyDeletedScenariosHtml() {
  const list = simState.deletedScenarios || [];
  if (!list.length) return "";
  const rows = list
    .map(
      (s) => `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);">
        <span><strong>#${s.id}: ${escapeHtml(s.scenario_name)}</strong> (${escapeHtml(s.scenario_type)})</span>
        <button type="button" class="btn btn-tint btn-sm" data-restore-scen="${s.id}" data-write-action>Restore</button>
      </div>`
    )
    .join("");
  return `
    <details class="help-card" id="recently-deleted-scenarios" open>
      <summary><span>Recently deleted plans (${list.length})</span><span style="font-size:13px;font-weight:600;">Restore within 30 days</span></summary>
      <div style="margin-top:10px;">${rows}</div>
    </details>`;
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

  const customDetails = document.getElementById("custom-sliders-details");
  if (customDetails) {
    customDetails.addEventListener("toggle", () => {
      simState.customSlidersOpen = customDetails.open;
      if (customDetails.open && !simState.sliderShowAsTable) {
        renderSliderChart();
      }
    });
  }

  const moreDetails = document.getElementById("more-situations-details");
  if (moreDetails) {
    moreDetails.addEventListener("toggle", () => {
      simState.moreSituationsOpen = moreDetails.open;
    });
  }

  const presetsGrid = document.getElementById("scen-presets-grid");
  if (presetsGrid) {
    presetsGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-scen-type]");
      if (!btn) return;
      syncScenarioInputsToState();
      const nextType = btn.getAttribute("data-scen-type");
      simState.selectedType = nextType;
      if (nextType === "normal") { simState.temp = 10; simState.humidity = 0.75; }
      else if (nextType === "rainy") { simState.temp = 8; simState.humidity = 0.94; }
      else if (nextType === "hot") { simState.temp = 29; simState.humidity = 0.45; }
      else if (nextType === "cold") { simState.temp = -2; simState.humidity = 0.85; }
      if (!PRIMARY_SCENARIO_TYPES.includes(nextType)) {
        simState.moreSituationsOpen = true;
      }
      if (PRIMARY_SCENARIO_TYPES.includes(nextType)) {
        executeNamedScenario(false, true);
      } else {
        renderSimulatorPage();
      }
    });
  }

  const previewBtn = document.getElementById("run-scen-preview-btn");
  const saveBtn = document.getElementById("run-scen-save-btn");
  if (previewBtn) previewBtn.addEventListener("click", () => executeNamedScenario(false));
  if (saveBtn) saveBtn.addEventListener("click", () => executeNamedScenario(true));

  const scenTableToggle = document.getElementById("scen-table-toggle");
  if (scenTableToggle) {
    scenTableToggle.addEventListener("click", () => {
      syncScenarioInputsToState();
      simState.scenShowAsTable = !simState.scenShowAsTable;
      renderSimulatorPage();
    });
  }

  const sliderTableToggle = document.getElementById("slider-table-toggle");
  if (sliderTableToggle) {
    sliderTableToggle.addEventListener("click", () => {
      syncScenarioInputsToState();
      simState.sliderShowAsTable = !simState.sliderShowAsTable;
      simState.customSlidersOpen = true;
      renderSimulatorPage();
    });
  }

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
        const runObj = simState.historyRuns.find((item) => Number(item.id) === id);
        const name = runObj ? runObj.scenario_name : `#${id}`;
        const ok = await confirmPlainAction({
          title: "Delete saved plan?",
          message: `Delete saved plan "${name}"? You can restore it with Undo.`,
          confirmLabel: "Yes, delete plan",
        });
        if (!ok) return;
        try {
          await deleteScenarioRun(id);
          if (simState.historyRuns.length <= 1 && simState.historyPage > 0) {
            simState.historyPage -= 1;
          }
          await loadScenarioHistoryData(simState.historyPage * 10, true);
          showUndoToast({
            message: `Deleted saved plan "${name}".`,
            durationMs: 12000,
            onUndo: async () => {
              await restoreScenarioRun(id);
              await loadScenarioHistoryData(simState.historyPage * 10, true);
              showActionConfirmation({ message: `Restored saved plan "${name}".` });
            },
          });
        } catch (err) {
          simState.scenarioError = formatFriendlyError(err);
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

  const rdScen = document.getElementById("recently-deleted-scenarios");
  if (rdScen) {
    rdScen.addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-restore-scen]");
      if (!btn || !isPlannerRole()) return;
      const id = Number(btn.getAttribute("data-restore-scen"));
      await restoreScenarioRun(id);
      await loadScenarioHistoryData(simState.historyPage * 10, true);
      showActionConfirmation({ message: `Restored saved plan #${id}.` });
    });
  }
}

async function executeNamedScenario(saveToHistory, shouldRender = true) {
  syncScenarioInputsToState();
  const t = simState.selectedType;
  const presetMeta = getPresetMeta(t);
  const trimmedName = (simState.scenarioName || "").trim();
  const defaultName = isSimpleMode() ? presetMeta.simpleLabel : `${t.toUpperCase()} Scenario`;
  const finalName = trimmedName || defaultName;
  const hourVal = Number.isFinite(simState.hour) ? Math.max(0, Math.min(23, simState.hour)) : 18;
  simState.hour = hourVal;

  const payload = {
    scenario_name: finalName,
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

    if (saveToHistory) {
      simState.historyPage = 0;
      await loadScenarioHistoryData(0, false);
    }
    if (shouldRender) renderSimulatorPage();
    if (saveToHistory) {
      showActionConfirmation({
        message: `Saved plan "${scenRes.scenario_name || finalName}".`,
        nextLabel: "See saved plans below",
        nextHref: "#scen-audit-log",
      });
    }
  } catch (err) {
    simState.scenarioError = formatFriendlyError(err);
    if (shouldRender) renderSimulatorPage();
  }
}

function renderSliderChart() {
  const canvas = document.getElementById("sim-slider-chart");
  if (!canvas || !simState.origHourly.length || !simState.modHourly.length) return;
  if (simState.sliderChart) simState.sliderChart.destroy();
  const simple = isSimpleMode();

  simState.sliderChart = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels: HOURS_24_LABELS,
      datasets: [
        {
          label: simple ? "Normal forecast (kWh)" : "Baseline ML (kWh)",
          shortLabel: simple ? "Normal" : "Baseline",
          data: simState.origHourly,
          ...getDatasetStyle("baseline"),
        },
        {
          label: simple ? "Custom what-if (kWh)" : "Modified counterfactual (kWh)",
          shortLabel: simple ? "Custom" : "Modified",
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

  const simple = isSimpleMode();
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
          label: simple ? "Normal (kWh)" : "Baseline ML (kWh)",
          shortLabel: simple ? "Normal" : "Baseline",
          data: baseSeries,
          ...getDatasetStyle("baseline"),
        },
        {
          label: r.is_festival_adjustment
            ? (simple ? "What-if rule-of-thumb (kWh)" : "Scenario adjustment (kWh)")
            : (simple ? "What-if forecast (kWh)" : "Scenario ML forecast (kWh)"),
          shortLabel: simple ? "What-if" : "Scenario",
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
