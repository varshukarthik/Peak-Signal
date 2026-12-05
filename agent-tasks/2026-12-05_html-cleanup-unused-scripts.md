# Task: Remove Unused Chart Scripts from `about.html` and `reports.html`
- **Date:** 2026-12-05 20:30 IST
- **Request:** Inspect all HTML pages in `frontend/` and remove anything unneeded.
- **Status:** Completed
- **Files Changed:**
  - `frontend/about.html`, `frontend/reports.html` — removed unused `<script src="js/vendor/chart.umd.min.js">` and `<script src="js/charts.js?v=v3">` tags (neither `about.js` nor `reports.js` uses `Chart` or any `charts.js` helper).
- **Verification:**
  - Verified `reports.js` and `about.js` reference `0` symbols from `charts.js` or `Chart`.
  - All other 8 HTML pages (`index`, `portfolio`, `forecast`, `simulator`, `explorer`, `peak-load`, `model-insights`, `history`) actively render `new Chart(...)` and retain both scripts.
- **Notes / Follow-ups:** Commit and push `frontend/` and `agent-tasks/` when ready.
