# Addendum v3 Manager UX & Phase 3 Audit Report: Simulator (`frontend-vanilla/js/simulator.js`)

- **Date:** 2026-12-02
- **File Modified:** `frontend-vanilla/js/simulator.js`
- **Shared Files Modified:** None (`style.css`, `tokens.css`, `common.js`, `charts.js`, `api.js`, `simulator.html`, and all backend/model/data files untouched)

---

## 1. Preserved IDs, Selectors, Handlers & API Calls

- **DOM IDs preserved (`26 / 26` + new Addendum v3 hooks):**
  - Sliders & counterfactual comparison: `#match-baseline-btn`, `#sim-temp-val`, `#sim-temp-range`, `#sim-lag-val`, `#sim-lag-range`, `#sim-tou-select`, `#sim-band-select`, `#run-slider-sim-btn`, `#sim-slider-chart`, `#custom-sliders-details`, `#slider-table-toggle`
  - Scenario presets & inputs: `#scen-presets-grid`, `#more-situations-details`, `#scen-name-input`, `#scen-hour-input`, `#scen-temp`, `#scen-hum`, `#scen-fest-name`, `#scen-fest-pct`, `#scen-alt-cap`, `#scen-red-pct`, `#scen-scale-add`, `#run-scen-preview-btn`, `#run-scen-save-btn`, `#scen-result-chart`, `#scen-table-toggle`
  - Saved plans & pagination: `#scen-audit-log`, `#scen-history-list`, `#scen-prev-btn`, `#scen-next-btn`
- **`data-*` attributes preserved:**
  - `data-scen-type` on all 10 situation/preset cards (`normal`, `rainy`, `hot`, `cold`, `festival`, `weekend`, `custom`, `capacity`, `reduction`, `scaling`)
  - `data-toggle-run` (expand/collapse details row in `#scen-history-list`)
  - `data-delete-run` (Planner-gated delete action in `#scen-history-list`)
  - `data-write-action` (on `#run-scen-save-btn` and `[data-delete-run]`, enforced by `applyRolePermissions()`)
- **API calls preserved:**
  - `predictDemand` (`POST /predict?save_history=false`) and `predictBatch` (`POST /predict/batch`) for counterfactual 24-hour curves
  - `runScenario` (`POST /api/scenarios/run`) for read-only previews and saving plans
  - `getScenarioHistory` (`GET /api/scenarios/history`) and `deleteScenarioRun` (`DELETE /api/scenarios/history/{id}`)
  - `getPortfolio` (`GET /api/portfolio`) for portfolio household scope fallback

---

## 2. Addendum v3 Dual View (`isSimpleMode()`), Situation Cards & Button Renames

- **Header, Help & Footer:**
  - Top: `buildPageHeaderHtml({ pageFile: "simulator.html" })`
  - Bottom: `buildPageHelpDetailsHtml("simulator.html")` + `createProvenanceFooterHtml(...)`
- **4 Prominent Situation Cards + Collapsible Controls:**
  - Top grid prominently displays **Normal**, **Rainy**, **Heatwave**, **Cold** (`PRIMARY_SCENARIO_TYPES`); tapping any of the 4 cards updates inputs and runs an immediate read-only preview (`executeNamedScenario(false, true)`).
  - Remaining 6 presets (`festival`, `weekend`, `custom`, `capacity`, `reduction`, `scaling`) live in `<details class="help-card" id="more-situations-details">` (collapsed in Simple view unless an advanced preset is active; open in Detailed view).
  - Counterfactual sensitivity sliders & `#sim-slider-chart` live in `<details class="help-card" id="custom-sliders-details" ${isSimpleMode() ? "" : "open"}>`, re-rendering `#sim-slider-chart` on `toggle` so the canvas sizes cleanly when opened in Simple mode.
- **Simple vs. Detailed Terminology & Button Hierarchy:**
  - Method badges (`getModelTypeLabel`): `"Computer forecast"` / `"Rule-of-thumb estimate"` (Simple) vs `"ML model"` / `"Manual (not ML)"` (Detailed) across situation cards, result verdict, and saved plans table.
  - `#run-scen-preview-btn` (`btn-primary`): `"Test this what-if"` (Simple) / `"Preview only"` (Detailed).
  - `#run-scen-save-btn` (`btn-secondary`, `[data-write-action]`): `"Save this plan"` (Simple) / `"Run and save to audit log"` (Detailed).
  - `#match-baseline-btn`: `"Reset to normal"` (Simple) / `"Reset to baseline"` (Detailed).

---

## 3. Result Verdict, Capacity Status Rule & Table Toggles

- **Plain-Sentence Verdict (`buildScenarioVerdict`):**
  - Leads the scenario result with a plain summary (e.g., `"In a heatwave, evening use goes up by 0.14 kWh (from 0.87 kWh to 1.01 kWh)."`) paired with a direction status badge (`↑ Up`, `↓ Down`, `Same`).
  - Headline KPI tiles stay at 4 tiles (`<= 6` headline numbers visible without scrolling/expanding in Simple view).
- **Shared Capacity Status Rule (`evaluateCapacityStatus`):**
  - Replaced all legacy `70/85%` logic (`getUtilizationEval` removed) with `evaluateCapacityStatus(peakKw, limitKw)` (`<80% OK`, `80-100% Getting close`, `>100% Over limit`) on both the live scenario result and every row in `#scen-audit-log`.
- **24-Hour Chart & Accessible Table Toggles:**
  - Added `"Show as table"` / `"Show as chart"` toggle (`#scen-table-toggle`) alongside `#scen-result-chart` (and `#slider-table-toggle` alongside `#sim-slider-chart`), rendering `<table>` with `<caption>` and `<th scope="col">`.
  - Both 24-hour charts use `getDatasetStyle("baseline")` / `getDatasetStyle("forecast")`, `ukPeakBand` (`"UK peak"`), `clarityDirectLabelsPlugin`, `createChartLegendHtml`, and computed `.chart-caption` (`compute24hPeakCaption`).

---

## 4. Safe Actions, Saved Plans Scope & Friendly Errors

- **Save confirmation (`executeNamedScenario(true)`):**
  - Calls `showActionConfirmation({ message: \`Saved plan "\${name}".\`, nextLabel: "See saved plans below", nextHref: "#scen-audit-log" })`.
- **Delete confirmation (`[data-delete-run]`):**
  - Removed `window.confirm()`; awaits `confirmPlainAction({ title: "Delete saved plan?", message: \`Delete saved plan "\${name}"? This cannot be undone.\`, confirmLabel: "Yes, delete plan" })` before calling `deleteScenarioRun(id)` (no fake undo).
- **Saved plans table (`#scen-audit-log`):**
  - Displays tested capacity limit (`kW`), household scope, and target hour via `formatRunScopeText(run)`, uses `createEmptyStateHtml` for empty lists, and routes all API errors through `formatFriendlyError()`.

---

## 5. Glossary Tooltips Added (`createGlossaryTip`)

- `headroom` and `coincident peak`: Scenario card subtitle (`buildScenarioSelectorCard`)
- `calibration`: 24-hour counterfactual outcome card subtitle (`buildSliderOutcomeCard`)
- `lag`: Prior 24h consumption slider label (`buildSlidersCard`)
- `ToU`: Tariff structure selector label (`buildSlidersCard`)

---

## 6. Shared Requests

None.

---

## 7. Checks Run

- `node --check frontend-vanilla/js/simulator.js` &rarr; **PASS** (exit code `0`)
- Python regex hex check (`(?<!&)#[0-9a-fA-F]{3,8}` in `frontend-vanilla/js/simulator.js`) &rarr; **`hexes: []` (0 hardcoded hexes)**
- Python preservation, text, class, and font-size (`>= 13px`) check &rarr; **`missing_ids: []`, `missing_attrs: []`, `missing_funcs: []`, `missing_texts: []`, `small_px: []`, `bad_patterns: {'window_confirm': False, 'old_70_85': False, 'font_mono': False, 'text_purple': False}`**
