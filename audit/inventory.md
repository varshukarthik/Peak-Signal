# PeakSignal Frontend Inventory (Phase 0 Baseline)

- **Branch:** `clarity-ui-restyling`
- **Date:** 2026-12-01
- **Target Scope:** `frontend-vanilla/` (`10` HTML files, `1` stylesheet, `12` JS modules, `1` local Chart.js UMD `v4.4.7` bundle).
- **Live Servers Observed:**
  - Frontend: `http://127.0.0.1:5500`
  - Backend: `http://127.0.0.1:8000` (root `main.py` SQLite mode; `GET /api/status` returned `{"status": "healthy", "model_loaded": true, "features_count": 14, "hour_corrections_count": 24}`)
- **QA Tool Availability Check:**
  - `python` `playwright` module: not installed (`ModuleNotFoundError`)
  - `axe-core` npm package: not installed (`frontend-vanilla/` has no `node_modules`)
  - **Available Automated Toolchain:** Real `chrome.exe --headless=new` (`v...` screenshot capture at `1440x900` & `1280x720`), Node `v26.2.0` (`node --check` + contrast/DOM scripts), Python `Pillow` (`PIL` installed for grayscale, deuteranopia, protanopia screenshot simulation).
- **Artifacts Saved:**
  - `audit/before-api-snapshot.json` (`15 / 15` GET endpoints captured)
  - `audit/screenshots/before/<page>_1440x900.png` & `<page>_1280x720.png` (all `20` screenshots captured with `rc=0`)

---

## 1. Global Shell & Shared Dependencies

| File | Role | Key IDs / Classes / Hooks to Preserve |
| :--- | :--- | :--- |
| `frontend-vanilla/*.html` (`10` files) | Static entry points | `#app-shell-header`, `#page-root` (`.main-container`), script order: `chart.umd.min.js` → `api.js` → `common.js` → `<page>.js` |
| `frontend-vanilla/css/style.css` | Shared stylesheet (`576` lines) | `.app-shell`, `.topbar`, `.subnav`, `.card`, `.kpi-card`, `.btn*`, `.pill-group`, `.pill-btn`, `.badge*`, `.popover-panel`, `.input-control`, `.select-control`, `.data-table`, `.heatmap-grid`, `.preset-grid`, `.soft-tile`, `.alert-banner`, `.progress-track/.progress-fill`, `.spinner`, `.state-card` |
| `frontend-vanilla/js/api.js` | Fetch API wrapper | `API_BASE_URL = "http://127.0.0.1:8000"`, `extractApiError`, `getHealth`, `getUsers`, `getModelInfo`, `predictDemand`, `predictBatch`, `getSamplePresets`, `getOverviewAnalytics`, `getExplorerAnalytics`, `getPeakLoadAnalytics`, `getModelInsights`, `getPredictionHistory`, `updatePredictionActual`, `deletePredictionRecord`, `clearPredictionHistory`, `getPortfolio`, `getAllPortfolios`, `activatePortfolio`, `deletePortfolio`, `getAvailableHouseholds`, `savePortfolio`, `getPortfolioInsights`, `getCapacityAdequacy`, `getPeakContributors`, `getHouseholdDemandProfile`, `getCapacityPlanningReport`, `runScenario`, `getScenarioHistory`, `deleteScenarioRun` |
| `frontend-vanilla/js/common.js` | Shared header & UI helpers | `TOP_TABS`, `SVG_ICONS`, `getIconSvg`, `escapeHtml`, `applyRolePermissions` (`[data-write-action]`, `#analyst-readonly-banner`), `initAppShell`, `#role-switcher`, `#alerts-wrap`, `#alerts-btn`, `#alerts-popover`, `#alerts-popover-body`, `#profile-wrap`, `#profile-btn`, `#profile-popover`, `#telemetry-status`, `#telemetry-model`, `#refresh-telemetry-btn`, `createCardHtml`, `createKpiCardHtml`, `createStatusBadge`, `showLoading`, `showError`, `classifyDemand`, `downloadCsv` |

---

## 2. Per-Page Inventory & Live Baseline Values

### 2.1 Overview (`index.html` + `js/overview.js`)
- **IDs / Selectors:** `#horizon-controls`, `[data-horizon="24|48|72"]`, `#overview-hero-chart`, `#overview-hourly-chart`
- **API Calls:** `GET /analytics/overview`, `GET /api/portfolio/insights`, `GET /api/portfolio/capacity`
- **Live Snapshot Values:**
  - `next_hour_forecast_kwh`: `1.6162` (`1.616 kWh`), `latest_actual_kwh`: `1.63` (`2013-12-31 22:00`), `next_hour_timestamp`: `2013-12-31 23:00`, `demand_change_pct`: `-0.85` (`-0.8% vs prior hour`)
  - 24h earlier (`2013-12-30 23:00`): `actual_kwh = 1.336`, `predicted_kwh = 1.6379`
  - `dataset_mean_kwh`: `0.4949 kWh`, `dataset_households`: `180`, `dataset_rows`: `1,576,800`, Peak WAPE displayed (hardcoded in existing JS): `5.74%`
  - Portfolio strip: `60 / 180` households (`33.3%`), `est_aggregate_peak_kwh`: `43.58 kWh`, `per_hh_peak_avg_kwh`: `0.7264 kWh`, Capacity (`60 Households with Exclusions`): `50.0 kW` allocated, `43.98 kW` coincident peak, `6.02 kW` headroom, `88.0%` utilization (`Limited Headroom`)

### 2.2 Household Portfolio (`portfolio.html` + `js/portfolio.js`)
- **IDs / Selectors:** `#new-portfolio-btn`, `#portfolio-switcher`, `#activate-portfolio-btn`, `#delete-portfolio-btn`, `#port-name-input`, `#port-cap-input`, `#first-n-input`, `#apply-first-n-btn`, `#hh-search-input`, `#hh-acorn-filter`, `#hh-tariff-filter`, `#select-visible-btn`, `#clear-selection-btn`, `#hh-selector-tbody`, `[data-hh-id]`, `#selected-count-label`, `#save-portfolio-btn`
- **API Calls:** `GET /api/portfolio/insights`, `GET /api/portfolio`, `GET /api/portfolios`, `GET /api/portfolio/available-households`, `GET /api/portfolio/capacity`; writes: `POST/PUT /api/portfolio`, `POST /api/portfolios/{id}/activate`, `DELETE /api/portfolios/{id}`
- **Live Snapshot Values:** `60 / 180` monitored (`33.3%`), `43.58 kWh` est. aggregate peak, `0.7264 kWh` per-HH peak avg, `0.4949 kWh` daily avg, `50.0 kW` allocated, `43.98 kW` coincident peak, `+6.02 kW` headroom, `88.0%` utilization.

### 2.3 Day-Ahead Forecast (`forecast.html` + `js/forecast.js`)
- **IDs / Selectors:** `#reset-forecast-btn`, `#presets-grid`, `[data-preset-idx]`, `#forecast-form`, `[name="lag_24|lag_48|lag_168|rolling_mean_24|temp|apparent_temp|humidity|hour|dayofweek|is_weekend|holiday|is_tou|price_band|acorn_group"]`, `#predict-preview-btn`, `#predict-save-btn`, `#forecast-compare-chart`
- **API Calls:** `GET /analytics/presets` (`4` presets loaded), `POST /predict`

### 2.4 What-If Scenario Simulator (`simulator.html` + `js/simulator.js`)
- **IDs / Selectors:** `#match-baseline-btn`, `#sim-temp-val`, `#sim-temp-range`, `#sim-lag-val`, `#sim-lag-range`, `#sim-tou-select`, `#sim-band-select`, `#run-slider-sim-btn`, `#sim-slider-chart`, `#scen-presets-grid`, `[data-scen-type]`, `#scen-name-input`, `#scen-hour-input`, `#scen-temp`, `#scen-hum`, `#scen-fest-name`, `#scen-fest-pct`, `#scen-alt-cap`, `#scen-red-pct`, `#scen-scale-add`, `#run-scen-preview-btn`, `#run-scen-save-btn`, `#scen-result-chart`, `#scen-history-list`, `[data-toggle-run]`, `[data-delete-run]`, `#scen-prev-btn`, `#scen-next-btn`
- **API Calls:** `POST /predict`, `POST /api/scenarios/run`, `GET /api/scenarios/history` (`5` total runs), `DELETE /api/scenarios/history/{id}`

### 2.5 Analysis Tab 1 — Demand Explorer (`explorer.html` + `js/explorer.js`)
- **IDs / Selectors:** `#exp-reset-btn`, `#exp-start`, `#exp-end`, `#exp-tariff`, `#exp-acorn`, `#exp-apply-btn`, `#exp-hourly-chart`, `#exp-wdwe-chart`, `#exp-daily-chart`, `#exp-monthly-chart`, `#exp-hh-search`, `#exp-hh-select`, `#exp-hh-load-btn`, `#exp-hh-chart`
- **API Calls:** `GET /analytics/explorer`, `GET /api/portfolio`, `GET /api/portfolio/households/{id}/profile`
- **Live Snapshot Values:** `rows_matched = 1,576,039`, `168` heatmap cells (`Mon..Sun` × `00..23`), `3` insight strings.

### 2.6 Analysis Tab 2 — Peak Load Thresholds (`peak-load.html` + `js/peak-load.js`)
- **IDs / Selectors:** `#recalc-peak-btn`, `#elev-val-label`, `#elev-slider`, `#crit-val-label`, `#crit-slider`, `#peak-hourly-chart`, `#peak-daily-chart`
- **API Calls:** `GET /analytics/peak-load`, `GET /api/portfolio/peak-contributors`
- **Live Snapshot Values:** `peak_hour_avg_kwh = 0.7694` (`19:00`), `lowest_hour_avg_kwh = 0.2418` (`04:00`), `single_meter_max_kwh = 18.139`, `critical_days_count = 128` (`>= 0.85 kWh`), `elevated_days_count = 86` (`0.65 kWh`).

### 2.7 Analysis Tab 3 — Model Insights & Benchmarks (`model-insights.html` + `js/model-insights.js`)
- **IDs / Selectors:** `#mi-mae-chart`, `#mi-rmse-chart`, `#mi-r2-chart`, `#mi-feat-chart`, `#mi-corr-chart`, `#mi-scatter-chart`, `#mi-hist-chart`
- **API Calls:** `GET /analytics/model-insights`
- **Live Snapshot Values:** `5` validation rows (`LightGBM` R² `0.5678`, Peak WAPE `7.40%`), `4` test rows (`LightGBM + Hour Calibration` MAE `0.2427`, RMSE `0.4571`, R² `0.6024`, Group WAPE `7.08%`, Peak WAPE `5.74%`).

### 2.8 Reports Tab 1 — Exportable Reports (`reports.html` + `js/reports.js`)
- **IDs / Selectors:** `#print-report-btn`, `#reports-export-list`, `[data-export-key]`
- **API Calls:** `GET /analytics/overview`, `GET /analytics/model-insights`, `GET /analytics/peak-load`, `GET /predictions/history?limit=500`, `GET /api/reports/capacity-plan`
- **Notable Hardcode Found:** Line 40 says `"9 benchmark rows"` even though count is `validation_leaderboard.length + test_benchmark.length` (`5 + 4 = 9`); will compute dynamically in Phase 3.

### 2.9 Reports Tab 2 — Prediction History (`history.html` + `js/history.js`)
- **IDs / Selectors:** `#hist-search-input`, `#hist-search-btn`, `#hist-peak-cb`, `#hist-export-btn`, `#hist-clear-btn`, `#hist-confirm-clear-btn`, `#hist-cancel-clear-btn`, `#hist-tbody`, `#edit-actual-input`, `[data-edit-actual]`, `[data-save-actual]`, `[data-cancel-actual]`, `[data-delete-pred]`, `#hist-prev-btn`, `#hist-next-btn`, `#history-accuracy-chart`
- **API Calls:** `GET /predictions/history` (`2` stored records), `PATCH /predictions/history/{id}/actual`, `DELETE /predictions/history/{id}`, `DELETE /predictions/history`

### 2.10 Reports Tab 3 — About / Architecture (`about.html` + `js/about.js`)
- **IDs / Selectors:** `#page-root` only (static documentation).
