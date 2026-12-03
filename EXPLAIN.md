# PeakSignal Technical Explanation (`EXPLAIN.md`)

---

## 1. File-by-File Inventory

### Backend (`Peak-Signal/backend-mysql/`)
- **`schema.sql`**: Defines the normalized MySQL 8.0.16+ database (`peaksignal`) across 13 tables with `CHECK` constraints, `UNIQUE` keys, `FOREIGN KEY` relationships, `ON DELETE CASCADE/RESTRICT/SET NULL` rules, and default `planner`/`analyst` users.
- **`db.py`**: Manages the `mysql-connector-python` connection pool and provides short, parameterized (`%s` only) SQL functions for user role checks, normalized prediction CRUD, portfolio capacity analytics, explorer/peak-load queries, and scenario persistence.
- **`seed.py`**: One-time ETL script that loads `data/processed/hourly_2013_final.csv` (or falls back to `peaksignal.db` when CSV is absent), populates households, profiles, peak stats, explorer slices, analytics snapshots, and creates a default 60-home portfolio.
- **`main.py`**: FastAPI service loading `best_model_pipeline.pkl` once at startup, configuring CORS for port `5500`, enforcing `planner` vs `analyst` (`403`) authorization, validating inputs with Pydantic (including max `168` records in `/predict/batch`), and serving all 29 endpoints.
- **`test_api.py`**: Automated HTTP verification script testing read endpoints, `422` validation errors, full Planner CRUD, and Analyst `403` write rejections across every write endpoint.
- **`.env.example` / `requirements.txt`**: Template for MySQL credentials (`MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`) and pinned Python runtime dependencies.

### Frontend (`Peak-Signal/frontend/`)
- **`css/style.css`**: Single shared plain-CSS stylesheet organized into Reset, Variables, Base, Layout, Components, Utilities, Responsive (`640/1024/1280px`), and Print sections matching the lavender/violet visual design.
- **`js/api.js`**: Centralizes `API_BASE_URL` (`http://127.0.0.1:8000`) and all `fetch()` calls using `async/await`, `AbortController` timeouts (`60s` for predictions, `30s` for other requests), `X-User-Id`/`X-User-Role` headers, and FastAPI error extraction.
- **`js/common.js`**: Builds the shared header, top navigation, sub-navigation tabs, Planner/Analyst role switcher (`localStorage`), alert/telemetry popovers, KPI/Card/Badge builders, loading/error states, and CSV download helper.
- **`js/vendor/chart.umd.min.js`**: Local Chart.js UMD bundle (`v4.4.7`) used across all chart pages with zero CDN or build dependencies.
- **`index.html` + `js/overview.js`**: Overview dashboard rendering the 24h/48h/72h day-ahead forecast line/area chart, Day-Ahead KPI card, Peak-Period WAPE ring gauge, 24h bar chart, and portfolio capacity strip.
- **`portfolio.html` + `js/portfolio.js`**: Portfolio manager displaying capacity adequacy headroom/utilization, saved portfolio switcher, create/update/activate/delete actions, and searchable/filterable 180-household selection.
- **`forecast.html` + `js/forecast.js`**: Interactive 14-feature day-ahead inference form, held-out benchmark presets, validation, calibrated output breakdown, and lag-vs-forecast Chart.js bar chart.
- **`simulator.html` + `js/simulator.js`**: Counterfactual ML sliders, 10 preset scenarios (with manual percentage presets explicitly labeled *"Manual planner adjustment (not ML)"* next to the ML baseline), and paginated scenario history ledger.
- **`explorer.html` + `js/explorer.js`**: Historical 2013 data slicer (date, tariff, ACORN), 4 Chart.js charts, 7×24 heatmap grid, and individual household vs portfolio 24h comparison chart.
- **`peak-load.html` + `js/peak-load.js`**: Interactive Elevated/Critical kWh threshold sliders, risk-colored 24h and 30-day bar charts, ranked coincident peak contributors table, and high-demand alerts table.
- **`model-insights.html` + `js/model-insights.js`**: Chronological split cards, Oct validation and Nov–Dec test leaderboards, MAE/RMSE/R² bar charts, top feature importances, 24h residual calibration curve, scatter plot, and error histogram.
- **`reports.html` + `js/reports.js`**: Printable Executive Capacity Planning Brief (`window.print()`) and 5 one-click CSV dataset downloads.
- **`history.html` + `js/history.js`**: Searchable, peak-filterable, paginated prediction history ledger with inline Actual kWh editing (`PATCH`), row deletion, Clear All confirmation, CSV export, and predicted-vs-actual chart.
- **`about.html` + `js/about.js`**: Engineering methodology overview covering day-ahead causal lag features, leakage prevention, and the Vanilla + FastAPI + MySQL architecture.

---

## 2. End-to-End Execution Flow (Example: Predict & Save Forecast)

1. **User Action (`forecast.html`):** User selects a preset and clicks **"Predict & Save to MySQL"**.
2. **Page JS (`js/forecast.js`):** The click handler invokes `executeForecast(true)`, calls `readFormInputs()` to validate `lag_24..168 >= 0`, `0 <= humidity <= 1`, and `0 <= hour <= 23`, disables the button, and calls `predictDemand(payload, { saveHistory: true })`.
3. **API Layer (`js/api.js`):** `predictDemand()` calls `apiRequest('/predict', { method: 'POST', params: { save_history: true, source: 'live_forecast' }, body: payload, timeoutMs: 60000 })`. It creates an `AbortController` (`60s` timer), attaches `X-User-Id` & `X-User-Role` from `localStorage`, and awaits `fetch()`.
4. **FastAPI Endpoint (`backend-mysql/main.py`):** `predict_single()` resolves the actor via `resolve_actor()`, checks `if save_history and actor["role"] != "planner"` (returning `403` for `analyst`), validates the JSON body with `DemandPredictionInput` (returning `422` if invalid), runs `_predict_record(data)` through LightGBM + `hour_correction`, and calls `db.save_prediction_record(...)`.
5. **Database Layer (`backend-mysql/db.py`):** `save_prediction_record()` borrows a pooled MySQL connection, opens a transaction, inserts the header row into `prediction_history` using `%s` placeholders, captures `cur.lastrowid`, inserts the 14 typed input features into `prediction_inputs`, and commits.
6. **MySQL 8:** Enforces `CHECK` constraints (`humidity BETWEEN 0 AND 1`, `hour BETWEEN 0 AND 23`, `lag >= 0`) and `FOREIGN KEY (created_by) REFERENCES users(id)`, persisting both rows atomically.
7. **JSON Response:** FastAPI serializes `DemandPredictionResponse` (including `predicted_kwh`, `raw_model_prediction`, `hour_correction_applied`, `prediction_id`) and sends HTTP `200` with CORS headers for `http://127.0.0.1:5500`.
8. **DOM Update (`js/forecast.js`):** `renderForecastPage()` updates `#page-root` with the calibrated kWh output, status badge, saved MySQL ID banner, and draws the Chart.js bar comparison chart on `#forecast-compare-chart`.

---

## 3. Normalized ER Summary & Why This Schema Is in 3NF

| Table | Primary Key | Foreign Key(s) | Relationship | `ON DELETE` Rule |
|---|---|---|---|---|
| `users` | `id` | — | Parent of portfolios, predictions, scenarios | — |
| `households` | `household_id` | — | Reference parent for 180 meters | — |
| `household_hourly_profiles` | `(household_id, hour)` | `household_id → households(household_id)` | N : 1 | `CASCADE` |
| `household_peak_stats` | `household_id` | `household_id → households(household_id)` | 1 : 1 | `CASCADE` |
| `portfolios` | `id` | `created_by → users(id)` | N : 1 | `RESTRICT` |
| `portfolio_households` | `id` (`UNIQUE(portfolio_id, household_id)`) | `portfolio_id → portfolios(id)`, `household_id → households(household_id)` | M : N junction | `CASCADE`, `CASCADE` |
| `prediction_history` | `id` | `created_by → users(id)` | N : 1 | `RESTRICT` |
| `prediction_inputs` | `prediction_id` | `prediction_id → prediction_history(id)` | 1 : 1 | `CASCADE` |
| `scenario_runs` | `id` | `portfolio_id → portfolios(id)`, `created_by → users(id)` | N : 1 | `SET NULL`, `RESTRICT` |
| `scenario_parameters` | `run_id` | `run_id → scenario_runs(id)` | 1 : 1 | `CASCADE` |
| `scenario_result_metrics` | `run_id` | `run_id → scenario_runs(id)` | 1 : 1 | `CASCADE` |
| `explorer_daily_hourly_agg` | `id` | — | Standalone pre-agg | — |
| `analytics_snapshots` | `cache_key` | — | Read-only snapshot cache | — |

**Why It Satisfies 3NF:**
- **1NF:** All columns are atomic typed primitives (`DECIMAL`, `TINYINT`, `VARCHAR`, `DATETIME`). JSON text blobs (`input_json`, `scenario_parameters_json`, `result_metadata_json`) were eliminated into typed child tables (`prediction_inputs`, `scenario_parameters`, `scenario_result_metrics`).
- **2NF:** In `household_hourly_profiles`, the composite primary key is `(household_id, hour)`, and both `mean_kwh` and `max_kwh` depend on the full `(household_id, hour)` pair rather than a partial key.
- **3NF:** Non-key attributes depend *only* on their table's primary key (`The key, the whole key, and nothing but the key`). Specifically, `acorn_group` and `is_tou` reside solely in `households` (not duplicated in `household_peak_stats`), and `household_count` is derived dynamically via `LEFT JOIN portfolio_households + COUNT` rather than stored redundantly in `portfolios`.

---

## 4. Machine Learning Pipeline Flow

1. **Dataset:** 2013 London Smart Meter Trial (`180` residential households, `1,576,800` hourly kWh readings + weather + dynamic ToU tariff flags).
2. **Causal Day-Ahead Features (No Leakage):**
   - `lag_24` (same hour 1 day ago), `lag_48` (2 days ago), `lag_168` (7 days ago), and `rolling_mean_24` (24-hour rolling mean shifted by 24h).
   - Because every autoregressive feature is lagged **at least 24 hours**, predicting hour $t$ never leaks readings from earlier on the same day.
   - Weather (`temp`, `apparent_temp`, `humidity`), calendar (`hour`, `dayofweek`, `is_weekend`, `holiday`), and contract/segment (`is_tou`, `price_band`, `acorn_group`) complete the 14 features.
3. **Chronological Train / Validation / Test Split:**
   - **Train:** Jan – Sep 2013 (`1,146,535` rows)
   - **Validation & Calibration:** October 2013 (`133,759` rows) — selected LightGBM over Naive, 4-Week Average, Ridge, and Random Forest, and computed mean residuals per UK clock hour (`hour_correction`).
   - **Final Refit & Held-Out Test:** Refit on Jan – Oct, evaluated strictly out-of-sample on **Nov – Dec 2013** (`263,003` rows), lowering Peak WAPE from `7.00%` (raw) to **`5.74%`** (calibrated).
4. **Inference (`best_model_pipeline.pkl` → `/predict`):** `main.py` loads the scikit-learn `ColumnTransformer` + `LightGBM` pipeline and `hour_correction` dictionary once at startup; `_predict_record()` outputs `max(raw_pred + hour_correction[hour], 0.0)`.

---

## 5. Unified Capacity Thresholds, 24h Daily Curve & Soft-Delete Lifecycle

- **Single Source of Truth (`backend-mysql/db.py`):** `CAPACITY_WARN_PCT = 80.0`, `CAPACITY_LIMIT_PCT = 100.0`, and `classify_capacity(utilization_pct)` classify all portfolio, peak-load, scenario, and report responses into `OK` (`< 80%`), `Getting close` (`80%–100%` inclusive), or `Over limit` (`> 100%`).
- **True 24h Portfolio Daily Curve (`GET /api/portfolio/daily-curve`):** Sums `household_hourly_profiles.mean_kwh` per clock hour (`0..23`) for the active portfolio's actual member households (`ROUND(SUM(mean_kwh), 3)`), returning `basis: "average historical profile across all days of 2013 (weekdays and weekends pooled)"`. The mean of hours `17..19` (`44.227 kW` → `44.23 kW` for the default 60-home portfolio) reconciles with `/api/portfolio/capacity`'s `17:00–19:00` average (`44.23 kW`), while the curve's peak hour (`18:00`, `45.79 kW`) is reported separately.
- **Soft-Delete, Restore & 30-Day Purge:**
  - `prediction_history`, `portfolios`, and `scenario_runs` use `is_deleted`, `deleted_at = UTC_TIMESTAMP()`, and `delete_batch_id` (on `prediction_history` for atomic bulk clear/restore).
  - Run `python backend-mysql/migrations/001_soft_delete.py` (idempotent `information_schema` checks) to upgrade older schemas, and `python backend-mysql/purge_soft_deleted.py --days 30` (or `POST /api/admin/purge-deleted`) to purge expired rows.
  - Deleting the last portfolio is permitted and returns `configured: false` across portfolio, capacity, insights, peak-contributors, reports, and daily-curve endpoints with no `"All Households"` fallback.
