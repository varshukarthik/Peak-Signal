# Open Issues & Verification Notes (`clarity-ui-restyling`)

## 1. Environment Toolchain Substitutions (Documented Per Rule)
- **`playwright` & `axe-core` not installed locally:** Both Node packages are absent in this Windows workspace (`npm`/Python test runners did not have `playwright` or `@axe-core/playwright`).
  - **What ran instead:** Live Google Chrome headless (`chrome.exe --headless=new`) CDP evaluation (`verify_all_pages.mjs` and `verify_dom_metrics.mjs`) across all 10 pages at `1440x900`, `1280x720`, and `1024x720`, computing real DOM bounding boxes, `documentElement.scrollWidth <= window.innerWidth`, `.topnav.scrollWidth <= .topnav.clientWidth`, computed font sizes, computed WCAG relative-luminance contrast ratios, console/runtime errors, and live interactive workflows, paired with Viénot-1999 CVD/grayscale Python image simulation.
  - **Remaining manual verification:** Full keyboard `Tab` / `Escape` popover focus walkthrough and browser print-preview verification (`Ctrl+P` on `reports.html`) in a desktop Chrome window.

## 2. Unresolved `[FILL IN]` Policy Decisions (Logged in `audit/needs-decision.md`)
- **Peak-period WAPE threshold:** Remains `[FILL IN]` in specification Section D (proposed options logged in `audit/needs-decision.md` and `WAPE_BADGE_THRESHOLDS` in `common.js`). Currently rendered neutrally (`5.74%` alongside `6.26%` Last Week naive baseline) without a colored status pill until approved.
- **Capacity threshold alignment [CLOSED]:** Resolved in Phase 2 (`d33629c` / `5d96255`). `backend-mysql/db.py` defines `CAPACITY_WARN_PCT = 80.0`, `CAPACITY_LIMIT_PCT = 100.0`, and `classify_capacity()`, consumed across all endpoints, UI pages, and CSV/print exports (`<80% OK`, `80–100% Getting close`, `>100% Over limit`).
- **Forecast Risk badge:** Reuses existing `classifyDemand(kwh, 0.65, 0.85)` mapped cleanly to `Good / Watch / Poor` across Forecast and History.
- **kWh vs. kW label consistency:** Kept existing API/backend metric units untouched (`kWh` hourly meter energy onOverview/Forecast/Explorer vs `kW` coincident portfolio power on Portfolio/Reports, noted cleanly as `1 kWh/h = 1 kW`).

## 3. Observed Minor Non-Blocking Items
- **`favicon.ico` 404 on first load [CLOSED]:** Added `frontend/favicon.ico` and `<link rel="icon" href="favicon.ico" />` across all 10 application HTML pages (and `styleguide.html`); console 404 is resolved.
- **`.heatmap-grid` cell font size (`12px`):** Kept at `12px` inside `style.css` line 704 (explicitly permitted under Section C `"12px for chart text only"` so 24 hourly numeric cells remain single-line at `1024px` width without horizontal scrolling).
- **Clean working tree notes:** Helper scripts and raw CDP JSON logs were saved under the conversation scratch directory (`.../scratch/`) rather than the repository, keeping the repo clean for evaluation.
