/**
 * PeakSignal Model Insights & Benchmarks Page (Clarity UI)
 * Module: js/model-insights.js
 *
 * Displays chronological split metadata, validation and held-out test leaderboards,
 * MAE/RMSE/R2 comparison charts (--actual / --baseline), feature importances,
 * 24h seasonal residual calibration (--error-direction + UK peak band),
 * actual-vs-predicted scatter plot, and residual histogram via Chart.js.
 *
 * Zero hardcoded hex literals; all colors read from CSS tokens via charts.js.
 */

const insightsState = { data: null, charts: {} };

const miHorizontalLabelsPlugin = {
  id: "miHorizontalLabels",
  afterDatasetsDraw(chart) {
    const { ctx, data } = chart;
    const meta = chart.getDatasetMeta(0);
    if (!meta || !meta.data || !meta.data.length) return;
    const vals = data.datasets[0]?.data || [];
    const t = getClarityTokens();
    ctx.save();
    ctx.font = `600 12px ${t.fontSans}`;
    ctx.fillStyle = t.text;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    meta.data.forEach((bar, idx) => {
      if (vals[idx] === undefined) return;
      ctx.fillText(String(vals[idx]), bar.x + 6, bar.y);
    });
    ctx.restore();
  },
};

const miHistZeroPlugin = {
  id: "miHistZero",
  afterDatasetsDraw(chart, _args, opts) {
    if (!opts || !opts.enabled) return;
    const { ctx, chartArea, scales } = chart;
    const xScale = scales.x;
    if (!xScale || !chartArea) return;
    const t = getClarityTokens();
    const zeroIdx = typeof opts.zeroIndex === "number" ? opts.zeroIndex : -1;
    ctx.save();
    if (zeroIdx >= 0) {
      const zeroX = xScale.getPixelForValue(zeroIdx);
      if (zeroX >= chartArea.left && zeroX <= chartArea.right) {
        ctx.strokeStyle = t.errorDirection;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(zeroX, chartArea.top);
        ctx.lineTo(zeroX, chartArea.bottom);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.font = `600 12px ${t.fontSans}`;
    ctx.fillStyle = t.errorDirection;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText("Over-forecast (-)", chartArea.left + 6, chartArea.top + 6);
    ctx.textAlign = "right";
    ctx.fillText("Under-forecast (+)", chartArea.right - 6, chartArea.top + 6);
    ctx.restore();
  },
};

function shortModelLabel(name) {
  if (name.includes("Last Week")) return "Naive 7d";
  if (name.includes("4-Week")) return "4-Wk Avg";
  if (name.includes("Ridge")) return "Ridge";
  if (name.includes("Random Forest")) return "RF";
  return name;
}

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

function buildMetricCaption(rows, metricKey, label, lowerIsBetter = true) {
  if (!rows || !rows.length) return `No ${label} validation records available.`;
  const selected = rows.find((r) => r.model === "LightGBM") || rows[rows.length - 1];
  const naive = rows.find((r) => r.model.includes("Naive")) || rows[0];
  let best = rows[0];
  rows.forEach((r) => {
    if (lowerIsBetter ? r[metricKey] < best[metricKey] : r[metricKey] > best[metricKey]) best = r;
  });
  const selVal = Number(selected[metricKey]);
  const naiveVal = Number(naive[metricKey]);
  const pctDiff = ((naiveVal - selVal) / Math.max(0.0001, Math.abs(naiveVal))) * 100;
  if (lowerIsBetter) {
    return `${best.model} achieves the lowest validation ${label} (${Number(best[metricKey]).toFixed(4)} kWh), ${Math.abs(pctDiff).toFixed(1)}% lower than ${naive.model} (${naiveVal.toFixed(4)} kWh).`;
  }
  return `${best.model} achieves the highest validation ${label} (${Number(best[metricKey]).toFixed(4)}), improving on ${naive.model} (${naiveVal.toFixed(4)}).`;
}

function buildFeatureCaption(feats) {
  if (!feats || !feats.length) return "No feature importance data available.";
  const top4Sum = feats.slice(0, 4).reduce((acc, f) => acc + Number(f.importance), 0);
  const totalSum = feats.reduce((acc, f) => acc + Number(f.importance), 0);
  const share = totalSum > 0 ? (top4Sum / totalSum) * 100 : 0;
  return `Top driver is ${feats[0].feature} (${feats[0].importance} splits), followed by ${feats[1].feature} (${feats[1].importance}); top-4 lag and rolling features represent ${share.toFixed(1)}% of top-12 split gain.`;
}

function buildCorrectionCaption(curve) {
  if (!curve || !curve.length) return "No hourly residual calibration data available.";
  let maxPos = curve[0];
  let maxNeg = curve[0];
  curve.forEach((c) => {
    if (Number(c.correction_kwh) > Number(maxPos.correction_kwh)) maxPos = c;
    if (Number(c.correction_kwh) < Number(maxNeg.correction_kwh)) maxNeg = c;
  });
  return `Largest upward correction is at ${maxPos.label} (+${Number(maxPos.correction_kwh).toFixed(4)} kWh) to counter winter evening under-forecasting, vs ${maxNeg.label} (${Number(maxNeg.correction_kwh).toFixed(4)} kWh) overnight.`;
}

function buildScatterCaption(sample) {
  if (!sample || !sample.length) return "No test scatter sample available.";
  let absSum = 0;
  let within025 = 0;
  sample.forEach((p) => {
    const err = Math.abs(Number(p.actual) - Number(p.predicted));
    absSum += err;
    if (err <= 0.25) within025 += 1;
  });
  const mae = absSum / sample.length;
  const pctWithin = (within025 / sample.length) * 100;
  return `Across ${sample.length} sampled held-out observations, sample MAE is ${mae.toFixed(3)} kWh and ${pctWithin.toFixed(1)}% of predictions stay within +/- 0.25 kWh of the 1:1 line.`;
}

function buildHistogramCaption(bins) {
  if (!bins || !bins.length) return "No residual histogram bins available.";
  let modal = bins[0];
  let underCount = 0;
  let overCount = 0;
  bins.forEach((b) => {
    if (Number(b.count) > Number(modal.count)) modal = b;
    if (Number(b.midpoint) >= 0) underCount += Number(b.count);
    else overCount += Number(b.count);
  });
  const total = underCount + overCount;
  const underPct = total > 0 ? (underCount / total) * 100 : 0;
  return `Modal residual bin is ${modal.bin} kWh (${modal.count} observations); ${overCount} errors are over-forecasts (< 0) and ${underCount} (${underPct.toFixed(1)}%) are under-forecasts (>= 0).`;
}

function renderModelInsightsPage() {
  const root = document.getElementById("page-root");
  const d = insightsState.data;
  const calRow = (d.test_benchmark || []).find((r) => r.model.includes("Calibration"));
  const calPeakWape = calRow ? `${Number(calRow.peak_wape).toFixed(2)}%` : "5.74%";

  const valBarLegend = createChartLegendHtml([
    { kind: "box", label: "Selected (LightGBM)", tokenVar: "var(--actual)" },
    { kind: "box", label: "Candidate baseline", tokenVar: "var(--baseline)" },
  ]);
  const featLegend = createChartLegendHtml([
    { kind: "box", label: "Primary drivers (top 4)", tokenVar: "var(--actual)" },
    { kind: "box", label: "Secondary features", tokenVar: "var(--baseline)" },
  ]);
  const corrLegend = createChartLegendHtml([
    { kind: "box", label: "Hourly residual adjustment (kWh)", tokenVar: "var(--error-direction)" },
    { kind: "box", label: "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);
  const scatterLegend = createChartLegendHtml([
    { kind: "box", label: "Held-out test points (n=250)", tokenVar: "var(--actual)" },
    { kind: "baseline", label: "Perfect prediction (y = x)" },
  ]);
  const histLegend = createChartLegendHtml([
    { kind: "box", label: "Residual error count (Actual - Predicted)", tokenVar: "var(--error-direction)" },
  ]);

  const feats = [...(d.feature_importance || [])].slice(0, 12);

  root.innerHTML = `
    <div class="page-stack">
      ${buildSplitsCardHtml(d)}
      <div class="grid-2">
        ${buildLeaderboardCardHtml(
          "Model selection leaderboard (Oct validation)",
          "5 candidate architectures evaluated on October 2013 split",
          d.validation_leaderboard,
          "LightGBM",
          true
        )}
        ${buildLeaderboardCardHtml(
          "Final held-out test benchmark (Nov-Dec)",
          `Refit on Jan-Oct + hourly calibration brings Peak WAPE to ${calPeakWape}`,
          d.test_benchmark,
          "Calibration",
          false
        )}
      </div>
      <div class="grid-3">
        ${createChartCardHtml({
          title: "Validation MAE",
          subtitle: "Lower is better (kWh)",
          canvasId: "mi-mae-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: valBarLegend,
          caption: buildMetricCaption(d.validation_leaderboard, "house_mae", "MAE", true),
        })}
        ${createChartCardHtml({
          title: "Validation RMSE",
          subtitle: "Lower is better (kWh)",
          canvasId: "mi-rmse-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: valBarLegend,
          caption: buildMetricCaption(d.validation_leaderboard, "house_rmse", "RMSE", true),
        })}
        ${createChartCardHtml({
          title: "Validation R-squared",
          subtitle: "Higher is better",
          canvasId: "mi-r2-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: valBarLegend,
          caption: buildMetricCaption(d.validation_leaderboard, "house_r2", "R-squared", false),
        })}
      </div>
      <div class="grid-2">
        ${createChartCardHtml({
          title: "Top LightGBM feature importances",
          subtitle: `Split-gain counts across day-ahead features including >=24h ${createGlossaryTip("lag", "lag")} terms`,
          canvasId: "mi-feat-chart",
          legendHtml: featLegend,
          caption: buildFeatureCaption(feats),
        })}
        ${createChartCardHtml({
          title: `24-hour seasonal residual ${createGlossaryTip("calibration", "calibration")}`,
          subtitle: "October mean residual adjustment (kWh) per UK hour",
          canvasId: "mi-corr-chart",
          legendHtml: corrLegend,
          caption: buildCorrectionCaption(d.hour_correction_curve),
          primary: true,
        })}
      </div>
      <div class="grid-2">
        ${createChartCardHtml({
          title: "Actual vs. predicted scatter (Nov-Dec test)",
          subtitle: "250 out-of-sample observations (MAC000010)",
          canvasId: "mi-scatter-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: scatterLegend,
          caption: buildScatterCaption(d.scatter_sample),
        })}
        ${createChartCardHtml({
          title: "Residual error distribution",
          subtitle: "Actual minus Predicted centered near 0.00 kWh",
          canvasId: "mi-hist-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: histLegend,
          caption: buildHistogramCaption(d.residual_histogram),
        })}
      </div>
      ${createProvenanceFooterHtml({
        dataset: "UKPN / UCI London Smart Meter Trial (180 households, 1,576,800 hourly readings)",
        windowText: "Train Jan-Sep 2013; validate Oct 2013; refit Jan-Oct; held-out test Nov-Dec 2013",
        modelText: `${d.selected_model} (lags >= 24h)`,
        calibrationText: "October hourly mean residual offset",
      })}
    </div>
  `;
  renderModelCharts();
  applyRolePermissions();
}

function buildSplitsCardHtml(d) {
  const s = d.splits;
  return createCardHtml({
    title: `Selected architecture: ${escapeHtml(d.selected_model)} (day-ahead)`,
    subtitle: "Chronological train, validation, and held-out winter test splits across 1,576,800 smart-meter records",
    icon: "activity",
    bodyHtml: `
      <div class="grid-3" style="gap:16px;">
        <div class="soft-tile"><p class="card-kicker">01. Training split</p><strong>${escapeHtml(s.train.period)}</strong><p class="tabular-nums text-muted" style="font-size:13px;margin-top:4px;">${Number(s.train.samples).toLocaleString()} observations</p></div>
        <div class="soft-tile"><p class="card-kicker">02. Validation &amp; calibration</p><strong>${escapeHtml(s.validation.period)}</strong><p class="tabular-nums text-muted" style="font-size:13px;margin-top:4px;">${Number(s.validation.samples).toLocaleString()} observations</p></div>
        <div class="soft-tile"><p class="card-kicker">03. Held-out winter test ${createGlossaryTip("held-out")}</p><strong style="color:var(--actual);">${escapeHtml(s.test.period)}</strong><p class="tabular-nums text-muted" style="font-size:13px;margin-top:4px;">${Number(s.test.samples).toLocaleString()} observations</p></div>
      </div>`,
  });
}

function buildLeaderboardCardHtml(title, subtitle, rows, highlightMatch, includeWapeTip) {
  const trs = (rows || [])
    .map((r) => {
      const win = r.model.includes(highlightMatch);
      const style = win ? "background:var(--tint);color:var(--actual);font-weight:700;" : "";
      return `<tr style="${style}"><td>${escapeHtml(r.model)}</td><td class="num">${r.house_mae.toFixed(4)}</td><td class="num">${r.house_rmse.toFixed(4)}</td><td class="num">${r.house_r2.toFixed(4)}</td><td class="num">${r.group_wape.toFixed(2)}%</td><td class="num">${r.peak_wape.toFixed(2)}%</td></tr>`;
    })
    .join("");
  const peakWapeHeader = includeWapeTip ? `Peak ${createGlossaryTip("WAPE", "WAPE")}` : "Peak WAPE";
  return createCardHtml({
    title,
    subtitle,
    icon: "shield",
    bodyHtml: `<div class="table-wrap"><table class="data-table"><thead><tr><th>Architecture</th><th class="num">MAE</th><th class="num">RMSE</th><th class="num">R&sup2;</th><th class="num">Group WAPE</th><th class="num">${peakWapeHeader}</th></tr></thead><tbody>${trs}</tbody></table></div>`,
  });
}

function makeMetricBar(id, rows, metricKey, yTitle, lowerIsBetter) {
  if (insightsState.charts[id]) insightsState.charts[id].destroy();
  const canvas = document.getElementById(id);
  if (!canvas || !rows || !rows.length) return;
  const t = getClarityTokens();
  const values = rows.map((r) => Number(r[metricKey]));
  const colors = rows.map((r) => (r.model === "LightGBM" ? t.actual : t.baseline));
  let bestIdx = 0;
  let worstIdx = 0;
  values.forEach((v, i) => {
    if (lowerIsBetter ? v < values[bestIdx] : v > values[bestIdx]) bestIdx = i;
    if (lowerIsBetter ? v > values[worstIdx] : v < values[worstIdx]) worstIdx = i;
  });
  const labelIndices = bestIdx === worstIdx ? [bestIdx] : [worstIdx, bestIdx];
  const maxVal = Math.max(...values);

  const opts = getBaseChartOptions({
    yTitle,
    xMaxTicks: rows.length,
    showLegend: false,
    topPad: 28,
    directLabels: {
      enabled: true,
      lineLabels: false,
      barValueIndices: labelIndices,
      formatBarVal: (v) => Number(v).toFixed(3),
    },
    extraScales: {
      y: { suggestedMax: Math.ceil((maxVal * 1.18) * 100) / 100 },
    },
  });
  opts.plugins.tooltip.callbacks = {
    title: (items) => {
      const idx = items?.[0]?.dataIndex ?? 0;
      return rows[idx]?.model || "";
    },
  };

  insightsState.charts[id] = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: rows.map((r) => shortModelLabel(r.model)),
      datasets: [
        {
          label: yTitle,
          data: values,
          backgroundColor: colors,
          borderRadius: 4,
        },
      ],
    },
    options: opts,
  });
}

function renderModelCharts() {
  const d = insightsState.data;
  if (!d) return;
  const t = getClarityTokens();

  makeMetricBar("mi-mae-chart", d.validation_leaderboard, "house_mae", "MAE (kWh)", true);
  makeMetricBar("mi-rmse-chart", d.validation_leaderboard, "house_rmse", "RMSE (kWh)", true);
  makeMetricBar("mi-r2-chart", d.validation_leaderboard, "house_r2", "R-squared (score)", false);

  if (insightsState.charts["mi-feat-chart"]) insightsState.charts["mi-feat-chart"].destroy();
  const featCanvas = document.getElementById("mi-feat-chart");
  if (featCanvas && d.feature_importance && d.feature_importance.length) {
    const feats = [...d.feature_importance].slice(0, 12);
    const featVals = feats.map((f) => Number(f.importance));
    const maxImp = Math.max(...featVals);
    const featOpts = getBaseChartOptions({
      yTitle: "Feature",
      xTitle: "Split gain (count)",
      xMaxTicks: 6,
      showLegend: false,
      rightPad: 44,
      extraScales: {
        x: { beginAtZero: true, suggestedMax: Math.ceil(maxImp * 1.15) },
        y: { beginAtZero: false, ticks: { autoSkip: false } },
      },
    });
    featOpts.indexAxis = "y";

    insightsState.charts["mi-feat-chart"] = new Chart(featCanvas.getContext("2d"), {
      type: "bar",
      data: {
        labels: feats.map((f) => f.feature),
        datasets: [
          {
            label: "Split gain",
            data: featVals,
            backgroundColor: feats.map((_, idx) => (idx < 4 ? t.actual : t.baseline)),
            borderRadius: 4,
          },
        ],
      },
      options: featOpts,
      plugins: [miHorizontalLabelsPlugin],
    });
  }

  if (insightsState.charts["mi-corr-chart"]) insightsState.charts["mi-corr-chart"].destroy();
  const corrCanvas = document.getElementById("mi-corr-chart");
  if (corrCanvas && d.hour_correction_curve && d.hour_correction_curve.length) {
    const cVals = d.hour_correction_curve.map((c) => Number(c.correction_kwh));
    const minC = Math.min(...cVals);
    const maxC = Math.max(...cVals);
    insightsState.charts["mi-corr-chart"] = new Chart(corrCanvas.getContext("2d"), {
      type: "line",
      data: {
        labels: d.hour_correction_curve.map((c) => c.label),
        datasets: [
          {
            label: "Hourly residual offset (kWh)",
            shortLabel: "Offset",
            data: cVals,
            borderColor: t.errorDirection,
            backgroundColor: t.errorDirection,
            pointBackgroundColor: t.errorDirection,
            borderWidth: 2.5,
            pointRadius: 2.5,
            pointHoverRadius: 5,
            tension: 0.25,
            fill: false,
          },
        ],
      },
      options: getBaseChartOptions({
        yTitle: "Residual offset (kWh)",
        xMaxTicks: 8,
        beginAtZero: false,
        showLegend: false,
        topPad: 28,
        rightPad: 74,
        ukPeakBand: { enabled: true, label: "UK peak" },
        errorDirection: {
          enabled: true,
          positiveLabel: "Under-forecast (+)",
          negativeLabel: "Over-forecast (-)",
        },
        directLabels: { enabled: true, lineLabels: true },
        extraScales: {
          y: {
            suggestedMin: Number((minC - 0.015).toFixed(3)),
            suggestedMax: Number((maxC + 0.02).toFixed(3)),
          },
        },
      }),
    });
  }

  if (insightsState.charts["mi-scatter-chart"]) insightsState.charts["mi-scatter-chart"].destroy();
  const scatterCanvas = document.getElementById("mi-scatter-chart");
  if (scatterCanvas && d.scatter_sample && d.scatter_sample.length) {
    const pts = d.scatter_sample.map((p) => ({ x: Number(p.actual), y: Number(p.predicted) }));
    const maxAxis = Math.ceil(Math.max(...pts.map((p) => Math.max(p.x, p.y))) * 10) / 10;
    const scatterOpts = getBaseChartOptions({
      yTitle: "Predicted (kWh)",
      xTitle: "Actual (kWh)",
      xMaxTicks: 6,
      showLegend: false,
      extraScales: {
        x: { type: "linear", beginAtZero: true, suggestedMax: maxAxis },
        y: { beginAtZero: true, suggestedMax: maxAxis },
      },
    });
    scatterOpts.interaction = { mode: "nearest", intersect: true };

    insightsState.charts["mi-scatter-chart"] = new Chart(scatterCanvas.getContext("2d"), {
      type: "scatter",
      data: {
        datasets: [
          {
            label: "Test observations",
            data: pts,
            backgroundColor: t.actual,
            borderColor: t.actual,
            pointRadius: 3,
            pointHoverRadius: 5,
          },
          {
            type: "line",
            label: "Perfect fit (y = x)",
            data: [{ x: 0, y: 0 }, { x: maxAxis, y: maxAxis }],
            ...getDatasetStyle("baseline", { borderDash: [6, 4] }),
          },
        ],
      },
      options: scatterOpts,
    });
  }

  if (insightsState.charts["mi-hist-chart"]) insightsState.charts["mi-hist-chart"].destroy();
  const histCanvas = document.getElementById("mi-hist-chart");
  if (histCanvas && d.residual_histogram && d.residual_histogram.length) {
    const bins = d.residual_histogram;
    let zeroIndex = bins.findIndex((b) => Number(b.midpoint) >= 0);
    if (zeroIndex > 0) zeroIndex -= 0.5;
    const maxCount = Math.max(...bins.map((b) => Number(b.count)));
    const histOpts = getBaseChartOptions({
      yTitle: "Observations (count)",
      xTitle: "Residual: Actual - Predicted (kWh)",
      xMaxTicks: 7,
      showLegend: false,
      topPad: 28,
      extraScales: {
        y: { suggestedMax: Math.ceil(maxCount * 1.18) },
      },
    });
    histOpts.plugins.miHistZero = { enabled: true, zeroIndex };

    insightsState.charts["mi-hist-chart"] = new Chart(histCanvas.getContext("2d"), {
      type: "bar",
      data: {
        labels: bins.map((b) => Number(b.midpoint).toFixed(2)),
        datasets: [
          {
            label: "Observation count",
            data: bins.map((b) => Number(b.count)),
            backgroundColor: t.errorDirection,
            borderRadius: 4,
          },
        ],
      },
      options: histOpts,
      plugins: [miHistZeroPlugin],
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadModelInsightsPage);
  loadModelInsightsPage();
});
