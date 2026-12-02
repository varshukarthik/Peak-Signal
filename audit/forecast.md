# Phase 3 Audit Report: Day-Ahead Forecast (`forecast.html` + `js/forecast.js`)

- **Date:** 2026-12-02
- **Scope Modified:**
  - `frontend-vanilla/js/forecast.js` (Clarity UI restyling, `0` hardcoded hex literals)
  - `audit/forecast.md` (this report)
- **Untouched Shared/Backend Files:** `tokens.css`, `style.css`, `common.js`, `charts.js`, `api.js`, `forecast.html`, and all backend/model/data files remain untouched.

---

## 1. Preserved IDs, Selectors & Workflows

All original DOM IDs, form `name` attributes, `data-*` attributes, preset loading, payload validation, and role gating hooks were verified and preserved:

- **Presets & reset:** `#presets-grid`, `button[data-preset-idx]` (`aria-pressed` synced to active preset), `#reset-forecast-btn`.
- **Form & 14 input `name` fields (`#forecast-form`):**
  - Lagged smart-meter demand: `lag_24`, `lag_48`, `lag_168`, `rolling_mean_24`.
  - Weather conditions: `temp`, `apparent_temp`, `humidity`.
  - Schedule & household profile: `hour`, `dayofweek`, `is_weekend` (hidden synced `#is-weekend-input` + read-only `#is-weekend-display`), `holiday`, `is_tou`, `price_band`, `acorn_group`.
- **Actions & output:** `#predict-preview-btn` (`type="submit"`), `#predict-save-btn` (`type="button"`, `[data-write-action]`), `#forecast-compare-chart`.
- **API & role gating:** `getSamplePresets()`, `predictDemand(payload, { saveHistory, source: "live_forecast" })`, `initAppShell(() => applyRolePermissions(), initForecastPage)`, and `applyRolePermissions()`.

---

## 2. Clarity Restyling, Computed Captions & Section D Rules

- **Header & above-the-fold layout (`1280x720`):** Compacted page header into `.hero-row` (`h1.hero-title` + single-line `p.hero-sub`), arranged weather inputs into `.grid-3`, and kept form groups tight so presets, primary form, and result card sit cleanly in view.
- **Form grouping & typography (`buildForecastFormCard`):**
  - Grouped the 14 inputs using `createFormGroupHtml` and `createFormFieldHtml` into `"Lagged smart-meter demand"`, `"Weather conditions"`, and `"Schedule & household profile"`.
  - Removed `.font-mono` from all `<input>` fields; used `.input-control.tabular-nums` on numeric inputs and `.mono-id` / `.mono-ts` strictly on `MAC000010` and preset timestamps.
  - Kept all inline UI font sizes `>= 13px` (`13px`, `14px`, `34px`).
- **Auto-derived weekend flag (Section D):**
  - Added `deriveIsWeekend(dayofweek)` (`5` or `6` -> `1`, else `0`), synced automatically on preset selection, `select[name="dayofweek"]` `change` events, and `readFormInputs()`.
  - Rendered as a read-only `#is-weekend-display` (`Weekday (0)` / `Weekend (1)`) paired with hidden `<input name="is_weekend" id="is-weekend-input">` so all 14 payload fields submit identically to `POST /predict`.
- **Label standardization:**
  - `#reset-forecast-btn`: `"Reset to baseline"`
  - `#predict-preview-btn`: `"Preview only"`
  - `#predict-save-btn`: `"Run and save to audit log"`
  - Persistence notice: `"Saved to audit log (entry #<id>)."`
- **Result panel (`buildForecastResultCard`) & comparison chart (`renderComparisonChart`):**
  - Reuses `classifyDemand(pred, 0.65, 0.85)` mapped to `createStatusBadge(cat.status, "${cat.status} (${cat.label})")` (`Good` / `Watch` / `Poor` icon + word) alongside `UK peak (17:00-19:00)` / `Off-peak hour` badge.
  - Displays raw LightGBM output, October hour calibration adjustment, and explicit calibration breakdown line.
  - Computes live comparison delta vs `lag_24` (`%` and `kWh` `"vs same hour yesterday"`).
  - Replaced legacy purple chart colors with `getClarityTokens()` (`t.actual` for lags, `t.baseline` for 24h mean, `t.forecast` for calibrated forecast, `t.compare` for preset benchmark actual when active).
  - Configured `getBaseChartOptions` with `yTitle: "Demand (kWh)"`, `clarityDirectLabelsPlugin` bar value labels, custom `createChartLegendHtml`, and dynamically computed `.chart-caption` via `buildComparisonCaption(...)`.
- **Empty state & provenance:** Uses `createEmptyStateHtml(...)` before execution and `createProvenanceFooterHtml(...)` at the bottom of the page.

---

## 3. Glossary Tooltips Added (`createGlossaryTip`)

- `calibration` — Hero subtitle on first mention (`October seasonal calibration`).
- `lag` — `Lag 24h (yesterday, kWh)` field label.
- `ToU` — `Tariff contract` field label.
- `ACORN` — `ACORN segment` field label.

---

## 4. Shared Requests

- None. Existing `tokens.css`, `style.css`, `common.js`, `charts.js`, and `api.js` helpers covered all requirements for `forecast.js`.

---

## 5. Checks Run

| Check | Command | Result |
|---|---|---|
| JS syntax check | `node --check frontend-vanilla/js/forecast.js` | **PASS** (exit code `0`) |
| Hex literal scan (`#[0-9a-fA-F]{3,8}\b`) | Python regex check on `frontend-vanilla/js/forecast.js` | **PASS** (`HEX_COUNT: 0 []`) |
| Inline UI font size scan (`font-size:\s*(\d+)px`) | Python regex check on `frontend-vanilla/js/forecast.js` | **PASS** (`FONT_SIZES: [13, 14, 34]`) |
| Preserved form names & DOM IDs check | Python regex check on `frontend-vanilla/js/forecast.js` | **PASS** (all 14 input `name` attrs & all 8 DOM IDs present) |
