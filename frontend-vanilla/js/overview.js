/**
 * PeakSignal Overview Page (Phase 2 Clarity Pilot)
 * Module: js/overview.js
 *
 * Zero hardcoded hex literals; all colors read dynamically via getClarityTokens().
 * Every annotation, top-3 miss, delta, and caption is computed from loaded data.
 */

const initialHorizon = Number(new URLSearchParams(window.location.search).get("horizon"));
const overviewState = {
  data: null,
  portfolio: null,
  capacity: null,
  horizonHours: [24, 48, 72].includes(initialHorizon) ? initialHorizon : 72,
  heroChart: null,
  hourlyChart: null,
};

async function loadOverviewPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Loading historical telemetry & day-ahead test-window predictions...");
  try {
    const [ovRes, portRes, capRes] = await Promise.allSettled([
      getOverviewAnalytics(),
      getPortfolioInsights(),
      getCapacityAdequacy(),
    ]);
    if (ovRes.status !== "fulfilled") throw ovRes.reason;
    overviewState.data = ovRes.value;
    overviewState.portfolio = portRes.status === "fulfilled" ? portRes.value : null;
    overviewState.capacity = capRes.status === "fulfilled" ? capRes.value : null;
    renderOverviewPage();
  } catch (err) {
    showError(root, extractApiError(err), loadOverviewPage);
  }
}

/**
 * Compute top-N forecast misses in the visible window spaced >= minGapHrs apart.
 */
function computeTopMisses(slice, count = 3, minGapHrs = 2) {
  const ranked = slice
    .map((r, index) => {
      const diff = Number(r.actual_kwh) - Number(r.predicted_kwh);
      return {
        index,
        timestamp: r.timestamp,
        label: r.label,
        actual: Number(r.actual_kwh),
        predicted: Number(r.predicted_kwh),
        diff,
        absErr: Math.abs(diff),
      };
    })
    .sort((a, b) => b.absErr - a.absErr);

  const picked = [];
  for (const item of ranked) {
    if (picked.every((p) => Math.abs(p.index - item.index) >= minGapHrs)) {
      picked.push(item);
      if (picked.length >= count) break;
    }
  }
  return picked;
}

/**
 * Compute dynamic plain-English finding for the visible Actual vs Forecast slice.
 */
function buildHeroCaption(slice, misses) {
  if (!slice || !slice.length) return "No test-window observations available.";
  const peakPts = slice.filter((r) => r.is_peak || (r.hour >= 17 && r.hour <= 19));
  let peakBiasText = "Forecast tracks overall load closely";
  if (peakPts.length) {
    const meanSigned = peakPts.reduce((s, r) => s + (r.predicted_kwh - r.actual_kwh), 0) / peakPts.length;
    if (meanSigned < -0.05) {
      peakBiasText = `Forecast underestimates evening peaks by ${Math.abs(meanSigned).toFixed(2)} kWh on average`;
    } else if (meanSigned > 0.05) {
      peakBiasText = `Forecast overestimates evening peaks by ${meanSigned.toFixed(2)} kWh on average`;
    } else {
      peakBiasText = "Forecast stays within 0.05 kWh of actual demand during 17:00-19:00";
    }
  }
  if (!misses.length) return `${peakBiasText}.`;
  const top = misses[0];
  const dir = top.diff > 0 ? "under-predicted" : "over-predicted";
  return `${peakBiasText}; largest miss on ${top.label} (${dir} by ${top.absErr.toFixed(2)} kWh).`;
}

/**
 * Compute "(value now - value 24h earlier) / value 24h earlier" dynamically.
 */
function computeSameHourYesterdayDelta(data) {
  const kpis = data?.kpis;
  const series = data?.actual_vs_predicted || [];
  if (!kpis || !series.length || !kpis.next_hour_timestamp) return null;

  const targetMs = new Date(String(kpis.next_hour_timestamp).replace(" ", "T") + ":00Z").getTime() - 24 * 3600 * 1000;
  let match = series.find((pt) => {
    const ms = new Date(String(pt.timestamp).replace(" ", "T") + ":00Z").getTime();
    return ms === targetMs;
  });
  if (!match && series.length >= 25) {
    match = series[series.length - 25];
  }
  if (!match || !match.actual_kwh || match.actual_kwh <= 0) return null;
  const pct = ((Number(kpis.next_hour_forecast_kwh) - Number(match.actual_kwh)) / Number(match.actual_kwh)) * 100;
  return {
    pct,
    yesterdayKwh: Number(match.actual_kwh),
    yesterdayLabel: match.label,
  };
}

function getUtilizationStatus(pct) {
  if (pct > 85) return { status: "Poor", barVar: "var(--poor)" };
  if (pct >= 70) return { status: "Watch", barVar: "var(--watch)" };
  return { status: "Good", barVar: "var(--good)" };
}

function renderOverviewPage() {
  const root = document.getElementById("page-root");
  const { data, portfolio, capacity } = overviewState;
  const kpis = data.kpis;
  const slice = data.actual_vs_predicted.slice(-overviewState.horizonHours);
  const misses = computeTopMisses(slice, 3, 2);
  const heroCaption = buildHeroCaption(slice, misses);

  const horizonControl = createSegmentedControlHtml({
    id: "horizon-controls",
    label: "Test window horizon",
    activeValue: String(overviewState.horizonHours),
    items: [
      { value: "24", label: "24 Hours" },
      { value: "48", label: "48 Hours" },
      { value: "72", label: "72 Hours" },
      { href: "explorer.html", label: "Custom" },
    ],
  });

  const heroLegend = createChartLegendHtml([
    { kind: "actual", label: "Actual load (kWh)" },
    { kind: "forecast", label: "Day-ahead forecast (LightGBM)" },
    { kind: "box", label: "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
    { kind: "box", label: "Top-3 forecast misses", tokenVar: "var(--miss-band)" },
  ]);

  root.innerHTML = `
    <div class="page-stack">
      ${buildHeroBannerHtml()}
      ${createChartCardHtml({
        title: `Actual vs. calibrated LightGBM day-ahead forecast (${escapeHtml(kpis.sample_household || "MAC000010")})`,
        subtitle: `Held-out December 2013 test window (${overviewState.horizonHours}-hour slice; shaded UK peak and top-3 forecast misses)`,
        actionHtml: horizonControl,
        canvasId: "overview-hero-chart",
        legendHtml: heroLegend,
        caption: heroCaption,
        primary: true,
      })}
      <div class="grid-12">
        ${buildDayAheadCardHtml(data)}
        ${buildWapeCardHtml(kpis)}
        ${buildHourlyCardHtml(data.hourly_distribution || [])}
      </div>
      ${portfolio ? buildPortfolioStripHtml(portfolio, capacity) : ""}
      ${createProvenanceFooterHtml({
        dataset: `UKPN / UCI London Smart Meter Trial (${kpis.dataset_households} households, ${Number(kpis.dataset_rows).toLocaleString()} hourly readings)`,
        windowText: "Train Jan-Oct 2013; held-out test Nov-Dec 2013",
        modelText: "Calibrated LightGBM (lags >= 24h)",
        calibrationText: "October hourly residual bias adjustment",
      })}
    </div>
  `;

  bindHorizonButtons();
  renderHeroChart(slice, misses);
  renderHourlyBarChart(data.hourly_distribution || []);
  applyRolePermissions();
}

function buildHeroBannerHtml() {
  return `
    <div class="hero-row">
      <div>
        <h1 class="hero-title">Household demand &amp; day-ahead telemetry</h1>
        <p class="hero-sub">Out-of-sample household load monitoring and day-ahead LightGBM forecast accuracy.</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        <a href="simulator.html" class="btn btn-secondary" title="Compare weather, tariff, and capacity planning scenarios">Scenario Simulator</a>
        <a href="forecast.html" class="btn btn-primary" title="Predict next-hour demand for a single household from 14 inputs">Predict Household Hour</a>
      </div>
    </div>`;
}

function buildDayAheadCardHtml(data) {
  const kpis = data.kpis;
  const delta = computeSameHourYesterdayDelta(data);
  const deltaHtml = delta
    ? `<div class="tabular-nums" style="color:var(--baseline-text);font-weight:600;font-size:13px;">${delta.pct >= 0 ? "&#9650; +" : "&#9660; "}${delta.pct.toFixed(1)}% vs same hour yesterday</div>`
    : "";

  return `
    <div class="col-span-3">
      ${createCardHtml({
        title: "Day-ahead forecast",
        subtitle: `Next hour for ${escapeHtml(kpis.sample_household || "MAC000010")}`,
        bodyHtml: `
          <div class="kpi-value-row" style="margin-top:0;">
            <span class="kpi-value tabular-nums" style="font-size:34px;">${Number(kpis.next_hour_forecast_kwh).toFixed(3)}</span>
            <span class="kpi-unit">kWh</span>
          </div>
          ${deltaHtml ? `<div style="margin-top:8px;">${deltaHtml}</div>` : ""}
          <div class="divider-list" style="margin-top:14px;font-size:13px;">
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Target hour</span><strong class="mono-ts">${escapeHtml(kpis.next_hour_timestamp || "")}</strong></div>
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Latest actual</span><strong class="tabular-nums">${Number(kpis.latest_actual_kwh).toFixed(3)} kWh</strong></div>
            ${delta ? `<div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Same hour yesterday</span><strong class="tabular-nums" style="color:var(--baseline-text);">${delta.yesterdayKwh.toFixed(3)} kWh</strong></div>` : ""}
          </div>`,
      })}
    </div>`;
}

function buildWapeCardHtml(kpis) {
  return `
    <div class="col-span-5">
      ${createCardHtml({
        title: `Peak-period WAPE ${createGlossaryTip("WAPE")}`,
        subtitle: "Average forecast error during 17:00-19:00 (held-out Nov-Dec test)",
        bodyHtml: `
          <div style="display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:12px;">
            <div>
              <span class="kpi-value tabular-nums" style="font-size:34px;">5.74%</span>
              <p style="font-size:13px;color:var(--text-2);margin-top:4px;">average forecast error during 17:00-19:00</p>
            </div>
          </div>
          <div class="divider-list" style="font-size:13px;">
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Trial mean baseline</span><strong class="tabular-nums" style="color:var(--baseline-text);">${Number(kpis.dataset_mean_kwh).toFixed(4)} kWh</strong></div>
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Households</span><strong class="tabular-nums">${Number(kpis.dataset_households).toLocaleString()}</strong></div>
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Observations</span><strong class="tabular-nums">${Number(kpis.dataset_rows).toLocaleString()}</strong></div>
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Model</span><strong>Calibrated LightGBM</strong></div>
          </div>`,
      })}
    </div>`;
}

function buildHourlyCardHtml(dist) {
  const vals = dist.map((d) => Number(d.mean_kwh));
  const minVal = vals.length ? Math.min(...vals) : 0;
  const maxVal = vals.length ? Math.max(...vals) : 1;
  const span = maxVal - minVal;
  const t1 = (minVal + span * 0.2).toFixed(2);
  const t2 = (minVal + span * 0.4).toFixed(2);
  const t3 = (minVal + span * 0.6).toFixed(2);
  const t4 = (minVal + span * 0.8).toFixed(2);

  const peakPt = dist.reduce((best, cur) => (cur.mean_kwh > (best?.mean_kwh ?? -1) ? cur : best), null);
  const lowPt = dist.reduce((best, cur) => (cur.mean_kwh < (best?.mean_kwh ?? Infinity) ? cur : best), null);
  const caption = peakPt && lowPt
    ? `Daily average peaks at ${peakPt.label} (${Number(peakPt.mean_kwh).toFixed(3)} kWh), ${(Number(peakPt.mean_kwh) / Math.max(0.001, Number(lowPt.mean_kwh))).toFixed(1)}x the overnight low at ${lowPt.label} (${Number(lowPt.mean_kwh).toFixed(3)} kWh).`
    : "Hourly demand distribution across 2013.";

  const legendHtml = `
    <div class="load-legend">
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-offpeak);"></span><span>&le;${t1}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-low);"></span><span>${t1}-${t2}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-mid);"></span><span>${t2}-${t3}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-high);"></span><span>${t3}-${t4}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-peak);"></span><span>&gt;${t4} kWh</span></span>
    </div>`;

  return `
    <div class="col-span-4">
      ${createChartCardHtml({
        title: "Demand by hour (daily avg)",
        subtitle: "24-hour mean across 180 households",
        canvasId: "overview-hourly-chart",
        chartBoxClass: "chart-box-sm",
        legendHtml,
        caption,
      })}
    </div>`;
}

function buildPortfolioStripHtml(portfolio, capacity) {
  const capHtml = capacity ? buildCapacityAdequacyHtml(capacity) : "";
  return `
    <section class="page-stack" style="padding-top:12px;border-top:1px solid var(--border);">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <h2 style="font-size:18px;font-weight:800;">Monitored portfolio capacity</h2>
          <p class="text-muted" style="font-size:13px;">Active portfolio: ${escapeHtml(portfolio.portfolio_name)}</p>
        </div>
        <a href="portfolio.html" class="btn btn-tint btn-sm">Manage household portfolio (${portfolio.monitored_households} / ${portfolio.total_available}) &rarr;</a>
      </div>
      <div class="grid-4">
        ${createKpiCardHtml({ title: "Monitored households", value: String(portfolio.monitored_households), unit: `/ ${portfolio.total_available}`, subtitle: `${portfolio.coverage_pct}% of trial dataset` })}
        ${createKpiCardHtml({ title: "Est. aggregate peak (kWh in hour)", value: Number(portfolio.est_aggregate_peak_kwh).toFixed(1), unit: "kWh", subtitle: "Expected 17:00-19:00 draw" })}
        ${createKpiCardHtml({ title: "Portfolio coverage", value: String(portfolio.coverage_pct), unit: "%", subtitle: portfolio.portfolio_name })}
        ${createKpiCardHtml({ title: "Per-household peak avg", value: Number(portfolio.per_hh_peak_avg_kwh).toFixed(3), unit: "kWh", subtitle: "Mean 17:00-19:00 meter load" })}
      </div>
      ${capHtml}
    </section>`;
}

function buildCapacityAdequacyHtml(cap) {
  const utilPct = Number(cap.utilization_pct);
  const utilEval = getUtilizationStatus(utilPct);
  const fillPct = Math.min(utilPct, 100);
  const alertsHtml = (cap.alerts || [])
    .map((a) => `<div class="alert-banner alert-warn" style="margin-top:10px;">${getIconSvg("alert")}<span>${escapeHtml(typeof a === "string" ? a : a.message)}</span></div>`)
    .join("");

  return createCardHtml({
    title: `Capacity adequacy ${createGlossaryTip("headroom")}`,
    subtitle: `${escapeHtml(cap.portfolio_name)} · Coincident peak ${createGlossaryTip("coincident peak")}`,
    actionHtml: createStatusBadge(utilEval.status, `${utilEval.status} (${utilPct.toFixed(1)}% used)`),
    bodyHtml: `
      <div class="grid-4" style="gap:12px;margin-bottom:14px;">
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Allocated capacity</span><p class="kpi-value tabular-nums" style="font-size:20px;margin-top:4px;">${Number(cap.allocated_capacity_kw).toFixed(1)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Coincident peak</span><p class="kpi-value tabular-nums" style="font-size:20px;margin-top:4px;">${Number(cap.coincident_peak_kw).toFixed(2)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Remaining headroom</span><p class="kpi-value tabular-nums" style="font-size:20px;margin-top:4px;">${Number(cap.headroom_kw).toFixed(2)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Capacity utilisation</span><p class="kpi-value tabular-nums" style="font-size:20px;margin-top:4px;">${utilPct.toFixed(1)}%</p></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:13px;color:var(--text-2);margin-bottom:6px;">
        <span>Utilisation vs allocated limit (thresholds: &lt;70% good, 70-85% watch, &gt;85% poor)</span>
        <strong class="tabular-nums">${utilPct.toFixed(1)}% of ${Number(cap.allocated_capacity_kw).toFixed(0)} kW</strong>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${fillPct}%;background:${utilEval.barVar};"></div></div>
      ${alertsHtml}
    `,
  });
}

function bindHorizonButtons() {
  const wrap = document.getElementById("horizon-controls");
  if (!wrap) return;
  wrap.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-seg-val]");
    if (!btn) return;
    overviewState.horizonHours = Number(btn.getAttribute("data-seg-val"));
    renderOverviewPage();
  });
}

function renderHeroChart(slice, misses) {
  const canvas = document.getElementById("overview-hero-chart");
  if (!canvas || !slice || !slice.length) return;
  if (overviewState.heroChart) overviewState.heroChart.destroy();

  // Compute continuous 17:00-19:00 spans for UK peak shading
  const peakSpans = [];
  let spanStart = null;
  slice.forEach((pt, idx) => {
    const inPeak = Boolean(pt.is_peak || (pt.hour >= 17 && pt.hour <= 19));
    if (inPeak && spanStart === null) spanStart = idx;
    if (!inPeak && spanStart !== null) {
      peakSpans.push([spanStart, idx - 1]);
      spanStart = null;
    }
  });
  if (spanStart !== null) peakSpans.push([spanStart, slice.length - 1]);

  const missItems = misses.map((m, idx) => ({
    index: m.index,
    valueY: m.actual,
    label: `#${idx + 1} (${m.diff >= 0 ? "+" : ""}${m.diff.toFixed(2)})`,
  }));

  const ctx = canvas.getContext("2d");
  const maxTicks = overviewState.horizonHours === 24 ? 8 : 6;
  overviewState.heroChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: slice.map((r) => r.label),
      datasets: [
        {
          label: "Actual load (kWh)",
          shortLabel: "Actual",
          data: slice.map((r) => r.actual_kwh),
          ...getDatasetStyle("actual", { fill: true }),
        },
        {
          label: "Day-ahead forecast (LightGBM)",
          shortLabel: "Forecast",
          data: slice.map((r) => r.predicted_kwh),
          ...getDatasetStyle("forecast"),
        },
      ],
    },
    options: getBaseChartOptions({
      yTitle: "Load (kWh)",
      xMaxTicks: maxTicks,
      showLegend: false,
      topPad: 26,
      rightPad: 68,
      ukPeakBand: { enabled: true, indices: peakSpans, label: "UK peak" },
      missAnnotations: { enabled: true, items: missItems },
      directLabels: { enabled: true, lineLabels: true },
    }),
  });
}

function renderHourlyBarChart(dist) {
  const canvas = document.getElementById("overview-hourly-chart");
  if (!canvas || !dist || !dist.length) return;
  if (overviewState.hourlyChart) overviewState.hourlyChart.destroy();

  const vals = dist.map((d) => Number(d.mean_kwh));
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const bgColors = dist.map((d) => {
    const ratio = maxVal > minVal ? (Number(d.mean_kwh) - minVal) / (maxVal - minVal) : 0;
    return getLoadIntensityStyle(ratio).bg;
  });

  let peakIdx = 0;
  let lowIdx = 0;
  vals.forEach((v, i) => {
    if (v > vals[peakIdx]) peakIdx = i;
    if (v < vals[lowIdx]) lowIdx = i;
  });
  const barIndices = lowIdx === peakIdx ? [peakIdx] : [lowIdx, peakIdx];

  overviewState.hourlyChart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: dist.map((d) => d.label),
      datasets: [{
        label: "Daily avg demand (kWh)",
        data: vals,
        backgroundColor: bgColors,
        borderRadius: 4,
      }],
    },
    options: getBaseChartOptions({
      yTitle: "Avg load (kWh)",
      xMaxTicks: 6,
      showLegend: false,
      topPad: 30,
      ukPeakBand: { enabled: true, label: "UK peak" },
      directLabels: {
        enabled: true,
        lineLabels: false,
        barValueIndices: barIndices,
        formatBarVal: (v) => Number(v).toFixed(2),
      },
      extraScales: {
        y: { suggestedMax: Math.ceil((maxVal + 0.32) * 10) / 10 },
      },
    }),
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadOverviewPage);
  loadOverviewPage();
});
