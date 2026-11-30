# PeakSignal — Electricity Demand Forecasting & Energy Intelligence Platform

PeakSignal is a full-stack machine learning energy intelligence platform that forecasts 1-hour-ahead residential electricity demand (kWh) using a calibrated **LightGBM** pipeline trained on the London Smart Meter Trial dataset (180 households, 1,576,800 hourly records across 2013).

## Project Structure

```text
PeakSignal/
├── main.py                              # FastAPI service (inference, analytics, SQLite history)
├── backend_analytics.py                 # Cached dataset aggregations & SQLite persistence
├── train_model.py                       # Reproducible model training & export script
├── best_model_pipeline.pkl              # Trained LightGBM + ColumnTransformer + Hour Calibration
├── requirements.txt                     # Python ML & API dependencies
├── data/processed/hourly_2013_final.csv # Processed 2013 hourly smart meter dataset
├── notebooks/PeakSignal_final_end_to_end.ipynb
└── frontend/                            # React + Vite + TypeScript + Tailwind CSS dashboard
    ├── .env                             # VITE_API_BASE_URL=http://127.0.0.1:8000
    └── src/
        ├── components/
        ├── layouts/
        ├── pages/
        ├── services/api.ts
        ├── types/index.ts
        └── utils/export.ts
```

## Quick Start (Local Development)

### 1. Start the FastAPI Backend

```bash
pip install -r requirements.txt fastapi uvicorn pydantic
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

API docs are available at `http://127.0.0.1:8000/docs`.

### 2. Start the React + Vite Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

## FastAPI Endpoints Used

- `GET /health` — API & model readiness check
- `GET /model-info` — Model schema, features, and 24-hour seasonal calibration values
- `POST /predict` — Single-hour demand prediction (persists to SQLite when `save_history=true`)
- `POST /predict/batch` — Multi-hour batch prediction
- `GET /analytics/overview` — KPIs, Nov–Dec test window actual vs predicted series, hourly/weekly distributions
- `GET /analytics/explorer` — Filtered historical demand & 7×24 heatmap
- `GET /analytics/peak-load` — Configurable Normal/Elevated/Critical peak load analysis
- `GET /analytics/model-insights` — Validation/test leaderboards, feature importances, residuals, presets
- `GET /analytics/presets` — Real household-hour presets from held-out test data
- `GET /predictions/history` — Paginated SQLite prediction history
- `PATCH /predictions/history/{id}/actual` — Record observed actual kWh for error tracking
- `DELETE /predictions/history/{id}` & `DELETE /predictions/history` — Manage history records

### Residential Manager Enhancements (Phase 1 & Phase 2)

- `GET /api/portfolio` — Fetch active household portfolio configuration and dataset coverage
- `GET /api/portfolios` — List all saved household portfolios with active flags and metadata
- `POST /api/portfolios/{id}/activate` — Switch active portfolio used across all analytics
- `DELETE /api/portfolios/{id}` — Delete portfolio and its household associations
- `POST /api/portfolio` — Create household portfolio with explicit selection or deterministic first-N, plus allocated capacity (kW)
- `PUT /api/portfolio/{id}` — Update monitored households, explicit inclusions/exclusions, and allocated capacity
- `GET /api/portfolio/households` — List all household IDs in the active portfolio
- `GET /api/portfolio/available-households` — List all 180 trial households with Acorn group and tariff metadata
- `GET /api/portfolio/insights` — Aggregate demand analytics scaled to configured portfolio size
- `GET /api/portfolio/capacity` — Capacity adequacy check ($H = C - P$, $U = P/C \times 100$, status `Sufficient` / `Limited Headroom` / `Exceeded`)
- `GET /api/portfolio/peak-contributors` — Ranked household coincident peak contribution (17:00–19:00 UK evening peak), peak share %, and peak-to-average ratios
- `GET /api/portfolio/households/{household_id}/profile` — 24-hour diurnal profile of individual household vs active portfolio average with statistical classification
- `GET /api/reports/capacity-plan` — Executive capacity planning report payload with exportable CSV dataset
- `POST /api/scenarios/run` — Run demand and capacity scenario simulations (Normal, Rainy, Hot, Cold, Festival, Weekend, Custom, Alt. Capacity, Demand Management, Portfolio Scaling)
- `GET /api/scenarios/history` — Paginated scenario run audit history
- `DELETE /api/scenarios/history/{id}` — Remove individual scenario run from ledger

> **Measurement & Coincident Peak Integrity:** London dataset observations are 1-hour energy totals in kWh. For 1-hour intervals, $1\text{ kWh} / 1\text{ h} = 1\text{ kW}$ average power. Coincident peak demand is strictly computed by summing simultaneous household draws at identical clock timestamps, preventing non-coincident peak inflation.
>
> **Note on Festival & Demand-Response Scenarios:** The LightGBM model is not trained on festival-specific events or hypothetical demand-response curtailments. These scenarios apply explicit manager-defined illustrative assumptions and are transparently labelled as illustrative assumptions in all ledger records and UI displays.

## Production Build & Deployment

1. Build the frontend static bundle:
   ```bash
   cd frontend
   npm run build
   ```
   Set `VITE_API_BASE_URL` to your deployed FastAPI URL before building.
2. Deploy the FastAPI backend (`main.py`, `backend_analytics.py`, `best_model_pipeline.pkl`, `data/processed/hourly_2013_final.csv`) behind `uvicorn` / `gunicorn` and serve `frontend/dist/` via Nginx, Vercel, or Netlify.
