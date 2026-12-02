/**
 * PeakSignal Day-Ahead Forecast Page (Clarity Design System)
 * Module: js/forecast.js
 *
 * Loads held-out test presets, validates the 14 causal input features,
 * executes day-ahead LightGBM inference via POST /predict, and visualizes
 * lag context alongside the calibrated prediction.
 *
 * Zero hardcoded hex literals; all colors read from tokens via CSS vars or getClarityTokens().
 */

const DEFAULT_FORECAST_INPUT = {
  lag_24: 0.62, lag_48: 0.58, lag_168: 0.65, rolling_mean_24: 0.49,
  is_weekend: 0, holiday: 0, temp: 5.4, apparent_temp: 3.2,
  humidity: 0.82, is_tou: 1, hour: 18, dayofweek: 2,
  price_band: "High", acorn_group: "Comfortable",
};

const forecastState = {
  form: { ...DEFAULT_FORECAST_INPUT },
  presets: [],
  activePreset: null,
  result: null,
  errorMsg: null,
  chart: null,
};

function deriveIsWeekend(dayofweek) {
  const dow = Number(dayofweek);
  return dow === 5 || dow === 6 ? 1 : 0;
}

async function initForecastPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Loading day-ahead forecast vector & benchmark presets...");
  try {
    forecastState.presets = await getSamplePresets().catch(() => []);
    renderForecastPage();
  } catch (err) {
    showError(root, extractApiError(err), initForecastPage);
  }
}

function renderForecastPage() {
  const root = document.getElementById("page-root");
  const presetsHtml = forecastState.presets.map((p, idx) => {
    const isActive = Boolean(forecastState.activePreset && forecastState.activePreset.name === p.name);
    const activeCls = isActive ? "preset-card active" : "preset-card";
    return `
      <button type="button" class="${activeCls}" data-preset-idx="${idx}" aria-pressed="${isActive}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;">
          <strong style="font-size:13px;color:var(--text);">${escapeHtml(p.name)}</strong>
          <span style="color:var(--actual);">${getIconSvg("zap")}</span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;margin-top:8px;padding-top:8px;border-top:1px solid var(--border-subtle);font-size:13px;">
          <span class="mono-ts text-muted">${escapeHtml(p.timestamp)}</span>
          <strong class="tabular-nums text-actual">Actual: ${Number(p.actual_kwh).toFixed(3)} kWh</strong>
        </div>
      </button>`;
  }).join("");

  root.innerHTML = `
    <div class="page-stack">
      <div class="hero-row">
        <div>
          <h1 class="hero-title">Day-ahead household demand forecast</h1>
          <p class="hero-sub">Run LightGBM day-ahead inference from 14 causal inputs with October seasonal calibration ${createGlossaryTip("calibration")}.</p>
        </div>
      </div>
      ${createCardHtml({
        title: "Benchmark household presets",
        subtitle: `Load an authentic December 2013 held-out test hour for <span class="mono-id">MAC000010</span>`,
        icon: "trend",
        actionHtml: `<button type="button" id="reset-forecast-btn" class="btn btn-secondary btn-sm">Reset to baseline</button>`,
        bodyHtml: `<div class="preset-grid" id="presets-grid">${presetsHtml || '<p class="text-muted" style="font-size:13px;">No presets loaded.</p>'}</div>`,
      })}
      <div class="grid-12">
        <div class="col-span-7">${buildForecastFormCard()}</div>
        <div class="col-span-5">${buildForecastResultCard()}</div>
      </div>
      ${createProvenanceFooterHtml({
        dataset: "UKPN / UCI London Smart Meter Trial (180 households, 1,576,800 hourly readings)",
        windowText: "Train Jan-Oct 2013; held-out test Nov-Dec 2013",
        modelText: "Calibrated LightGBM (lags >= 24h)",
        calibrationText: "October hourly residual bias adjustment",
      })}
    </div>
  `;

  bindForecastEvents();
  if (forecastState.result) renderComparisonChart();
  applyRolePermissions();
}

function buildForecastFormCard() {
  const f = forecastState.form;
  const derivedWeekend = deriveIsWeekend(f.dayofweek);
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const dayOpts = days.map((d, i) => `<option value="${i}" ${Number(f.dayofweek) === i ? "selected" : ""}>${d}</option>`).join("");
  const errHtml = forecastState.errorMsg
    ? `<div class="alert-banner alert-err" style="margin-bottom:12px;">${getIconSvg("alert")}<span>${escapeHtml(forecastState.errorMsg)}</span></div>`
    : "";

  const lagGroupHtml = createFormGroupHtml({
    title: "Lagged smart-meter demand",
    bodyHtml: `
      <div class="grid-2" style="gap:10px;">
        ${createFormFieldHtml({
          labelHtml: `Lag 24h (yesterday, kWh) ${createGlossaryTip("lag")}`,
          inputHtml: `<input name="lag_24" type="number" step="0.001" min="0" class="input-control tabular-nums" value="${f.lag_24}" />`,
        })}
        ${createFormFieldHtml({
          labelHtml: "Lag 48h (2 days ago, kWh)",
          inputHtml: `<input name="lag_48" type="number" step="0.001" min="0" class="input-control tabular-nums" value="${f.lag_48}" />`,
        })}
        ${createFormFieldHtml({
          labelHtml: "Lag 168h (7 days ago, kWh)",
          inputHtml: `<input name="lag_168" type="number" step="0.001" min="0" class="input-control tabular-nums" value="${f.lag_168}" />`,
        })}
        ${createFormFieldHtml({
          labelHtml: "24h rolling mean (kWh)",
          inputHtml: `<input name="rolling_mean_24" type="number" step="0.001" min="0" class="input-control tabular-nums" value="${f.rolling_mean_24}" />`,
        })}
      </div>`,
  });

  const weatherGroupHtml = createFormGroupHtml({
    title: "Weather conditions",
    bodyHtml: `
      <div class="grid-3" style="gap:10px;">
        ${createFormFieldHtml({
          labelHtml: "Temperature (&deg;C)",
          inputHtml: `<input name="temp" type="number" step="0.1" class="input-control tabular-nums" value="${f.temp}" />`,
        })}
        ${createFormFieldHtml({
          labelHtml: "Apparent temp (&deg;C)",
          inputHtml: `<input name="apparent_temp" type="number" step="0.1" class="input-control tabular-nums" value="${f.apparent_temp}" />`,
        })}
        ${createFormFieldHtml({
          labelHtml: "Humidity (0.00-1.00)",
          inputHtml: `<input name="humidity" type="number" step="0.01" min="0" max="1" class="input-control tabular-nums" value="${f.humidity}" />`,
        })}
      </div>`,
  });

  const scheduleGroupHtml = createFormGroupHtml({
    title: "Schedule & household profile",
    bodyHtml: `
      <div class="grid-2" style="gap:10px;">
        ${createFormFieldHtml({
          labelHtml: "UK clock hour (0-23)",
          inputHtml: `<input name="hour" type="number" min="0" max="23" class="input-control tabular-nums" value="${f.hour}" />`,
        })}
        ${createFormFieldHtml({
          labelHtml: "Day of week",
          inputHtml: `<select name="dayofweek" class="select-control">${dayOpts}</select>`,
        })}
        ${createFormFieldHtml({
          labelHtml: "Weekend flag (auto-derived)",
          inputHtml: `
            <input type="hidden" id="is-weekend-input" name="is_weekend" value="${derivedWeekend}" />
            <div id="is-weekend-display" class="input-control tabular-nums" style="background:var(--bg);color:var(--text-2);" aria-live="polite">${derivedWeekend === 1 ? "Weekend (1)" : "Weekday (0)"}</div>`,
          helper: "Synced from day of week (Sat/Sun = 1).",
        })}
        ${createFormFieldHtml({
          labelHtml: "UK bank holiday",
          inputHtml: `<select name="holiday" class="select-control"><option value="0" ${Number(f.holiday) === 0 ? "selected" : ""}>No (0)</option><option value="1" ${Number(f.holiday) === 1 ? "selected" : ""}>Holiday (1)</option></select>`,
        })}
        ${createFormFieldHtml({
          labelHtml: `Tariff contract ${createGlossaryTip("ToU")}`,
          inputHtml: `<select name="is_tou" class="select-control"><option value="1" ${Number(f.is_tou) === 1 ? "selected" : ""}>Dynamic ToU (1)</option><option value="0" ${Number(f.is_tou) === 0 ? "selected" : ""}>Standard Flat (0)</option></select>`,
        })}
        ${createFormFieldHtml({
          labelHtml: "Price band",
          inputHtml: `<select name="price_band" class="select-control"><option ${f.price_band === "Low" ? "selected" : ""}>Low</option><option ${f.price_band === "Normal" ? "selected" : ""}>Normal</option><option ${f.price_band === "Flat" ? "selected" : ""}>Flat</option><option ${f.price_band === "High" ? "selected" : ""}>High</option></select>`,
        })}
        ${createFormFieldHtml({
          labelHtml: `ACORN segment ${createGlossaryTip("ACORN")}`,
          inputHtml: `<select name="acorn_group" class="select-control"><option ${f.acorn_group === "Affluent" ? "selected" : ""}>Affluent</option><option ${f.acorn_group === "Comfortable" ? "selected" : ""}>Comfortable</option></select>`,
        })}
      </div>`,
  });

  return createCardHtml({
    title: "Day-ahead demand inputs",
    subtitle: "Strictly causal meter lags (>= 24h), weather observations, and tariff contract",
    icon: "zap",
    primary: !forecastState.result,
    bodyHtml: `
      ${errHtml}
      <form id="forecast-form" class="page-stack" style="gap:12px;">
        ${lagGroupHtml}
        ${weatherGroupHtml}
        ${scheduleGroupHtml}
        <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;">
          <button type="submit" id="predict-preview-btn" class="btn btn-secondary">Preview only</button>
          <button type="button" id="predict-save-btn" class="btn btn-primary" data-write-action>${getIconSvg("zap")} Run and save to audit log</button>
        </div>
      </form>`,
  });
}

function buildComparisonCaption(f, r, preset) {
  const pred = Number(r.predicted_kwh);
  const lag24 = Number(f.lag_24);
  const mean24 = Number(f.rolling_mean_24);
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

function buildForecastResultCard() {
  const r = forecastState.result;
  if (!r) {
    return createCardHtml({
      title: "Day-ahead inference output",
      subtitle: "Submit the 14 causal inputs to compute calibrated prediction and threshold status",
      icon: "gauge",
      bodyHtml: createEmptyStateHtml({
        title: "No forecast executed yet",
        message: "Choose a held-out benchmark preset or adjust the inputs, then click Preview only or Run and save to audit log.",
      }),
    });
  }

  const pred = Number(r.predicted_kwh);
  const raw = Number(r.raw_model_prediction);
  const corr = Number(r.hour_correction_applied);
  const lag24 = Number(forecastState.form.lag_24);
  const diffLag24 = pred - lag24;
  const cat = classifyDemand(pred, 0.65, 0.85);

  const deltaHtml = lag24 > 0
    ? `<div class="tabular-nums" style="color:var(--baseline-text);font-weight:600;font-size:13px;margin-top:8px;">${diffLag24 >= 0 ? "\u25B2 +" : "\u25BC "}${(((pred - lag24) / lag24) * 100).toFixed(1)}% (${diffLag24 >= 0 ? "+" : ""}${diffLag24.toFixed(3)} kWh) vs same hour yesterday</div>`
    : `<div class="tabular-nums" style="color:var(--baseline-text);font-weight:600;font-size:13px;margin-top:8px;">${diffLag24 >= 0 ? "+" : ""}${diffLag24.toFixed(3)} kWh vs same hour yesterday</div>`;

  const presetInfo = forecastState.activePreset
    ? `<div class="alert-banner alert-info" style="margin-top:12px;"><span>Benchmark actual: <strong class="tabular-nums">${Number(forecastState.activePreset.actual_kwh).toFixed(4)} kWh</strong> &middot; Abs error: <strong class="tabular-nums">${Math.abs(Number(forecastState.activePreset.actual_kwh) - pred).toFixed(4)} kWh</strong></span></div>`
    : "";

  const legendItems = [
    { label: "Historical lags", tokenVar: "var(--actual)" },
    { label: "24h mean baseline", tokenVar: "var(--baseline)" },
    { label: "Calibrated forecast", tokenVar: "var(--forecast)" },
  ];
  if (forecastState.activePreset) {
    legendItems.push({ label: "Benchmark actual", tokenVar: "var(--compare)" });
  }

  const caption = buildComparisonCaption(forecastState.form, r, forecastState.activePreset);

  return createCardHtml({
    title: "Day-ahead inference output",
    subtitle: `${escapeHtml(r.model_used)} &middot; ${escapeHtml(r.tariff_type)} &middot; Hour ${String(r.hour).padStart(2, "0")}:00`,
    icon: "gauge",
    primary: true,
    actionHtml: createStatusBadge(cat.status, `${cat.status} (${cat.label})`),
    bodyHtml: `
      <div class="soft-tile" style="margin-bottom:12px;">
        <span class="text-muted" style="font-size:13px;font-weight:700;">Calibrated day-ahead prediction</span>
        <div style="display:flex;align-items:baseline;flex-wrap:wrap;gap:8px;margin-top:6px;">
          <span class="font-display tabular-nums ${cat.textClass}" style="font-size:34px;font-weight:800;">${pred.toFixed(4)}</span>
          <span style="font-weight:700;font-size:14px;">kWh</span>
          ${r.is_peak_period ? createStatusBadge("Peak", "UK peak (17:00-19:00)") : createStatusBadge("Off-Peak", "Off-peak hour")}
        </div>
        ${deltaHtml}
      </div>
      <div class="grid-2" style="gap:10px;margin-bottom:12px;">
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">Raw LightGBM output</span>
          <p class="tabular-nums" style="font-weight:700;font-size:14px;margin-top:4px;">${raw.toFixed(4)} kWh</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;">October hour calibration</span>
          <p class="tabular-nums" style="font-weight:700;font-size:14px;margin-top:4px;">${corr >= 0 ? "+" : ""}${corr.toFixed(4)} kWh</p>
        </div>
      </div>
      <p style="font-size:13px;color:var(--text-2);margin-bottom:10px;">
        Calibration breakdown: <span class="tabular-nums">${raw.toFixed(4)}</span> raw ${corr >= 0 ? "+" : "-"} <span class="tabular-nums">${Math.abs(corr).toFixed(4)}</span> hour-${String(r.hour).padStart(2, "0")} residual adjustment.
      </p>
      ${r.prediction_id ? `<div class="alert-banner alert-ok" style="margin-bottom:10px;"><span>Saved to audit log (entry #${r.prediction_id}).</span></div>` : ""}
      ${presetInfo}
      <div class="chart-box chart-box-sm" style="margin-top:12px;"><canvas id="forecast-compare-chart"></canvas></div>
      ${createChartLegendHtml(legendItems)}
      <p class="chart-caption">${escapeHtml(caption)}</p>`,
  });
}

function bindForecastEvents() {
  document.getElementById("reset-forecast-btn").addEventListener("click", () => {
    forecastState.form = { ...DEFAULT_FORECAST_INPUT };
    forecastState.activePreset = null;
    forecastState.result = null;
    forecastState.errorMsg = null;
    renderForecastPage();
  });

  document.getElementById("presets-grid").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-preset-idx]");
    if (!btn) return;
    const p = forecastState.presets[Number(btn.getAttribute("data-preset-idx"))];
    if (!p) return;
    forecastState.activePreset = p;
    forecastState.form = {
      ...p.features,
      is_weekend: deriveIsWeekend(p.features.dayofweek),
    };
    forecastState.errorMsg = null;
    renderForecastPage();
  });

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
      if (displayEl) displayEl.textContent = weekendFlag === 1 ? "Weekend (1)" : "Weekday (0)";
    });
  }

  document.getElementById("forecast-form").addEventListener("submit", (e) => {
    e.preventDefault();
    executeForecast(false);
  });

  document.getElementById("predict-save-btn").addEventListener("click", () => executeForecast(true));
}

function readFormInputs() {
  const formEl = document.getElementById("forecast-form");
  const fd = new FormData(formEl);
  const dayofweek = Number(fd.get("dayofweek"));
  const payload = {
    lag_24: Number(fd.get("lag_24")),
    lag_48: Number(fd.get("lag_48")),
    lag_168: Number(fd.get("lag_168")),
    rolling_mean_24: Number(fd.get("rolling_mean_24")),
    temp: Number(fd.get("temp")),
    apparent_temp: Number(fd.get("apparent_temp")),
    humidity: Number(fd.get("humidity")),
    hour: Number(fd.get("hour")),
    dayofweek,
    is_weekend: deriveIsWeekend(dayofweek),
    holiday: Number(fd.get("holiday")),
    is_tou: Number(fd.get("is_tou")),
    price_band: String(fd.get("price_band")),
    acorn_group: String(fd.get("acorn_group")),
  };
  if (payload.lag_24 < 0 || payload.lag_48 < 0 || payload.lag_168 < 0 || payload.rolling_mean_24 < 0) {
    throw new Error("Historical consumption lag values cannot be negative.");
  }
  if (payload.humidity < 0 || payload.humidity > 1) throw new Error("Humidity must be between 0.00 and 1.00.");
  if (payload.hour < 0 || payload.hour > 23) throw new Error("UK clock hour must be between 0 and 23.");
  return payload;
}

async function executeForecast(saveHistory) {
  try {
    const payload = readFormInputs();
    forecastState.form = payload;
    forecastState.errorMsg = null;
    const btn = document.getElementById(saveHistory ? "predict-save-btn" : "predict-preview-btn");
    if (btn) btn.disabled = true;
    forecastState.result = await predictDemand(payload, { saveHistory, source: "live_forecast" });
    renderForecastPage();
  } catch (err) {
    forecastState.errorMsg = extractApiError(err);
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

  const labels = ["Lag 24h", "Lag 48h", "Lag 168h", "24h mean", "Forecast"];
  const values = [
    Number(f.lag_24),
    Number(f.lag_48),
    Number(f.lag_168),
    Number(f.rolling_mean_24),
    Number(r.predicted_kwh),
  ];
  const bgColors = [t.actual, t.actual, t.actual, t.baseline, t.forecast];

  if (forecastState.activePreset && forecastState.activePreset.actual_kwh !== undefined) {
    labels.push("Actual");
    values.push(Number(forecastState.activePreset.actual_kwh));
    bgColors.push(t.compare);
  }

  const maxVal = Math.max(...values, 0.1);
  const options = getBaseChartOptions({
    yTitle: "Demand (kWh)",
    xMaxTicks: labels.length,
    beginAtZero: true,
    showLegend: false,
    topPad: 24,
    directLabels: {
      enabled: true,
      barValueIndices: labels.map((_, idx) => idx),
      formatBarVal: (v) => Number(v).toFixed(2),
    },
    extraScales: {
      y: { suggestedMax: Number((maxVal * 1.18).toFixed(2)) },
    },
  });

  forecastState.chart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Demand (kWh)",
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
  initAppShell(() => applyRolePermissions(), initForecastPage);
  initForecastPage();
});
