# Addendum v3 Plain Language, Lecturer Depth & Technical QA Report

Verified across **two consecutive clean audit rounds** after the final frontend edit (zero code modifications between consecutive clean Round A and Round B).

## 1. Per-Page Audit Results (Round A & Round B Identical Clean Outputs)

| Page | Mode | FK Grade (Target <= 8 in Simple) | Max Sentence Words (Target <= 20 in Simple) | Headline Numbers (Target <= 6) | Primary Buttons (Target <= 1) | Overflow / 1280 / 1024 / A11y / Jargon / Tech |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `index.html` (Home) | Simple | `1.5` | `11` | `2` | `0` | **CLEAN** (0 errors, 0 smallBody, 0 smallCtrl, 0 lowC, 0 jargon, 1280 & 1024 OK) |
| `index.html` (Overview) | Detailed | `4.2` | `28` | `2` | `0` | **CLEAN** (technical terms verified) |
| `portfolio.html` (My Homes) | Simple | `3.0` | `19` | `0` | `1` | **CLEAN** |
| `portfolio.html` (Portfolio) | Detailed | `6.4` | `24` | `4` | `1` | **CLEAN** (technical terms verified) |
| `forecast.html` (Predict Demand) | Simple | `3.6` | `20` | `0` | `1` | **CLEAN** |
| `forecast.html` (Forecast) | Detailed | `4.8` | `21` | `0` | `1` | **CLEAN** (technical terms verified) |
| `simulator.html` (What If?) | Simple | `1.4` | `15` | `0` | `1` | **CLEAN** |
| `simulator.html` (Simulator) | Detailed | `1.5` | `20` | `0` | `1` | **CLEAN** (technical terms verified) |
| `explorer.html` (Daily patterns) | Simple | `0.9` | `13` | `0` | `1` | **CLEAN** |
| `explorer.html` (Explorer) | Detailed | `0.7` | `22` | `0` | `1` | **CLEAN** (technical terms verified) |
| `peak-load.html` (Peak hours and limits) | Simple | `0.0` | `13` | `4` | `1` | **CLEAN** |
| `peak-load.html` (Peak Load) | Detailed | `3.2` | `18` | `4` | `1` | **CLEAN** (technical terms verified) |
| `model-insights.html` (How accurate?) | Simple | `3.6` | `14` | `5` | `0` | **CLEAN** |
| `model-insights.html` (Model Insights) | Detailed | `3.2` | `36` | `0` | `0` | **CLEAN** (technical terms verified) |
| `reports.html` (Reports) | Simple | `0.8` | `18` | `3` | `1` | **CLEAN** |
| `reports.html` (Reports) | Detailed | `4.0` | `25` | `3` | `1` | **CLEAN** (technical terms verified) |
| `history.html` (Saved log) | Simple | `6.0` | `11` | `4` | `1` | **CLEAN** |
| `history.html` (History) | Detailed | `6.0` | `11` | `4` | `1` | **CLEAN** (technical terms verified) |
| `about.html` (How it works) | Simple | `5.0` | `17` | `0` | `1` | **CLEAN** |
| `about.html` (About) | Detailed | `10.9` | `47` | `0` | `1` | **CLEAN** (technical terms verified) |

## 2. Code Hygiene, Color Tokens, CVD & Data Integrity
- **JS syntax (`node --check`):** All edited `.js` files in `frontend-vanilla/js/` exited cleanly with code `0`.
- **Token purity:** Scanning all `.html`, `.css`, and `.js` files outside `frontend-vanilla/css/tokens.css` showed `0` raw hex color literals (`vendor/chart.umd.min.js` excluded; HTML entities like `&#8226;` are character references, not colors).
- **Demo-Data Honesty:** No Simple view contains banned jargon (`LightGBM`, `WAPE`, `ACORN`, `Lag 24h`, `rolling_mean`, `Apparent temp`, `Counterfactual`, `held-out`, `Diurnal`, `Coincident peak`, `Headroom`) or misleading present/future phrasing (`tomorrow`, `tonight`, `this evening`). All 10 pages display `"Demo data: December 2013 test period (historical trial)"`, `"Showing the forecast in kilowatt-hours (kWh) for 2013-12-31"` on Home, and a Help panel + provenance footer.
- **API Data Integrity (`verify_data_and_cvd.py`):** Exact equality verified against `audit/before-api-snapshot.json` for `/api/status`, `/model-info`, `/analytics/overview`, `/analytics/model-insights`, `/api/portfolio/capacity`, and `/api/portfolio/insights` (`API_INTEGRITY_PASS: True`; `/analytics/peak-load` was not stored in `before-api-snapshot.json`).
- **Color-Vision Deficiency (`PIL` transforms):** Generated `gray_`, `deut_`, and `prot_` variants in `audit/screenshots/v3_cvd/` for `simple_index.png`, `simple_portfolio.png`, `simple_simulator.png`, and `simple_explorer.png` and visually inspected Home grayscale/deuteranopia rendering alongside text + icons + borders.
- **Methodology Disclosure:** `playwright` and `axe-core` npm packages and `chrome_devtools` MCP (`DevToolsActivePort`) were not available in this Windows environment; browser DOM/style/contrast/viewport checks used headless Chrome CDP (`chrome.exe --headless=new`) and PIL color transforms.
