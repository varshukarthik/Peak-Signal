# Frontend HTTP / REST / FastAPI Request Map

Complete line-by-line inventory of every HTTP/REST call from `frontend/` (`*.html` and `js/*.js`) to the FastAPI backend (`backend/main.py`).

## 1. Summary
- **Single `fetch()` entry point:** Every backend HTTP request in the entire frontend goes through **`frontend/js/api.js:115`** inside `apiRequest()` (`frontend/js/api.js:89`).
- **Backend URL target (`frontend/js/api.js:10–13`):**
  - `127.0.0.1` / `localhost` $\rightarrow$ `http://127.0.0.1:8000`
  - Any deployed host $\rightarrow$ `https://peak-signal.onrender.com`
- **HTML files (`frontend/*.html`):** `0` direct `fetch()`, `XMLHttpRequest`, or `<form action=...>` calls to FastAPI. All 10 `.html` files load `<script src="js/api.js"></script>` and delegate API calls to JS modules.
- **JS files with `0` backend calls:** `frontend/js/about.js`, `frontend/js/charts.js`, and `frontend/js/vendor/chart.umd.min.js`.

---

## 2. Central `api.js` Wrapper Functions & FastAPI Endpoints

| Function (`frontend/js/api.js`) | `apiRequest()` Line | Method | FastAPI Endpoint |
| :--- | :---: | :---: | :--- |
| `getHealth()` | `155` | `GET` | `/api/status` |
| `getModelInfo()` | `159` | `GET` | `/model-info` |
| `predictDemand(payload, options)` | `165` | `POST` | `/predict` (`?save_history=...&source=...`) |
| `predictBatch(records)` | `174` | `POST` | `/predict/batch` |
| `getSamplePresets()` | `182` | `GET` | `/analytics/presets` |
| `getOverviewAnalytics()` | `188` | `GET` | `/analytics/overview` |
| `getExplorerAnalytics(params)` | `192` | `GET` | `/analytics/explorer` |
| `getPeakLoadAnalytics(params)` | `196` | `GET` | `/analytics/peak-load` |
| `getModelInsights()` | `200` | `GET` | `/analytics/model-insights` |
| `getPredictionHistory(params)` | `205` | `GET` | `/predictions/history` |
| `updatePredictionActual(id, actualKwh)` | `209` | `PATCH` | `/predictions/history/{id}/actual` |
| `deletePredictionRecord(id)` | `216` | `DELETE` | `/predictions/history/{id}` |
| `restorePredictionRecord(id)` | `220` | `POST` | `/predictions/history/{id}/restore` |
| `clearPredictionHistory()` | `224` | `DELETE` | `/predictions/history` |
| `restorePredictionBatch(batchId)` | `228` | `POST` | `/predictions/history/restore-batch` |
| `getPortfolio()` | `236` | `GET` | `/api/portfolio` |
| `getAllPortfolios()` | `240` | `GET` | `/api/portfolios` |
| `createHousehold(payload)` | `244` | `POST` | `/api/portfolio/households` |
| `activatePortfolio(id)` | `251` | `POST` | `/api/portfolios/{id}/activate` |
| `deletePortfolio(id)` | `255` | `DELETE` | `/api/portfolios/{id}` |
| `restorePortfolio(id)` | `259` | `POST` | `/api/portfolios/{id}/restore` |
| `restoreScenarioRun(id)` | `263` | `POST` | `/api/scenarios/history/{id}/restore` |
| `getRecentlyDeleted(limit)` | `267` | `GET` | `/api/deleted?limit=...` |
| `getAvailableHouseholds()` | `271` | `GET` | `/api/portfolio/available-households` |
| `savePortfolio(...)` *(update)* | `282` | `PUT` | `/api/portfolio/{existingId}` |
| `savePortfolio(...)` *(create)* | `284` | `POST` | `/api/portfolio` |
| `getPortfolioInsights()` | `288` | `GET` | `/api/portfolio/insights` |
| `getCapacityAdequacy(portfolioId)` | `292` | `GET` | `/api/portfolio/capacity` |
| `getPeakContributors(portfolioId, limit)` | `298` | `GET` | `/api/portfolio/peak-contributors` |
| `getHouseholdDemandProfile(id, portfolioId)` | `304` | `GET` | `/api/portfolio/households/{id}/profile` |
| `getCapacityPlanningReport(portfolioId)` | `310` | `GET` | `/api/reports/capacity-plan` |
| `runScenario(req)` | `317` | `POST` | `/api/scenarios/run` |
| `getScenarioHistory(limit, offset)` | `325` | `GET` | `/api/scenarios/history` |
| `deleteScenarioRun(id)` | `329` | `DELETE` | `/api/scenarios/history/{id}` |

---

## 3. Exact Call Sites in `frontend/js/`

### `frontend/js/common.js` (Loaded on all 10 pages)
- **Line `731`:** `getHealth()` $\rightarrow$ `GET /api/status`
- **Line `732`:** `getModelInfo()` $\rightarrow$ `GET /model-info`
- **Line `733`:** `getPeakLoadAnalytics(...)` $\rightarrow$ `GET /analytics/peak-load`

### `frontend/js/overview.js` (`index.html`)
- **Line `24`:** `getOverviewAnalytics()` $\rightarrow$ `GET /analytics/overview`
- **Line `25`:** `getPortfolioInsights()` $\rightarrow$ `GET /api/portfolio/insights`
- **Line `26`:** `getCapacityAdequacy()` $\rightarrow$ `GET /api/portfolio/capacity`
- **Line `27`:** `getModelInsights()` $\rightarrow$ `GET /analytics/model-insights`

### `frontend/js/portfolio.js` (`portfolio.html`)
- **Line `40`:** `getPortfolioInsights()` $\rightarrow$ `GET /api/portfolio/insights`
- **Line `41`:** `getPortfolio()` $\rightarrow$ `GET /api/portfolio`
- **Line `42`:** `getAllPortfolios()` $\rightarrow$ `GET /api/portfolios`
- **Line `43`:** `getAvailableHouseholds()` $\rightarrow$ `GET /api/portfolio/available-households`
- **Line `44`:** `getCapacityAdequacy()` $\rightarrow$ `GET /api/portfolio/capacity`
- **Line `45`:** `getPeakContributors(null, 10)` $\rightarrow$ `GET /api/portfolio/peak-contributors`
- **Line `46`:** `getRecentlyDeleted(10)` $\rightarrow$ `GET /api/deleted`
- **Line `1073`, `1090`, `1337`:** `restorePortfolio(id)` $\rightarrow$ `POST /api/portfolios/{id}/restore`
- **Line `1244`:** `createHousehold(...)` $\rightarrow$ `POST /api/portfolio/households`
- **Line `1272`, `1300`:** `activatePortfolio(id)` $\rightarrow$ `POST /api/portfolios/{id}/activate`
- **Line `1328`:** `deletePortfolio(id)` $\rightarrow$ `DELETE /api/portfolios/{id}`
- **Line `1361`, `1414`:** `savePortfolio(...)` $\rightarrow$ `PUT /api/portfolio/{id}` or `POST /api/portfolio`

### `frontend/js/forecast.js` (`forecast.html`)
- **Line `73`:** `getSamplePresets()` $\rightarrow$ `GET /analytics/presets`
- **Line `74`:** `predictDemand(..., { saveHistory: false })` $\rightarrow$ `POST /predict`
- **Line `770`:** `predictDemand(payload, { saveHistory, source: "live_forecast" })` $\rightarrow$ `POST /predict`

### `frontend/js/simulator.js` (`simulator.html`)
- **Line `320`:** `getPortfolio()` $\rightarrow$ `GET /api/portfolio`
- **Line `334`, `335`:** `predictDemand(..., { saveHistory: false })` $\rightarrow$ `POST /predict`
- **Line `336`, `337`, `1120`, `1130`:** `predictBatch(...)` $\rightarrow$ `POST /predict/batch`
- **Line `351`:** `getScenarioHistory(10, offset)` $\rightarrow$ `GET /api/scenarios/history`
- **Line `352`:** `getRecentlyDeleted(10)` $\rightarrow$ `GET /api/deleted`
- **Line `1034`:** `deleteScenarioRun(id)` $\rightarrow$ `DELETE /api/scenarios/history/{id}`
- **Line `1043`, `1079`:** `restoreScenarioRun(id)` $\rightarrow$ `POST /api/scenarios/history/{id}/restore`
- **Line `1134`:** `runScenario(payload)` $\rightarrow$ `POST /api/scenarios/run`

### `frontend/js/explorer.js` (`explorer.html`)
- **Line `47`:** `getExplorerAnalytics(...)` $\rightarrow$ `GET /analytics/explorer`
- **Line `53`:** `getPortfolio()` $\rightarrow$ `GET /api/portfolio`
- **Line `59`, `704`:** `getHouseholdDemandProfile(id)` $\rightarrow$ `GET /api/portfolio/households/{id}/profile`

### `frontend/js/peak-load.js` (`peak-load.html`)
- **Line `39`:** `getPeakLoadAnalytics(...)` $\rightarrow$ `GET /analytics/peak-load`
- **Line `43`:** `getPeakContributors()` $\rightarrow$ `GET /api/portfolio/peak-contributors`

### `frontend/js/model-insights.js` (`model-insights.html`)
- **Line `98`:** `getModelInsights()` $\rightarrow$ `GET /analytics/model-insights`

### `frontend/js/reports.js` (`reports.html`)
- **Line `33`:** `getOverviewAnalytics()` $\rightarrow$ `GET /analytics/overview`
- **Line `34`:** `getModelInsights()` $\rightarrow$ `GET /analytics/model-insights`
- **Line `35`:** `getPeakLoadAnalytics(...)` $\rightarrow$ `GET /analytics/peak-load`
- **Line `36`:** `getPredictionHistory({ limit: 500 })` $\rightarrow$ `GET /predictions/history`
- **Line `37`:** `getCapacityPlanningReport()` $\rightarrow$ `GET /api/reports/capacity-plan`

### `frontend/js/history.js` (`history.html`)
- **Line `98`:** `getPredictionHistory(...)` $\rightarrow$ `GET /predictions/history`
- **Line `104`:** `getScenarioHistory(...)` $\rightarrow$ `GET /api/scenarios/history`
- **Line `108`:** `getRecentlyDeleted(10)` $\rightarrow$ `GET /api/deleted`
- **Line `600`:** `clearPredictionHistory()` $\rightarrow$ `DELETE /predictions/history`
- **Line `609`, `700`:** `restorePredictionBatch(batchId)` $\rightarrow$ `POST /predictions/history/restore-batch`
- **Line `659`:** `deleteScenarioRun(id)` $\rightarrow$ `DELETE /api/scenarios/history/{id}`
- **Line `665`, `716`:** `restoreScenarioRun(id)` $\rightarrow$ `POST /api/scenarios/history/{id}/restore`
- **Line `708`, `781`:** `restorePredictionRecord(id)` $\rightarrow$ `POST /predictions/history/{id}/restore`
- **Line `750`:** `updatePredictionActual(id, val)` $\rightarrow$ `PATCH /predictions/history/{id}/actual`
- **Line `775`:** `deletePredictionRecord(id)` $\rightarrow$ `DELETE /predictions/history/{id}`
