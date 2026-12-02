# Phase 3 Audit Report: Simulator (`frontend-vanilla/js/simulator.js`)

- **Date:** 2026-12-02
- **File Modified:** `frontend-vanilla/js/simulator.js`
- **Shared Files Modified:** None (`style.css`, `tokens.css`, `common.js`, `charts.js`, `api.js`, `simulator.html`, and all backend/model/data files untouched)

---

## 1. Preserved IDs, Selectors, Handlers & API Calls

- **DOM IDs preserved (`25 / 25`):**
  - Sliders & counterfactual comparison: `#match-baseline-btn`, `#sim-temp-val`, `#sim-temp-range`, `#sim-lag-val`, `#sim-lag-range`, `#sim-tou-select`, `#sim-band-select`, `#run-slider-sim-btn`, `#sim-slider-chart`
  - Scenario presets & inputs: `#scen-presets-grid`, `#scen-name-input`, `#scen-hour-input`, `#scen-temp`, `#scen-hum`, `#scen-fest-name`, `#scen-fest-pct`, `#scen-alt-cap`, `#scen-red-pct`, `#scen-scale-add`, `#run-scen-preview-btn`, `#run-scen-save-btn`, `#scen-result-chart`
  - Audit log & pagination: `#scen-history-list`, `#scen-prev-btn`, `#scen-next-btn`
- **`data-*` attributes preserved:**
  - `data-scen-type` (rendered via `createScenarioCardHtml({ attrName: "data-scen-type", attrVal: p.type, ... })`)
  - `data-toggle-run` (expand/collapse details row in `#scen-history-list`)
  - `data-delete-run` (Planner-gated delete action in `#scen-history-list`)
  - `data-write-action` (on `#run-scen-save-btn` and `[data-delete-run]` buttons, enforced by `applyRolePermissions()` / `isPlannerRole()`)
- **API calls preserved & extended cleanly:**
  - `predictDemand(BASELINE_SIM, { saveHistory: false, source: "simulator" })` and `predictDemand(simState.modified, { saveHistory: false, source: "simulator" })` for hour-18 counterfactual metrics
  - `predictBatch(buildHourlyBatchRecords(...))` (`POST /predict/batch`) to generate genuine 24-hour (`00:00-23:00`) baseline vs. modified/scenario curves without writing to prediction history
  - `runScenario(payload)` (`POST /api/scenarios/run`) for preview (`save_to_history: false`) and audit log save (`save_to_history: true`)
  - `getScenarioHistory(10, offset)` (`GET /api/scenarios/history`) and `deleteScenarioRun(id)` (`DELETE /api/scenarios/history/{id}`)
- **Preset & state preservation:**
  - All 10 `SCENARIO_PRESETS` (`normal`, `rainy`, `hot`, `cold`, `festival`, `weekend`, `custom`, `capacity`, `reduction`, `scaling`) and their `manual` flags + `"Manual planner adjustment (not ML)"` labels remain intact.
  - Added `syncScenarioInputsToState()` before preset changes, detail toggles, and execution so typed scenario names/hours/overrides are retained across re-renders.

---

## 2. Mandatory Text Renames & Clarity UI Structure

- `"Run & Save to MySQL Ledger"` &rarr; `"Run and save to audit log"` (`#run-scen-save-btn`)
- `"Preview Scenario (No Save)"` &rarr; `"Preview only"` (`#run-scen-preview-btn`)
- `"Match Baseline"` &rarr; `"Reset to baseline"` (`#match-baseline-btn`)
- **Reusable builders used:**
  - `createScenarioCardHtml` for all 10 scenario presets (`createStatusBadge("Forecast", "ML model")` vs `createStatusBadge("Manual", "Manual (not ML)")`)
  - `createFormGroupHtml` & `createFormFieldHtml` for counterfactual slider groups (`"Weather & prior-day load"`, `"Tariff & price band"`) and `"Scenario parameters"`
  - `createChartLegendHtml` for both 24-hour charts
  - `createStatusBadge` with `<70% Good / 70-85% Watch / >85% Poor` (`getUtilizationEval`) on scenario utilization outputs and audit log utilization cells
  - `createEmptyStateHtml` inside `#scen-history-list` when `simState.historyRuns.length === 0`
  - `createProvenanceFooterHtml` at the bottom of the page
- **Typography & layout:**
  - Removed all `font-mono` and `text-purple` classes; applied `.tabular-nums` on numeric tiles/inputs/cells and `.mono-ts` strictly on audit log timestamps (`formatTimestamp(run.created_at)`).
  - Compact hero header + 5/7 `grid-12` top row (`primary: true` on the 24-hour counterfactual chart card) sized to fit cleanly above the fold at `1280x720`.
  - All UI text `>= 13px`.

---

## 3. 24-Hour Charts & Computed Captions

1. **Counterfactual 24-hour chart (`#sim-slider-chart`):**
   - Series: `getDatasetStyle("baseline")` (`"Baseline ML (kWh)"`, shortLabel `"Baseline"`) and `getDatasetStyle("forecast")` (`"Modified counterfactual (kWh)"`, shortLabel `"Modified"`).
   - Options: `getBaseChartOptions({ yTitle: "Demand (kWh)", xMaxTicks: 8, showLegend: false, topPad: 26, rightPad: 76, ukPeakBand: { enabled: true, label: "UK peak" }, directLabels: { enabled: true, lineLabels: true } })`.
   - Computed `.chart-caption` (`compute24hPeakCaption`): dynamically locates the 24-hour peak hour for both curves, reports peak value and delta (`kWh` and `%`), and reports the `17:00-19:00` UK peak window mean shift.
2. **Named scenario 24-hour chart (`#scen-result-chart`):**
   - Series: `getDatasetStyle("baseline")` (`"Baseline ML (kWh)"`) and `getDatasetStyle("forecast")` (`"Scenario ML forecast (kWh)"` or `"Scenario adjustment (kWh)"`).
   - Same `ukPeakBand` (`"UK peak"`), `clarityDirectLabelsPlugin`, `createChartLegendHtml`, and `yTitle: "Demand (kWh)"`.
   - Computed `.chart-caption`: dynamically computes peak hour, kWh & `%` delta, UK peak mean change, plus evaluated portfolio utilization (`Good`/`Watch`/`Poor`) and remaining headroom (`kW`).

---

## 4. Glossary Tooltips Added (`createGlossaryTip`)

- `lag`: `"Prior 24h consumption lag"` label in `buildSlidersCard()`
- `ToU`: `"Tariff structure"` field label in `buildSlidersCard()`
- `calibration`: `"24-hour baseline vs. modified counterfactual"` card subtitle in `buildSliderOutcomeCard()`
- `coincident peak`: `"Planner scenario presets & audit runs"` card subtitle in `buildScenarioSelectorCard()`
- `headroom`: `"Planner scenario presets & audit runs"` card subtitle in `buildScenarioSelectorCard()`

---

## 5. Shared Requests

None. All required styles, tokens, chart plugins, and component builders (`createScenarioCardHtml`, `createFormGroupHtml`, `createFormFieldHtml`, `createChartLegendHtml`, `createStatusBadge`, `createEmptyStateHtml`, `createGlossaryTip`, `createProvenanceFooterHtml`) were available in `css/tokens.css`, `css/style.css`, `js/charts.js`, and `js/common.js`.

---

## 6. Checks Run

- `node --check frontend-vanilla/js/simulator.js` &rarr; **PASS** (exit code `0`)
- Python regex hex check (`#[0-9a-fA-F]{3,8}` in `frontend-vanilla/js/simulator.js`) &rarr; **`hexes: []` (0 hardcoded hexes)**
- Python class/font check: `font-mono: False`, `text-purple: False`, `small-px (<13px): []`
- Python preservation check across all 25 IDs, 4 `data-*` attributes, and 4 required text strings &rarr; **`missing_ids: []`, `missing_attrs: []`, `missing_texts: []`**
