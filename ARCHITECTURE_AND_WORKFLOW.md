# PeakSignal — Architecture, End-to-End Workflows & Complete API Reference

## 1. System Architecture (4 Layers)

1. **Offline ML & ETL Layer:**
   - `train_model.py` loads `hourly_2013_final.csv`, engineers `14` strictly causal features (`lag >= 24h`), trains `LightGBM`, computes October hourly residual bias corrections, validates on Nov–Dec (`5.74%` Peak WAPE, $R^2 = 0.6024$), and exports `best_model_pipeline.pkl`.
   - `backend/seed.py` seeds the 180 households, 4,320 hourly profiles, ~35,036 `explorer_daily_hourly_agg` rows, `analytics_snapshots`, and default 60-home portfolio into MySQL 8.

2. **Database Layer (MySQL 8.0.16+, 3NF):**
   - `backend/schema.sql` defines **13 normalized tables** (`users`, `households`, `household_hourly_profiles`, `household_peak_stats`, `portfolios`, `portfolio_households`, `prediction_history`, `prediction_inputs`, `scenario_runs`, `scenario_parameters`, `scenario_result_metrics`, `explorer_daily_hourly_agg`, `analytics_snapshots`) with enforced `CHECK` constraints, `FK` actions (`CASCADE` / `RESTRICT` / `SET NULL`), and soft-delete flags (`is_deleted`, `deleted_at`, `delete_batch_id`).
   - `backend/db.py` manages `peaksignal_pool` (`pool_size=8`), invalidation-aware caching, `%s` parameterized SQL, unified `CAPACITY_WARN_PCT = 80.0` / `CAPACITY_LIMIT_PCT = 100.0` (`classify_capacity()`), and `try...finally` connection cleanup.

3. **API & Inference Layer (FastAPI):**
   - `backend/main.py` loads `best_model_pipeline.pkl` once at startup, enables `GZipMiddleware` + `CORSMiddleware` (`ALLOWED_ORIGINS`), validates payloads with Pydantic, enforces `planner` vs. `analyst` (`403`) RBAC, and exposes **39 REST endpoints**.

4. **Frontend Layer (Zero-Build Vanilla JS + Chart.js):**
   - `10` HTML pages in `frontend/` (`index`, `portfolio`, `forecast`, `simulator`, `explorer`, `peak-load`, `model-insights`, `reports`, `history`, `about`) load shared `frontend/js/api.js`, `frontend/js/common.js`, and (on the 8 chart pages) `frontend/js/charts.js` + `Chart.js v4.4.7`.

---

## 2. Step-by-Step Workflow & Exact Code Locations

### A. Startup & Warmup
1. **Model Load & Startup Warmup (`backend/main.py:32–95`):** `_load_model_bundle()` loads `best_model_pipeline.pkl` into memory (`pipeline`, `hour_correction`, `feature_cols`). At server start, `@app.on_event("startup")` (`_on_startup`, lines `89–90`) warms up initial portfolio and analytics caches.
2. **Page Shell & Telemetry (`frontend/js/common.js`):** Each page's `DOMContentLoaded` calls `initAppShell(...)`, which renders the top nav, Help modal, alerts popover, and calls `refreshShellTelemetry()` (`common.js:731–733` $\rightarrow$ `getHealth()`, `getModelInfo()`, `getPeakLoadAnalytics()`).

### B. Client Request, Deduplication, Caching & RBAC
1. **URL Auto-Detection (`frontend/js/api.js:10–13`):** Targets `http://127.0.0.1:8000` on `localhost`/`127.0.0.1` or `https://peak-signal.onrender.com` when deployed.
2. **Fetch Lifecycle (`frontend/js/api.js:89–151`):** `apiRequest()` handles `GET` request deduplication/caching, attaches `X-User-Id` & `X-User-Role` headers, applies `AbortController` timeouts (`60s` predictions / `30s` default), and executes `fetch()` at `api.js:115`.
3. **RBAC Guard (`backend/main.py`):** `resolve_actor()` inspects `X-User-Id` / `X-User-Role`; `require_planner()` raises `HTTP 403` if `role != "planner"`.

### C. Core User Workflows
1. **Home Verdict & Dashboard (`frontend/js/overview.js:24–27`):**
   - Calls `getOverviewAnalytics()`, `getPortfolioInsights()`, `getCapacityAdequacy()`, and `getModelInsights()` in parallel.
   - Renders the verdict sentence, `80/100` status badge (`evaluateCapacityStatus()` in `common.js`), and `24h/48h/72h` actual-vs-forecast `Chart.js` plot (`overview.js:490`).
2. **My Homes / Portfolio CRUD & Undo (`frontend/js/portfolio.js:40–46, 1073–1414`):**
   - Loads active portfolio, all portfolios, available households, capacity adequacy, top 10 peak contributors, and recently deleted items.
   - Adding a household (`createHousehold()` at `1244`), saving/editing (`savePortfolio()` at `1361`, `1414`), activating (`activatePortfolio()` at `1272`, `1300`), soft-deleting (`deletePortfolio()` at `1328`), and restoring (`restorePortfolio()` at `1073`, `1090`, `1337`) update MySQL 8 and invalidate caches.
3. **Predict Demand (`frontend/js/forecast.js:73–74, 770`):**
   - Loads presets (`getSamplePresets()`), previews live changes, and submits `POST /predict` (`predictDemand()`, line `770`).
   - Backend validates 14 features via `DemandPredictionInput`, scores LightGBM + `hour_correction[hour]`, and saves `prediction_history` + `prediction_inputs` atomically in `backend/db.py`.
4. **What-If Simulator (`frontend/js/simulator.js:320–352, 1034–1134`):**
   - Runs `predictDemand` / `predictBatch` for 24-hour weather & ToU ML counterfactuals alongside labeled manual planner presets; saves, lists, soft-deletes, and restores scenario runs (`runScenario()`, `getScenarioHistory()`, `deleteScenarioRun()`, `restoreScenarioRun()`).
5. **Past Usage, Peak Load, Accuracy & Reports (`explorer.js`, `peak-load.js`, `model-insights.js`, `reports.js`):**
   - `explorer.js:47,53,59,704` slices `explorer_daily_hourly_agg`, builds the `7x24` heatmap, and compares individual homes (`getHouseholdDemandProfile()`).
   - `peak-load.js:39,43` evaluates Elevated/Critical thresholds and peak contributors.
   - `model-insights.js:98` renders Oct/Nov–Dec leaderboards, feature importances, and residual calibration.
   - `reports.js:33–37` assembles the live committee brief (`getCapacityPlanningReport()`) and CSV exports (`about.js` makes `0` API calls).
6. **Saved Log, Inline Actuals & Soft-Delete Recovery (`frontend/js/history.js:98–108, 600–781`):**
   - Lists prediction & scenario logs + `/api/deleted`, patches observed kWh (`updatePredictionActual()`, line `750`), soft-deletes single rows or clears all (`deletePredictionRecord`, `clearPredictionHistory`), and restores single rows or entire batches (`restorePredictionRecord`, `restorePredictionBatch`).

---

## 3. Complete FastAPI Endpoint Catalog (`backend/main.py`)

### System, Users & Model Metadata
| Method | Route | Handler (`backend/main.py` Line) | Purpose |
| :---: | :--- | :--- | :--- |
| `GET` | `/` | `root` (`274`) | Service metadata & status |
| `GET` | `/health`, `/api/status` | `health_check` (`287–288`) | DB pool connectivity, loaded model, feature/correction counts |
| `GET` | `/api/users` | `list_users` (`301`) | Available planner/analyst actors |
| `GET` | `/model-info` | `model_info` (`307`) | Model name, 14 feature names, 24 hourly calibration offsets |

### Forecasting & Presets
| Method | Route | Handler (`backend/main.py` Line) | Purpose |
| :---: | :--- | :--- | :--- |
| `POST` | `/predict` | `predict_single` (`322`) | Single-hour calibrated forecast; saves to MySQL if `save_history=true` (`planner`) |
| `POST` | `/predict/batch` | `predict_batch` (`350`) | Batch scoring up to `168` records |
| `GET` | `/analytics/presets` | `analytics_presets` (`399`) | Benchmark sample inputs for `forecast.html` |

### Historical Analytics & Benchmarks
| Method | Route | Handler (`backend/main.py` Line) | Purpose |
| :---: | :--- | :--- | :--- |
| `GET` | `/analytics/overview` | `analytics_overview` (`367`) | 24h/48h/72h actual-vs-forecast slice & KPIs |
| `GET` | `/analytics/explorer` | `analytics_explorer` (`373`) | Filtered hourly, weekday/weekend, daily, monthly, and 7×24 heatmap slices |
| `GET` | `/analytics/peak-load` | `analytics_peak_load` (`384`) | Threshold-classified 24h/30-day profiles & high-demand alerts |
| `GET` | `/analytics/model-insights` | `analytics_model_insights` (`393`) | Oct validation & Nov–Dec test leaderboards, feature importances, calibration curve, scatter & histogram |

### Prediction History & Batch Recovery
| Method | Route | Handler (`backend/main.py` Line) | Purpose |
| :---: | :--- | :--- | :--- |
| `GET` | `/predictions/history` | `list_prediction_history` (`408`) | Searchable/paginated prediction ledger |
| `PATCH` | `/predictions/history/{prediction_id}/actual` | `record_actual_demand` (`419`) | Save observed kWh (`planner`) |
| `DELETE` | `/predictions/history/{prediction_id}` | `remove_prediction_record` (`431`) | Soft-delete single record (`planner`) |
| `DELETE` | `/predictions/history` | `remove_all_prediction_history` (`442`) | Bulk soft-delete with `delete_batch_id` (`planner`) |
| `POST` | `/predictions/history/{prediction_id}/restore` | `restore_prediction_record_endpoint` (`449`) | Restore soft-deleted prediction (`planner`) |
| `POST` | `/predictions/history/restore-batch` | `restore_prediction_batch_endpoint` (`460`) | Restore bulk-cleared batch (`planner`) |

### Portfolios, Households & Capacity Reports
| Method | Route | Handler (`backend/main.py` Line) | Purpose |
| :---: | :--- | :--- | :--- |
| `GET` | `/api/portfolio` | `get_portfolio` (`478`) | Active portfolio & member IDs |
| `GET` | `/api/portfolios` | `list_all_portfolios` (`488`) | All non-deleted portfolios |
| `POST` | `/api/portfolio` | `create_portfolio_endpoint` (`573`) | Create portfolio (`planner`, `201`) |
| `PUT` | `/api/portfolio/{portfolio_id}` | `update_portfolio_endpoint` (`586`) | Update name, members, or kW limit (`planner`) |
| `POST` | `/api/portfolios/{portfolio_id}/activate` | `activate_portfolio_endpoint` (`494`) | Switch active portfolio (`planner`) |
| `DELETE` | `/api/portfolios/{portfolio_id}` | `delete_portfolio_endpoint` (`505`) | Soft-delete portfolio (`planner`) |
| `POST` | `/api/portfolios/{portfolio_id}/restore` | `restore_portfolio_endpoint` (`521`) | Restore soft-deleted portfolio (`planner`) |
| `GET` | `/api/portfolio/available-households` | `list_available_households` (`543`) | All 180+ selectable households |
| `POST` | `/api/portfolio/households` | `create_household_endpoint` (`549`) | Add new household & hourly profile (`planner`, `201`) |
| `GET` | `/api/portfolio/households` | `list_portfolio_households` (`608`) | Active portfolio household list |
| `GET` | `/api/portfolio/insights` | `portfolio_insights_endpoint` (`624`) | Aggregate/per-home averages & coverage |
| `GET` | `/api/portfolio/capacity` | `portfolio_capacity_endpoint` (`630`) | Coincident peak, headroom, utilization %, `OK / Getting close / Over limit` |
| `GET` | `/api/portfolio/daily-curve` | `portfolio_daily_curve_endpoint` (`636`) | 24-hour summed historical portfolio curve |
| `GET` | `/api/portfolio/peak-contributors` | `portfolio_peak_contributors_endpoint` (`642`) | Ranked top-consuming homes |
| `GET` | `/api/portfolio/households/{household_id}/profile` | `household_demand_profile_endpoint` (`651`) | Single-home 24h curve vs. portfolio average |
| `GET` | `/api/reports/capacity-plan` | `capacity_planning_report_endpoint` (`662`) | Full executive report payload |

### Scenarios & Soft-Delete Administration
| Method | Route | Handler (`backend/main.py` Line) | Purpose |
| :---: | :--- | :--- | :--- |
| `POST` | `/api/scenarios/run` | `run_scenario` (`716`) | Evaluate & optionally save counterfactual/manual scenario (`planner` to save) |
| `GET` | `/api/scenarios/history` | `list_scenario_history` (`778`) | Paginated scenario history |
| `DELETE` | `/api/scenarios/history/{run_id}` | `remove_scenario_run` (`787`) | Soft-delete scenario (`planner`) |
| `POST` | `/api/scenarios/history/{run_id}/restore` | `restore_scenario_run_endpoint` (`795`) | Restore scenario (`planner`) |
| `GET` | `/api/deleted` | `get_recently_deleted_endpoint` (`806`) | List soft-deleted portfolios, predictions, and scenarios |
| `POST` | `/api/admin/purge-deleted` | `purge_soft_deleted_endpoint` (`812`) | Permanently purge rows older than `--days` (`planner`) |
