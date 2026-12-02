# Phase 3 Audit Report: Household Portfolio (`portfolio.html` + `js/portfolio.js`)

- **Date:** 2026-12-02
- **Scope Modified:**
  - `frontend-vanilla/js/portfolio.js` (Clarity UI restyling, `0` hardcoded hex literals)
  - `audit/portfolio.md` (this report)
- **Untouched Shared/Backend Files:** `tokens.css`, `style.css`, `common.js`, `charts.js`, `api.js`, `portfolio.html`, and all backend/model/data files remain untouched.

---

## 1. Preserved IDs, Selectors & Workflows

All original DOM IDs, `data-*` attributes, CRUD handlers, and role-gating hooks were verified and preserved:

- **Portfolio management:** `#new-portfolio-btn` (`[data-write-action]`), `#portfolio-switcher`, `#activate-portfolio-btn` (`[data-write-action]`), `#delete-portfolio-btn` (`[data-write-action]`), `#port-name-input`, `#port-cap-input`, `#save-portfolio-btn` (`[data-write-action]`).
- **Household selection & filters:** `#first-n-input`, `#apply-first-n-btn`, `#hh-search-input`, `#hh-acorn-filter`, `#hh-tariff-filter`, `#select-visible-btn`, `#clear-selection-btn`, `#hh-selector-tbody`, `[data-hh-id]` checkboxes, `#selected-count-label` (plus `#filtered-count-label` and `#reset-hh-filters-btn` in the filtered empty state).
- **Role gating:** `initAppShell(() => applyRolePermissions(), loadPortfolioPage)` and `applyRolePermissions()` continue to disable `[data-write-action]` buttons in Analyst read-only mode.
- **API calls:** `getPortfolioInsights()`, `getPortfolio()`, `getAllPortfolios()`, `getAvailableHouseholds()`, `getCapacityAdequacy()`, plus `getPeakContributors(null, 10)` (graceful fallback), and write calls `activatePortfolio()`, `deletePortfolio()`, `savePortfolio()`.

---

## 2. Clarity Restyling & Data Integrity Summary

- **Option C Household Portfolio Framing:** Removed legacy `"microgrid"` wording and `accentColor: "purple"` KPI options; framed capacity and peak draw strictly around monitored residential smart meters (`1-hour interval kWh = average kW draw`).
- **Capacity Utilisation Primary Card (`buildCapacityBanner`):**
  - Marked `primary: true` so it anchors the top of the page cleanly above the fold at `1280x720`.
  - Evaluates `utilization_pct` dynamically against Section D rules via `getUtilizationStatus(pct)`: `<70%` -> `Good` (`var(--good)`), `70-85%` -> `Watch` (`var(--watch)`), `>85%` -> `Poor` (`var(--poor)`).
  - Pairs `createStatusBadge(status, label)` (icon + word) with matching progress fill and dynamically computed kW threshold boundaries (`0.70 * allocated_capacity_kw`, `0.85 * allocated_capacity_kw`), live headroom summary, and API `alerts`.
- **Peak Contributors Chart & Table (`buildPeakContributorsSectionHtml` + `renderPeakContributorsChart`):**
  - Renders top-10 contributors (`#portfolio-contributors-chart`) with `getBaseChartOptions`, `getLoadIntensityStyle`, direct bar labels on key ranks (`[0, 1, 2, last]`), 5-step numeric load-intensity legend (`kW`), and a live computed `.chart-caption`.
  - Renders companion ranked breakdown table with `.mono-id` solely on MAC IDs and `.num.tabular-nums` on all numeric metrics.
  - Uses `createEmptyStateHtml(...)` when peak contributors, filtered households, or active monitored IDs are empty.
- **Typography & Inputs:** Removed `.font-mono` from `<input>` fields (`#port-cap-input`, `#first-n-input` use `.input-control.tabular-nums`), applied `.mono-id` strictly to MAC IDs, enforced sentence case, kept all inline UI text `>= 13px`, and included `createProvenanceFooterHtml(...)` at the bottom.

---

## 3. Glossary Tooltips Added (`createGlossaryTip`)

- `headroom` — Capacity utilisation card title (first mention of capacity margin / headroom)
- `coincident peak` — Capacity utilisation card subtitle (first mention of coincident peak)
- `MAC` — `Filter by MAC ID` label above the household selection table (placed outside the scrollable `.table-wrap` so tooltips are never clipped)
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
| Hex literal scan (`#[0-9a-fA-F]{3,8}\b` and `#\S+`) | Python regex check on `frontend-vanilla/js/portfolio.js` | **PASS** (`hex_3_8: []`, `any_hash: []`) |
| Inline UI font size scan (`< 13px`) | Python regex check for `font-size:\s*(\d+)px` in `frontend-vanilla/js/portfolio.js` | **PASS** (`small_fonts: []`) |
