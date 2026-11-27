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

## Production Build & Deployment

1. Build the frontend static bundle:
   ```bash
   cd frontend
   npm run build
   ```
   Set `VITE_API_BASE_URL` to your deployed FastAPI URL before building.
2. Deploy the FastAPI backend (`main.py`, `backend_analytics.py`, `best_model_pipeline.pkl`, `data/processed/hourly_2013_final.csv`) behind `uvicorn` / `gunicorn` and serve `frontend/dist/` via Nginx, Vercel, or Netlify.
