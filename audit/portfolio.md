# Phase 3 + Addendum v3 Audit Report: My Homes / Household Portfolio (`portfolio.html` + `js/portfolio.js`)

- **Date:** 2026-12-02
- **Scope Modified:**
  - `frontend-vanilla/js/portfolio.js` (Addendum v3 Manager & Detailed dual-view UX, safe actions, real Undo, `0` hardcoded hex literals)
  - `audit/portfolio.md` (this report)
- **Untouched Shared/Backend Files:** `tokens.css`, `style.css`, `common.js`, `charts.js`, `api.js`, `portfolio.html`, and all backend/model/data files remain untouched.

---

## 1. Preserved IDs, Selectors & Workflows

All existing DOM IDs, `data-*` attributes, CRUD handlers, and role-gating hooks were verified and preserved:

- **Header, Help & Provenance:** `buildPageHeaderHtml({ pageFile: "portfolio.html", actionHtml })`, `buildPageHelpDetailsHtml("portfolio.html")`, and `createProvenanceFooterHtml(...)`.
- **Portfolio management:** `#new-portfolio-btn` (`[data-write-action]`), `#portfolio-switcher`, `#activate-portfolio-btn` (`[data-write-action]`), `#delete-portfolio-btn` (`[data-write-action]`), `#port-name-input`, `#port-cap-input`, `#save-portfolio-btn` (`[data-write-action]`), `#cancel-new-portfolio-btn`.
- **Saved groups plain list:** Large (`btn`, `min-height: 44px`) **Open** (`[data-group-open]`), **Rename** (`[data-group-rename]`), and **Delete** (`[data-group-delete]`) actions on every saved group row.
- **Step-by-step guided builder (`#portfolio-builder-panel`):** Wraps Step 1 (`#port-name-input`), Step 2 (`#first-n-input`, `#apply-first-n-btn`, `#hh-search-input`, `#hh-acorn-filter`, `#hh-tariff-filter`, `#select-visible-btn`, `#clear-selection-btn`, `#filtered-count-label`, `#hh-selector-tbody`, `[data-hh-id]`, `#reset-hh-filters-btn`), Step 3 (`#port-cap-input`), and Step 4 (`#selected-count-label`, `#save-portfolio-btn`).
- **Peak contributors (`#contributors`):** Preserves `#contributors` anchor/section and `#portfolio-contributors-chart` canvas, plus `#contributors-view-toggle` (`"Show as table"` / `"Show as chart"`, `min-height: 44px`).
- **Role gating:** `initAppShell(() => applyRolePermissions(), loadPortfolioPage)` and `applyRolePermissions()` continue to lock `[data-write-action]` controls in Analyst read-only mode.
- **API calls:** `getPortfolioInsights()`, `getPortfolio()`, `getAllPortfolios()`, `getAvailableHouseholds()`, `getCapacityAdequacy()`, `getPeakContributors(null, 10)`, `activatePortfolio()`, `deletePortfolio()`, `savePortfolio()` (and local `updatePortfolio(id, snapshot)` wrapper for real Undo via `PUT /api/portfolio/{id}`).

---

## 2. Addendum v3 Manager UX & Data Integrity Summary

- **Verdict-First Capacity Card (`buildCapacityBanner`):**
  - Replaced legacy `70/85%` rule (`getUtilizationStatus`) with `evaluateCapacityStatus(peakKw, allocKw)` (`<80% OK`, `80-100% Getting close`, `>100% Over limit`).
  - Leads with a single plain-language verdict sentence dynamically computed from live API values (`"You are using {pct}% of your {limit} kilowatt (kW) limit. {spare} kilowatts (kW) is spare."` or `"You are using {pct}% of your {limit} kilowatt (kW) limit. You are {over} kilowatts (kW) over your {limit} kilowatt (kW) limit."`).
  - Displays progress bar with visible zone labels (`OK <80% · Getting close 80-100% · Over limit >100%`) and API `alerts`.
  - Respects the Simple view number budget (`<= 6` headline bold numbers without scrolling/expanding) by moving secondary KPI tiles and active Meter ID chips into collapsed `<details class="help-card">` blocks (`#portfolio-more-details`, `#portfolio-monitored-details`) in Simple view while showing all KPIs immediately in Detailed view.
- **Saved Groups & Guided 4-Step Builder:**
  - `#new-portfolio-btn` displays `"New group of homes"` (Simple) / `"+ New portfolio"` (Detailed) and focuses Step 1 of `#portfolio-builder-panel`.
  - Plain saved-groups list renders `Open`, `Rename` (activates if needed and focuses `#port-name-input`), and `Delete` buttons (`min-height: 44px`). `#portfolio-switcher`, `#activate-portfolio-btn`, and `#delete-portfolio-btn` remain accessible in both modes.
- **Top Peak Contributors (`#contributors`):**
  - Leads with a live computed finding sentence (`"Home {topMac} uses the most electricity during evening peak hours ({kw} kilowatts (kW))."` in Simple view; detailed coincident-peak share breakdown in Detailed view).
  - Includes `"Show as table"` / `"Show as chart"` toggle (`#contributors-view-toggle`, `>= 44px`). Table mode uses `<caption>` and `<th scope="col">`. Chart mode uses `getBaseChartOptions`, `getLoadIntensityStyle`, `clarityDirectLabelsPlugin`, and a 5-step numeric load-intensity legend.
- **Safe Actions & Plain Validation:**
  - **Delete:** Replaced `window.confirm()` with `confirmPlainAction({ title: "Delete group of homes?", message: \`Delete group "\${groupName}"? This cannot be undone.\`, confirmLabel: "Yes, delete group" })` (no fake undo).
  - **Save (`PUT /api/portfolio/{id}`):** Captures `priorSnapshot = { portfolio_name, allocated_capacity_kw, household_ids }` before calling `savePortfolio`, then calls `showUndoToast({ message: \`Saved changes to "\${nameRaw}".\`, durationMs: 9500, onUndo: ... })` which calls `updatePortfolio(targetId, priorSnapshot)` and reloads the page.
  - **Validation & API Errors:** Plain `"What is wrong AND how to fix it"` messages (`"Please pick at least one home before saving."`, `"Please enter a kilowatt limit greater than zero (for example 50)."`) and `formatFriendlyError(err)`.
- **Dual-View Language (`isSimpleMode()` / `tView()`):**
  - Simple view spells out `kilowatts (kW)` and `kilowatt-hours (kWh)` on first use, translates `MAC ID` -> `Meter ID`, `ACORN` -> `Household type`, `ToU` -> `Time-based price`, `Coincident peak` -> `Highest total use`, `Headroom` -> `Spare capacity`, and keeps sentences concise (`<= 20` words).
  - Detailed view exposes all technical terms, `?` glossary tips, and full KPI grids immediately.

---

## 3. Glossary Tooltips Added (`createGlossaryTip`, Detailed view)

- `headroom` — Capacity utilisation card title
- `coincident peak` — Capacity utilisation card subtitle
- `MAC` — `Filter by MAC ID` label above the household selection table
- `ACORN` — `ACORN group` filter label
- `ToU` — `Tariff contract` filter label

---

## 4. Shared Requests

- None. Existing `tokens.css`, `style.css`, `common.js`, `charts.js`, and `api.js` helpers covered all requirements for `portfolio.js`.

---

## 5. Checks Run

| Check | Command | Result |
|---|---|---|
| JS syntax check | `node --check frontend-vanilla/js/portfolio.js` | **PASS** (exit code `0`) |
| Hex literal & `window.confirm` scan | Python regex check (`#[0-9a-fA-F]{3,8}\b`, `#\S+`, `'window.confirm' in s`) | **PASS** (`hex_3_8: []`, `any_hash: []`, `win_confirm: False`) |
| Inline UI font size scan (`< 13px`) | Python regex check for `font-size:\s*(\d+)px` | **PASS** (`small_fonts: []`) |
| Required IDs & attributes check | Python substring check for all 19 required IDs/hooks | **PASS** (`missing: []`) |
