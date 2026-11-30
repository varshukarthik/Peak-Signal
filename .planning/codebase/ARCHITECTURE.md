# Architecture

**Analysis Date:** 2026-11-30

## System Overview

PeakSignal separates offline ML training, SQLite-accelerated analytics ETL, real-time FastAPI inference, and a React SPA dashboard:

1. **Offline Training (`train_model.py`):**
   - Loads `hourly_2013_final.csv` (1.57M hourly meter rows, 180 London households, 2013).
   - Converts UTC timestamps to `Europe/London` local clock (`hour`, `dayofweek`, `is_weekend`).
   - Engineers strictly causal per-household lags (`lag_24`, `lag_48`, `lag_168`, `rolling_mean_24`).
   - Chronological protocol: fits `StandardScaler` + `OneHotEncoder` + `LGBMRegressor` on Jan–Sep (`1,146,535` rows) → learns 24-hour residual bias `hour_correction` on October validation (`133,759` rows) → re-fits pipeline on Jan–Oct (`1,280,294` rows) → benchmarks on Nov–Dec test (`263,003` rows, `R² = 0.6024`, `Peak WAPE = 5.74%`).
   - Serializes pipeline, schema, and `hour_correction` into `best_model_pipeline.pkl`.

2. **Serving & Analytics Layer (`main.py` + `backend_analytics.py`):**
   - Loads `best_model_pipeline.pkl` once at module import time.
   - Initializes SQLite tables in `peaksignal.db`.
   - `AnalyticsCache` runs a one-time ETL (`seed_from_csv`) on first analytics request, compacting 1.57M rows into ~35k pre-aggregated rows in `explorer_agg` and caching `overview` and `model_insights` JSON payloads in `analytics_cache`.
   - Inference applies `max(raw_pred + hour_correction[hour], 0.0)` and flags UK peak window `[17, 18, 19]`.

3. **Frontend Dashboard (`frontend/src/`):**
   - Single-page application wrapped in `DashboardLayout` (`src/layouts/DashboardLayout.tsx`) with collapsible sidebar, `/health` status polling every 30s, and global `refreshTick` context passed via `<Outlet context={{ refreshTick, apiOnline }} />`.
   - Each page fetches from `src/services/api.ts` using typed interfaces in `src/types/index.ts`.
