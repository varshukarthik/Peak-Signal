# External Integrations & API Surface

**Analysis Date:** 2026-11-30

## Backend REST API (`main.py`)

Base URL configured in frontend via `VITE_API_BASE_URL` (defaults to `http://127.0.0.1:8000` in `frontend/src/services/api.ts`). Timeout: `30000ms`.

### Inference & Health Endpoints
- `GET /` — Service metadata and endpoint directory
- `GET /health` — Liveness probe (`status`, `model_loaded`, `features_count`, `hour_corrections_count`)
- `GET /model-info` — Model metadata, feature list, seasonal 24-hour corrections, peak hours `[17, 18, 19]`
- `POST /predict` — Single-hour demand forecast (`DemandPredictionInput` → `DemandPredictionResponse`), optionally persists to SQLite (`save_history`, `source` query params)
- `POST /predict/batch` — Multi-hour batch prediction (`BatchPredictionInput` → `BatchPredictionResponse`)

### Analytics Endpoints (`backend_analytics.py`)
- `GET /analytics/overview` — KPIs, 72h Nov–Dec actual vs predicted series (`MAC000010`), 24h distribution, weekly pattern, peak vs off-peak comparison
- `GET /analytics/explorer` — Filterable (`start_date`, `end_date`, `tariff`, `acorn`) aggregations, weekday vs weekend curves, 7×24 heatmap, automated insights
- `GET /analytics/peak-load` — Configurable `elevated_threshold` and `critical_threshold` classification and top 10 alert events
- `GET /analytics/model-insights` — Validation/test leaderboards, split importance, 24h residual curve, scatter sample, residual histogram, real test presets
- `GET /analytics/presets` — Real Nov–Dec sample feature vectors

### Prediction History CRUD (`peaksignal.db`)
- `GET /predictions/history` — Paginated, searchable (`search`), peak-filtered (`peak_only`) history
- `PATCH /predictions/history/{prediction_id}/actual` — Record observed `actual_kwh` for error tracking
- `DELETE /predictions/history/{prediction_id}` — Delete single record
- `DELETE /predictions/history` — Clear all prediction history

## Local Persistence & Artifacts

- **SQLite (`peaksignal.db`):** Accessed via `sqlite3` in `backend_analytics.py` with `PRAGMA journal_mode=WAL;`. Tables: `prediction_history`, `analytics_cache`, `explorer_agg`.
- **Model Bundle (`best_model_pipeline.pkl`):** Loaded via `joblib.load()` at `main.py` startup from `models/best_model_pipeline.pkl`, `best_model_pipeline.pkl`, or `../models/best_model_pipeline.pkl`.
- **Dataset (`hourly_2013_final.csv`):** 114 MB CSV (1,576,800 rows) read once during initial `AnalyticsCache.seed_from_csv()`.

## External Assets

- **Google Fonts (`frontend/index.html`):** Loads `Inter` and `JetBrains Mono` stylesheets from `fonts.googleapis.com`.
