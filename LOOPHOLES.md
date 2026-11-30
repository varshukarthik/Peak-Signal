# PeakSignal — Loopholes & Pending Fixes Log

This document tracks all identified loopholes, architectural gaps, and bugs in the **PeakSignal** project, including what has already been fixed and what remains unfixed.

---

## Status Summary

| Status | Count | Notes |
|---|---|---|
| ✅ Fixed | 3 | CSV path mismatch (`backend_analytics.py`, `train_model.py`), missing backend dependencies (`requirements.txt`), unused `avg_4week` ghost feature (`train_model.py`) |
| ⏳ Pending (Unfixed) | 18 | Detailed below across Backend, Security, ML, Frontend, and Repo Hygiene |

---

## ✅ Already Fixed

1. **CSV Path Mismatch (`backend_analytics.py`, `train_model.py`)**
   - `DATA_PATHS` in `backend_analytics.py` and `data_path` in `train_model.py` previously checked only `data/processed/hourly_2013_final.csv` and skipped the root-level `hourly_2013_final.csv`. Both now check the root path first.
2. **Incomplete `requirements.txt`**
   - Added `fastapi>=0.100.0`, `uvicorn[standard]>=0.23.0`, `pydantic>=2.0.0`, and `tzdata` (needed on Windows for `Europe/London` timezone conversion).
3. **Unused `avg_4week` Ghost Feature (`train_model.py`)**
   - Removed the dead `w1..w4` shift and `pd.concat(...).mean(axis=1)` calculation for `df['avg_4week']` in `train_model.py`, since `avg_4week` was never included in `numeric_features` / `feature_cols` and the 14-feature API/frontend pipeline remains intact.

---

## ⏳ Unfixed Loopholes

### 2. Cold-Start Race Condition in `seed_from_csv()` *(Backend / SQLite)* — 🟠 High
* **Location:** `backend_analytics.py` (lines 258–300, 479–483)
* **Issue:** `is_seeded()` checks if `analytics_cache` has `>= 2` rows and `explorer_agg` is non-empty. On a fresh database, two simultaneous requests can both evaluate `is_seeded()` as `False` and run `seed_from_csv()`. Because line 295 executes `DELETE FROM explorer_agg` without a `threading.Lock` or full-ETL atomic transaction, the second thread can truncate `explorer_agg` mid-write.
* **Fix:** Wrap `_ensure_seeded` / `seed_from_csv` in a module-level `threading.Lock` and re-check `is_seeded()` inside the lock.

---

### 3. `LIKE` Wildcard Full-Table Scan / DoS *(Security / Performance)* — 🟠 High
* **Location:** `backend_analytics.py` (lines 146–149)
* **Issue:** `like = f"%{search.strip()}%"` passes user input directly into SQLite `LIKE` without escaping `%` or `_`. Inputs containing `%` or `_` force expensive wildcard scans across `input_json`, `model_used`, and `source`.
* **Fix:** Escape `\`, `%`, and `_` in `search` and append `ESCAPE '\'` to the `LIKE` clauses.

---

### 4. Unbounded `/predict/batch`, No Rate Limiting & Non-Vectorized Inference *(Security / Performance)* — 🟠 High
* **Location:** `main.py` (lines 142–143, 270–288)
* **Issue:**
  * `BatchPredictionInput.records` enforces `min_length=1` with **no `max_length`**, allowing arbitrarily huge payloads to exhaust memory/CPU.
  * Neither `/predict` nor `/predict/batch` has rate limiting.
  * `predict_batch` loops `[_predict_record(item) for item in payload.records]`, constructing a 1-row `pd.DataFrame` and invoking `pipeline.predict()` once per item instead of batching all records into a single DataFrame call.
* **Fix:** Add `max_length` (e.g., `48` or `168`), add rate limiting (e.g., `slowapi`), and vectorize `predict_batch` via a single `pd.DataFrame` + `pipeline.predict()`.

---

### 5. Unauthenticated `DELETE /predictions/history` & Missing Confirmation *(Security / UX)* — 🟠 High
* **Location:** `main.py` (lines 373–386), `frontend/src/pages/PredictionHistoryPage.tsx` (lines 72–81, 100–109)
* **Issue:** Clicking "Clear All" in `PredictionHistoryPage` immediately calls `DELETE /predictions/history` with no confirmation modal or `window.confirm()`, permanently wiping all SQLite prediction history. Backend delete endpoints also have no authentication or protection.
* **Fix:** Add a confirmation dialog on the frontend before calling `clearPredictionHistory()` / `deletePredictionRecord()`, and guard destructive endpoints if deploying beyond localhost.

---

### 6. Hardcoded Benchmark Metrics & Sample Counts *(ML Integrity)* — 🟠 High
* **Location:** `backend_analytics.py` (lines 26–39, 464–468), `frontend/src/pages/ModelInsightsPage.tsx` (lines 73–96), `frontend/src/pages/ReportsPage.tsx` (lines 213, 217), `frontend/src/pages/AboutPage.tsx` (lines 80–90)
* **Issue:** `VALIDATION_LEADERBOARD`, `TEST_BENCHMARK`, split row counts (`1146535`, `133759`, `263003`), and headline figures (`0.2427 kWh`, `5.74%`) are hardcoded constants. Retraining the model with `train_model.py` will not update the metrics displayed across Model Insights, Reports, or About.
* **Fix:** Store actual split sizes and test metrics inside `best_model_pipeline.pkl` (`bundle["benchmark_test"]` already exists) and read them dynamically in `backend_analytics.py` and the frontend pages.

---

### 7. Calibration Mismatch & Dual `.pkl` Bundle Path Risk *(ML / Backend)* — 🟡 Medium
* **Location:** `train_model.py` (lines 144–161, 185–195), `main.py` (lines 57–61)
* **Issue:**
  * `hour_correction` is computed from the **Jan–Sep** model's October validation residuals, then `pipeline` is **re-fitted on Jan–Oct**, and the pre-refit `hour_correction` is applied to the post-refit model.
  * `train_model.py` writes `best_model_pipeline.pkl` to both `models/best_model_pipeline.pkl` and root `best_model_pipeline.pkl`, while `main.py` checks `models/` first. Updating only the root `.pkl` file leaves `main.py` silently loading an older copy if `models/best_model_pipeline.pkl` exists.

---

### 8. CORS Wildcard Combined with `allow_credentials=True` *(Security)* — 🟡 Medium
* **Location:** `main.py` (lines 44–50)
* **Issue:** `allow_origins=["*"]` with `allow_credentials=True` is invalid under the CORS spec and overly permissive outside local dev.
* **Fix:** Restrict `allow_origins` to explicit origins (e.g., `["http://localhost:5173", "http://127.0.0.1:5173"]` via environment variable).

---

### 9. UTC Timestamp vs UK Local Hour Inconsistency in Analytics *(Backend / Data)* — 🟡 Medium
* **Location:** `backend_analytics.py` (lines 273–278, 310, 326)
* **Issue:** `df["hour"]` is converted to `Europe/London` local time, whereas `df["timestamp"]` remains naive UTC. In winter (Nov–Dec) they match, but during British Summer Time (Mar–Oct), `timestamp` and `hour` differ by 1 hour. Filtering `test_df` on `timestamp >= "2013-11-01"` uses UTC rather than `ts_uk`.

---

### 10. Frozen Baseline & Uncoupled Tariff/Price Band in Simulator & Forecast *(Frontend)* — 🟡 Medium
* **Location:** `frontend/src/pages/WhatIfSimulatorPage.tsx` (lines 35, 221–253), `frontend/src/pages/LiveForecastPage.tsx` (lines 341–393)
* **Issue:**
  * `const [original] = useState(BASELINE_SCENARIO)` discards the setter, so users cannot customize the baseline ("Original") scenario — only `modified`.
  * `WhatIfSimulatorPage` exposes only 8 of the 14 features (hiding `dayofweek`, `is_weekend`, `holiday`, `acorn_group`, `lag_48`, `lag_168`).
  * Both pages allow invalid combinations like `is_tou = 0` (Standard Flat) paired with `price_band = "High"`, or `is_tou = 1` paired with `price_band = "Flat"`, producing out-of-distribution inputs.

---

### 11. `PredictionHistoryPage` Search Closure, Empty Input Saving `0`, & Missing Error Handling *(Frontend)* — 🟡 Medium
* **Location:** `frontend/src/pages/PredictionHistoryPage.tsx` (lines 59–81)
* **Issue:**
  * `useEffect` depends on `[refreshTick, page, peakOnly]` and omits `search`, relying on Enter/Search button clicks while still capturing `search` in closure on page/filter changes.
  * `handleSaveActual` checks `Number.isNaN(val) || val < 0` on `Number(actualInput)` — if `actualInput` is empty `""`, `Number("")` evaluates to `0` and silently records `0.0000 kWh`.
  * `handleSaveActual`, `handleDelete`, and `handleClearAll` have no `try/catch`, swallowing API failures silently.

---

### 12. Threshold Sliders Allow Inverted Values (`Critical < Elevated`) *(Frontend & Backend)* — 🟡 Medium
* **Location:** `frontend/src/pages/PeakLoadPage.tsx` (lines 34–37, 65–91), `backend_analytics.py` (lines 641, 688–692)
* **Issue:**
  * UI sliders allow `elevated` up to `1.00` and `critical` down to `0.50`. When `elevated >= critical`, the UI displays inverted values (e.g., Elevated `0.95`, Critical `0.50`) while silently sending `Math.max(critical, elevated + 0.05)` to the API.
  * `backend_analytics.py` (`get_peak_load`) does not validate `critical_threshold > elevated_threshold` if called directly via API.

---

### 13. Misleading Overview KPIs & Single-Household Representation *(UX / Data Clarity)* — 🟡 Medium
* **Location:** `backend_analytics.py` (lines 302–340), `frontend/src/pages/OverviewPage.tsx` (lines 82–106)
* **Issue:** `demand_change_pct` compares a predicted value (`series[-1]`) against an actual value (`series[-2]`) from the Dec 2013 historical test window of a single household (`MAC000010`), yet the UI labels it as `"Hour-over-hour forecasted shift"` next to `"Latest Available Demand"` and `"Next-Hour Forecast"`, which can look like live telemetry.

---

### 14. Silent Daily Subsampling in Explorer & Unbound Report Fetch *(Backend / Frontend)* — 🟡 Medium
* **Location:** `backend_analytics.py` (lines 556–558), `frontend/src/pages/DemandExplorerPage.tsx`, `frontend/src/pages/ReportsPage.tsx` (line 36)
* **Issue:**
  * `get_explorer()` slices `daily_rows = daily_rows[::step]` when `len(daily_rows) > 90` without notifying the user that ~75% of days are skipped on a full-year query (which can hide peak daily spikes).
  * `ReportsPage` unconditionally fetches `limit: 500` on mount, silently truncating CSV exports at 500 rows if prediction history grows larger.

---

### 15. CSV Export Missing UTF-8 BOM *(Frontend)* — 🟡 Medium
* **Location:** `frontend/src/utils/export.ts` (line 44)
* **Issue:** `downloadCsv` creates a `Blob` without a leading `\uFEFF` UTF-8 BOM, causing Microsoft Excel on Windows to misdecode non-ASCII characters (e.g., `–`, `°C`).

---

### 16. `.gitignore` Outdated Paths & Tracked `.env` *(Repo Hygiene / Security)* — 🟢 Low
* **Location:** `.gitignore` (line 7), `frontend/.gitignore`
* **Issue:**
  * Root `.gitignore` ignores `data/processed/hourly_2013_final.csv` instead of `hourly_2013_final.csv` (at root), `peaksignal.db`, and `*.pkl` — leaving large data/binary files untracked by ignore rules.
  * `frontend/.gitignore` ignores `*.local` but not `.env`, and `frontend/.env` exists in the repo.

---

### 17. Hardcoded `classifyDemand` Thresholds on Live Forecast *(Frontend)* — 🟢 Low
* **Location:** `frontend/src/utils/export.ts` (lines 1–4), `frontend/src/pages/LiveForecastPage.tsx` (line 137)
* **Issue:** `LiveForecastPage` always classifies predictions using hardcoded `0.65` / `0.85` defaults, independent of threshold adjustments on `PeakLoadPage`.

---

### 18. Health Polling Without Backoff *(Frontend)* — 🟢 Low
* **Location:** `frontend/src/layouts/DashboardLayout.tsx` (lines 58–62)
* **Issue:** `setInterval(checkApiHealth, 30000)` polls `/health` every 30 seconds indefinitely even when the backend is offline or the browser tab is hidden.

---

### 19. Minor Hardcoded UI Labels & Text Mismatches *(Frontend)* — 🟢 Low
* **Location:** `AboutPage.tsx` (line 42), `OverviewPage.tsx` (line 190), `PeakLoadPage.tsx` (line 107), `ReportsPage.tsx` (lines 140, 173)
* **Issue:**
  * `AboutPage.tsx` still displays `data/processed/hourly_2013_final.csv` as its subtitle.
  * Several subtitles hardcode `"180 London households"` instead of using `kpis.dataset_households`.
  * `ReportsPage.tsx` line 173 hardcodes `"Download CSV (9 rows)"` instead of dynamically using the combined array length.
