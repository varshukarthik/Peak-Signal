/**
 * PeakSignal Day-Ahead Forecast Page
 * Module: js/forecast.js
 *
 * Loads held-out test presets, validates the 14 causal input features,
 * executes day-ahead LightGBM inference via POST /predict, and visualizes
 * lag context alongside the calibrated prediction.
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
    const activeCls = forecastState.activePreset && forecastState.activePreset.name === p.name ? "preset-card active" : "preset-card";
    return `
      <button type="button" class="${activeCls}" data-preset-idx="${idx}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong style="font-size:12px;">${escapeHtml(p.name)}</strong>
          <span class="text-purple">${getIconSvg("zap")}</span>
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:10px;padding-top:8px;border-top:1px solid var(--border-card);font-size:11px;">
          <span class="font-mono text-muted">${escapeHtml(p.timestamp)}</span>
          <strong class="font-mono text-purple">Actual: ${Number(p.actual_kwh).toFixed(3)} kWh</strong>
        </div>
      </button>`;
  }).join("");

  root.innerHTML = `
    <div class="page-stack">
      <div style="padding-top:8px;">
        <p class="hero-kicker">DAY-AHEAD INFERENCE ENGINE</p>
        <h1 class="hero-title" style="margin-top:6px;">Predict Household Hour Demand</h1>
        <p class="hero-sub" style="margin-top:4px;">Execute calibrated LightGBM day-ahead predictions (lags &ge; 24h) with October seasonal bias calibration and MySQL logging.</p>
      </div>
      ${createCardHtml({
        title: "Real Smart-Meter Benchmark Presets",
        subtitle: "Load an authentic household-hour feature vector from the December 2013 held-out test split (MAC000010)",
        icon: "trend",
        actionHtml: `<button type="button" id="reset-forecast-btn" class="btn btn-secondary btn-sm">Reset Vector</button>`,
        bodyHtml: `<div class="preset-grid" id="presets-grid">${presetsHtml || '<p class="text-muted">No presets loaded.</p>'}</div>`,
      })}
      <div class="grid-12">
        <div class="col-span-7">${buildForecastFormCard()}</div>
        <div class="col-span-5">${buildForecastResultCard()}</div>
      </div>
    </div>
  `;

  bindForecastEvents();
  if (forecastState.result) renderComparisonChart();
  applyRolePermissions();
}

function buildForecastFormCard() {
  const f = forecastState.form;
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const dayOpts = days.map((d, i) => `<option value="${i}" ${Number(f.dayofweek) === i ? "selected" : ""}>${d}</option>`).join("");
  const errHtml = forecastState.errorMsg
    ? `<div class="alert-banner alert-err" style="margin-bottom:14px;">${getIconSvg("alert")}<span>${escapeHtml(forecastState.errorMsg)}</span></div>`
    : "";

  return createCardHtml({
    title: "Day-Ahead Demand Forecast Vector",
    subtitle: "Strictly causal historical meter lags (>= 24h), weather observations, calendar indicators, and tariff contract",
    icon: "zap",
    bodyHtml: `
      ${errHtml}
      <form id="forecast-form" class="page-stack" style="gap:16px;">
        <div class="grid-2" style="gap:12px;">
          <div><label class="field-label">Lag 24h (Yesterday, kWh)</label><input name="lag_24" type="number" step="0.001" min="0" class="input-control font-mono" value="${f.lag_24}" /></div>
          <div><label class="field-label">Lag 48h (2 Days Ago, kWh)</label><input name="lag_48" type="number" step="0.001" min="0" class="input-control font-mono" value="${f.lag_48}" /></div>
          <div><label class="field-label">Lag 168h (7 Days Ago, kWh)</label><input name="lag_168" type="number" step="0.001" min="0" class="input-control font-mono" value="${f.lag_168}" /></div>
          <div><label class="field-label">24h Rolling Mean (kWh)</label><input name="rolling_mean_24" type="number" step="0.001" min="0" class="input-control font-mono" value="${f.rolling_mean_24}" /></div>
          <div><label class="field-label">Temperature (&deg;C)</label><input name="temp" type="number" step="0.1" class="input-control font-mono" value="${f.temp}" /></div>
          <div><label class="field-label">Apparent Temp (&deg;C)</label><input name="apparent_temp" type="number" step="0.1" class="input-control font-mono" value="${f.apparent_temp}" /></div>
          <div><label class="field-label">Humidity (0.00 - 1.00)</label><input name="humidity" type="number" step="0.01" min="0" max="1" class="input-control font-mono" value="${f.humidity}" /></div>
          <div><label class="field-label">UK Clock Hour (0 - 23)</label><input name="hour" type="number" min="0" max="23" class="input-control font-mono" value="${f.hour}" /></div>
          <div><label class="field-label">Day of Week</label><select name="dayofweek" class="select-control">${dayOpts}</select></div>
          <div><label class="field-label">Weekend Flag</label><select name="is_weekend" class="select-control"><option value="0" ${f.is_weekend === 0 ? "selected" : ""}>Weekday (0)</option><option value="1" ${f.is_weekend === 1 ? "selected" : ""}>Weekend (1)</option></select></div>
          <div><label class="field-label">UK Bank Holiday</label><select name="holiday" class="select-control"><option value="0" ${f.holiday === 0 ? "selected" : ""}>No (0)</option><option value="1" ${f.holiday === 1 ? "selected" : ""}>Holiday (1)</option></select></div>
          <div><label class="field-label">Tariff Contract</label><select name="is_tou" class="select-control"><option value="1" ${f.is_tou === 1 ? "selected" : ""}>Dynamic ToU (1)</option><option value="0" ${f.is_tou === 0 ? "selected" : ""}>Standard Flat (0)</option></select></div>
          <div><label class="field-label">Price Band</label><select name="price_band" class="select-control"><option ${f.price_band === "Low" ? "selected" : ""}>Low</option><option ${f.price_band === "Normal" ? "selected" : ""}>Normal</option><option ${f.price_band === "Flat" ? "selected" : ""}>Flat</option><option ${f.price_band === "High" ? "selected" : ""}>High</option></select></div>
          <div><label class="field-label">ACORN Segment</label><select name="acorn_group" class="select-control"><option ${f.acorn_group === "Affluent" ? "selected" : ""}>Affluent</option><option ${f.acorn_group === "Comfortable" ? "selected" : ""}>Comfortable</option></select></div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;">
          <button type="submit" id="predict-preview-btn" class="btn btn-secondary">Preview Forecast (No Save)</button>
          <button type="button" id="predict-save-btn" class="btn btn-primary" data-write-action>${getIconSvg("zap")} Predict &amp; Save to MySQL</button>
        </div>
      </form>`,
  });
}

function buildForecastResultCard() {
  const r = forecastState.result;
  if (!r) {
    return createCardHtml({
      title: "Day-Ahead Inference Output",
      subtitle: "Submit the causal feature vector to compute LightGBM prediction and risk classification",
      icon: "gauge",
      bodyHtml: `<p class="text-muted" style="font-size:13px;padding:36px 0;text-align:center;">No forecast executed yet.</p>`,
    });
  }
  const cat = classifyDemand(r.predicted_kwh);
  const presetInfo = forecastState.activePreset
    ? `<div class="alert-banner alert-info" style="margin-top:12px;"><span>Benchmark Actual: <strong>${Number(forecastState.activePreset.actual_kwh).toFixed(4)} kWh</strong> &middot; Abs Error: <strong>${Math.abs(forecastState.activePreset.actual_kwh - r.predicted_kwh).toFixed(4)} kWh</strong></span></div>`
    : "";

  return createCardHtml({
    title: "Day-Ahead Inference Output",
    subtitle: `${r.model_used} · ${r.tariff_type} · Hour ${String(r.hour).padStart(2, "0")}:00`,
    icon: "gauge",
    actionHtml: createStatusBadge(cat.label),
    bodyHtml: `
      <div class="soft-tile" style="margin-bottom:14px;">
        <span class="text-muted" style="font-size:11px;font-weight:700;">CALIBRATED DAY-AHEAD PREDICTION</span>
        <div style="display:flex;align-items:baseline;gap:8px;margin-top:6px;">
          <span class="font-display tabular-nums ${cat.textClass}" style="font-size:36px;font-weight:800;">${Number(r.predicted_kwh).toFixed(4)}</span>
          <span style="font-weight:700;">kWh</span>
          ${r.is_peak_period ? createStatusBadge("Peak", "Peak Window (17-19h)") : createStatusBadge("Off-Peak", "Off-Peak")}
        </div>
      </div>
      <div class="grid-2" style="gap:10px;margin-bottom:14px;">
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Raw LightGBM Output</span><p class="font-mono" style="font-weight:700;margin-top:4px;">${Number(r.raw_model_prediction).toFixed(4)} kWh</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;">Oct Hour Calibration</span><p class="font-mono" style="font-weight:700;margin-top:4px;">${r.hour_correction_applied >= 0 ? "+" : ""}${Number(r.hour_correction_applied).toFixed(4)} kWh</p></div>
      </div>
      ${r.prediction_id ? `<div class="alert-banner alert-ok" style="margin-bottom:12px;"><span>Saved to MySQL prediction_history (ID #${r.prediction_id}).</span></div>` : ""}
      ${presetInfo}
      <div class="chart-box chart-box-sm" style="margin-top:16px;"><canvas id="forecast-compare-chart"></canvas></div>`,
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
    forecastState.form = { ...p.features };
    forecastState.errorMsg = null;
    renderForecastPage();
  });

  document.getElementById("forecast-form").addEventListener("submit", (e) => {
    e.preventDefault();
    executeForecast(false);
  });

  document.getElementById("predict-save-btn").addEventListener("click", () => executeForecast(true));
}

function readFormInputs() {
  const formEl = document.getElementById("forecast-form");
  const fd = new FormData(formEl);
  const payload = {
    lag_24: Number(fd.get("lag_24")),
    lag_48: Number(fd.get("lag_48")),
    lag_168: Number(fd.get("lag_168")),
    rolling_mean_24: Number(fd.get("rolling_mean_24")),
    temp: Number(fd.get("temp")),
    apparent_temp: Number(fd.get("apparent_temp")),
    humidity: Number(fd.get("humidity")),
    hour: Number(fd.get("hour")),
    dayofweek: Number(fd.get("dayofweek")),
    is_weekend: Number(fd.get("is_weekend")),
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
  const f = forecastState.form;
  forecastState.chart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: ["Lag 24h", "Lag 48h", "Lag 168h", "24h Mean", "Forecast"],
      datasets: [{
        label: "Demand (kWh)",
        data: [f.lag_24, f.lag_48, f.lag_168, f.rolling_mean_24, forecastState.result.predicted_kwh],
        backgroundColor: ["#C4B5FD", "#C4B5FD", "#C4B5FD", "#A78BFA", "#5E2AE5"],
        borderRadius: 6,
      }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), initForecastPage);
  initForecastPage();
});
