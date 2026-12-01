/**
 * PeakSignal Model Insights & Benchmarks Page
 * Module: js/model-insights.js
 *
 * Displays chronological split metadata, validation and held-out test leaderboards,
 * MAE/RMSE/R2 comparison charts, feature importances, 24h seasonal calibration,
 * actual-vs-predicted scatter plot, and residual histogram via Chart.js.
 */

const insightsState = { data: null, charts: {} };

async function loadModelInsightsPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Loading model benchmarks, feature importances & residuals...");
  try {
    insightsState.data = await getModelInsights();
    renderModelInsightsPage();
  } catch (err) {
    showError(root, extractApiError(err), loadModelInsightsPage);
  }
}

function renderModelInsightsPage() {
  const root = document.getElementById("page-root");
  const d = insightsState.data;
  root.innerHTML = `
    <div class="page-stack">
      ${buildSplitsCardHtml(d)}
      <div class="grid-2">
        ${buildLeaderboardCardHtml("Model Selection Leaderboard (Oct Validation)", "5 candidate architectures on October 2013 split", d.validation_leaderboard, "LightGBM")}
        ${buildLeaderboardCardHtml("Final Held-Out Test Benchmark (Nov-Dec)", "Refit on Jan-Oct + hourly residual calibration cuts Peak WAPE to 5.74%", d.test_benchmark, "Calibration")}
      </div>
      <div class="grid-3">
        ${createCardHtml({ title: "Validation MAE", subtitle: "Lower is better (kWh)", icon: "chart", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="mi-mae-chart"></canvas></div>` })}
        ${createCardHtml({ title: "Validation RMSE", subtitle: "Lower is better (kWh)", icon: "chart", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="mi-rmse-chart"></canvas></div>` })}
        ${createCardHtml({ title: "Validation R-Squared", subtitle: "Higher is better", icon: "chart", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="mi-r2-chart"></canvas></div>` })}
      </div>
      <div class="grid-2">
        ${createCardHtml({ title: "Top LightGBM Feature Importances", subtitle: "Split-gain counts across 14 day-ahead features", icon: "sliders", bodyHtml: `<div class="chart-box"><canvas id="mi-feat-chart"></canvas></div>` })}
        ${createCardHtml({ title: "24-Hour Seasonal Residual Calibration", subtitle: "October mean residual adjustment (kWh) per UK hour", icon: "trend", bodyHtml: `<div class="chart-box"><canvas id="mi-corr-chart"></canvas></div>` })}
      </div>
      <div class="grid-2">
        ${createCardHtml({ title: "Actual vs. Predicted Scatter (Nov-Dec Test)", subtitle: "250 out-of-sample observations (MAC000010)", icon: "trend", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="mi-scatter-chart"></canvas></div>` })}
        ${createCardHtml({ title: "Residual Error Distribution", subtitle: "Actual minus Predicted (centered near 0.00 kWh)", icon: "chart", bodyHtml: `<div class="chart-box chart-box-md"><canvas id="mi-hist-chart"></canvas></div>` })}
      </div>
    </div>
  `;
  renderModelCharts();
  applyRolePermissions();
}

function buildSplitsCardHtml(d) {
  const s = d.splits;
  return createCardHtml({
    title: `Selected Architecture: ${d.selected_model} (Day-Ahead)`,
    subtitle: "Chronological train, validation, and held-out winter test splits across 1,576,800 smart-meter records",
    icon: "activity",
    bodyHtml: `
      <div class="grid-3" style="gap:16px;">
        <div class="soft-tile"><p class="card-kicker">01. Training Split</p><strong>${escapeHtml(s.train.period)}</strong><p class="font-mono text-muted" style="font-size:12px;margin-top:4px;">${Number(s.train.samples).toLocaleString()} observations</p></div>
        <div class="soft-tile"><p class="card-kicker">02. Validation &amp; Calibration</p><strong>${escapeHtml(s.validation.period)}</strong><p class="font-mono text-muted" style="font-size:12px;margin-top:4px;">${Number(s.validation.samples).toLocaleString()} observations</p></div>
        <div class="soft-tile"><p class="card-kicker">03. Held-Out Winter Test</p><strong class="text-purple">${escapeHtml(s.test.period)}</strong><p class="font-mono text-muted" style="font-size:12px;margin-top:4px;">${Number(s.test.samples).toLocaleString()} observations</p></div>
      </div>`,
  });
}

function buildLeaderboardCardHtml(title, subtitle, rows, highlightMatch) {
  const trs = rows.map((r) => {
    const win = r.model.includes(highlightMatch);
    const style = win ? "background:#F3EEFF;color:#5E2AE5;font-weight:700;" : "";
    return `<tr style="${style}"><td>${escapeHtml(r.model)}</td><td class="num">${r.house_mae.toFixed(4)}</td><td class="num">${r.house_rmse.toFixed(4)}</td><td class="num">${r.house_r2.toFixed(4)}</td><td class="num">${r.group_wape.toFixed(2)}%</td><td class="num">${r.peak_wape.toFixed(2)}%</td></tr>`;
  }).join("");
  return createCardHtml({
    title, subtitle, icon: "shield",
    bodyHtml: `<div class="table-wrap"><table class="data-table"><thead><tr><th>Architecture</th><th class="num">MAE</th><th class="num">RMSE</th><th class="num">R&sup2;</th><th class="num">Group WAPE</th><th class="num">Peak WAPE</th></tr></thead><tbody>${trs}</tbody></table></div>`,
  });
}

function makeBar(id, labels, values, colors, horizontal = false) {
  if (insightsState.charts[id]) insightsState.charts[id].destroy();
  insightsState.charts[id] = new Chart(document.getElementById(id).getContext("2d"), {
    type: "bar",
    data: { labels, datasets: [{ data: values, backgroundColor: colors, borderRadius: 5 }] },
    options: { indexAxis: horizontal ? "y" : "x", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true }, y: { beginAtZero: true } } },
  });
}

function renderModelCharts() {
  const d = insightsState.data;
  const valLabels = d.validation_leaderboard.map((r) => r.model);
  const valColors = d.validation_leaderboard.map((r) => (r.model === "LightGBM" ? "#5E2AE5" : "#C4B5FD"));
  makeBar("mi-mae-chart", valLabels, d.validation_leaderboard.map((r) => r.house_mae), valColors);
  makeBar("mi-rmse-chart", valLabels, d.validation_leaderboard.map((r) => r.house_rmse), valColors);
  makeBar("mi-r2-chart", valLabels, d.validation_leaderboard.map((r) => r.house_r2), valColors);

  const feats = [...d.feature_importance].slice(0, 12);
  makeBar("mi-feat-chart", feats.map((f) => f.feature), feats.map((f) => f.importance), "#7C3AED", true);

  if (insightsState.charts["mi-corr-chart"]) insightsState.charts["mi-corr-chart"].destroy();
  insightsState.charts["mi-corr-chart"] = new Chart(document.getElementById("mi-corr-chart").getContext("2d"), {
    type: "line",
    data: { labels: d.hour_correction_curve.map((c) => c.label), datasets: [{ label: "Hourly Adjustment (kWh)", data: d.hour_correction_curve.map((c) => c.correction_kwh), borderColor: "#5E2AE5", tension: 0.3, pointRadius: 3 }] },
    options: { responsive: true, maintainAspectRatio: false },
  });

  if (insightsState.charts["mi-scatter-chart"]) insightsState.charts["mi-scatter-chart"].destroy();
  insightsState.charts["mi-scatter-chart"] = new Chart(document.getElementById("mi-scatter-chart").getContext("2d"), {
    type: "scatter",
    data: { datasets: [{ label: "Test Observations", data: d.scatter_sample.map((p) => ({ x: p.actual, y: p.predicted })), backgroundColor: "rgba(94,42,229,0.65)", pointRadius: 3.5 }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { x: { title: { display: true, text: "Actual kWh" } }, y: { title: { display: true, text: "Predicted kWh" } } } },
  });

  makeBar("mi-hist-chart", d.residual_histogram.map((b) => String(b.midpoint)), d.residual_histogram.map((b) => b.count), "#7C3AED");
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadModelInsightsPage);
  loadModelInsightsPage();
});
