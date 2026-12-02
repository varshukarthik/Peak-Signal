# Addendum v3 Audit Report: Predict Demand / Day-Ahead Forecast (`forecast.html` + `js/forecast.js`)

- **Date:** 2026-12-02
- **Scope Modified:**
  - `frontend-vanilla/js/forecast.js` (Addendum v3 Manager UX dual Simple/Detailed compliance, `0` hardcoded hex literals)
  - `audit/forecast.md` (this report)
- **Untouched Shared/Backend Files:** `tokens.css`, `style.css`, `common.js`, `charts.js`, `api.js`, `forecast.html`, and all backend/model/data files remain untouched.

---

## 1. Preserved IDs, Selectors & Workflows

All original DOM IDs, 14 input `name` attributes, `data-*` attributes, preset loading, payload conversion/validation, and role-gating hooks were verified and preserved:

- **Presets & reset:** `#presets-grid`, `button[data-preset-idx]` (`aria-pressed` synced), `#reset-forecast-btn`.
- **Form & all 14 input `name` fields (`#forecast-form`):**
  - Step 1 (`Which home?`): `acorn_group` (`Affluent` / `Comfortable`) alongside sample meter `MAC000010` context.
  - Step 2 (`Which day and hour?`): `dayofweek`, `hour` (clean `am`/`pm` select e.g. `6 pm (18:00)`), `is_weekend` (hidden synced `#is-weekend-input` + read-only `#is-weekend-display` badge).
  - Step 3 (`What is the weather like?`): `temp`, `humidity` (`0–100%` integer UI displayed to the user and divided by `100` to `[0..1]` when reading/submitting payload), plus quick weather cards (`[data-weather-preset]` for **Normal**, **Cold**, **Hot**, **Rainy**).
  - Progressive disclosure (`#forecast-advanced-panel`): `<details id="forecast-advanced-panel" class="help-card">` collapsed in Simple mode and `open` in Detailed mode containing `lag_24`, `lag_48`, `lag_168`, `rolling_mean_24`, `apparent_temp`, `holiday`, `is_tou`, and `price_band`.
- **Actions & output:** `#predict-preview-btn` (`type="submit"`, primary CTA), `#predict-save-btn` (`type="button"`, secondary CTA with `[data-write-action]`), `#forecast-compare-chart`, `#forecast-table-toggle` (`"Show as table"` / `"Show as chart"`).
- **API & role gating:** `getSamplePresets()`, `predictDemand(payload, { saveHistory, source: "live_forecast" })`, `initAppShell(() => applyRolePermissions(), handleShellRefresh)`, `applyRolePermissions()`, and `showActionConfirmation(...)` after saving.

---

## 2. Addendum v3 Dual-View UX, Computed Captions & Validation

- **Header, Help & Provenance:** Uses `buildPageHeaderHtml({ pageFile: "forecast.html" })` at top and `buildPageHelpDetailsHtml("forecast.html")` + `createProvenanceFooterHtml(...)` at bottom.
- **Demo-Data Honesty:** Preset card labels 2013 data honestly as `"Sample test hours (December 2013)"` (Simple) / `"Benchmark household presets"` (Detailed), referencing `"December 2013 test hour"` (never `"tomorrow"` or `"tonight"`). Reset button uses `"Reset to normal"` (Simple) / `"Reset to baseline"` (Detailed).
- **Single Primary CTA & Safe Save Confirmation:**
  - `#predict-preview-btn` (`btn-primary`): `"Check expected use"` (Simple) / `"Preview prediction"` (Detailed).
  - `#predict-save-btn` (`btn-secondary`, `[data-write-action]`): `"Save this forecast"` (Simple) / `"Save to audit log"` (Detailed). Saving invokes `showActionConfirmation({ message: "Saved forecast to log.", nextLabel: "Find it under Reports > Saved log", nextHref: "history.html" })`.
- **Friendly Plain-English Validation:** Validates empty/non-numeric fields, negative lags, temperature range (`-25` to `45` °C), hour (`0–23`), and humidity (`0–100%`, returning `"Humidity should be between 0% and 100%. Try 75%."`) before calling the API, while wrapping API/network failures through `formatFriendlyError(err)`.
- **Auto-Preview & Plain-English Result Card:**
  - `initForecastPage()` runs a read-only `predictDemand(..., { saveHistory: false })` on initial load alongside `getSamplePresets()` so the Result Card is populated immediately above the fold without polluting the audit log.
  - Leads with `"Expected use: {kwh} kilowatt-hours (kWh) at {hourWord}, which is {busier/quieter/about normal} compared to the 24-hour average."`, paired with a `Quiet / Normal / Busy / Very busy` icon+text badge via `classifyHourlyBand(...)` + `createStatusBadge(...)`, and a dynamically computed `"What does this mean?"` plain explanation card.
  - Simple mode shows `<= 4` headline numbers above the chart/table; Detailed mode reveals raw LightGBM output, October hour calibration, and the calibration breakdown directly.
  - Dynamically computes `.chart-caption` (`buildComparisonCaption`) and supports `"Show as table"` (`#forecast-table-toggle`) alongside `#forecast-compare-chart` using `getClarityTokens()` and `getBaseChartOptions()` (`>= 13px` fonts).

---

## 3. Glossary Tooltips Added (`createGlossaryTip`)

- `MAC` — Sample test hours / Benchmark presets subtitle on first mention of `MAC000010`.
- `held-out` — Benchmark presets subtitle in Detailed view.
- `ACORN` — Step 1 `Household type` / `ACORN segment` label.
- `lag` — `Yesterday same hour (kWh)` / `Lag 24h` label inside `#forecast-advanced-panel`.
- `ToU` — `Time-based price plan` / `Tariff contract` label inside `#forecast-advanced-panel`.
- `calibration` — `October hour calibration` label in Detailed mode Result Card.

---

## 4. Shared Requests

- None. Existing helpers in `common.js`, `charts.js`, `api.js`, `style.css`, and `tokens.css` covered all requirements for `forecast.js`.

---

## 5. Checks Run

| Check | Command | Result |
|---|---|---|
| JS syntax check | `node --check frontend-vanilla/js/forecast.js` | **PASS** (exit code `0`) |
| Hex literal scan (`#[0-9a-fA-F]{3,8}\b`) | Python regex check on `frontend-vanilla/js/forecast.js` | **PASS** (`HEX_COUNT: 0 []`) |
| Inline UI font size scan (`font-size:\s*(\d+)px`) | Python regex check on `frontend-vanilla/js/forecast.js` | **PASS** (`FONT_SIZES: [13, 14, 15, 17, 32]`, `MIN_OK: True`) |
| Preserved form names, DOM IDs, attrs & helpers | Python string check on `frontend-vanilla/js/forecast.js` | **PASS** (all 14 `name` attrs, 9 DOM IDs, 3 `data-*` attrs, and 9 required shared helpers present) |
