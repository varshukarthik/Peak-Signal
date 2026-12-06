/**
 * PeakSignal Shared Chart Theme & Canvas Plugins (Clarity Palette)
 * Module: js/charts.js
 *
 * Reads all colors dynamically from css/tokens.css via getComputedStyle().
 * Zero hardcoded hex literals permitted in this file.
 */

function readCssToken(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function getClarityTokens() {
  return {
    fontSans: readCssToken("--font-sans") || "sans-serif",
    fontMono: readCssToken("--font-mono") || "monospace",
    bg: readCssToken("--bg"),
    card: readCssToken("--card"),
    border: readCssToken("--border"),
    text: readCssToken("--text"),
    text2: readCssToken("--text-2"),
    tint: readCssToken("--tint"),
    actual: readCssToken("--actual"),
    actualFill: readCssToken("--actual-fill"),
    forecast: readCssToken("--forecast"),
    forecastText: readCssToken("--forecast-text"),
    forecastFill: readCssToken("--forecast-fill"),
    compare: readCssToken("--compare"),
    baseline: readCssToken("--baseline"),
    baselineText: readCssToken("--baseline-text"),
    errorDirection: readCssToken("--error-direction"),
    good: readCssToken("--good"),
    goodTint: readCssToken("--good-tint"),
    goodText: readCssToken("--good-text"),
    watch: readCssToken("--watch"),
    watchTint: readCssToken("--watch-tint"),
    watchText: readCssToken("--watch-text"),
    poor: readCssToken("--poor"),
    poorTint: readCssToken("--poor-tint"),
    poorText: readCssToken("--poor-text"),
    loadOffpeak: readCssToken("--load-offpeak"),
    loadLow: readCssToken("--load-low"),
    loadMid: readCssToken("--load-mid"),
    loadHigh: readCssToken("--load-high"),
    loadPeak: readCssToken("--load-peak"),
    peakBand: readCssToken("--peak-band"),
    peakBandBorder: readCssToken("--peak-band-border"),
    missBand: readCssToken("--miss-band"),
    gridLine: readCssToken("--grid-line"),
  };
}

/**
 * Resolve a load-intensity fill color and accessible contrast text color
 * given a numeric ratio in [0, 1] across the 5-step Clarity load scale.
 */
function getLoadIntensityStyle(ratio) {
  const t = getClarityTokens();
  if (ratio > 0.8) return { bg: t.loadPeak, fg: t.card, band: "peak" };
  if (ratio > 0.6) return { bg: t.loadHigh, fg: t.text, band: "high" };
  if (ratio > 0.4) return { bg: t.loadMid, fg: t.text, band: "mid" };
  if (ratio > 0.2) return { bg: t.loadLow, fg: t.text, band: "low" };
  return { bg: t.loadOffpeak, fg: t.text, band: "offpeak" };
}

/**
 * Standard dataset styling enforcing non-color encoding:
 * - actual: solid 2.5px navy line
 * - forecast: dashed 3px orange line (long dashes, wide gaps)
 * - compare: dotted 2.5px teal line with triangle marker
 * - baseline: solid 2px slate line
 */
function getDatasetStyle(kind, overrides = {}) {
  const t = getClarityTokens();
  if (kind === "actual") {
    return {
      borderColor: t.actual,
      backgroundColor: t.actualFill,
      borderWidth: 2.5,
      borderDash: [],
      pointRadius: 0,
      pointHoverRadius: 4,
      pointBackgroundColor: t.actual,
      pointStyle: "circle",
      tension: 0.25,
      ...overrides,
    };
  }
  if (kind === "forecast") {
    return {
      borderColor: t.forecast,
      backgroundColor: t.forecastFill,
      borderWidth: 3,
      borderDash: [10, 6],
      fill: false,
      pointRadius: 0,
      pointHoverRadius: 4,
      pointBackgroundColor: t.forecast,
      pointStyle: "rect",
      tension: 0.25,
      ...overrides,
    };
  }
  if (kind === "compare") {
    return {
      borderColor: t.compare,
      backgroundColor: "transparent",
      borderWidth: 2.5,
      borderDash: [2, 4],
      fill: false,
      pointRadius: 2.5,
      pointHoverRadius: 5,
      pointBackgroundColor: t.compare,
      pointStyle: "triangle",
      tension: 0.25,
      ...overrides,
    };
  }
  return {
    borderColor: t.baseline,
    backgroundColor: t.baseline,
    borderWidth: 2,
    borderDash: [],
    fill: false,
    pointRadius: 0,
    pointStyle: "circle",
    ...overrides,
  };
}

/**
 * Chart.js plugin: Shades 17:00-19:00 UK peak hours on any 24h or multi-day chart.
 * Options: plugins.ukPeakBand = { enabled: true, indices: [[startIdx, endIdx], ...], label: "UK peak" }
 * If indices omitted, detects contiguous blocks where label ends with 17:00..19:00 or hour 17..19.
 */
const clarityPeakBandPlugin = {
  id: "clarityPeakBand",
  beforeDatasetsDraw(chart, _args, opts) {
    if (!opts || !opts.enabled) return;
    const { ctx, chartArea, scales, data } = chart;
    const xScale = scales.x;
    if (!xScale || !chartArea) return;
    const t = getClarityTokens();

    let spans = Array.isArray(opts.indices) ? opts.indices : null;
    if (!spans) {
      const labels = data.labels || [];
      spans = [];
      let curStart = null;
      labels.forEach((lbl, idx) => {
        const s = String(lbl || "");
        const m = s.match(/(?:^|\s)(17|18|19)(?::00)?$/);
        const isPeak = Boolean(m);
        if (isPeak && curStart === null) curStart = idx;
        if (!isPeak && curStart !== null) {
          spans.push([curStart, idx - 1]);
          curStart = null;
        }
      });
      if (curStart !== null) spans.push([curStart, labels.length - 1]);
    }

    if (!spans.length) return;
    const labelsLen = (data.labels || []).length;
    const step = labelsLen > 1 ? Math.abs(xScale.getPixelForValue(1) - xScale.getPixelForValue(0)) : 24;

    ctx.save();
    spans.forEach(([sIdx, eIdx], spanNum) => {
      const xStart = Math.max(chartArea.left, xScale.getPixelForValue(sIdx) - step * 0.45);
      const xEnd = Math.min(chartArea.right, xScale.getPixelForValue(eIdx) + step * 0.45);
      if (xEnd <= xStart) return;
      ctx.fillStyle = t.peakBand;
      ctx.fillRect(xStart, chartArea.top, xEnd - xStart, chartArea.bottom - chartArea.top);

      if (opts.label !== false && spanNum === 0) {
        ctx.fillStyle = t.watchText;
        ctx.font = `600 13px ${t.fontSans}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        const centerX = Math.min(chartArea.right - 28, Math.max(chartArea.left + 28, (xStart + xEnd) / 2));
        ctx.fillText(opts.label || "UK peak", centerX, chartArea.top + 6);
      }
    });
    ctx.restore();
  },
};

/**
 * Chart.js plugin: Highlights and annotates top-N forecast misses or custom callout indices.
 * Options: plugins.missAnnotations = { enabled: true, items: [{ index, label, valueY }] }
 */
const clarityMissAnnotationPlugin = {
  id: "clarityMissAnnotation",
  afterDatasetsDraw(chart, _args, opts) {
    if (!opts || !opts.enabled || !Array.isArray(opts.items) || !opts.items.length) return;
    const { ctx, chartArea, scales } = chart;
    const xScale = scales.x;
    const yScale = scales.y;
    if (!xScale || !yScale || !chartArea) return;
    const t = getClarityTokens();

    ctx.save();
    const placedBoxes = [];
    opts.items.forEach((item, rank) => {
      const x = xScale.getPixelForValue(item.index);
      const y = yScale.getPixelForValue(item.valueY);
      if (x < chartArea.left || x > chartArea.right) return;

      ctx.fillStyle = t.missBand;
      ctx.fillRect(x - 8, chartArea.top, 16, chartArea.bottom - chartArea.top);

      ctx.strokeStyle = t.forecast;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = t.card;
      ctx.fill();
      ctx.stroke();

      const tag = item.label || `Miss #${rank + 1}`;
      ctx.font = `600 13px ${t.fontSans}`;
      const tw = ctx.measureText(tag).width + 10;
      const boxX = Math.min(chartArea.right - tw - 4, Math.max(chartArea.left + 4, x - tw / 2));
      // Flip below dot when dot sits near top frame or "UK peak" label
      let boxY = (y - 26 < chartArea.top + 26)
        ? Math.min(chartArea.bottom - 22, y + 10)
        : y - 24;
      placedBoxes.forEach((pb) => {
        const horizOverlap = boxX < pb.x + pb.w + 4 && boxX + tw + 4 > pb.x;
        if (horizOverlap && Math.abs(boxY - pb.y) < 20) {
          boxY = Math.min(chartArea.bottom - 22, pb.y + 22);
        }
      });
      placedBoxes.push({ x: boxX, y: boxY, w: tw });

      ctx.fillStyle = t.card;
      ctx.strokeStyle = t.forecast;
      ctx.lineWidth = 1;
      ctx.fillRect(boxX, boxY, tw, 18);
      ctx.strokeRect(boxX, boxY, tw, 18);

      ctx.fillStyle = t.forecastText;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(tag, boxX + 5, boxY + 9);
    });
    ctx.restore();
  },
};

/**
 * Chart.js plugin: Draws direct series labels at the right edge of line charts,
 * plus optional value labels above specified bar indices.
 */
const clarityDirectLabelsPlugin = {
  id: "clarityDirectLabels",
  afterDatasetsDraw(chart, _args, opts) {
    if (!opts || !opts.enabled) return;
    const { ctx, chartArea, data } = chart;
    const t = getClarityTokens();
    ctx.save();

    if (opts.lineLabels) {
      const placedYs = [];
      data.datasets.forEach((ds, dsIdx) => {
        const meta = chart.getDatasetMeta(dsIdx);
        if (!meta || meta.hidden || !meta.data.length) return;
        const lastPt = meta.data[meta.data.length - 1];
        if (!lastPt) return;
        let y = lastPt.y;
        placedYs.forEach((py) => {
          if (Math.abs(y - py) < 16) y += y >= py ? 14 : -14;
        });
        y = Math.max(chartArea.top + 10, Math.min(chartArea.bottom - 10, y));
        placedYs.push(y);

        const shortName = ds.shortLabel || ds.label || "";
        ctx.font = `600 13px ${t.fontSans}`;
        ctx.fillStyle = ds.borderColor === t.forecast ? t.forecastText : ds.borderColor || t.text;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(shortName, Math.min(chart.width - 72, chartArea.right + 6), y);
      });
    }

    if (Array.isArray(opts.barValueIndices) && opts.barValueIndices.length) {
      const meta = chart.getDatasetMeta(0);
      const vals = data.datasets[0]?.data || [];
      ctx.font = `600 13px ${t.fontSans}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      opts.barValueIndices.forEach((idx, order) => {
        const bar = meta?.data?.[idx];
        if (!bar || vals[idx] === undefined) return;
        ctx.fillStyle = t.text;
        const fmt = opts.formatBarVal ? opts.formatBarVal(vals[idx]) : Number(vals[idx]).toFixed(2);
        // Stagger adjacent labels vertically so peak cluster labels never overlap
        const yLift = order % 2 === 1 ? 18 : 4;
        const labelY = Math.max(chartArea.top + 12, bar.y - yLift);
        if (yLift > 8) {
          ctx.strokeStyle = t.border;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(bar.x, bar.y - 2);
          ctx.lineTo(bar.x, labelY + 1);
          ctx.stroke();
        }
        ctx.fillText(fmt, bar.x, labelY);
      });
    }

    ctx.restore();
  },
};

/**
 * Chart.js plugin: Draws a clear zero baseline plus "Over-forecast" / "Under-forecast"
 * direction labels in --error-direction (no green/red hue).
 */
const clarityErrorDirectionPlugin = {
  id: "clarityErrorDirection",
  afterDatasetsDraw(chart, _args, opts) {
    if (!opts || !opts.enabled) return;
    const { ctx, chartArea, scales } = chart;
    const yScale = scales.y;
    if (!yScale || !chartArea) return;
    const t = getClarityTokens();
    const zeroY = yScale.getPixelForValue(0);

    ctx.save();
    if (zeroY >= chartArea.top && zeroY <= chartArea.bottom) {
      ctx.strokeStyle = t.errorDirection;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(chartArea.left, zeroY);
      ctx.lineTo(chartArea.right, zeroY);
      ctx.stroke();
    }
    ctx.font = `600 13px ${t.fontSans}`;
    ctx.fillStyle = t.errorDirection;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(opts.positiveLabel || "Under-forecast (+)", chartArea.left + 8, chartArea.top + 6);
    ctx.textBaseline = "bottom";
    ctx.fillText(opts.negativeLabel || "Over-forecast (-)", chartArea.left + 8, chartArea.bottom - 6);
    ctx.restore();
  },
};

if (typeof Chart !== "undefined" && Chart.register) {
  Chart.register(
    clarityPeakBandPlugin,
    clarityMissAnnotationPlugin,
    clarityDirectLabelsPlugin,
    clarityErrorDirectionPlugin
  );
}

/**
 * Build consistent Chart.js options reading tokens at runtime.
 */
function getBaseChartOptions({
  yTitle = "Demand (kWh)",
  xTitle = "",
  xMaxTicks = 8,
  beginAtZero = true,
  showLegend = true,
  topPad = 14,
  rightPad = 14,
  ukPeakBand = null,
  missAnnotations = null,
  directLabels = null,
  errorDirection = null,
  extraScales = {},
} = {}) {
  const t = getClarityTokens();
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    animations: false,
    transitions: {
      active: { animation: { duration: 0 } },
    },
    layout: {
      padding: { top: topPad, right: rightPad, left: 4, bottom: 4 },
    },
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: {
        display: showLegend,
        position: "bottom",
        labels: {
          color: t.text2,
          usePointStyle: true,
          boxWidth: 20,
          boxHeight: 8,
          padding: 16,
          font: { family: t.fontSans, size: 13, weight: "600" },
        },
      },
      tooltip: {
        backgroundColor: t.card,
        titleColor: t.text,
        bodyColor: t.text2,
        borderColor: t.border,
        borderWidth: 1,
        padding: 10,
        titleFont: { family: t.fontSans, size: 13, weight: "700" },
        bodyFont: { family: t.fontSans, size: 13 },
      },
      clarityPeakBand: ukPeakBand || { enabled: false },
      clarityMissAnnotation: missAnnotations || { enabled: false },
      clarityDirectLabels: directLabels || { enabled: false },
      clarityErrorDirection: errorDirection || { enabled: false },
    },
    scales: {
      x: {
        grid: { color: t.gridLine, drawTicks: false },
        border: { color: t.border },
        ticks: {
          color: t.text2,
          autoSkip: true,
          maxTicksLimit: xMaxTicks,
          maxRotation: 0,
          minRotation: 0,
          font: { family: t.fontSans, size: 13 },
        },
        title: xTitle
          ? { display: true, text: xTitle, color: t.text2, font: { family: t.fontSans, size: 13, weight: "600" } }
          : { display: false },
        ...(extraScales.x || {}),
      },
      y: {
        beginAtZero,
        grid: { color: t.gridLine },
        border: { color: t.border },
        ticks: {
          color: t.text2,
          font: { family: t.fontSans, size: 13 },
        },
        title: {
          display: Boolean(yTitle),
          text: yTitle,
          color: t.text2,
          font: { family: t.fontSans, size: 13, weight: "600" },
        },
        ...(extraScales.y || {}),
      },
    },
  };
}
