"""
PeakSignal: Production FastAPI Inference Service
Module: main.py

Serves 24-hour day-ahead electricity demand predictions for residential smart meters
using the calibrated LightGBM pipeline.

Run server:
    uvicorn main:app --reload --port 8000
or:
    python main.py
"""

from pathlib import Path
from typing import List, Dict, Any, Optional
import numpy as np
import pandas as pd
import joblib
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backend_analytics import (
    analytics_cache,
    init_db,
    save_prediction_record,
    get_prediction_history,
    update_prediction_actual,
    delete_prediction_record,
    clear_prediction_history,
)

# ---------------------------------------------------------
# App Initialization & CORS
# ---------------------------------------------------------
app = FastAPI(
    title="PeakSignal Demand Forecasting API",
    description="Production REST API for residential electricity demand forecasting and peak-load management (London Smart Meter Trial).",
    version="2.0.0",
    docs_url="/docs",
    redoc_url="/redoc"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()

# ---------------------------------------------------------
# Model Loading
# ---------------------------------------------------------
MODEL_PATHS = [
    Path("models/best_model_pipeline.pkl"),
    Path("best_model_pipeline.pkl"),
    Path("../models/best_model_pipeline.pkl")
]

bundle = None
for p in MODEL_PATHS:
    if p.exists():
        try:
            bundle = joblib.load(p)
            print(f"Loaded PeakSignal model bundle from: {p}")
            break
        except Exception as e:
            print(f"Warning: Failed loading from {p}: {e}")

if bundle is None:
    raise RuntimeError(
        "Model bundle could not be found. Please run 'python train_model.py' to generate 'models/best_model_pipeline.pkl'."
    )

pipeline = bundle["pipeline"]
hour_correction = bundle.get("hour_correction", {})
feature_cols = bundle.get("features", [])
model_name = bundle.get("model_name", "LightGBM")


# ---------------------------------------------------------
# Request & Response Schemas
# ---------------------------------------------------------
class DemandPredictionInput(BaseModel):
    lag_24: float = Field(..., ge=0.0, description="Household consumption at same hour yesterday (kWh)", example=0.425)
    lag_48: float = Field(..., ge=0.0, description="Household consumption at same hour 2 days ago (kWh)", example=0.380)
    lag_168: float = Field(..., ge=0.0, description="Household consumption at same hour 7 days ago (kWh)", example=0.450)
    rolling_mean_24: float = Field(..., ge=0.0, description="24-hour rolling mean shifted by 24h (kWh)", example=0.365)
    is_weekend: int = Field(..., ge=0, le=1, description="Weekend flag (1 if Saturday/Sunday, else 0)", example=0)
    holiday: int = Field(..., ge=0, le=1, description="UK Bank holiday flag (1 if holiday, else 0)", example=0)
    temp: float = Field(..., description="Ambient temperature (°C)", example=5.2)
    apparent_temp: float = Field(..., description="Feels-like temperature (°C)", example=3.1)
    humidity: float = Field(..., ge=0.0, le=1.0, description="Relative humidity (0.0 to 1.0)", example=0.85)
    is_tou: int = Field(..., ge=0, le=1, description="Tariff contract: 1 for Dynamic ToU, 0 for Standard Flat", example=1)
    hour: int = Field(..., ge=0, le=23, description="UK local clock hour (0 to 23)", example=18)
    dayofweek: int = Field(..., ge=0, le=6, description="Day of week (0=Monday, 6=Sunday)", example=2)
    price_band: str = Field(..., description="Tariff price band: 'Normal', 'Flat', 'High', or 'Low'", example="High")
    acorn_group: str = Field(..., description="CACI demographic segment ('Affluent' or 'Comfortable')", example="Comfortable")

    model_config = {
        "json_schema_extra": {
            "example": {
                "lag_24": 0.425,
                "lag_48": 0.380,
                "lag_168": 0.450,
                "rolling_mean_24": 0.365,
                "is_weekend": 0,
                "holiday": 0,
                "temp": 5.2,
                "apparent_temp": 3.1,
                "humidity": 0.85,
                "is_tou": 1,
                "hour": 18,
                "dayofweek": 2,
                "price_band": "High",
                "acorn_group": "Comfortable"
            }
        }
    }


class DemandPredictionResponse(BaseModel):
    predicted_kwh: float = Field(..., description="Final calibrated demand forecast (kWh)")
    raw_model_prediction: float = Field(..., description="Base ML prediction before seasonal residual bias correction (kWh)")
    hour_correction_applied: float = Field(..., description="Seasonal winter residual adjustment for this clock hour (kWh)")
    is_peak_period: bool = Field(..., description="Whether this hour falls in the critical UK peak period (5:00-8:00 PM / hours 17-19)")
    tariff_type: str = Field(..., description="Time-of-Use (Dynamic) or Standard Flat")
    hour: int = Field(..., description="UK clock hour (0-23)")
    price_band: str = Field(..., description="Price band for this hour")
    acorn_group: str = Field(..., description="Demographic segment")
    model_used: str = Field(..., description="Winning model architecture")
    prediction_id: Optional[int] = Field(default=None, description="Persisted SQLite history ID if saved")


class ActualUpdateInput(BaseModel):
    actual_kwh: float = Field(..., ge=0.0, description="Observed actual demand (kWh)")


class BatchPredictionInput(BaseModel):
    records: List[DemandPredictionInput] = Field(..., min_length=1, description="List of hourly prediction input records")


class BatchPredictionResponse(BaseModel):
    total_records: int
    total_predicted_kwh: float
    peak_period_predicted_kwh: float
    predictions: List[DemandPredictionResponse]


# ---------------------------------------------------------
# Helper Prediction Function
# ---------------------------------------------------------
def _predict_record(item: DemandPredictionInput) -> DemandPredictionResponse:
    row_df = pd.DataFrame([{
        "lag_24": item.lag_24,
        "lag_48": item.lag_48,
        "lag_168": item.lag_168,
        "rolling_mean_24": item.rolling_mean_24,
        "is_weekend": item.is_weekend,
        "holiday": item.holiday,
        "temp": item.temp,
        "apparent_temp": item.apparent_temp,
        "humidity": item.humidity,
        "is_tou": item.is_tou,
        "hour": item.hour,
        "dayofweek": item.dayofweek,
        "price_band": item.price_band,
        "acorn_group": item.acorn_group
    }])

    # Base pipeline prediction
    raw_pred = float(pipeline.predict(row_df)[0])
    
    # Apply seasonal hour correction (int key lookup)
    correction = float(hour_correction.get(item.hour, hour_correction.get(str(item.hour), 0.0)))
    final_pred = max(raw_pred + correction, 0.0)

    # UK clock peak period is 5:00-8:00 PM (hours 17, 18, 19)
    is_peak = item.hour in [17, 18, 19]
    tariff = "Time-of-Use" if item.is_tou == 1 else "Standard Flat"

    return DemandPredictionResponse(
        predicted_kwh=round(final_pred, 4),
        raw_model_prediction=round(raw_pred, 4),
        hour_correction_applied=round(correction, 4),
        is_peak_period=is_peak,
        tariff_type=tariff,
        hour=item.hour,
        price_band=item.price_band,
        acorn_group=item.acorn_group,
        model_used=model_name
    )


# ---------------------------------------------------------
# Endpoints
# ---------------------------------------------------------
@app.get("/")
def root():
    """Welcome endpoint providing service overview and documentation link."""
    return {
        "service": "PeakSignal Demand Forecasting API",
        "version": "2.0.0",
        "status": "online",
        "documentation": "/docs",
        "model_architecture": model_name,
        "endpoints": {
            "health": "GET /health",
            "model_info": "GET /model-info",
            "predict_single": "POST /predict",
            "predict_batch": "POST /predict/batch"
        }
    }


@app.get("/health")
@app.get("/api/status")
def health_check():
    """Liveness probe confirming model is loaded and ready for inference."""
    return {
        "status": "healthy",
        "model_loaded": pipeline is not None,
        "features_count": len(feature_cols),
        "hour_corrections_count": len(hour_correction)
    }


@app.get("/model-info")
def model_info():
    """Returns model metadata, feature schema, and 24-hour seasonal residual corrections."""
    return {
        "model_name": model_name,
        "features": feature_cols,
        "seasonal_hour_corrections": {int(k): round(float(v), 4) for k, v in hour_correction.items()},
        "peak_hours_uk": [17, 18, 19],
        "training_protocol": "Jan-Sep Train -> October Validation Selection -> Re-fit Jan-Oct -> Nov-Dec Test"
    }


@app.post("/predict", response_model=DemandPredictionResponse)
def predict_single(
    data: DemandPredictionInput,
    save_history: bool = Query(default=True, description="Persist prediction to SQLite history"),
    source: str = Query(default="live_forecast", description="Originating UI feature"),
):
    """
    Predict residential electricity demand (kWh) for a single household hour.
    Applies the full preprocessing pipeline + calibrated seasonal residual adjustment.
    """
    try:
        res = _predict_record(data)
        if save_history:
            pred_id = save_prediction_record(
                predicted_kwh=res.predicted_kwh,
                raw_model_prediction=res.raw_model_prediction,
                hour_correction_applied=res.hour_correction_applied,
                is_peak_period=res.is_peak_period,
                model_used=res.model_used,
                input_data=data.model_dump(),
                source=source,
            )
            res.prediction_id = pred_id
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Inference error: {str(e)}")


@app.post("/predict/batch", response_model=BatchPredictionResponse)
def predict_batch(payload: BatchPredictionInput):
    """
    Predict electricity demand for a sequence of hours (e.g. 24-hour day-ahead horizon).
    Aggregates total 24h consumption and critical 5:00-8:00 PM peak-period demand.
    """
    try:
        results = [_predict_record(item) for item in payload.records]
        total_kwh = sum(r.predicted_kwh for r in results)
        peak_kwh = sum(r.predicted_kwh for r in results if r.is_peak_period)

        return BatchPredictionResponse(
            total_records=len(results),
            total_predicted_kwh=round(total_kwh, 4),
            peak_period_predicted_kwh=round(peak_kwh, 4),
            predictions=results
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Batch inference error: {str(e)}")


# ---------------------------------------------------------
# Historical Analytics, Model Insights & Prediction History
# ---------------------------------------------------------
@app.get("/analytics/overview")
def analytics_overview():
    """Returns real KPIs, Nov-Dec test-window actual vs predicted series, and historical distributions."""
    try:
        return analytics_cache.get_overview(pipeline, hour_correction)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Analytics overview error: {str(e)}")


@app.get("/analytics/explorer")
def analytics_explorer(
    start_date: Optional[str] = Query(default=None, description="Start date YYYY-MM-DD"),
    end_date: Optional[str] = Query(default=None, description="End date YYYY-MM-DD"),
    tariff: str = Query(default="all", description="Filter: all, tou, or flat"),
    acorn: str = Query(default="all", description="Filter: all, Affluent, or Comfortable"),
):
    """Returns filtered historical demand series, weekday/weekend profiles, and 7x24 heatmap."""
    try:
        analytics_cache._ensure_seeded(pipeline, hour_correction)
        return analytics_cache.get_explorer(start_date=start_date, end_date=end_date, tariff=tariff, acorn=acorn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Explorer analytics error: {str(e)}")


@app.get("/analytics/peak-load")
def analytics_peak_load(
    elevated_threshold: float = Query(default=0.65, ge=0.1, le=5.0),
    critical_threshold: float = Query(default=0.85, ge=0.1, le=5.0),
):
    """Returns peak load analysis, configurable threshold classifications, and high-demand events."""
    try:
        analytics_cache._ensure_seeded(pipeline, hour_correction)
        return analytics_cache.get_peak_load(
            elevated_threshold=elevated_threshold,
            critical_threshold=critical_threshold,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Peak load analytics error: {str(e)}")


@app.get("/analytics/model-insights")
def analytics_model_insights():
    """Returns actual validation/test leaderboards, feature importances, residual distributions, and presets."""
    try:
        return analytics_cache.get_model_insights(pipeline, hour_correction)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Model insights error: {str(e)}")


@app.get("/analytics/presets")
def analytics_presets():
    """Returns real sample household-hour feature vectors from the Nov-Dec test period."""
    try:
        insights = analytics_cache.get_model_insights(pipeline, hour_correction)
        return {"presets": insights["presets"]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Presets error: {str(e)}")


@app.get("/predictions/history")
def list_prediction_history(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    search: str = Query(default=""),
    peak_only: bool = Query(default=False),
):
    """Returns persisted prediction history from SQLite."""
    return get_prediction_history(limit=limit, offset=offset, search=search, peak_only=peak_only)


@app.patch("/predictions/history/{prediction_id}/actual")
def record_actual_demand(prediction_id: int, body: ActualUpdateInput):
    """Updates a stored prediction with observed actual demand (kWh) for error tracking."""
    updated = update_prediction_actual(prediction_id, body.actual_kwh)
    if not updated:
        raise HTTPException(status_code=404, detail="Prediction record not found")
    return {"status": "updated", "id": prediction_id, "actual_kwh": body.actual_kwh}


@app.delete("/predictions/history/{prediction_id}")
def remove_prediction_record(prediction_id: int):
    """Deletes a single prediction history record."""
    deleted = delete_prediction_record(prediction_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Prediction record not found")
    return {"status": "deleted", "id": prediction_id}


@app.delete("/predictions/history")
def remove_all_prediction_history():
    """Clears all prediction history records."""
    count = clear_prediction_history()
    return {"status": "cleared", "deleted_count": count}


# ---------------------------------------------------------
# Standalone Execution Entrypoint
# ---------------------------------------------------------
if __name__ == "__main__":
    import os
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port)
