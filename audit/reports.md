# Phase 3 / Addendum v3 Audit Report: Reports, Saved Log & How It Works (`reports.js`, `history.js`, `about.js`)

- **Date:** 2026-12-02
- **Files Modified:**
  - `frontend-vanilla/js/reports.js` — Addendum v3 Manager UX (Simple & Detailed dual view, `evaluateCapacityStatus`, `#create-report-btn`, collapsible CSV & extra metrics, 0 raw hexes)
  - `frontend-vanilla/js/history.js` — Addendum v3 Manager UX (Simple & Detailed dual view, `confirmPlainAction` safe delete modals, `showActionConfirmation`, `"Show as table"` toggle on `#history-accuracy-chart`, friendly empty states, 0 raw hexes)
  - `frontend-vanilla/js/about.js` — Addendum v3 Manager UX (`buildKwVsKwhCardHtml()`, Plain-language Simple ↔ Technical dictionary table, Demo data notice, Detailed technical methodology & glossary, 0 raw hexes)
  - `audit/reports.md` — Updated verification & audit log

---

## 1. Preserved IDs, Selectors, Attributes & Handlers

### `frontend-vanilla/js/reports.js`
- **State & Functions:** `reportsState`, `loadReportsPage`, `renderReportsPage`, `buildCapacityBriefHtml`, `bindReportEvents`, `handleCsvExport`, `computeReportInsightTiles`, `getUtilizationEvaluation`
- **IDs / Selectors:**
  - `#create-report-btn` (primary filled button `"Create report"`, refreshes live data/preview and triggers `showActionConfirmation`)
  - `#print-report-btn` (`no-print`, secondary button `"Print or Save PDF"`, triggers `window.print()`)
  - `#reports-csv-details` (collapsible `<details>`, closed in Simple mode, `open` in Detailed mode)
  - `#reports-extra-metrics` (collapsible `<details>` for 4 extra insight tiles in Simple mode; rendered openly in Detailed mode)
  - `#reports-export-list`, `button[data-export-key="capacity|history|hourly|eval|peak"]`, `.print-card`
- **API Calls:** `getOverviewAnalytics()`, `getModelInsights()`, `getPeakLoadAnalytics({ elevated_threshold: 0.65, critical_threshold: 0.85 })`, `getPredictionHistory({ limit: 500 })`, `getCapacityPlanningReport().catch(() => null)`
- **Exports & Permissions:** `downloadCsv(...)` for all 5 keys (`capacity`, `history`, `hourly`, `eval`, `peak`); `applyRolePermissions()` invoked after render; `initAppShell(..., () => loadReportsPage(false))` re-renders on Simple/Detailed mode toggle.

### `frontend-vanilla/js/history.js`
- **State & Functions:** `historyState`, `loadHistoryPage`, `renderHistoryPage`, `buildToolbarCardHtml`, `buildLedgerTableCard`, `buildScenarioAuditCard`, `bindHistoryEvents`, `handleTableAction`, `renderHistoryChart`
- **IDs / Selectors:** `#hist-search-input` (non-monospace `.input-control`), `#hist-search-btn`, `#hist-peak-cb`, `#hist-export-btn`, `#hist-clear-btn`, `#hist-tbody`, `#edit-actual-input` (non-monospace `.input-control.tabular-nums`), `[data-edit-actual]`, `[data-save-actual]`, `[data-cancel-actual]`, `[data-delete-pred]` (plus `[data-delete-id]` on the same button), `#hist-prev-btn`, `#hist-next-btn`, `#hist-reset-filters-btn`, `#history-accuracy-chart`, `#history-chart-table-toggle`, `#scen-audit-tbody`, `[data-delete-scen]`, `#scen-audit-prev-btn`, `#scen-audit-next-btn`
- **API Calls:** `getPredictionHistory(...)`, `getScenarioHistory(...)`, `updatePredictionActual(id, val)`, `deletePredictionRecord(id)`, `clearPredictionHistory()`, `deleteScenarioRun(id)`
- **Safe Confirmations & Feedback:** All destructive SQLite deletes (`[data-delete-pred]`/`[data-delete-id]`, `#hist-clear-btn`, `[data-delete-scen]`) require explicit `await confirmPlainAction({ ..., confirmLabel: "Yes, delete", destructive: true })` (no `window.confirm()`, no fake undo). Successful deletes and actual recordings display `showActionConfirmation(...)`.
- **Permissions:** All write controls retain `data-write-action`, are gated by `isPlannerRole()`, and refresh cleanly via `applyRolePermissions()` and role/view-mode switching.

### `frontend-vanilla/js/about.js`
- **Functions:** `renderAboutPage`, `renderDictionaryTableHtml`, `renderGlossaryGridHtml`, `renderTechnicalDetailsHtml`
- **IDs / Selectors:** `#page-root`, `#about-technical-details` (`<details>` in Simple mode; expanded openly in Detailed mode)
- **Permissions:** `applyRolePermissions()` invoked after render; `initAppShell(..., renderAboutPage)` re-renders on Simple/Detailed toggle.

---

## 2. Addendum v3 Manager UX, Data Integrity & Accessibility

- **Shared Shell Integration:** All three pages use `buildPageHeaderHtml({ pageFile })`, `buildPageHelpDetailsHtml(...)`, and `createProvenanceFooterHtml(...)`.
- **Reports (`reports.js`):**
  - Leads with ONE primary filled button **"Create report"** (`#create-report-btn`) and secondary **"Print or Save PDF"** (`#print-report-btn`).
  - Meeting Preview evaluates capacity via shared `evaluateCapacityStatus(peakKw, limitKw)` (`<80% OK / 80-100% Getting close / >100% Over limit` — replaced legacy `70/85%` thresholds) and renders a plain verdict sentence (e.g., `"Your 60 homes use up to X kilowatts (kW) out of Y kilowatts (kW) (Getting close — Z kW spare)."`).
  - Simple mode shows 4 headline bold numbers above the fold (`<= 6` rule) and collapses `"More details: Extra CSV spreadsheet downloads"` and extra trial summary tiles in `<details>` (both open/expanded in Detailed mode).
  - Simple mode uses plain English (`"Household group"`, `"Meter ID"`, `"Average forecast error"`, `"kilowatts (kW)"`); Detailed mode retains full technical labels and `?` glossary tips. All tables include `<caption>` and `<th scope="col">`.
- **Saved log (`history.js`):**
  - `#history-accuracy-chart` includes a `"Show as table"` / `"Show as chart"` toggle (`#history-chart-table-toggle`) and a dynamic finding sentence (`computeHistoryChartCaption(withActual)`) in both modes.
  - Simple mode displays 4 KPI cards (`<= 6` headline numbers above the fold), translates `"Comfort / Flat"` → `"Household type / Standard rate"`, `"Predicted (kWh)"` → `"Expected use (kWh)"`, `"Actual (kWh)"` → `"Recorded use (kWh)"`, and displays `Quiet` / `Normal` / `Busy` / `Very busy` status badges in Simple mode vs `Good` / `Watch` / `Poor` in Detailed mode.
  - Friendly empty states use single-button CTAs: `"Run a forecast"` → `forecast.html`, `"Try a what-if"` → `simulator.html`, or `"Clear filters"` when filters are active. All tables include `<caption>` and `<th scope="col">`.
- **How it works (`about.js`):**
  - Prominently features `buildKwVsKwhCardHtml()` (`"What do kilowatts (kW) and kilowatt-hours (kWh) mean?"`), the `Demo data: December 2013 test period` notice, and the shared capacity rule (`<80% OK`, `80–100% Getting close`, `>100% Over limit`).
  - Includes a plain-language dictionary table (`<caption>` + `<th scope="col">`) mapping `Headroom ↔ Spare capacity`, `WAPE ↔ Average forecast error`, `Lag 24h ↔ Usage at this hour yesterday`, `ToU ↔ Time-based electricity price`, `ACORN ↔ Household type`, `MAC ID ↔ Meter ID`, `Held-out test window ↔ Test period the forecast hadn't seen`, `Portfolio ↔ My group of homes`, `Coincident peak ↔ Highest total use across all homes`, and `Residual calibration ↔ October evening-hour adjustment`.
  - Detailed mode renders full technical pipeline, leakage-prevention (`lag >= 24h`), `GLOSSARY_TERMS` grid, and system architecture cards openly; Simple mode nests them inside `<details id="about-technical-details">`.

---

## 3. Glossary Tooltips Added (`createGlossaryTip`)

- **`reports.js` (Detailed mode):** `MAC`, `ACORN`, `ToU`, `coincident peak`, `headroom`, `held-out`, `WAPE`
- **`history.js` (Detailed mode):** `ACORN`, `ToU`, `calibration`
- **`about.js` (Detailed technical cards + Glossary Grid):** `MAC`, `calibration`, `held-out`, `WAPE`, `lag`, `coincident peak`, `headroom`, `ToU`, `ACORN`

---

## 4. Shared Requests

None. All required Addendum v3 helpers (`isSimpleMode`, `tView`, `buildPageHeaderHtml`, `buildPageHelpDetailsHtml`, `buildKwVsKwhCardHtml`, `evaluateCapacityStatus`, `confirmPlainAction`, `showActionConfirmation`, `formatFriendlyError`, `createStatusBadge`, `createEmptyStateHtml`, `createProvenanceFooterHtml`) were already present in `frontend-vanilla/js/common.js`.

---

## 5. Verification Checks Run

- `node --check frontend-vanilla/js/reports.js` → **PASS** (exit code `0`)
- `node --check frontend-vanilla/js/history.js` → **PASS** (exit code `0`)
- `node --check frontend-vanilla/js/about.js` → **PASS** (exit code `0`)
- Regex scan across `reports.js`, `history.js`, `about.js`:
  - Hardcoded hex literals (`#[0-9a-fA-F]{3,8}\b`): `0` matches (`[]`)
  - Inline `<13px` font sizes (`font-size:\s*(?:[0-9]|1[0-2])px`): `0` matches (`[]`)
  - `window.confirm` calls: `0` matches (`[]`)
  - Legacy purple/violet/indigo terms: `0` matches (`[]`)
