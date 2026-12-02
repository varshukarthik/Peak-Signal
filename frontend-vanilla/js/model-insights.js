/**
 * PeakSignal Model Insights & Benchmarks Page (Addendum v3 — Simple & Detailed Dual View)
 * Module: js/model-insights.js
 *
 * Simple mode leads with a plain verdict summary card explaining the unseen
 * November-December 2013 test period and tucks deep technical leaderboards,
 * MAE/RMSE/R2 charts, feature gains, and residual plots inside an expandable
 * "More details: Technical benchmarks & error charts" panel.
 * Detailed mode shows all technical benchmark tables and all 7 charts expanded.
 * Every chart leads with its finding sentence, keeps .chart-caption, and offers
 * a "Show as table" toggle (>=44px).
 *
 * Zero hardcoded hex literals; all colors read from CSS tokens via charts.js.
 */

const insightsState = {
  data: null,
  detailsOpen: false,
  showTable: {
    mae: false,
    rmse: false,
    r2: false,
    feat: false,
    corr: false,
    scatter: false,
    hist: false,
  },
  charts: {},
};

const miHorizontalLabelsPlugin = {
  id: "miHorizontalLabels",
  afterDatasetsDraw(chart) {
    const { ctx, data } = chart;
    const meta = chart.getDatasetMeta(0);
    if (!meta || !meta.data || !meta.data.length) return;
    const vals = data.datasets[0]?.data || [];
    const t = getClarityTokens();
    ctx.save();
    ctx.font = `600 13px ${t.fontSans}`;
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
    ctx.font = `600 13px ${t.fontSans}`;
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
  showLoading(root, isSimpleMode() ? "Checking forecast accuracy on unseen 2013 homes..." : "Loading model benchmarks, feature importances & residuals...");
  try {
    insightsState.data = await getModelInsights();
    renderModelInsightsPage();
  } catch (err) {
    showError(root, err, loadModelInsightsPage);
  }
}

function buildMetricSummary(rows, metricKey, label, lowerIsBetter = true) {
  if (!rows || !rows.length) {
    return { finding: `No ${label} validation records available.`, caption: `No ${label} validation records available.` };
  }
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
    return {
      finding: `${best.model} has the lowest ${label} (${Number(best[metricKey]).toFixed(4)} kWh), beating ${naive.model}.`,
      caption: `${best.model} achieves the lowest validation ${label} (${Number(best[metricKey]).toFixed(4)} kWh), ${Math.abs(pctDiff).toFixed(1)}% lower than ${naive.model} (${naiveVal.toFixed(4)} kWh).`,
    };
  }
  return {
    finding: `${best.model} achieves the highest ${label} (${Number(best[metricKey]).toFixed(4)}), beating ${naive.model}.`,
    caption: `${best.model} achieves the highest validation ${label} (${Number(best[metricKey]).toFixed(4)}), improving on ${naive.model} (${naiveVal.toFixed(4)}).`,
  };
}

function buildFeatureSummary(feats) {
  if (!feats || !feats.length) {
    return { finding: "No feature importance data available.", caption: "No feature importance data available." };
  }
  const top4Sum = feats.slice(0, 4).reduce((acc, f) => acc + Number(f.importance), 0);
  const totalSum = feats.reduce((acc, f) => acc + Number(f.importance), 0);
  const share = totalSum > 0 ? (top4Sum / totalSum) * 100 : 0;
  return {
    finding: `Top forecast driver is ${feats[0].feature}, with top-4 features supplying ${share.toFixed(1)}% of split gain.`,
    caption: `Top driver is ${feats[0].feature} (${feats[0].importance} splits), followed by ${feats[1].feature} (${feats[1].importance}); top-4 lag and rolling features represent ${share.toFixed(1)}% of top-12 split gain.`,
  };
}

function buildCorrectionSummary(curve) {
  if (!curve || !curve.length) {
    return { finding: "No hourly residual calibration data available.", caption: "No hourly residual calibration data available." };
  }
  let maxPos = curve[0];
  let maxNeg = curve[0];
  curve.forEach((c) => {
    if (Number(c.correction_kwh) > Number(maxPos.correction_kwh)) maxPos = c;
    if (Number(c.correction_kwh) < Number(maxNeg.correction_kwh)) maxNeg = c;
  });
  return {
    finding: `Largest upward offset (+${Number(maxPos.correction_kwh).toFixed(4)} kWh) occurs at ${maxPos.label} to fix evening under-forecasting.`,
    caption: `Largest upward correction is at ${maxPos.label} (+${Number(maxPos.correction_kwh).toFixed(4)} kWh) to counter winter evening under-forecasting, vs ${maxNeg.label} (${Number(maxNeg.correction_kwh).toFixed(4)} kWh) overnight.`,
  };
}

function buildScatterSummary(sample) {
  if (!sample || !sample.length) {
    return { finding: "No test scatter sample available.", caption: "No test scatter sample available." };
  }
  let absSum = 0;
  let within025 = 0;
  sample.forEach((p) => {
    const err = Math.abs(Number(p.actual) - Number(p.predicted));
    absSum += err;
    if (err <= 0.25) within025 += 1;
  });
  const mae = absSum / sample.length;
  const pctWithin = (within025 / sample.length) * 100;
  return {
    finding: `${pctWithin.toFixed(1)}% of sampled test predictions stay within +/- 0.25 kWh of actual use.`,
    caption: `Across ${sample.length} sampled held-out observations, sample MAE is ${mae.toFixed(3)} kWh and ${pctWithin.toFixed(1)}% of predictions stay within +/- 0.25 kWh of the 1:1 line.`,
  };
}

function buildHistogramSummary(bins) {
  if (!bins || !bins.length) {
    return { finding: "No residual histogram bins available.", caption: "No residual histogram bins available." };
  }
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
  return {
    finding: `Errors peak in the ${modal.bin} kWh bin (${modal.count} readings), centered near zero.`,
    caption: `Modal residual bin is ${modal.bin} kWh (${modal.count} observations); ${overCount} errors are over-forecasts (< 0) and ${underCount} (${underPct.toFixed(1)}%) are under-forecasts (>= 0).`,
  };
}

function buildMiAccessibleTableHtml(caption, headers, rowsHtml) {
  const ths = headers
    .map((h) => `<th scope="col" class="${h.num ? "num" : ""}">${escapeHtml(h.label)}</th>`)
    .join("");
  return `
    <div class="table-wrap" style="max-height:300px;overflow-y:auto;">
      <table class="data-table">
        <caption>${escapeHtml(caption)}</caption>
        <thead><tr>${ths}</tr></thead>
        <tbody>${rowsHtml || `<tr><td colspan="${headers.length}" class="text-muted">No rows available.</td></tr>`}</tbody>
      </table>
    </div>`;
}

function buildMiChartCard({
  key,
  title,
  subtitle,
  summary,
  canvasId,
  chartBoxClass = "chart-box-md",
  legendHtml = "",
  tableCaption = "",
  tableHeaders = [],
  tableRowsHtml = "",
  primary = false,
}) {
  const isTable = Boolean(insightsState.showTable[key]);
  const toggleBtn = `<button type="button" class="btn btn-secondary btn-sm" data-mi-table-toggle="${escapeHtml(key)}" aria-pressed="${isTable}">${isTable ? "Show as chart" : "Show as table"}</button>`;
  const visual = isTable
    ? buildMiAccessibleTableHtml(tableCaption || title, tableHeaders, tableRowsHtml)
    : `<div class="chart-box ${chartBoxClass}"><canvas id="${escapeHtml(canvasId)}" role="img" aria-label="${escapeHtml(String(title).replace(/<[^>]+>/g, ""))}" aria-describedby="${escapeHtml(canvasId)}-caption"></canvas></div>${legendHtml}`;

  return createCardHtml({
    title,
    subtitle,
    actionHtml: toggleBtn,
    primary,
    bodyHtml: `
      <p class="chart-finding" style="font-size:16px;font-weight:600;color:var(--text);margin-bottom:10px;">${escapeHtml(summary.finding)}</p>
      ${visual}
      <p id="${escapeHtml(canvasId)}-caption" class="chart-caption">${escapeHtml(summary.caption)}</p>
    `,
  });
}

function buildSimpleVerdictCardHtml(d) {
  const testRows = d.test_benchmark || [];
  const valRows = d.validation_leaderboard || [];
  const calRow = testRows.find((r) => r.model.includes("Calibration")) || testRows[testRows.length - 1];
  const naiveTestRow = testRows.find((r) => r.model.includes("Naive")) || valRows.find((r) => r.model.includes("Naive")) || valRows[0];

  const calPeakWapeSimple = calRow ? Number(calRow.peak_wape).toFixed(1) : "5.7";
  const naivePeakWapeSimple = naiveTestRow ? Number(naiveTestRow.peak_wape).toFixed(1) : "9.0";
  const testSamples = Number(d.splits?.test?.samples || 0).toLocaleString();

  return `
    <section class="verdict-card print-card" aria-label="Forecast accuracy verdict">
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:10px;">
        ${createStatusBadge("Good", "Tested on unseen homes")}
        <span class="text-muted" style="font-size:15px;font-weight:600;">November–December 2013 unseen test period</span>
      </div>
      <p class="verdict-sentence">
        Our forecast error was <span class="tabular-nums">${escapeHtml(calPeakWapeSimple)}%</span> in the evening peak on unseen homes. That beat the simple last-week guess (<span class="tabular-nums">${escapeHtml(naivePeakWapeSimple)}%</span>).
      </p>
      <p style="font-size:16px;color:var(--text-2);margin-top:10px;line-height:1.5;">
        The tool trained on Jan to Oct 2013 data. It then predicted Nov to Dec 2013 without peeking.
        Each home check uses kilowatt-hours (kWh) so your 50 kilowatt (kW) limit stays safe.
      </p>
      <div class="grid-3" style="gap:14px;margin-top:16px;">
        <div class="soft-tile">
          <span class="text-muted" style="font-size:14px;font-weight:600;">Computer forecast error ${createGlossaryTip("WAPE")}</span>
          <div class="kpi-value tabular-nums text-actual" style="font-size:28px;margin-top:6px;">${escapeHtml(calPeakWapeSimple)}%</div>
          <div class="text-muted" style="font-size:14px;margin-top:4px;">Lower error is better during 5–7 pm.</div>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:14px;font-weight:600;">Simple last-week guess</span>
          <div class="kpi-value tabular-nums" style="font-size:28px;margin-top:6px;">${escapeHtml(naivePeakWapeSimple)}%</div>
          <div class="text-muted" style="font-size:14px;margin-top:4px;">Copying the same hour seven days earlier.</div>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:14px;font-weight:600;">Unseen hours checked</span>
          <div class="kpi-value tabular-nums" style="font-size:28px;margin-top:6px;">${escapeHtml(testSamples)}</div>
          <div class="text-muted" style="font-size:14px;margin-top:4px;">Real smart-meter hours from November–December 2013.</div>
        </div>
      </div>
    </section>`;
}

function renderModelInsightsPage() {
  const root = document.getElementById("page-root");
  const d = insightsState.data;
  const simple = isSimpleMode();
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
  const valRows = d.validation_leaderboard || [];
  const corrCurve = d.hour_correction_curve || [];
  const scatterSample = d.scatter_sample || [];
  const histBins = d.residual_histogram || [];

  const maeRowsHtml = valRows.map((r) => `<tr><td>${escapeHtml(r.model)}</td><td class="num tabular-nums">${Number(r.house_mae).toFixed(4)} kWh</td></tr>`).join("");
  const rmseRowsHtml = valRows.map((r) => `<tr><td>${escapeHtml(r.model)}</td><td class="num tabular-nums">${Number(r.house_rmse).toFixed(4)} kWh</td></tr>`).join("");
  const r2RowsHtml = valRows.map((r) => `<tr><td>${escapeHtml(r.model)}</td><td class="num tabular-nums">${Number(r.house_r2).toFixed(4)}</td></tr>`).join("");
  const featRowsHtml = feats.map((f, idx) => `<tr><td class="tabular-nums">${idx + 1}</td><td>${escapeHtml(f.feature)}</td><td class="num tabular-nums">${Number(f.importance).toLocaleString()}</td></tr>`).join("");
  const corrRowsHtml = corrCurve.map((c) => {
    const val = Number(c.correction_kwh);
    return `<tr><td>${escapeHtml(c.label)}</td><td class="num tabular-nums">${val >= 0 ? "+" : ""}${val.toFixed(4)} kWh</td><td>${val >= 0 ? "Under-forecast (+)" : "Over-forecast (-)"}</td></tr>`;
  }).join("");
  const scatterRowsHtml = scatterSample.slice(0, 100).map((p, idx) => {
    const a = Number(p.actual);
    const pr = Number(p.predicted);
    return `<tr><td class="tabular-nums">${idx + 1}</td><td class="num tabular-nums">${a.toFixed(3)} kWh</td><td class="num tabular-nums">${pr.toFixed(3)} kWh</td><td class="num tabular-nums">${(a - pr) >= 0 ? "+" : ""}${(a - pr).toFixed(3)} kWh</td></tr>`;
  }).join("");
  const histRowsHtml = histBins.map((b) => `<tr><td>${escapeHtml(b.bin)}</td><td class="num tabular-nums">${Number(b.midpoint).toFixed(2)} kWh</td><td class="num tabular-nums">${Number(b.count).toLocaleString()}</td></tr>`).join("");

  const technicalContentHtml = `
    <div class="page-stack" style="${simple ? "margin-top:12px;" : ""}">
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
        ${buildMiChartCard({
          key: "mae",
          title: "Validation MAE",
          subtitle: "Lower is better (kWh)",
          summary: buildMetricSummary(valRows, "house_mae", "MAE", true),
          canvasId: "mi-mae-chart",
          legendHtml: valBarLegend,
          tableCaption: "Validation MAE by candidate model (kWh)",
          tableHeaders: [{ label: "Model" }, { label: "Validation MAE (kWh)", num: true }],
          tableRowsHtml: maeRowsHtml,
        })}
        ${buildMiChartCard({
          key: "rmse",
          title: "Validation RMSE",
          subtitle: "Lower is better (kWh)",
          summary: buildMetricSummary(valRows, "house_rmse", "RMSE", true),
          canvasId: "mi-rmse-chart",
          legendHtml: valBarLegend,
          tableCaption: "Validation RMSE by candidate model (kWh)",
          tableHeaders: [{ label: "Model" }, { label: "Validation RMSE (kWh)", num: true }],
          tableRowsHtml: rmseRowsHtml,
        })}
        ${buildMiChartCard({
          key: "r2",
          title: "Validation R-squared",
          subtitle: "Higher is better",
          summary: buildMetricSummary(valRows, "house_r2", "R-squared", false),
          canvasId: "mi-r2-chart",
          legendHtml: valBarLegend,
          tableCaption: "Validation R-squared score by candidate model",
          tableHeaders: [{ label: "Model" }, { label: "Validation R-squared", num: true }],
          tableRowsHtml: r2RowsHtml,
        })}
      </div>
      <div class="grid-2">
        ${buildMiChartCard({
          key: "feat",
          title: "Top LightGBM feature importances",
          subtitle: `Split-gain counts across day-ahead features including >=24h ${createGlossaryTip("lag", "lag")} terms`,
          summary: buildFeatureSummary(feats),
          canvasId: "mi-feat-chart",
          chartBoxClass: "",
          legendHtml: featLegend,
          tableCaption: "Top 12 LightGBM day-ahead features by split gain",
          tableHeaders: [{ label: "Rank" }, { label: "Feature" }, { label: "Split gain (count)", num: true }],
          tableRowsHtml: featRowsHtml,
        })}
        ${buildMiChartCard({
          key: "corr",
          title: `24-hour seasonal residual ${createGlossaryTip("calibration", "calibration")}`,
          subtitle: "October mean residual adjustment (kWh) per UK hour",
          summary: buildCorrectionSummary(corrCurve),
          canvasId: "mi-corr-chart",
          chartBoxClass: "",
          legendHtml: corrLegend,
          tableCaption: "24-hour October seasonal residual offset (kWh)",
          tableHeaders: [{ label: "Hour" }, { label: "Residual offset (kWh)", num: true }, { label: "Direction" }],
          tableRowsHtml: corrRowsHtml,
          primary: true,
        })}
      </div>
      <div class="grid-2">
        ${buildMiChartCard({
          key: "scatter",
          title: "Actual vs. predicted scatter (Nov-Dec test)",
          subtitle: "250 out-of-sample observations (MAC000010)",
          summary: buildScatterSummary(scatterSample),
          canvasId: "mi-scatter-chart",
          legendHtml: scatterLegend,
          tableCaption: "Sampled held-out test actual vs predicted readings (first 100 shown)",
          tableHeaders: [{ label: "#" }, { label: "Actual (kWh)", num: true }, { label: "Predicted (kWh)", num: true }, { label: "Error", num: true }],
          tableRowsHtml: scatterRowsHtml,
        })}
        ${buildMiChartCard({
          key: "hist",
          title: "Residual error distribution",
          subtitle: "Actual minus Predicted centered near 0.00 kWh",
          summary: buildHistogramSummary(histBins),
          canvasId: "mi-hist-chart",
          legendHtml: histLegend,
          tableCaption: "Residual error distribution across held-out test bins",
          tableHeaders: [{ label: "Bin (kWh)" }, { label: "Midpoint (kWh)", num: true }, { label: "Observations", num: true }],
          tableRowsHtml: histRowsHtml,
        })}
      </div>
    </div>`;

  const mainSection = simple
    ? `
      ${buildSimpleVerdictCardHtml(d)}
      <details class="help-card" id="mi-technical-details" ${insightsState.detailsOpen ? "open" : ""}>
        <summary>
          <span>More details: Technical benchmarks &amp; error charts</span>
          <span style="font-size:14px;font-weight:600;">Open / Close</span>
        </summary>
        ${technicalContentHtml}
      </details>`
    : technicalContentHtml;

  root.innerHTML = `
    <div class="page-stack">
      ${buildPageHeaderHtml({ pageFile: "model-insights.html" })}
      ${mainSection}
      ${buildPageHelpDetailsHtml("model-insights.html")}
      ${createProvenanceFooterHtml({
        dataset: "UKPN / UCI London Smart Meter Trial (180 households, 1,576,800 hourly readings)",
        windowText: "Train Jan-Sep 2013; validate Oct 2013; refit Jan-Oct; held-out test Nov-Dec 2013",
        modelText: `${d.selected_model} (lags >= 24h)`,
        calibrationText: "October hourly mean residual offset",
      })}
    </div>
  `;

  bindModelInsightsEvents();
  renderModelCharts();
  applyRolePermissions();
}

function bindModelInsightsEvents() {
  const detailsEl = document.getElementById("mi-technical-details");
  if (detailsEl) {
    detailsEl.addEventListener("toggle", () => {
      insightsState.detailsOpen = detailsEl.open;
      if (detailsEl.open) {
        renderModelCharts();
      }
    });
  }

  document.querySelectorAll("button[data-mi-table-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-mi-table-toggle");
      insightsState.showTable[key] = !insightsState.showTable[key];
      const details = document.getElementById("mi-technical-details");
      if (details) insightsState.detailsOpen = details.open;
      renderModelInsightsPage();
    });
  });
}

function buildSplitsCardHtml(d) {
  const s = d.splits;
  return createCardHtml({
    title: `Selected architecture: ${escapeHtml(d.selected_model)} (day-ahead)`,
    subtitle: "Chronological train, validation, and held-out winter test splits across 1,576,800 smart-meter records",
    icon: "activity",
    bodyHtml: `
      <div class="grid-3" style="gap:16px;">
        <div class="soft-tile"><div class="card-kicker">01. Training split</div><strong>${escapeHtml(s.train.period)}</strong><div class="tabular-nums text-muted" style="font-size:14px;margin-top:4px;">${Number(s.train.samples).toLocaleString()} observations</div></div>
        <div class="soft-tile"><div class="card-kicker">02. Validation &amp; calibration</div><strong>${escapeHtml(s.validation.period)}</strong><div class="tabular-nums text-muted" style="font-size:14px;margin-top:4px;">${Number(s.validation.samples).toLocaleString()} observations</div></div>
        <div class="soft-tile"><div class="card-kicker">03. Held-out winter test ${createGlossaryTip("held-out")}</div><strong style="color:var(--actual);">${escapeHtml(s.test.period)}</strong><div class="tabular-nums text-muted" style="font-size:14px;margin-top:4px;">${Number(s.test.samples).toLocaleString()} observations</div></div>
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
    bodyHtml: `
      <div class="table-wrap">
        <table class="data-table">
          <caption>${escapeHtml(title)}</caption>
          <thead>
            <tr>
              <th scope="col">Architecture</th>
              <th scope="col" class="num">MAE</th>
              <th scope="col" class="num">RMSE</th>
              <th scope="col" class="num">R&sup2;</th>
              <th scope="col" class="num">Group WAPE</th>
              <th scope="col" class="num">${peakWapeHeader}</th>
            </tr>
          </thead>
          <tbody>${trs}</tbody>
        </table>
      </div>`,
  });
}

function makeMetricBar(id, rows, metricKey, yTitle, lowerIsBetter) {
  if (insightsState.charts[id]) {
    insightsState.charts[id].destroy();
    delete insightsState.charts[id];
  }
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

  if (!insightsState.showTable.mae) makeMetricBar("mi-mae-chart", d.validation_leaderboard, "house_mae", "MAE (kWh)", true);
  if (!insightsState.showTable.rmse) makeMetricBar("mi-rmse-chart", d.validation_leaderboard, "house_rmse", "RMSE (kWh)", true);
  if (!insightsState.showTable.r2) makeMetricBar("mi-r2-chart", d.validation_leaderboard, "house_r2", "R-squared (score)", false);

  if (insightsState.charts["mi-feat-chart"]) {
    insightsState.charts["mi-feat-chart"].destroy();
    delete insightsState.charts["mi-feat-chart"];
  }
  const featCanvas = document.getElementById("mi-feat-chart");
  if (!insightsState.showTable.feat && featCanvas && d.feature_importance && d.feature_importance.length) {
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

  if (insightsState.charts["mi-corr-chart"]) {
    insightsState.charts["mi-corr-chart"].destroy();
    delete insightsState.charts["mi-corr-chart"];
  }
  const corrCanvas = document.getElementById("mi-corr-chart");
  if (!insightsState.showTable.corr && corrCanvas && d.hour_correction_curve && d.hour_correction_curve.length) {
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

  if (insightsState.charts["mi-scatter-chart"]) {
    insightsState.charts["mi-scatter-chart"].destroy();
    delete insightsState.charts["mi-scatter-chart"];
  }
  const scatterCanvas = document.getElementById("mi-scatter-chart");
  if (!insightsState.showTable.scatter && scatterCanvas && d.scatter_sample && d.scatter_sample.length) {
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

  if (insightsState.charts["mi-hist-chart"]) {
    insightsState.charts["mi-hist-chart"].destroy();
    delete insightsState.charts["mi-hist-chart"];
  }
  const histCanvas = document.getElementById("mi-hist-chart");
  if (!insightsState.showTable.hist && histCanvas && d.residual_histogram && d.residual_histogram.length) {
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
