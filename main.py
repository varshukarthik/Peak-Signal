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
    # Portfolio
    get_all_household_ids,
    get_available_households_metadata,
    get_total_household_count,
    get_active_portfolio,
    get_all_portfolios,
    set_active_portfolio,
    delete_portfolio,
    create_portfolio,
    update_portfolio,
    get_portfolio_insights,
    get_portfolio_capacity_adequacy,
    get_portfolio_peak_contributors,
    get_household_demand_profile,
    generate_capacity_planning_report,
    # Scenario runs
    save_scenario_run,
    get_scenario_history,
    delete_scenario_run,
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
# Portfolio & Scenario Pydantic Schemas
# ---------------------------------------------------------
class PortfolioCreateRequest(BaseModel):
    portfolio_name: str = Field(default="Default Portfolio", description="Human-readable portfolio name")
    household_count: Optional[int] = Field(default=None, ge=1, description="Number of households to monitor (optional if household_ids provided)")
    allocated_capacity_kw: float = Field(default=50.0, gt=0.0, description="Allocated microgrid/feeder capacity in kW")
    household_ids: Optional[List[str]] = Field(default=None, description="Explicit list of selected household IDs (e.g. custom 60 households)")


class PortfolioUpdateRequest(BaseModel):
    portfolio_name: Optional[str] = None
    household_count: Optional[int] = Field(default=None, ge=1, description="New household count")
    allocated_capacity_kw: Optional[float] = Field(default=None, gt=0.0, description="New capacity limit in kW")
    household_ids: Optional[List[str]] = Field(default=None, description="Explicit list of selected household IDs")


class ScenarioRunRequest(BaseModel):
    scenario_name: str = Field(..., description="Label for this scenario run")
    scenario_type: str = Field(
        ...,
        description="One of: normal, rainy, hot, cold, festival, weekend, custom, capacity, reduction, scaling",
    )
    # Base features (from existing DemandPredictionInput)
    lag_24: float = Field(default=0.425, ge=0.0)
    lag_48: float = Field(default=0.380, ge=0.0)
    lag_168: float = Field(default=0.450, ge=0.0)
    rolling_mean_24: float = Field(default=0.365, ge=0.0)
    is_weekend: int = Field(default=0, ge=0, le=1)
    holiday: int = Field(default=0, ge=0, le=1)
    temp: float = Field(default=10.0)
    apparent_temp: float = Field(default=8.0)
    humidity: float = Field(default=0.75, ge=0.0, le=1.0)
    is_tou: int = Field(default=1, ge=0, le=1)
    hour: int = Field(default=18, ge=0, le=23)
    dayofweek: int = Field(default=2, ge=0, le=6)
    price_band: str = Field(default="High")
    acorn_group: str = Field(default="Comfortable")
    # Scenario-specific overrides
    scenario_temp: Optional[float] = Field(default=None, description="Override temperature for weather scenarios")
    scenario_apparent_temp: Optional[float] = Field(default=None)
    scenario_humidity: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    scenario_is_weekend: Optional[int] = Field(default=None, ge=0, le=1)
    scenario_holiday: Optional[int] = Field(default=None, ge=0, le=1)
    # Festival-specific
    festival_name: Optional[str] = None
    festival_adjustment_pct: Optional[float] = Field(
        default=None,
        description="Manager-defined % demand adjustment for festival (illustrative only)",
    )
    # Capacity-specific scenarios (New in Phase 2)
    scenario_capacity_kw: Optional[float] = Field(
        default=None, gt=0.0, description="Alternative capacity limit in kW for capacity simulation"
    )
    demand_reduction_pct: Optional[float] = Field(
        default=None, description="Illustrative demand reduction % (e.g. 5, 10, 15) for demand-side response"
    )
    additional_household_count: Optional[int] = Field(
        default=None, description="Number of additional actual households to simulate adding to portfolio"
    )
    # Save options
    save_to_history: bool = Field(default=True)
    portfolio_id: Optional[int] = None


# ---------------------------------------------------------
# Portfolio Endpoints
# ---------------------------------------------------------
@app.get("/api/portfolio")
def get_portfolio():
    """Returns the active portfolio configuration, or a default unconfigured state."""
    total_available = get_total_household_count()
    portfolio = get_active_portfolio()
    if portfolio is None:
        return {
            "configured": False,
            "total_available": total_available,
            "message": "No portfolio configured. Use POST /api/portfolio to set one.",
        }
    return {
        "configured": True,
        "total_available": total_available,
        **portfolio,
    }


@app.get("/api/portfolios")
def list_all_portfolios():
    """Returns all saved named portfolios with their household count, capacity, and active status."""
    return get_all_portfolios()


@app.post("/api/portfolios/{portfolio_id}/activate")
def activate_portfolio_endpoint(portfolio_id: int):
    """Sets the designated portfolio as active."""
    success = set_active_portfolio(portfolio_id)
    if not success:
        raise HTTPException(status_code=404, detail=f"Portfolio {portfolio_id} not found.")
    return {"status": "activated", "portfolio_id": portfolio_id}


@app.delete("/api/portfolios/{portfolio_id}")
def delete_portfolio_endpoint(portfolio_id: int):
    """Deletes a portfolio with confirmation."""
    success = delete_portfolio(portfolio_id)
    if not success:
        raise HTTPException(status_code=404, detail=f"Portfolio {portfolio_id} not found.")
    return {"status": "deleted", "portfolio_id": portfolio_id}


@app.get("/api/portfolio/available-households")
def list_available_households():
    """Lists all 180 available dataset households with demographic and tariff metadata."""
    return get_available_households_metadata()


@app.post("/api/portfolio", status_code=201)
def create_portfolio_endpoint(body: PortfolioCreateRequest):
    """Creates a named household portfolio with custom IDs and allocated capacity."""
    all_ids = get_all_household_ids()
    all_ids_set = set(all_ids)
    total_available = len(all_ids_set)

    if body.household_ids is not None:
        invalid_ids = [hid for hid in body.household_ids if hid not in all_ids_set]
        if invalid_ids:
            raise HTTPException(
                status_code=422,
                detail=f"Invalid household IDs provided: {invalid_ids[:5]} (not present in dataset).",
            )
        selected = list(dict.fromkeys(body.household_ids))
        if len(selected) == 0:
            raise HTTPException(status_code=422, detail="Selected household list cannot be empty.")
        if len(selected) > total_available:
            raise HTTPException(
                status_code=422,
                detail=f"Selected count ({len(selected)}) exceeds available households ({total_available}).",
            )
        count = len(selected)
    else:
        if body.household_count is None:
            raise HTTPException(status_code=422, detail="Either household_count or household_ids must be specified.")
        if body.household_count > total_available:
            raise HTTPException(
                status_code=422,
                detail=f"household_count ({body.household_count}) exceeds available households ({total_available}).",
            )
        count = body.household_count
        selected = all_ids[:count]

    cap = body.allocated_capacity_kw or 50.0
    result = create_portfolio(body.portfolio_name, count, selected, capacity_kw=cap)
    return {"configured": True, "total_available": total_available, **result}


@app.put("/api/portfolio/{portfolio_id}")
def update_portfolio_endpoint(portfolio_id: int, body: PortfolioUpdateRequest):
    """Updates an existing portfolio's household membership, capacity limit, or name."""
    all_ids = get_all_household_ids()
    all_ids_set = set(all_ids)
    total_available = len(all_ids_set)

    if body.household_ids is not None:
        invalid_ids = [hid for hid in body.household_ids if hid not in all_ids_set]
        if invalid_ids:
            raise HTTPException(
                status_code=422,
                detail=f"Invalid household IDs provided: {invalid_ids[:5]} (not present in dataset).",
            )
        selected = list(dict.fromkeys(body.household_ids))
        if len(selected) == 0:
            raise HTTPException(status_code=422, detail="Selected household list cannot be empty.")
        if len(selected) > total_available:
            raise HTTPException(
                status_code=422,
                detail=f"Selected count ({len(selected)}) exceeds available households ({total_available}).",
            )
        count = len(selected)
    elif body.household_count is not None:
        if body.household_count > total_available:
            raise HTTPException(
                status_code=422,
                detail=f"household_count ({body.household_count}) exceeds available households ({total_available}).",
            )
        count = body.household_count
        selected = all_ids[:count]
    else:
        # Keep existing count if only updating name/capacity
        port = get_active_portfolio()
        count = port["household_count"] if port else total_available
        selected = port["household_ids"] if port else all_ids

    name = body.portfolio_name or "Default Portfolio"
    result = update_portfolio(portfolio_id, name, count, selected, capacity_kw=body.allocated_capacity_kw)
    if result is None:
        raise HTTPException(status_code=404, detail=f"Portfolio {portfolio_id} not found.")
    return {"configured": True, "total_available": total_available, **result}


@app.get("/api/portfolio/households")
def list_portfolio_households():
    """Lists the household IDs in the active portfolio."""
    portfolio = get_active_portfolio()
    if portfolio is None:
        all_ids = get_all_household_ids()
        return {"portfolio_id": None, "household_ids": all_ids, "count": len(all_ids)}
    return {
        "portfolio_id": portfolio["id"],
        "portfolio_name": portfolio["portfolio_name"],
        "household_ids": portfolio["household_ids"],
        "count": portfolio["household_count"],
        "allocated_capacity_kw": portfolio.get("allocated_capacity_kw", 50.0),
    }


@app.get("/api/portfolio/insights")
def portfolio_insights_endpoint():
    """Returns demand analytics aggregated to the configured portfolio size."""
    try:
        return get_portfolio_insights()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Portfolio insights error: {str(e)}")


@app.get("/api/portfolio/capacity")
def portfolio_capacity_endpoint(portfolio_id: Optional[int] = None):
    """Calculates residential capacity adequacy: Headroom H = C - P, Utilization U%, and status."""
    try:
        return get_portfolio_capacity_adequacy(portfolio_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Capacity adequacy error: {str(e)}")


@app.get("/api/portfolio/peak-contributors")
def portfolio_peak_contributors_endpoint(
    portfolio_id: Optional[int] = None,
    limit: int = Query(default=15, ge=1, le=180),
):
    """Returns ranked peak-drawing households and their % contribution to coincident portfolio peak."""
    try:
        return get_portfolio_peak_contributors(portfolio_id=portfolio_id, limit=limit)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Peak contributors error: {str(e)}")


@app.get("/api/portfolio/households/{household_id}/profile")
def household_demand_profile_endpoint(household_id: str, portfolio_id: Optional[int] = None):
    """Returns 24-hour diurnal profile of individual household alongside portfolio mean."""
    try:
        res = get_household_demand_profile(household_id, portfolio_id=portfolio_id)
        if not res.get("found"):
            raise HTTPException(status_code=404, detail=res.get("error", "Household not found"))
        return res
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Household profile error: {str(e)}")


@app.get("/api/reports/capacity-plan")
def capacity_planning_report_endpoint(portfolio_id: Optional[int] = None):
    """Generates a complete Residential Portfolio Capacity Planning report."""
    try:
        return generate_capacity_planning_report(portfolio_id=portfolio_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Report error: {str(e)}")


# ---------------------------------------------------------
# Scenario Endpoints
# ---------------------------------------------------------
@app.post("/api/scenarios/run")
def run_scenario(body: ScenarioRunRequest):
    """
    Runs a scenario simulation and optionally saves to history.
    Festival scenarios apply a manager-defined % adjustment to the baseline —
    they are explicitly labelled as illustrative assumptions, NOT ML predictions.
    """
    try:
        # Build baseline input (use body base features as-is)
        baseline_input = DemandPredictionInput(
            lag_24=body.lag_24,
            lag_48=body.lag_48,
            lag_168=body.lag_168,
            rolling_mean_24=body.rolling_mean_24,
            is_weekend=body.is_weekend,
            holiday=body.holiday,
            temp=body.temp,
            apparent_temp=body.apparent_temp,
            humidity=body.humidity,
            is_tou=body.is_tou,
            hour=body.hour,
            dayofweek=body.dayofweek,
            price_band=body.price_band,
            acorn_group=body.acorn_group,
        )
        baseline_res = _predict_record(baseline_input)
        baseline_kwh = baseline_res.predicted_kwh

        is_festival = body.scenario_type == "festival"
        is_capacity_sim = body.scenario_type == "capacity"
        is_reduction = body.scenario_type == "reduction"
        is_scaling = body.scenario_type == "scaling"

        festival_note: Optional[str] = None
        scenario_kwh: float
        scenario_params: Dict[str, Any] = {}

        # Fetch active portfolio for capacity context
        port = get_active_portfolio()
        current_cap = port["allocated_capacity_kw"] if port else 50.0

        if is_festival:
            adj_pct = body.festival_adjustment_pct or 0.0
            scenario_kwh = round(baseline_kwh * (1 + adj_pct / 100.0), 4)
            festival_note = (
                f"Festival scenario '{body.festival_name or 'Unnamed'}': "
                f"{adj_pct:+.1f}% manager-defined demand adjustment applied to the ML baseline. "
                f"This is an ILLUSTRATIVE MANAGER ASSUMPTION — NOT an ML prediction. "
                f"The LightGBM model has not been trained on festival-specific data."
            )
            scenario_params = {
                "festival_name": body.festival_name,
                "festival_adjustment_pct": adj_pct,
                "baseline_kwh": baseline_kwh,
            }
        elif is_capacity_sim:
            # Alternative capacity sizing scenario
            scenario_kwh = baseline_kwh
            alt_cap = body.scenario_capacity_kw or current_cap
            festival_note = (
                f"Capacity Sizing Scenario: Compares current capacity ({current_cap} kW) against "
                f"alternative microgrid capacity ({alt_cap} kW) under identical household demand."
            )
            scenario_params = {
                "current_capacity_kw": current_cap,
                "alternative_capacity_kw": alt_cap,
            }
        elif is_reduction:
            # Demand-side management conservation assumption
            red_pct = body.demand_reduction_pct or 10.0
            scenario_kwh = round(baseline_kwh * (1 - red_pct / 100.0), 4)
            festival_note = (
                f"Demand Reduction Scenario: -{red_pct:.1f}% illustrative demand-side management assumption. "
                f"Models peak shaving or energy efficiency measures applied to the baseline."
            )
            scenario_params = {
                "demand_reduction_pct": red_pct,
                "baseline_kwh": baseline_kwh,
            }
        elif is_scaling:
            # Portfolio expansion simulation
            add_hh = body.additional_household_count or 15
            current_hh = port["household_count"] if port else 60
            scale_factor = (current_hh + add_hh) / max(1, current_hh)
            scenario_kwh = round(baseline_kwh * scale_factor, 4)
            festival_note = (
                f"Portfolio Expansion Scenario: Simulates adding {add_hh} households to the current {current_hh} "
                f"households (Total: {current_hh + add_hh}). Scaled using actual dataset consumption patterns."
            )
            scenario_params = {
                "current_households": current_hh,
                "additional_households": add_hh,
                "total_households": current_hh + add_hh,
            }
        else:
            # Build scenario input with overrides
            s_temp = body.scenario_temp if body.scenario_temp is not None else body.temp
            s_apparent_temp = body.scenario_apparent_temp if body.scenario_apparent_temp is not None else body.apparent_temp
            s_humidity = body.scenario_humidity if body.scenario_humidity is not None else body.humidity
            s_is_weekend = body.scenario_is_weekend if body.scenario_is_weekend is not None else body.is_weekend
            s_holiday = body.scenario_holiday if body.scenario_holiday is not None else body.holiday

            scenario_input = DemandPredictionInput(
                lag_24=body.lag_24,
                lag_48=body.lag_48,
                lag_168=body.lag_168,
                rolling_mean_24=body.rolling_mean_24,
                is_weekend=s_is_weekend,
                holiday=s_holiday,
                temp=s_temp,
                apparent_temp=s_apparent_temp,
                humidity=s_humidity,
                is_tou=body.is_tou,
                hour=body.hour,
                dayofweek=body.dayofweek,
                price_band=body.price_band,
                acorn_group=body.acorn_group,
            )
            scenario_res = _predict_record(scenario_input)
            scenario_kwh = scenario_res.predicted_kwh
            scenario_params = {
                "temp": s_temp,
                "apparent_temp": s_apparent_temp,
                "humidity": s_humidity,
                "is_weekend": s_is_weekend,
                "holiday": s_holiday,
            }

        abs_diff = round(scenario_kwh - baseline_kwh, 4)
        pct_diff = round((abs_diff / baseline_kwh * 100), 2) if baseline_kwh != 0 else 0.0
        is_peak = body.hour in [17, 18, 19]

        # Scenario capacity evaluation
        eff_cap = body.scenario_capacity_kw if is_capacity_sim and body.scenario_capacity_kw else current_cap
        scenario_utilization = round((scenario_kwh * (port['household_count'] if port else 60) / eff_cap * 100), 1) if eff_cap > 0 else 100.0
        scenario_headroom = round(eff_cap - (scenario_kwh * (port['household_count'] if port else 60)), 2)

        run_id: Optional[int] = None
        if body.save_to_history:
            run_id = save_scenario_run(
                scenario_name=body.scenario_name,
                scenario_type=body.scenario_type,
                baseline_prediction=baseline_kwh,
                scenario_prediction=scenario_kwh,
                is_peak_period=is_peak,
                is_festival_adjustment=is_festival or is_reduction or is_scaling or is_capacity_sim,
                festival_note=festival_note,
                scenario_parameters=scenario_params,
                result_metadata={
                    "hour": body.hour,
                    "dayofweek": body.dayofweek,
                    "price_band": body.price_band,
                    "acorn_group": body.acorn_group,
                    "effective_capacity_kw": eff_cap,
                    "scenario_utilization_pct": scenario_utilization,
                    "scenario_headroom_kw": scenario_headroom,
                },
                portfolio_id=body.portfolio_id or (port["id"] if port else None),
            )

        return {
            "run_id": run_id,
            "scenario_name": body.scenario_name,
            "scenario_type": body.scenario_type,
            "baseline_prediction_kwh": baseline_kwh,
            "scenario_prediction_kwh": scenario_kwh,
            "absolute_difference_kwh": abs_diff,
            "percentage_difference": pct_diff,
            "is_peak_period": is_peak,
            "is_festival_adjustment": is_festival or is_reduction or is_scaling or is_capacity_sim,
            "festival_note": festival_note,
            "effective_capacity_kw": eff_cap,
            "scenario_utilization_pct": scenario_utilization,
            "scenario_headroom_kw": scenario_headroom,
            "scenario_parameters": scenario_params,
            "hour": body.hour,
            "saved_to_history": body.save_to_history and run_id is not None,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Scenario run error: {str(e)}")


@app.get("/api/scenarios/history")
def list_scenario_history(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    """Returns paginated scenario run history."""
    return get_scenario_history(limit=limit, offset=offset)


@app.delete("/api/scenarios/history/{run_id}")
def remove_scenario_run(run_id: int):
    """Deletes a single scenario run from history."""
    deleted = delete_scenario_run(run_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Scenario run {run_id} not found.")
    return {"status": "deleted", "id": run_id}


# ---------------------------------------------------------
# Standalone Execution Entrypoint
# ---------------------------------------------------------
if __name__ == "__main__":
    import os
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port)
