# Phase 3 + Addendum v3 Audit Report: Past Usage / Analysis Tabs (`explorer.js`, `peak-load.js`, `model-insights.js`)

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

## 2. Addendum v3 Dual-View (Simple & Detailed) & Clarity Compliance

### 2.1 Shared Shell Integration (All 3 Modules)
- Added `buildPageHeaderHtml({ pageFile })` at the top of `#page-root` and `buildPageHelpDetailsHtml(...)` + `createProvenanceFooterHtml(...)` at the bottom.
- Integrated `isSimpleMode()` and `tView()` across headings, labels, legends, findings, captions, and expandable `<details>` sections; all sentences in Simple mode stay `<= 20` words and spell out `kilowatts (kW)` and `kilowatt-hours (kWh)` on first use per screen.
- Error handling uses `showError(root, err, ...)` (routing through `formatFriendlyError`).
- Every chart card leads with a dynamically computed plain finding sentence (`p.chart-finding`) above the visual, preserves `.chart-caption` below, and provides a `>= 44px` tall (`btn btn-secondary btn-sm`) **"Show as table" / "Show as chart"** toggle rendering an accessible `<table>` (`<caption>`, `<th scope="col">`).

### 2.2 Daily patterns / Demand Explorer (`explorer.js`)
- **Simple vs Detailed renames:** `"Time-of-Use tariff"` / `"ToU"` -> `"Time-based electricity price"`, `"ACORN segment"` -> `"Household type"`, `"24-hour diurnal load curve"` -> `"Usage by hour of day"`, `"Weekday vs. weekend profile"` -> `"Workdays vs weekends"`, `"Daily mean trajectory"` -> `"Day-by-day average"`, `"Monthly average consumption"` -> `"Month-by-month average"`.
- **Charts & Heatmap:** All 5 charts (`exp-hourly-chart`, `exp-wdwe-chart`, `exp-daily-chart`, `exp-monthly-chart`, `exp-hh-chart`) + the 7x24 heatmap support leading findings, `.chart-caption`, and `"Show as table"` toggles (`data-exp-table-toggle`).
- **7x24 Heatmap:** Displays prominent **`Darker = busier`** read-me line directly above the grid, numeric range legend (`Quiet`, `Low`, `Medium`, `Busy`, `Very busy`), and `.uk-peak-col` outlines.
- **Simple cognitive load:** Slice insights card is tucked inside `<details id="exp-insights-details">` in Simple mode and expanded in Detailed mode.

### 2.3 Peak hours and limits / Peak Load Thresholds (`peak-load.js`)
- **Scope Clarity:** Explicit banner in both modes: `"Scope: 180-home trial per-home average (2013)"` distinguishing per-home `kilowatt-hours (kWh)` thresholds from the `60-home` `50 kilowatts (kW)` group limit.
- **Simple vs Detailed renames:** Simple mode renames `"Elevated / Critical threshold"` -> `"Warning limit / High-use limit"` (`0.65 / 0.85 kWh`), keeps `<= 6` headline bold numbers visible (2 slider readouts + 4 KPI tiles), and tucks contributors/alerts tables into `<details id="peak-extra-details">`. Detailed mode retains `"Elevated / Critical"`, `coincident peak`, `headroom`, and keeps both tables expanded.
- **Charts:** Both `peak-hourly-chart` and `peak-daily-chart` lead with dynamically computed finding sentences, keep `.chart-caption`, and toggle cleanly via `"Show as table"` (`data-peak-table-toggle`).

### 2.4 How accurate is the forecast? / Model Insights (`model-insights.js`)
- **Simple Mode:** Leads with a plain verdict summary card (`"How accurate was the computer forecast? Average evening error was 5.7% on unseen November–December 2013 homes — beating the simple last-week guess."` computed from `test_benchmark` and `splits`), explains `"unseen test period"`, spells out `kilowatt-hours (kWh)` and `kilowatts (kW)`, keeps `<= 3` headline bold tiles visible, and places all technical leaderboards and 7 charts inside `<details id="mi-technical-details">More details: Technical benchmarks & error charts</details>` (automatically rendering charts when opened via `toggle` listener and preserving open state when toggling `"Show as table"`).
- **Detailed Mode:** Renders chronological splits, Oct validation & Nov-Dec test leaderboards (`LightGBM + Hour Calibration`, `5.74% Peak WAPE`, `R2 0.6024`), MAE/RMSE/R2 bars, top-12 feature importances, 24h seasonal calibration curve, 250-point scatter, and residual histogram immediately expanded.
- **Chart Fonts & Tables:** Bumped canvas plugin fonts in `miHorizontalLabelsPlugin` and `miHistZeroPlugin` from `12px` to `13px`; all 7 charts support leading findings, `.chart-caption`, and `"Show as table"` (`data-mi-table-toggle`).

---

## 3. Glossary Tooltips & Provenance Footers

- **`explorer.js`:** Detailed mode includes `createGlossaryTip("held-out")`, `createGlossaryTip("ToU")`, `createGlossaryTip("ACORN")`, `createGlossaryTip("MAC")`; `createProvenanceFooterHtml(...)` rendered at page bottom.
- **`peak-load.js`:** Detailed mode includes `createGlossaryTip("coincident peak")`, `createGlossaryTip("headroom")`; `createProvenanceFooterHtml(...)` rendered at page bottom.
- **`model-insights.js`:** Includes `createGlossaryTip("WAPE")`, `createGlossaryTip("held-out")`, `createGlossaryTip("lag")`, `createGlossaryTip("calibration")`; `createProvenanceFooterHtml(...)` rendered at page bottom.

---

## 4. Shared Requests

- **`frontend-vanilla/css/style.css` (`.heatmap-grid`):** Previously noted `12px` in `style.css` line 704 has already been updated to `13px` in `style.css` line 751. No additional shared file changes requested.

---

## 5. Verification Checks Run

1. **JavaScript Syntax (`node --check`):**
   - `node --check frontend-vanilla/js/explorer.js` -> exit `0`
   - `node --check frontend-vanilla/js/peak-load.js` -> exit `0`
   - `node --check frontend-vanilla/js/model-insights.js` -> exit `0`
2. **Hardcoded Hex, RGB/RGBA, Small Font & Preserved IDs Audit (`python` regex):**
   - `frontend-vanilla/js/explorer.js`: `hexes=[]`, `rgbas=[]`, `small_ui_fonts=[]`, `missing=[]`
   - `frontend-vanilla/js/peak-load.js`: `hexes=[]`, `rgbas=[]`, `small_ui_fonts=[]`, `missing=[]`
   - `frontend-vanilla/js/model-insights.js`: `hexes=[]`, `rgbas=[]`, `small_ui_fonts=[]`, `missing=[]`
