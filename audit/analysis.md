# Phase 3 Audit Report: Analysis Tabs (`explorer.js`, `peak-load.js`, `model-insights.js`)

- **Branch:** `clarity-ui-restyling`
- **Files Modified:**
  - `frontend-vanilla/js/explorer.js`
  - `frontend-vanilla/js/peak-load.js`
  - `frontend-vanilla/js/model-insights.js`
- **Shared Files Modified:** None (`tokens.css`, `style.css`, `common.js`, `charts.js`, `api.js`, `.html`, backend, and data files left untouched).

---

## 1. Preserved IDs, Selectors & API Calls

| Page / Module | Preserved IDs & Selectors | Preserved API Calls & Behavior |
|---|---|---|
| `explorer.js` (`explorer.html`) | `#exp-reset-btn`, `#exp-start`, `#exp-end`, `#exp-tariff`, `#exp-acorn`, `#exp-apply-btn`, `#exp-hourly-chart`, `#exp-wdwe-chart`, `#exp-daily-chart`, `#exp-monthly-chart`, `#exp-hh-search`, `#exp-hh-select`, `#exp-hh-load-btn`, `#exp-hh-chart` | `getExplorerAnalytics({ start_date, end_date, tariff, acorn })`, `getPortfolio()`, `getHouseholdDemandProfile(id)`; preserves default `2013-01-01`..`2013-12-31`, `tariff="all"`, `acorn="all"`; live `#exp-hh-search` updates `#exp-hh-select` options in place without losing input focus |
| `peak-load.js` (`peak-load.html`) | `#recalc-peak-btn`, `#elev-val-label`, `#elev-slider` (`0.65` default), `#crit-val-label`, `#crit-slider` (`0.85` default), `#peak-hourly-chart`, `#peak-daily-chart` | `getPeakLoadAnalytics({ elevated_threshold, critical_threshold })`, `getPeakContributors()`; preserves live slider labels and `Math.max(critical, elevated + 0.05)` guard |
| `model-insights.js` (`model-insights.html`) | `#mi-mae-chart`, `#mi-rmse-chart`, `#mi-r2-chart`, `#mi-feat-chart`, `#mi-corr-chart`, `#mi-scatter-chart`, `#mi-hist-chart` | `getModelInsights()`; preserves all chronological split tiles, 5-row validation leaderboard, 4-row test benchmark, feature importance top-12, 24h calibration curve, 250-point scatter, and 20-bin residual histogram |

---

## 2. Clarity Restyling & Computed Captions

### 2.1 Demand Explorer (`explorer.js`)
- **Charts & Encodings:**
  - `exp-hourly-chart`: `getDatasetStyle("actual", { fill: true })`, `ukPeakBand` (`"UK peak"` 17:00-19:00), `clarityDirectLabelsPlugin` (`Actual`), `yTitle: "Mean load (kWh)"`, `xMaxTicks: 8`, `createChartLegendHtml`.
  - `exp-wdwe-chart`: `getDatasetStyle("actual")` (Weekday) + `getDatasetStyle("compare")` (dotted teal + triangle marker for Weekend), `ukPeakBand`, `clarityDirectLabelsPlugin`, `yTitle: "Mean load (kWh)"`, `xMaxTicks: 8`, `createChartLegendHtml`.
  - `exp-daily-chart`: `getDatasetStyle("actual")`, `clarityDirectLabelsPlugin`, `yTitle: "Mean load (kWh)"`, `xMaxTicks: 6`, `createChartLegendHtml`.
  - `exp-monthly-chart`: `t.actual` bars, `clarityDirectLabelsPlugin` labeling min/max months, `yTitle: "Mean load (kWh)"`, `xMaxTicks: 6`, `createChartLegendHtml`.
  - `exp-hh-chart`: `getDatasetStyle("actual")` (selected household) + `getDatasetStyle("baseline")` (portfolio average), `ukPeakBand`, `clarityDirectLabelsPlugin`, `yTitle: "Demand (kWh)"`, `xMaxTicks: 8`, `createChartLegendHtml`.
- **7x24 Heatmap:** Uses `getLoadIntensityStyle(ratio)` across the 5-step `--load-offpeak`..`--load-peak` ramp (`t.text` on light/mid cells, `t.card` on peak cells), `.uk-peak-col` borders on hours `17..19`, explicit numeric range legend via `createChartLegendHtml`, and dynamic `buildHeatmapCaption(cells)`.
- **Computed Captions:** `buildHourlyCaption`, `buildWdWeCaption`, `buildDailyCaption`, `buildMonthlyCaption`, `buildHeatmapCaption`, `buildHouseholdCaption`.

### 2.2 Peak Load Thresholds (`peak-load.js`)
- **KPIs & Threshold Evaluation:** Preserves `0.65` / `0.85` defaults; computes `classifyDemand` status badges (`Normal/Good`, `Elevated/Watch`, `Critical/Poor`) and `Critical headroom` (`critical_threshold - peak_hour_avg_kwh`) dynamically from API responses.
- **Charts & Encodings:**
  - `peak-hourly-chart`: 24-hour bars colored with `getLoadIntensityStyle(ratio).bg` plus explicit numeric range legend (`createChartLegendHtml`), `ukPeakBand` (`"UK peak"`), dashed threshold lines for `Elevated` (`t.watch`) and `Critical` (`t.poor`), `clarityDirectLabelsPlugin` on overnight low/peak hour, `yTitle: "Mean load (kWh)"`, `xMaxTicks: 8`, and computed `buildHourlyRiskCaption`.
  - `peak-daily-chart`: 30-day evening peak bars colored strictly by threshold state (`t.baseline` Normal, `t.watch` Elevated, `t.poor` Critical) with `Elevated`/`Critical` threshold reference lines, `createChartLegendHtml`, `yTitle: "Evening peak (kWh)"`, `xMaxTicks: 6`, and computed `buildDailyRiskCaption`.
- **Tables:** Uses `.mono-id` on household MAC IDs, `.mono-ts` on alert dates, `.tabular-nums` / `.num` on numeric values, and `createStatusBadge` (icon + word) on severity.

### 2.3 Model Insights & Benchmarks (`model-insights.js`)
- **Leaderboards & Splits:** Replaced hardcoded purple row highlight with `background:var(--tint);color:var(--actual);font-weight:700;`. Kept all WAPE values neutral (`5.74%` computed dynamically from `test_benchmark`) with no unapproved status badges.
- **Charts & Encodings:**
  - `mi-mae-chart`, `mi-rmse-chart`, `mi-r2-chart`: `t.actual` (`LightGBM`) vs `t.baseline` (candidate baselines), short unrotated x-axis labels with full model names in tooltips, `yTitle` with units, `clarityDirectLabelsPlugin` on best/worst bars, `createChartLegendHtml`, and `buildMetricCaption`.
  - `mi-feat-chart`: Horizontal bar chart (`t.actual` top-4 drivers, `t.baseline` secondary features) with local `miHorizontalLabelsPlugin` value labels, `xTitle: "Split gain (count)"`, `yTitle: "Feature"`, `createChartLegendHtml`, and `buildFeatureCaption`.
  - `mi-corr-chart`: 24-hour curve using `t.errorDirection`, `ukPeakBand` (`"UK peak"`), `clarityErrorDirectionPlugin` (`"Under-forecast (+)"` / `"Over-forecast (-)"` around zero), `yTitle: "Residual offset (kWh)"`, `xMaxTicks: 8`, `createChartLegendHtml`, and `buildCorrectionCaption`.
  - `mi-scatter-chart`: `t.actual` test points + `getDatasetStyle("baseline", { borderDash: [6, 4] })` `y = x` line, `xTitle: "Actual (kWh)"`, `yTitle: "Predicted (kWh)"`, `createChartLegendHtml`, and `buildScatterCaption`.
  - `mi-hist-chart`: Residual histogram bars in `t.errorDirection` (no green/red), local `miHistZeroPlugin` marking the zero boundary with `"Over-forecast (-)"` and `"Under-forecast (+)"`, `xTitle: "Residual: Actual - Predicted (kWh)"`, `yTitle: "Observations (count)"`, `createChartLegendHtml`, and `buildHistogramCaption`.

---

## 3. Glossary Tooltips & Provenance Footers

- **`explorer.js`:** `createGlossaryTip("held-out")`, `createGlossaryTip("ToU")`, `createGlossaryTip("ACORN")` on first occurrence; `createProvenanceFooterHtml(...)` rendered at page bottom.
- **`peak-load.js`:** `createGlossaryTip("coincident peak")`, `createGlossaryTip("headroom")` on first occurrence; `createProvenanceFooterHtml(...)` rendered at page bottom.
- **`model-insights.js`:** `createGlossaryTip("held-out")`, `createGlossaryTip("WAPE")`, `createGlossaryTip("lag")`, `createGlossaryTip("calibration")` on first occurrence; `createProvenanceFooterHtml(...)` rendered at page bottom.

---

## 4. Shared Requests

- **`frontend-vanilla/css/style.css` (`.heatmap-grid`):** Line 704 currently sets `font-size: 12px` on `.heatmap-grid` (data cells). Kept `style.css` untouched per scope rules; if the lead agent wants heatmap cell text raised from `12px` to `13px`, adjust `.heatmap-grid` in `style.css` (note `minmax(28px, 1fr)` fits `0.xx` cleanly at `12px`–`13px`).

---

## 5. Verification Checks Run

1. **JavaScript Syntax (`node --check`):**
   - `node --check frontend-vanilla/js/explorer.js` -> exit `0`
   - `node --check frontend-vanilla/js/peak-load.js` -> exit `0`
   - `node --check frontend-vanilla/js/model-insights.js` -> exit `0`
2. **Hardcoded Hex, RGB/RGBA, Legacy Class & Small Font Audit (`python` regex):**
   - `frontend-vanilla/js/explorer.js`: `hexes=[]`, `rgbas=[]`, `small_ui_fonts=[]`, `legacy_cls=False`
   - `frontend-vanilla/js/peak-load.js`: `hexes=[]`, `rgbas=[]`, `small_ui_fonts=[]`, `legacy_cls=False`
   - `frontend-vanilla/js/model-insights.js`: `hexes=[]`, `rgbas=[]`, `small_ui_fonts=[]`, `legacy_cls=False`
