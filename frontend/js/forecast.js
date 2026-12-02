/**
 * PeakSignal Predict Demand / Day-Ahead Forecast Page (Addendum v3 — Simple & Detailed Dual View)
 * Module: js/forecast.js
 *
 * Guided 3-step forecast workflow (Which home?, Which day and hour?, What is the weather like?),
 * progressive disclosure for technical lag/tariff inputs, auto-preview on load, plain-English
 * validation & explanation, and comparison chart/table toggle.
 *
 * Zero hardcoded hex literals; all colors read from tokens via CSS vars or getClarityTokens().
 */

const DEFAULT_FORECAST_INPUT = {
  lag_24: 0.62,
  lag_48: 0.58,
  lag_168: 0.65,
  rolling_mean_24: 0.49,
  is_weekend: 0,
  holiday: 0,
  temp: 5.4,
  apparent_temp: 3.2,
  humidity: 0.82,
  is_tou: 1,
  hour: 18,
  dayofweek: 2,
  price_band: "High",
  acorn_group: "Comfortable",
};

const WEATHER_PRESETS = [
  { id: "normal", label: "Normal", desc: "Mild UK day (10°C, 75%)", temp: 10.0, apparent_temp: 8.5, humidity: 0.75 },
  { id: "cold", label: "Cold", desc: "Winter chill (2°C, 85%)", temp: 2.0, apparent_temp: -1.5, humidity: 0.85 },
  { id: "hot", label: "Hot", desc: "Warm spell (26°C, 45%)", temp: 26.0, apparent_temp: 27.5, humidity: 0.45 },
  { id: "rainy", label: "Rainy", desc: "Damp & overcast (7°C, 92%)", temp: 7.0, apparent_temp: 4.5, humidity: 0.92 },
];

const forecastState = {
  form: { ...DEFAULT_FORECAST_INPUT },
  humidityDraft: null,
  weatherPreset: null,
  presets: [],
  activePreset: null,
  result: null,
  showAsTable: false,
  errorMsg: null,
  chart: null,
};

function deriveIsWeekend(dayofweek) {
  const dow = Number(dayofweek);
  return dow === 5 || dow === 6 ? 1 : 0;
}

function detectWeatherPreset(temp, humidity) {
  const t = Number(temp);
  const h = Number(humidity);
  const hit = WEATHER_PRESETS.find(
    (w) => Math.abs(w.temp - t) < 0.05 && Math.abs(w.humidity - h) < 0.015
  );
  return hit ? hit.id : null;
}

function makeValidationError(message) {
  const err = new Error(message);
  err.isValidation = true;
  return err;
}

async function initForecastPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Loading December 2013 test hours and running initial forecast...");
  try {
    const [presetsRes, previewRes] = await Promise.allSettled([
      getSamplePresets(),
      predictDemand({ ...forecastState.form }, { saveHistory: false, source: "live_forecast" }),
    ]);
    forecastState.presets = presetsRes.status === "fulfilled" && Array.isArray(presetsRes.value)
      ? presetsRes.value
      : [];
    forecastState.result = previewRes.status === "fulfilled" ? previewRes.value : null;
    if (previewRes.status === "rejected") {
      forecastState.errorMsg = formatFriendlyError(previewRes.reason);
    } else {
      forecastState.errorMsg = null;
    }
    forecastState.weatherPreset = detectWeatherPreset(forecastState.form.temp, forecastState.form.humidity);
    renderForecastPage();
  } catch (err) {
    showError(root, err, initForecastPage);
  }
}

function handleShellRefresh() {
  if (!forecastState.presets.length && !forecastState.result) {
    initForecastPage();
  } else {
    renderForecastPage();
  }
}

function renderForecastPage() {
  const root = document.getElementById("page-root");
  if (!root) return;
  if (forecastState.chart) {
    forecastState.chart.destroy();
    forecastState.chart = null;
  }

  root.innerHTML = `
    <div class="page-stack">
      ${buildPageHeaderHtml({ pageFile: "forecast.html" })}
      ${buildPresetsCardHtml()}
      <div class="grid-12">
        <div class="col-span-7">${buildForecastFormCard()}</div>
        <div class="col-span-5">${buildForecastResultCard()}</div>
      </div>
      ${buildPageHelpDetailsHtml("forecast.html")}
      ${createProvenanceFooterHtml({
        dataset: "UKPN / UCI London Smart Meter Trial (180 homes, 1,576,800 hourly readings)",
        windowText: "Train Jan–Oct 2013; test period Nov–Dec 2013",
        modelText: "Calibrated LightGBM (lags >= 24h)",
        calibrationText: "October hourly residual bias adjustment",
      })}
    </div>
  `;

  bindForecastEvents();
  if (forecastState.result && !forecastState.showAsTable) {
    renderComparisonChart();
  }
  applyRolePermissions();
}

function buildPresetsCardHtml() {
  const simple = isSimpleMode();
  const presetsHtml = forecastState.presets
    .map((p, idx) => {
      const isActive = Boolean(forecastState.activePreset && forecastState.activePreset.name === p.name);
      const activeCls = isActive ? "preset-card active" : "preset-card";
      const actualLabel = simple ? "Real use" : "Actual";
      return `
        <button type="button" class="${activeCls}" data-preset-idx="${idx}" aria-pressed="${isActive}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;">
            <strong style="font-size:14px;color:var(--text);">${escapeHtml(p.name)}</strong>
            <span style="color:var(--actual);">${getIconSvg("zap")}</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;margin-top:8px;padding-top:8px;border-top:1px solid var(--border-subtle);font-size:13px;">
            <span class="mono-ts text-muted">${escapeHtml(p.timestamp)}</span>
            <strong class="tabular-nums text-actual">${actualLabel}: ${Number(p.actual_kwh).toFixed(3)} kWh</strong>
          </div>
        </button>`;
    })
    .join("");

  const title = simple ? "Sample test hours (December 2013)" : "Benchmark household presets";
  const subtitle = simple
    ? `Pick a real December 2013 test hour from sample home <span class="mono-id">MAC000010</span> ${createGlossaryTip("MAC")} to test expected use.`
    : `Load an authentic December 2013 held-out ${createGlossaryTip("held-out")} test hour for <span class="mono-id">MAC000010</span> ${createGlossaryTip("MAC")}.`;
  const resetLabel = simple ? "Reset to normal" : "Reset to baseline";

  return createCardHtml({
    title,
    subtitle,
    icon: "trend",
    actionHtml: `<button type="button" id="reset-forecast-btn" class="btn btn-secondary btn-sm">${resetLabel}</button>`,
    bodyHtml: `<div class="preset-grid" id="presets-grid">${presetsHtml || '<p class="text-muted" style="font-size:14px;">No December 2013 test presets loaded.</p>'}</div>`,
  });
}

function buildForecastFormCard() {
  const f = forecastState.form;
  const simple = isSimpleMode();
  const derivedWeekend = deriveIsWeekend(f.dayofweek);
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const dayOpts = days
    .map((d, i) => `<option value="${i}" ${Number(f.dayofweek) === i ? "selected" : ""}>${d}</option>`)
    .join("");

  const hourOpts = Array.from({ length: 24 }, (_, h) => {
    const label = `${formatHourShortAmPm(h)} (${String(h).padStart(2, "0")}:00)`;
    return `<option value="${h}" ${Number(f.hour) === h ? "selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("");

  const humidityDisplayVal =
    forecastState.humidityDraft !== null
      ? forecastState.humidityDraft
      : String(Math.round(Number(f.humidity) * 100));

  const errHtml = forecastState.errorMsg
    ? `<div class="alert-banner alert-err" role="alert" style="margin-bottom:12px;">${getIconSvg("alert")}<span>${escapeHtml(forecastState.errorMsg)}</span></div>`
    : "";

  const step1Html = createFormGroupHtml({
    title: simple ? "Step 1: Which home?" : "Step 1: Household profile",
    bodyHtml: `
      <div class="grid-2" style="gap:12px;align-items:start;">
        <div class="soft-tile" style="background:var(--card);">
          <div style="font-size:13px;font-weight:700;color:var(--text-2);">Sample home benchmark</div>
          <div style="margin-top:4px;font-size:15px;font-weight:700;color:var(--text);">
            Meter <span class="mono-id">MAC000010</span>
          </div>
          <p class="field-helper" style="margin-top:4px;">
            ${forecastState.activePreset
              ? `Using December 2013 test hour: ${escapeHtml(forecastState.activePreset.name)}`
              : "Use the sample test hours above or choose a household type."}
          </p>
        </div>
        ${createFormFieldHtml({
          labelHtml: `${simple ? "Household type" : "ACORN segment"} ${createGlossaryTip("ACORN")}`,
          inputHtml: `<select name="acorn_group" class="select-control"><option value="Affluent" ${f.acorn_group === "Affluent" ? "selected" : ""}>Affluent (larger / higher use)</option><option value="Comfortable" ${f.acorn_group === "Comfortable" ? "selected" : ""}>Comfortable (typical family home)</option></select>`,
          helper: simple ? "Pick the home group that best matches your household." : "UK ACORN demographic segment used by the model.",
        })}
      </div>`,
  });

  const weekendBadgeHtml = createStatusBadge(
    derivedWeekend === 1 ? "Watch" : "Neutral",
    derivedWeekend === 1
      ? simple ? "Weekend" : "Weekend (1)"
      : simple ? "Weekday" : "Weekday (0)"
  );

  const step2Html = createFormGroupHtml({
    title: simple ? "Step 2: Which day and hour?" : "Step 2: Day, hour & derived weekend flag",
    bodyHtml: `
      <div class="grid-3" style="gap:12px;align-items:start;">
        ${createFormFieldHtml({
          labelHtml: "Day of week",
          inputHtml: `<select name="dayofweek" class="select-control">${dayOpts}</select>`,
        })}
        ${createFormFieldHtml({
          labelHtml: simple ? "Hour of the day" : "UK clock hour (0–23)",
          inputHtml: `<select name="hour" class="select-control">${hourOpts}</select>`,
          helper: "5 pm to 7 pm are the busiest UK evening hours.",
        })}
        ${createFormFieldHtml({
          labelHtml: simple ? "Day type (automatic)" : "Weekend flag (auto-derived)",
          inputHtml: `
            <input type="hidden" id="is-weekend-input" name="is_weekend" value="${derivedWeekend}" />
            <div id="is-weekend-display" class="input-control" style="display:flex;align-items:center;background:var(--bg);color:var(--text-2);" aria-live="polite">${weekendBadgeHtml}</div>`,
          helper: "Updates automatically from day of week (Sat/Sun = Weekend).",
        })}
      </div>`,
  });

  const weatherCardsHtml = WEATHER_PRESETS.map((w) => {
    const active = forecastState.weatherPreset === w.id;
    return createScenarioCardHtml({
      title: w.label,
      desc: w.desc,
      attrName: "data-weather-preset",
      attrVal: w.id,
      active,
    });
  }).join("");

  const step3Html = createFormGroupHtml({
    title: simple ? "Step 3: What is the weather like?" : "Step 3: Weather conditions",
    bodyHtml: `
      <div class="preset-grid" id="weather-presets-grid" style="margin-bottom:12px;">
        ${weatherCardsHtml}
      </div>
      <div class="grid-2" style="gap:12px;">
        ${createFormFieldHtml({
          labelHtml: "Temperature (&deg;C)",
          inputHtml: `<input name="temp" type="number" step="0.1" class="input-control tabular-nums" value="${f.temp}" />`,
          helper: "Typical UK range: -10°C to 35°C.",
        })}
        ${createFormFieldHtml({
          labelHtml: "Humidity (%)",
          inputHtml: `<input name="humidity" type="number" step="1" min="0" max="100" class="input-control tabular-nums" value="${escapeHtml(humidityDisplayVal)}" />`,
          helper: "Enter 0% to 100% (converted automatically for the forecast).",
        })}
      </div>`,
  });

  const advancedPanelHtml = `
    <details id="forecast-advanced-panel" class="help-card" ${simple ? "" : "open"}>
      <summary>
        <span>Advanced settings (yesterday's usage, time-based tariff &amp; flags)</span>
        <span style="font-size:14px;font-weight:600;">Open / Close</span>
      </summary>
      <div style="padding-top:12px;border-top:1px solid var(--border-subtle);margin-top:8px;display:flex;flex-direction:column;gap:12px;">
        <div class="grid-2" style="gap:10px;">
          ${createFormFieldHtml({
            labelHtml: `${simple ? "Yesterday same hour (kWh)" : "Lag 24h (yesterday, kWh)"} ${createGlossaryTip("lag")}`,
            inputHtml: `<input name="lag_24" type="number" step="0.001" min="0" class="input-control tabular-nums" value="${f.lag_24}" />`,
          })}
          ${createFormFieldHtml({
            labelHtml: simple ? "2 days ago same hour (kWh)" : "Lag 48h (2 days ago, kWh)",
            inputHtml: `<input name="lag_48" type="number" step="0.001" min="0" class="input-control tabular-nums" value="${f.lag_48}" />`,
          })}
          ${createFormFieldHtml({
            labelHtml: simple ? "7 days ago same hour (kWh)" : "Lag 168h (7 days ago, kWh)",
            inputHtml: `<input name="lag_168" type="number" step="0.001" min="0" class="input-control tabular-nums" value="${f.lag_168}" />`,
          })}
          ${createFormFieldHtml({
            labelHtml: simple ? "24-hour average use (kWh)" : "24h rolling mean (kWh)",
            inputHtml: `<input name="rolling_mean_24" type="number" step="0.001" min="0" class="input-control tabular-nums" value="${f.rolling_mean_24}" />`,
          })}
        </div>
        <div class="grid-2" style="gap:10px;">
          ${createFormFieldHtml({
            labelHtml: simple ? "Feels-like temperature (&deg;C)" : "Apparent temp (&deg;C)",
            inputHtml: `<input name="apparent_temp" type="number" step="0.1" class="input-control tabular-nums" value="${f.apparent_temp}" />`,
          })}
          ${createFormFieldHtml({
            labelHtml: "UK bank holiday",
            inputHtml: `<select name="holiday" class="select-control"><option value="0" ${Number(f.holiday) === 0 ? "selected" : ""}>No (normal day)</option><option value="1" ${Number(f.holiday) === 1 ? "selected" : ""}>Yes (bank holiday)</option></select>`,
          })}
          ${createFormFieldHtml({
            labelHtml: `${simple ? "Time-based price plan" : "Tariff contract"} ${createGlossaryTip("ToU")}`,
            inputHtml: `<select name="is_tou" class="select-control"><option value="1" ${Number(f.is_tou) === 1 ? "selected" : ""}>Time-based tariff (Dynamic ToU)</option><option value="0" ${Number(f.is_tou) === 0 ? "selected" : ""}>Standard Flat tariff</option></select>`,
          })}
          ${createFormFieldHtml({
            labelHtml: simple ? "Tariff price level" : "Price band",
            inputHtml: `<select name="price_band" class="select-control"><option ${f.price_band === "Low" ? "selected" : ""}>Low</option><option ${f.price_band === "Normal" ? "selected" : ""}>Normal</option><option ${f.price_band === "Flat" ? "selected" : ""}>Flat</option><option ${f.price_band === "High" ? "selected" : ""}>High</option></select>`,
          })}
        </div>
      </div>
    </details>
  `;

  const previewLabel = simple ? "Check expected use" : "Preview prediction";
  const saveLabel = simple ? "Save this forecast" : "Save to audit log";

  return createCardHtml({
    title: simple ? "3-step demand check" : "Day-ahead demand inputs",
    subtitle: simple
      ? "Follow Steps 1 to 3, then press Check expected use."
      : "Strictly causal meter lags (>= 24h), weather observations, and tariff contract",
    icon: "zap",
    primary: !forecastState.result,
    bodyHtml: `
      ${errHtml}
      <form id="forecast-form" class="page-stack" style="gap:12px;" novalidate>
        ${step1Html}
        ${step2Html}
        ${step3Html}
        ${advancedPanelHtml}
        <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;align-items:center;">
          <button type="submit" id="predict-preview-btn" class="btn btn-primary">${getIconSvg("zap")} ${previewLabel}</button>
          <button type="button" id="predict-save-btn" class="btn btn-secondary" data-write-action>${saveLabel}</button>
        </div>
      </form>`,
  });
}

function buildComparisonCaption(f, r, preset) {
  const pred = Number(r.predicted_kwh);
  const lag24 = Number(f.lag_24);
  const mean24 = Number(f.rolling_mean_24);
  const hourWord = formatHourShortAmPm(r.hour);

  if (isSimpleMode()) {
    const vsMeanText = mean24 > 0
      ? `${Math.abs(((pred - mean24) / mean24) * 100).toFixed(0)}% ${pred >= mean24 ? "higher" : "lower"} than the 24-hour average (${mean24.toFixed(2)} kWh)`
      : `compared with a ${mean24.toFixed(2)} kWh 24-hour average`;
    const presetText = preset
      ? ` The real meter reading for this December 2013 test hour was ${Number(preset.actual_kwh).toFixed(2)} kWh.`
      : "";
    return `Expected use at ${hourWord} (${pred.toFixed(2)} kWh) is ${vsMeanText}.${presetText}`;
  }

  const vsMeanText = mean24 > 0
    ? `${Math.abs(((pred - mean24) / mean24) * 100).toFixed(1)}% ${pred >= mean24 ? "above" : "below"} the 24h rolling mean (${mean24.toFixed(3)} kWh)`
    : `compared against a 0.000 kWh 24h rolling mean`;
  const vsLagText = lag24 > 0
    ? `${Math.abs(((pred - lag24) / lag24) * 100).toFixed(1)}% ${pred >= lag24 ? "above" : "below"} yesterday's same hour (${lag24.toFixed(3)} kWh)`
    : `${pred.toFixed(3)} kWh above a 0.000 kWh lag 24h reading`;
  const presetText = preset
    ? ` Held-out benchmark actual was ${Number(preset.actual_kwh).toFixed(3)} kWh (abs error ${Math.abs(Number(preset.actual_kwh) - pred).toFixed(3)} kWh).`
    : "";
  return `Calibrated forecast (${pred.toFixed(3)} kWh) is ${vsMeanText} and ${vsLagText}.${presetText}`;
}

function buildPlainMeaningText(f, r) {
  const pred = Number(r.predicted_kwh);
  const mean24 = Number(f.rolling_mean_24);
  const lag24 = Number(f.lag_24);
  const temp = Number(f.temp);
  const hour = Number(r.hour);
  const isPeak = Boolean(r.is_peak_period || (hour >= 17 && hour <= 19));
  const isWknd = deriveIsWeekend(f.dayofweek) === 1;

  const reasons = [];
  if (isPeak) {
    reasons.push("it falls during the busy 5 pm to 7 pm evening window when homes cook and heat");
  } else if (hour >= 0 && hour <= 5) {
    reasons.push("most appliances are off overnight");
  }
  if (lag24 >= 0.65 && pred >= 0.6) {
    reasons.push(`recent usage at this hour yesterday was also elevated (${lag24.toFixed(2)} kWh)`);
  }
  if (temp <= 5) {
    reasons.push(`cool outdoor weather (${temp.toFixed(1)}°C) lifts heating demand`);
  } else if (temp >= 24) {
    reasons.push(`warm outdoor weather (${temp.toFixed(1)}°C) adds cooling and fan load`);
  }
  if (isWknd) {
    reasons.push("weekend occupancy tends to keep people at home");
  }
  if (Number(f.is_tou) === 1 && f.price_band === "High") {
    reasons.push("high time-based tariff prices can trim non-essential use");
  }

  let levelSummary = "about normal for this home compared to its 24-hour average";
  if (mean24 > 0) {
    const ratio = (pred - mean24) / mean24;
    if (ratio >= 0.1) levelSummary = "higher than this home's 24-hour average";
    else if (ratio <= -0.1) levelSummary = "quieter than this home's 24-hour average";
  }

  if (!reasons.length) {
    return `Expected use is ${levelSummary}. Recent meter readings and mild weather (${temp.toFixed(1)}°C) explain this level.`;
  }
  const firstReason = reasons[0];
  const secondReason = reasons[1] ? ` Also, ${reasons[1]}.` : "";
  return `Expected use is ${levelSummary}. This happens because ${firstReason}.${secondReason}`;
}

function buildForecastComparisonTableHtml(f, r, preset) {
  const rows = [
    { label: "Yesterday (same hour)", val: Number(f.lag_24), kind: "Past use" },
    { label: "2 days ago (same hour)", val: Number(f.lag_48), kind: "Past use" },
    { label: "7 days ago (same hour)", val: Number(f.lag_168), kind: "Past use" },
    { label: "24-hour average", val: Number(f.rolling_mean_24), kind: "Baseline" },
    { label: "Expected use (forecast)", val: Number(r.predicted_kwh), kind: "Forecast" },
  ];
  if (preset && preset.actual_kwh !== undefined) {
    rows.push({ label: "Real reading (Dec 2013 test)", val: Number(preset.actual_kwh), kind: "Actual" });
  }
  const bodyRows = rows
    .map(
      (row) => `
      <tr>
        <td>${escapeHtml(row.label)}</td>
        <td>${escapeHtml(row.kind)}</td>
        <td class="num tabular-nums"><strong>${row.val.toFixed(3)} kWh</strong></td>
      </tr>`
    )
    .join("");
  return `
    <div class="table-wrap" style="margin-top:10px;">
      <table class="data-table">
        <caption>Comparison of expected use against recent hours</caption>
        <thead><tr><th scope="col">Reading</th><th scope="col">Type</th><th scope="col" class="num">Electricity (kWh)</th></tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
    </div>`;
}

function buildForecastResultCard() {
  const r = forecastState.result;
  const simple = isSimpleMode();
  if (!r) {
    return createCardHtml({
      title: simple ? "Expected electricity use" : "Day-ahead inference output",
      subtitle: simple
        ? "Press Check expected use to see how busy this hour is likely to be"
        : "Submit the 14 causal inputs to compute calibrated prediction and threshold status",
      icon: "gauge",
      bodyHtml: createEmptyStateHtml({
        title: "No forecast shown yet",
        message: simple
          ? "Pick a sample test hour or complete Steps 1 to 3, then press Check expected use."
          : "Choose a held-out benchmark preset or adjust the inputs, then click Preview prediction or Save to audit log.",
      }),
    });
  }

  const f = forecastState.form;
  const pred = Number(r.predicted_kwh);
  const raw = Number(r.raw_model_prediction);
  const corr = Number(r.hour_correction_applied);
  const lag24 = Number(f.lag_24);
  const mean24 = Number(f.rolling_mean_24);
  const diffLag24 = pred - lag24;

  const cutoffs = {
    min: 0,
    q1: Math.max(0.2, Number((mean24 * 0.85).toFixed(3))),
    q2: 0.65,
    q3: 0.85,
    max: Math.max(1.0, pred, lag24, Number(f.lag_48), Number(f.lag_168)),
  };
  const bandInfo = classifyHourlyBand(pred, cutoffs);
  const hourWord = formatHourShortAmPm(r.hour);

  let relWord = "about normal";
  if (mean24 > 0) {
    const pctVsMean = ((pred - mean24) / mean24) * 100;
    if (pctVsMean >= 10) relWord = "busier";
    else if (pctVsMean <= -10) relWord = "quieter";
  }

  const headlineSentence = `Expected use: <strong class="tabular-nums">${pred.toFixed(2)}</strong> kilowatt-hours (kWh) at <strong>${escapeHtml(hourWord)}</strong>, which is <strong>${escapeHtml(relWord)}</strong> compared to the 24-hour average.`;
  const meaningText = buildPlainMeaningText(f, r);

  const deltaHtml = lag24 > 0
    ? `<div class="tabular-nums" style="color:var(--baseline-text);font-weight:600;font-size:14px;margin-top:8px;">${diffLag24 >= 0 ? "\u25B2 +" : "\u25BC "}${(((pred - lag24) / lag24) * 100).toFixed(1)}% (${diffLag24 >= 0 ? "+" : ""}${diffLag24.toFixed(2)} kWh) vs same hour yesterday</div>`
    : `<div class="tabular-nums" style="color:var(--baseline-text);font-weight:600;font-size:14px;margin-top:8px;">${diffLag24 >= 0 ? "+" : ""}${diffLag24.toFixed(2)} kWh vs same hour yesterday</div>`;

  const detailedCalibrationHtml = simple
    ? ""
    : `
      <div class="grid-2" style="gap:10px;margin-bottom:12px;">
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">Raw LightGBM output</span>
          <div class="tabular-nums" style="font-weight:700;font-size:15px;margin-top:4px;">${raw.toFixed(4)} kWh</div>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">October hour calibration ${createGlossaryTip("calibration")}</span>
          <div class="tabular-nums" style="font-weight:700;font-size:15px;margin-top:4px;">${corr >= 0 ? "+" : ""}${corr.toFixed(4)} kWh</div>
        </div>
      </div>
      <div style="font-size:14px;color:var(--text-2);margin-bottom:10px;">
        Calibration breakdown: <span class="tabular-nums">${raw.toFixed(4)}</span> raw ${corr >= 0 ? "+" : "-"} <span class="tabular-nums">${Math.abs(corr).toFixed(4)}</span> hour-${String(r.hour).padStart(2, "0")} residual adjustment.
      </div>`;

  const presetInfo = forecastState.activePreset
    ? `<div class="alert-banner alert-info" style="margin-bottom:10px;"><span>${simple ? "Real reading in Dec 2013 test" : "Benchmark actual"}: <strong class="tabular-nums">${Number(forecastState.activePreset.actual_kwh).toFixed(3)} kWh</strong> &middot; Difference: <strong class="tabular-nums">${Math.abs(Number(forecastState.activePreset.actual_kwh) - pred).toFixed(3)} kWh</strong></span></div>`
    : "";

  const legendItems = [
    { label: simple ? "Past days" : "Historical lags", tokenVar: "var(--actual)" },
    { label: simple ? "24h average" : "24h mean baseline", tokenVar: "var(--baseline)" },
    { label: simple ? "Expected use" : "Calibrated forecast", tokenVar: "var(--forecast)" },
  ];
  if (forecastState.activePreset) {
    legendItems.push({ label: simple ? "Real Dec 2013 reading" : "Benchmark actual", tokenVar: "var(--compare)" });
  }

  const caption = buildComparisonCaption(f, r, forecastState.activePreset);
  const chartSectionHtml = forecastState.showAsTable
    ? `${buildForecastComparisonTableHtml(f, r, forecastState.activePreset)}<p class="chart-caption">${escapeHtml(caption)}</p>`
    : `<div class="chart-box chart-box-sm" style="margin-top:8px;"><canvas id="forecast-compare-chart" role="img" aria-label="Expected electricity use compared with past days"></canvas></div>${createChartLegendHtml(legendItems)}<p class="chart-caption">${escapeHtml(caption)}</p>`;

  return createCardHtml({
    title: simple ? "Expected electricity use" : "Day-ahead inference output",
    subtitle: simple
      ? `${escapeHtml(hourWord)} &middot; ${escapeHtml(f.acorn_group)} home`
      : `${escapeHtml(r.model_used)} &middot; ${escapeHtml(r.tariff_type)} &middot; Hour ${String(r.hour).padStart(2, "0")}:00`,
    icon: "gauge",
    primary: true,
    actionHtml: createStatusBadge(bandInfo.status, bandInfo.band),
    bodyHtml: `
      <div class="soft-tile" style="margin-bottom:12px;">
        <p style="font-size:17px;line-height:1.45;color:var(--text);">${headlineSentence}</p>
        <div style="display:flex;align-items:baseline;flex-wrap:wrap;gap:10px;margin-top:10px;">
          <span class="font-display tabular-nums" style="font-size:32px;font-weight:800;color:var(--forecast-text);">${pred.toFixed(simple ? 2 : 4)}</span>
          <span style="font-weight:700;font-size:15px;">kWh</span>
          ${r.is_peak_period ? createStatusBadge("Watch", simple ? "Busy evening (5–7 pm)" : "UK peak (17:00-19:00)") : createStatusBadge("Neutral", simple ? "Off-peak hour" : "Off-peak hour")}
        </div>
        ${deltaHtml}
      </div>
      <div class="soft-tile" style="margin-bottom:12px;background:var(--card);">
        <strong style="font-size:16px;color:var(--text);">What does this mean?</strong>
        <p style="font-size:16px;color:var(--text-2);margin-top:4px;line-height:1.5;">${escapeHtml(meaningText)}</p>
      </div>
      ${detailedCalibrationHtml}
      ${r.prediction_id ? `<div class="alert-banner alert-ok" style="margin-bottom:10px;"><span>Saved to audit log (entry #${r.prediction_id}). <a href="history.html" style="font-weight:700;text-decoration:underline;color:var(--actual);">View in Saved log &rarr;</a></span></div>` : ""}
      ${presetInfo}
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;">
        <strong style="font-size:15px;color:var(--text);">${simple ? "Compared with recent days" : "Lag & baseline comparison"}</strong>
        <button type="button" id="forecast-table-toggle" class="btn btn-secondary btn-sm">${forecastState.showAsTable ? "Show as chart" : "Show as table"}</button>
      </div>
      ${chartSectionHtml}`,
  });
}

function syncDraftFromForm() {
  const formEl = document.getElementById("forecast-form");
  if (!formEl) return;
  const fd = new FormData(formEl);
  const numOrKeep = (name, prev) => {
    const v = fd.get(name);
    if (v === null || v === "") return prev;
    const n = Number(v);
    return Number.isFinite(n) ? n : prev;
  };
  const dow = numOrKeep("dayofweek", forecastState.form.dayofweek);
  const rawHum = fd.get("humidity");
  if (rawHum !== null) forecastState.humidityDraft = String(rawHum);
  const humNum = Number(rawHum);
  const syncedHum = Number.isFinite(humNum) && humNum >= 0 && humNum <= 100
    ? Number((humNum / 100).toFixed(4))
    : forecastState.form.humidity;

  forecastState.form = {
    lag_24: numOrKeep("lag_24", forecastState.form.lag_24),
    lag_48: numOrKeep("lag_48", forecastState.form.lag_48),
    lag_168: numOrKeep("lag_168", forecastState.form.lag_168),
    rolling_mean_24: numOrKeep("rolling_mean_24", forecastState.form.rolling_mean_24),
    temp: numOrKeep("temp", forecastState.form.temp),
    apparent_temp: numOrKeep("apparent_temp", forecastState.form.apparent_temp),
    humidity: syncedHum,
    hour: numOrKeep("hour", forecastState.form.hour),
    dayofweek: dow,
    is_weekend: deriveIsWeekend(dow),
    holiday: numOrKeep("holiday", forecastState.form.holiday),
    is_tou: numOrKeep("is_tou", forecastState.form.is_tou),
    price_band: String(fd.get("price_band") || forecastState.form.price_band),
    acorn_group: String(fd.get("acorn_group") || forecastState.form.acorn_group),
  };
  forecastState.weatherPreset = detectWeatherPreset(forecastState.form.temp, forecastState.form.humidity);
}

function bindForecastEvents() {
  const resetBtn = document.getElementById("reset-forecast-btn");
  if (resetBtn) {
    resetBtn.addEventListener("click", async () => {
      forecastState.form = { ...DEFAULT_FORECAST_INPUT };
      forecastState.humidityDraft = null;
      forecastState.weatherPreset = detectWeatherPreset(DEFAULT_FORECAST_INPUT.temp, DEFAULT_FORECAST_INPUT.humidity);
      forecastState.activePreset = null;
      forecastState.errorMsg = null;
      renderForecastPage();
      await executeForecast(false);
    });
  }

  const presetsGrid = document.getElementById("presets-grid");
  if (presetsGrid) {
    presetsGrid.addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-preset-idx]");
      if (!btn) return;
      const p = forecastState.presets[Number(btn.getAttribute("data-preset-idx"))];
      if (!p) return;
      forecastState.activePreset = p;
      forecastState.humidityDraft = null;
      forecastState.form = {
        ...p.features,
        is_weekend: deriveIsWeekend(p.features.dayofweek),
      };
      forecastState.weatherPreset = detectWeatherPreset(forecastState.form.temp, forecastState.form.humidity);
      forecastState.errorMsg = null;
      renderForecastPage();
      await executeForecast(false);
    });
  }

  const weatherGrid = document.getElementById("weather-presets-grid");
  if (weatherGrid) {
    weatherGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-weather-preset]");
      if (!btn) return;
      const wId = btn.getAttribute("data-weather-preset");
      const preset = WEATHER_PRESETS.find((w) => w.id === wId);
      if (!preset) return;
      syncDraftFromForm();
      forecastState.weatherPreset = preset.id;
      forecastState.humidityDraft = null;
      forecastState.form.temp = preset.temp;
      forecastState.form.apparent_temp = preset.apparent_temp;
      forecastState.form.humidity = preset.humidity;
      forecastState.errorMsg = null;

      const formEl = document.getElementById("forecast-form");
      if (formEl) {
        const tempEl = formEl.querySelector('input[name="temp"]');
        const appEl = formEl.querySelector('input[name="apparent_temp"]');
        const humEl = formEl.querySelector('input[name="humidity"]');
        if (tempEl) tempEl.value = String(preset.temp);
        if (appEl) appEl.value = String(preset.apparent_temp);
        if (humEl) humEl.value = String(Math.round(preset.humidity * 100));
      }
      weatherGrid.querySelectorAll("button[data-weather-preset]").forEach((card) => {
        const active = card.getAttribute("data-weather-preset") === preset.id;
        card.classList.toggle("active", active);
        card.setAttribute("aria-pressed", active ? "true" : "false");
      });
    });
  }

  const dowSelect = document.querySelector('#forecast-form select[name="dayofweek"]');
  if (dowSelect) {
    dowSelect.addEventListener("change", (e) => {
      const dow = Number(e.target.value);
      const weekendFlag = deriveIsWeekend(dow);
      forecastState.form.dayofweek = dow;
      forecastState.form.is_weekend = weekendFlag;
      const hiddenEl = document.getElementById("is-weekend-input");
      const displayEl = document.getElementById("is-weekend-display");
      if (hiddenEl) hiddenEl.value = String(weekendFlag);
      if (displayEl) {
        const simple = isSimpleMode();
        displayEl.innerHTML = createStatusBadge(
          weekendFlag === 1 ? "Watch" : "Neutral",
          weekendFlag === 1 ? (simple ? "Weekend" : "Weekend (1)") : (simple ? "Weekday" : "Weekday (0)")
        );
      }
    });
  }

  const formEl = document.getElementById("forecast-form");
  if (formEl) {
    formEl.addEventListener("input", () => syncDraftFromForm());
    formEl.addEventListener("change", () => syncDraftFromForm());
    formEl.addEventListener("submit", (e) => {
      e.preventDefault();
      executeForecast(false);
    });
  }

  const saveBtn = document.getElementById("predict-save-btn");
  if (saveBtn) {
    saveBtn.addEventListener("click", () => executeForecast(true));
  }

  const tableToggleBtn = document.getElementById("forecast-table-toggle");
  if (tableToggleBtn) {
    tableToggleBtn.addEventListener("click", () => {
      syncDraftFromForm();
      forecastState.showAsTable = !forecastState.showAsTable;
      renderForecastPage();
    });
  }
}

function readFormInputs() {
  const formEl = document.getElementById("forecast-form");
  if (!formEl) return { ...forecastState.form };
  const fd = new FormData(formEl);

  const parseNum = (name, label, example) => {
    const raw = fd.get(name);
    if (raw === null || String(raw).trim() === "") {
      throw makeValidationError(`Please enter ${label} (for example ${example}).`);
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      throw makeValidationError(`${label} must be a number (for example ${example}).`);
    }
    return n;
  };

  const lag24 = parseNum("lag_24", "yesterday's same-hour usage", "0.62");
  const lag48 = parseNum("lag_48", "usage 2 days ago", "0.58");
  const lag168 = parseNum("lag_168", "usage 7 days ago", "0.65");
  const rollingMean24 = parseNum("rolling_mean_24", "the 24-hour average", "0.49");
  if (lag24 < 0 || lag48 < 0 || lag168 < 0 || rollingMean24 < 0) {
    throw makeValidationError("Past electricity usage values cannot be below 0 kWh. Try 0.50 kWh.");
  }

  const temp = parseNum("temp", "temperature", "8.5");
  if (temp < -25 || temp > 45) {
    throw makeValidationError("Temperature looks out of range. Try a UK temperature between -10 and 35 degrees C.");
  }
  const apparentTemp = parseNum("apparent_temp", "feels-like temperature", "6.0");

  const humidityPct = parseNum("humidity", "humidity (%)", "75");
  if (humidityPct < 0 || humidityPct > 100) {
    throw makeValidationError("Humidity should be between 0% and 100%. Try 75%.");
  }

  const hour = parseNum("hour", "hour of the day", "18");
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw makeValidationError("Hour must be between 12 am (00:00) and 11 pm (23:00).");
  }

  const dayofweek = Number(fd.get("dayofweek"));
  return {
    lag_24: lag24,
    lag_48: lag48,
    lag_168: lag168,
    rolling_mean_24: rollingMean24,
    temp,
    apparent_temp: apparentTemp,
    humidity: Number((humidityPct / 100).toFixed(4)),
    hour,
    dayofweek,
    is_weekend: deriveIsWeekend(dayofweek),
    holiday: Number(fd.get("holiday")),
    is_tou: Number(fd.get("is_tou")),
    price_band: String(fd.get("price_band")),
    acorn_group: String(fd.get("acorn_group")),
  };
}

async function executeForecast(saveHistory) {
  try {
    const payload = readFormInputs();
    forecastState.form = payload;
    forecastState.humidityDraft = null;
    forecastState.weatherPreset = detectWeatherPreset(payload.temp, payload.humidity);
    forecastState.errorMsg = null;

    const btn = document.getElementById(saveHistory ? "predict-save-btn" : "predict-preview-btn");
    if (btn) btn.disabled = true;

    forecastState.result = await predictDemand(payload, { saveHistory, source: "live_forecast" });
    renderForecastPage();

    if (saveHistory) {
      showActionConfirmation({
        message: "Saved forecast to log.",
        nextLabel: "Find it under Reports > Saved log",
        nextHref: "history.html",
      });
    }
  } catch (err) {
    syncDraftFromForm();
    forecastState.errorMsg = err && err.isValidation ? err.message : formatFriendlyError(err);
    renderForecastPage();
  }
}

function renderComparisonChart() {
  const canvas = document.getElementById("forecast-compare-chart");
  if (!canvas || !forecastState.result) return;
  if (forecastState.chart) forecastState.chart.destroy();

  const t = getClarityTokens();
  const f = forecastState.form;
  const r = forecastState.result;
  const simple = isSimpleMode();

  const labels = simple
    ? ["Yesterday", "2 days ago", "7 days ago", "24h avg", "Expected"]
    : ["Lag 24h", "Lag 48h", "Lag 168h", "24h mean", "Forecast"];
  const values = [
    Number(f.lag_24),
    Number(f.lag_48),
    Number(f.lag_168),
    Number(f.rolling_mean_24),
    Number(r.predicted_kwh),
  ];
  const bgColors = [t.actual, t.actual, t.actual, t.baseline, t.forecast];

  if (forecastState.activePreset && forecastState.activePreset.actual_kwh !== undefined) {
    labels.push(simple ? "Real use" : "Actual");
    values.push(Number(forecastState.activePreset.actual_kwh));
    bgColors.push(t.compare);
  }

  const maxVal = Math.max(...values, 0.1);
  const options = getBaseChartOptions({
    yTitle: simple ? "Electricity (kWh)" : "Demand (kWh)",
    xMaxTicks: labels.length,
    beginAtZero: true,
    showLegend: false,
    topPad: 26,
    directLabels: {
      enabled: true,
      barValueIndices: labels.map((_, idx) => idx),
      formatBarVal: (v) => Number(v).toFixed(2),
    },
    extraScales: {
      y: { suggestedMax: Number((maxVal * 1.2).toFixed(2)) },
    },
  });

  forecastState.chart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: simple ? "Electricity (kWh)" : "Demand (kWh)",
        data: values,
        backgroundColor: bgColors,
        borderRadius: 6,
        maxBarThickness: 44,
      }],
    },
    options,
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), handleShellRefresh);
  initForecastPage();
});
