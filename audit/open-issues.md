# Open Issues & Verification Notes (`clarity-ui-restyling`)

## 1. Environment Toolchain Substitutions (Documented Per Rule)
- **`playwright` & `axe-core` not installed locally:** Both Node packages are absent in this Windows workspace (`npm`/Python test runners did not have `playwright` or `@axe-core/playwright`).
  - **What ran instead:** Live Google Chrome headless (`chrome.exe --headless=new`) CDP evaluation (`verify_all_pages.mjs` and `verify_dom_metrics.mjs`) across all 10 pages at `1440x900`, `1280x720`, and `1024x720`, computing real DOM bounding boxes, `documentElement.scrollWidth <= window.innerWidth`, `.topnav.scrollWidth <= .topnav.clientWidth`, computed font sizes, computed WCAG relative-luminance contrast ratios, console/runtime errors, and live interactive workflows, paired with Viénot-1999 CVD/grayscale Python image simulation.
  - **Remaining manual verification:** Full keyboard `Tab` / `Escape` popover focus walkthrough and browser print-preview verification (`Ctrl+P` on `reports.html`) in a desktop Chrome window.

## 2. Unresolved `[FILL IN]` Policy Decisions (Logged in `audit/needs-decision.md`)
- **Peak-period WAPE threshold:** Remains `[FILL IN]` in specification Section D. Currently rendered neutrally (`5.74%`, bold dark text, no green/amber/red status badge) on Overview, Model Insights, Reports, and About per Section D rule: *"If a threshold is `[FILL IN]` and unresolved, show the neutral (no status) version and log it."*
- **Forecast Risk badge:** Reuses existing `classifyDemand(kwh, 0.65, 0.85)` mapped cleanly to `Good / Watch / Poor` across Forecast and History.
- **kWh vs. kW label consistency:** Kept existing API/backend metric units untouched (`kWh` hourly meter energy onOverview/Forecast/Explorer vs `kW` coincident portfolio power on Portfolio/Reports, noted cleanly as `1 kWh/h = 1 kW`).

## 3. Observed Minor Non-Blocking Items
- **Benign `favicon.ico` 404 on first load:** Chrome headless logged `Failed to load resource: the server responded with a status of 404 (File not found)` once during initial `index.html` navigation because `frontend-vanilla/` does not ship a `favicon.ico`. No visual or JS impact (`errs: []` on all 9 Phase 3 pages).
- **`.heatmap-grid` cell font size (`12px`):** Kept at `12px` inside `style.css` line 704 (explicitly permitted under Section C `"12px for chart text only"` so 24 hourly numeric cells remain single-line at `1024px` width without horizontal scrolling).
- **Clean working tree notes:** Helper scripts and raw CDP JSON logs were saved under the conversation scratch directory (`.../scratch/`) rather than the repository, keeping the repo clean for evaluation.
