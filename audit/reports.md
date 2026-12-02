# Phase 3 Audit Report: Reports, History & About (`reports.js`, `history.js`, `about.js`)

- **Date:** 2026-12-02
- **Files Modified / Created:**
  - `frontend-vanilla/js/reports.js` — Clarity UI restyling (0 raw hexes)
  - `frontend-vanilla/js/history.js` — Clarity UI restyling + Scenario Audit Log table (0 raw hexes)
  - `frontend-vanilla/js/about.js` — Clarity UI restyling + Technical Glossary card from `GLOSSARY_TERMS` (0 raw hexes)
  - `audit/reports.md` — Phase 3 implementation & static verification log

---

## 1. Preserved IDs, Selectors, Attributes & Handlers

### `frontend-vanilla/js/reports.js`
- **State & Functions:** `reportsState`, `loadReportsPage`, `renderReportsPage`, `buildCapacityBriefHtml`, `bindReportEvents`, `handleCsvExport`
- **IDs / Selectors:** `#print-report-btn` (`no-print`, triggers `window.print()`), `#reports-export-list`, `button[data-export-key="capacity|history|hourly|eval|peak"]`, `.print-card` on cards
- **API Calls:** `getOverviewAnalytics()`, `getModelInsights()`, `getPeakLoadAnalytics({ elevated_threshold: 0.65, critical_threshold: 0.85 })`, `getPredictionHistory({ limit: 500 })`, `getCapacityPlanningReport().catch(() => null)`
- **Exports & Permissions:** `downloadCsv(...)` for all 5 keys (`capacity`, `history`, `hourly`, `eval`, `peak`); `applyRolePermissions()` invoked after render

### `frontend-vanilla/js/history.js`
- **State & Functions:** `historyState`, `loadHistoryPage`, `renderHistoryPage`, `buildToolbarCardHtml`, `buildLedgerTableCard`, `bindHistoryEvents`, `handleTableAction`, `renderHistoryChart`
- **IDs / Selectors:** `#hist-search-input` (non-monospace `.input-control`), `#hist-search-btn`, `#hist-peak-cb`, `#hist-export-btn`, `#hist-clear-btn`, `#hist-confirm-clear-btn`, `#hist-cancel-clear-btn`, `#hist-tbody`, `#edit-actual-input` (non-monospace `.input-control.tabular-nums`), `[data-edit-actual]`, `[data-save-actual]`, `[data-cancel-actual]`, `[data-delete-pred]`, `#hist-prev-btn`, `#hist-next-btn`, `#history-accuracy-chart`
- **Added Scenario Audit Log Selectors:** `#scen-audit-tbody`, `[data-delete-scen]`, `#scen-audit-prev-btn`, `#scen-audit-next-btn`
- **API Calls:** `getPredictionHistory(...)`, `getScenarioHistory(...)`, `updatePredictionActual(id, val)`, `deletePredictionRecord(id)`, `clearPredictionHistory()`, `deleteScenarioRun(id)`
- **Permissions:** All write controls retain `data-write-action`, are gated by `isPlannerRole()`, and refresh cleanly via `applyRolePermissions()` and role-switch re-render

### `frontend-vanilla/js/about.js`
- **Functions:** `renderAboutPage`, `renderGlossaryGridHtml`
- **IDs / Selectors:** `#page-root`
- **Permissions:** `applyRolePermissions()` invoked after render

---

## 2. Clarity Restyling, Data Integrity & Computed Captions

- **Reports (`reports.js`):**
  - Replaced hardcoded row counts (`"9 benchmark rows"`, `"30 winter days"`) with dynamically computed counts from `insights.validation_leaderboard.length + insights.test_benchmark.length`, `peakLoad.daily_peaks_recent.length`, and `overview.hourly_distribution.length`.
  - Added 4 computed summary insight tiles (`computeReportInsightTiles()`): portfolio coincident peak + utilisation evaluation, diurnal peak vs. overnight low ratio, best held-out Nov-Dec peak WAPE + R² + MAE, and audit log count + peak stress days.
  - Residential Portfolio Capacity Planning Brief (`Option C`) evaluates utilisation against `<70% Good / 70-85% Watch / >85% Poor` using `createStatusBadge(...)` (icon + word) and a token-colored `.progress-fill` bar.
  - Enforced `.tabular-nums` on numbers, `.mono-id` on household MAC IDs, `.mono-ts` on `cap.generated_at`, and `createProvenanceFooterHtml(...)`.
- **History (`history.js`):**
  - Removed hardcoded purple (`#5E2AE5`) and green (`#15803D`) chart colors; `#history-accuracy-chart` now uses `getDatasetStyle("actual")` (Observed actual, solid navy) and `getDatasetStyle("forecast")` (Predicted, dashed orange) with `getBaseChartOptions(...)`, `createChartLegendHtml(...)`, and a dynamically computed `<p class="chart-caption">` (`computeHistoryChartCaption(withActual)`).
  - Applied `classifyDemand(kwh, 0.65, 0.85)` -> `createStatusBadge(status)` (`Good`/`Watch`/`Poor`) to both Prediction Audit Log rows and Scenario Audit Log rows.
  - Applied `.mono-ts` to timestamps, `.mono-id` when MAC IDs are present, `.tabular-nums` to numeric columns, and non-monospace `.input-control` on search and inline actual-kWh edit inputs.
  - Added `createEmptyStateHtml(...)` for empty prediction filters/results and empty scenario logs, plus `createProvenanceFooterHtml(...)`.
- **About (`about.js`):**
  - Replaced legacy purple/12px styling with neutral metric tiles summarizing the dataset (`180` UKPN / UCI households, `1,576,800` hourly readings, `Jan–Oct 2013` train & October hourly residual calibration, `Nov–Dec 2013` held-out test with `5.74%` peak WAPE).
  - Added a Technical Glossary card (`renderGlossaryGridHtml()`) rendering all 9 terms from `GLOSSARY_TERMS` in `common.js` (`lag`, `ToU`, `ACORN`, `coincident peak`, `headroom`, `WAPE`, `MAC`, `calibration`, `held-out`).
  - Added `createProvenanceFooterHtml(...)`.

---

## 3. Glossary Tooltips Added (`createGlossaryTip`)

- **`reports.js`:** `coincident peak`, `headroom`, `held-out`, `WAPE`
- **`history.js`:** `ACORN`, `ToU`, `calibration`
- **`about.js`:** `MAC`, `calibration`, `held-out`, `WAPE`, `lag`, `coincident peak`, `headroom`, `ToU`, `ACORN` (plus full Technical Glossary card covering all 9 `GLOSSARY_TERMS` entries)

---

## 4. Shared Requests

None. All required Clarity tokens, badge variants, chart helpers, empty-state helpers, glossary tooltips, and provenance footer builders were already available in `tokens.css`, `style.css`, `charts.js`, and `common.js`.

---

## 5. Verification Checks Run

- `node --check frontend-vanilla/js/reports.js` -> **PASS** (exit code `0`)
- `node --check frontend-vanilla/js/history.js` -> **PASS** (exit code `0`)
- `node --check frontend-vanilla/js/about.js` -> **PASS** (exit code `0`)
- Regex scan across `reports.js`, `history.js`, `about.js`:
  - Hardcoded hex literals (`#[0-9a-fA-F]{3,8}\b`): `0` matches (`[]`)
  - Inline `<13px` font sizes (`font-size:\s*(?:[0-9]|1[0-2])px`): `0` matches (`[]`)
  - Legacy purple/violet/indigo terms: `0` matches (`[]`)
