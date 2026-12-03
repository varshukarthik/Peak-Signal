# PeakSignal — Day-Ahead Electricity Demand Forecasting & Capacity Intelligence

PeakSignal is a multi-page web platform for **day-ahead** residential electricity demand forecasting (`LightGBM` + October hourly calibration) and microgrid capacity planning, built with **vanilla HTML5/CSS3/ES6+ JavaScript**, **Chart.js**, **FastAPI**, and **MySQL 8**.

> **Legacy Stack Notice:** The root files `main.py`, `backend_analytics.py`, and `peaksignal.db` are the **legacy SQLite stack** (kept temporarily for reference/parity comparison; do not use for active development). The active stack lives in `backend-mysql/` and `frontend/`.

---

## Requirements

- **Python:** 3.10+ (`python --version`)
- **MySQL Server:** **8.0.16 or newer** (required for enforced `CHECK` constraints)
  - Verify CLI version:
    ```powershell
    mysql --version
    ```
    *(On Windows if not in PATH: `& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" --version`)*
  - Verify running server version inside MySQL:
    ```sql
    SELECT VERSION();
    ```
- **Python Dependencies:** Install via `pip install -r backend-mysql/requirements.txt`

---

## Setup & Running Locally

### 1. Configure MySQL Environment
1. Copy `backend-mysql/.env.example` to `backend-mysql/.env`:
   ```powershell
   Copy-Item backend-mysql/.env.example backend-mysql/.env
   ```
2. Edit `backend-mysql/.env` and configure:
   - `MYSQL_HOST` (default `127.0.0.1`)
   - `MYSQL_PORT` (default `3306`)
   - `MYSQL_USER` (default `root`)
   - `MYSQL_PASSWORD` (your local MySQL password — never commit `.env`)
   - `MYSQL_DATABASE` (default `peaksignal`)
   - `PORT` (default `8000`)

### 2. Create Normalized MySQL Schema
```powershell
cd Peak-Signal/backend-mysql
mysql -u root -p < schema.sql
```
*(In PowerShell if `<` redirection is unavailable, run: `Get-Content schema.sql -Raw | mysql -u root -p`)*

### 3. Seed Database (`seed.py`)
```powershell
python seed.py
```
- **Current dependency:** `seed.py` currently depends on `peaksignal.db` because `data/processed/hourly_2013_final.csv` is not present in the repository.
- If `Peak-Signal/data/processed/hourly_2013_final.csv` exists, `seed.py` computes everything from the raw 1.57M-row CSV.
- If that CSV is missing, `seed.py` automatically falls back to migrating the pre-aggregated tables from `Peak-Signal/peaksignal.db`.

#### Adding `hourly_2013_final.csv` Later & Re-Seeding
To seed directly from raw data instead of `peaksignal.db`, place the dataset file at:
```text
Peak-Signal/data/processed/hourly_2013_final.csv
```
Then re-run `python seed.py` inside `Peak-Signal/backend-mysql/`. Existing user portfolios, prediction history, and scenario runs are preserved while reference households, hourly profiles, `explorer_daily_hourly_agg`, and `analytics_snapshots` are refreshed cleanly.

### 4. Start Terminal 1 — FastAPI Backend (Port `8000`)
```powershell
cd Peak-Signal/backend-mysql
uvicorn main:app --host 127.0.0.1 --port 8000
```
- Swagger API Docs: `http://127.0.0.1:8000/docs`
- Run automated API test suite: `python test_api.py`

### 5. Start Terminal 2 — Vanilla Frontend Server (Port `5500`)
```powershell
cd Peak-Signal/frontend
python -m http.server 5500
```

---

## Application Page URLs

| Page | URL |
|---|---|
| Overview (Home) | `http://127.0.0.1:5500/index.html` |
| Household Portfolio & Capacity | `http://127.0.0.1:5500/portfolio.html` |
| Day-Ahead Live Forecast | `http://127.0.0.1:5500/forecast.html` |
| What-If Scenario Simulator | `http://127.0.0.1:5500/simulator.html` |
| Historical Demand Explorer | `http://127.0.0.1:5500/explorer.html` |
| Peak Load Thresholds | `http://127.0.0.1:5500/peak-load.html` |
| Model Insights & Benchmarks | `http://127.0.0.1:5500/model-insights.html` |
| Exportable CSV & PDF Reports | `http://127.0.0.1:5500/reports.html` |
| Prediction History Ledger | `http://127.0.0.1:5500/history.html` |
| Architecture & Methodology | `http://127.0.0.1:5500/about.html` |

---

## Hardening Features & Database Migrations

- **Idempotent Soft-Delete Migration:** On an existing MySQL database created before Phase 4, run:
  ```powershell
  cd Peak-Signal/backend-mysql
  python migrations/001_soft_delete.py
  ```
  (Fresh installs running `schema.sql` already include `is_deleted`, `deleted_at`, and `delete_batch_id`.)
- **Unified Capacity Thresholds:** `backend-mysql/db.py` defines `CAPACITY_WARN_PCT = 80.0`, `CAPACITY_LIMIT_PCT = 100.0`, and `classify_capacity()` (`< 80%` → `OK`, `80–100%` → `Getting close`, `> 100%` → `Over limit`), consumed across all API responses, UI pages, and CSV/print reports.
- **24-Hour Portfolio Daily Curve:** `GET /api/portfolio/daily-curve` sums per-household 2013 `mean_kwh` across the active portfolio's members (`average historical profile across all days of 2013 (weekdays and weekends pooled)`), kept distinct from `/api/portfolio/capacity`'s 17:00–19:00 window average (`44.23 kW` for the default 60-home portfolio).
- **Soft-Delete, Restore & 30-Day Purge:** Deleting predictions, bulk-cleared prediction batches (`delete_batch_id`), portfolios, or scenario runs marks rows `is_deleted = 1` with `deleted_at = UTC_TIMESTAMP()`. Planners can restore via Undo toasts, `GET /api/deleted` ("Recently deleted" panels), or `POST .../restore` endpoints. Permanently purge expired rows with:
  ```powershell
  cd Peak-Signal/backend-mysql
  python purge_soft_deleted.py --days 30
  ```
