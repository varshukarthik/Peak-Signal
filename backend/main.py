"""
PeakSignal: Production FastAPI Inference & Analytics Service (MySQL 8 Backend)
Module: main.py

Serves calibrated LightGBM day-ahead electricity demand forecasts, historical
smart-meter analytics, portfolio capacity planning, and counterfactual scenarios
backed by normalized MySQL 8 tables via db.py.

Run server:
    uvicorn main:app --host 127.0.0.1 --port 8000
"""

import logging
import os
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pydantic import BaseModel, Field

import db

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
perf_logger = logging.getLogger("peaksignal.perf")

ROOT_DIR = Path(__file__).resolve().parent.parent
MODEL_CANDIDATES = [
    ROOT_DIR / "models" / "best_model_pipeline.pkl",
    ROOT_DIR / "best_model_pipeline.pkl",
    Path("best_model_pipeline.pkl"),
]


def _load_model_bundle() -> Dict[str, Any]:
    """Load the pre-trained LightGBM + hour calibration pickle once at startup."""
    for path in MODEL_CANDIDATES:
        if path.exists():
            return joblib.load(path)
    raise RuntimeError(
        "Model bundle best_model_pipeline.pkl not found. Run 'python train_model.py' first."
    )


bundle = _load_model_bundle()
pipeline = bundle["pipeline"]
hour_correction: Dict[Any, float] = bundle.get("hour_correction", {})
feature_cols: List[str] = bundle.get("features", [])
model_name: str = bundle.get("model_name", "LightGBM")

app = FastAPI(
    title="PeakSignal Day-Ahead Demand Forecasting API",
    description="REST API for residential day-ahead electricity forecasting and capacity management (MySQL 8).",
    version="3.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

_raw_origins = os.getenv("ALLOWED_ORIGINS", "")
_extra_origins = [o.strip() for o in _raw_origins.split(",") if o.strip()]
_cors_origins = ["http://127.0.0.1:5500", "http://localhost:5500", *_extra_origins]

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Process-Time-Ms", "Server-Timing"],
)


@app.middleware("http")
async def performance_monitoring_middleware(request: Request, call_next):
    """Measure API processing time and DB query time without exposing credentials."""
    token = db.reset_request_db_metrics()
    t0 = time.perf_counter()
    try:
        response = await call_next(request)
    finally:
        total_ms = (time.perf_counter() - t0) * 1000.0
        db_metrics = db.get_request_db_metrics()
        db._DB_METRICS_VAR.reset(token)

    db_ms = db_metrics["db_ms"]
    queries = int(db_metrics["queries"])
    response.headers["X-Process-Time-Ms"] = f"{total_ms:.2f}"
    response.headers["Server-Timing"] = f'app;dur={total_ms:.2f}, db;dur={db_ms:.2f};desc="queries={queries}"'
    if request.url.path not in ("/favicon.ico",):
        perf_logger.info(
            "%s %s -> %s | total=%.2fms db=%.2fms queries=%d",
            request.method,
            request.url.path,
            response.status_code,
            total_ms,
            db_ms,
            queries,
        )
    return response


def _warm_cache() -> None:
    """Pre-populate read cache in the background on startup so first page loads are instant."""
    for fn in (
        lambda: db.get_analytics_snapshot("overview"),
        lambda: db.get_analytics_snapshot("model_insights"),
        lambda: db.get_portfolio_insights(),
        lambda: db.get_portfolio_capacity_adequacy(),
        lambda: db.get_dashboard_summary(),
        lambda: db.get_available_households_metadata(),
        lambda: db.get_peak_load_analytics(),
    ):
        try:
            fn()
        except Exception:
            pass


@app.on_event("startup")
def _on_startup() -> None:
    threading.Thread(target=_warm_cache, daemon=True).start()


# ---------------------------------------------------------------------------
# Role Authorization Helper
# ---------------------------------------------------------------------------
def resolve_actor(
    x_user_id: Optional[int] = Header(default=None),
    x_user_role: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    """Resolve user ID and role from request headers (defaults to planner user 1)."""
    if x_user_id is not None:
        user = db.get_user_by_id(x_user_id)
        if user is None:
            raise HTTPException(status_code=403, detail=f"Unknown user ID {x_user_id}.")
        role = x_user_role.lower() if x_user_role else str(user["role"]).lower()
        return {"user_id": int(user["id"]), "role": role}
    role = x_user_role.lower() if x_user_role else "planner"
    return {"user_id": 1, "role": role}


def require_planner(actor: Dict[str, Any] = Depends(resolve_actor)) -> int:
    """Enforce that only 'planner' users may execute write operations (403 for analyst)."""
    if actor["role"] != "planner":
        raise HTTPException(
            status_code=403,
            detail="Read-only 'analyst' role cannot modify data. Switch role to 'planner'.",
        )
    return int(actor["user_id"])


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class DemandPredictionInput(BaseModel):
    lag_24: float = Field(..., ge=0.0)
    lag_48: float = Field(..., ge=0.0)
    lag_168: float = Field(..., ge=0.0)
    rolling_mean_24: float = Field(..., ge=0.0)
    is_weekend: int = Field(..., ge=0, le=1)
    holiday: int = Field(..., ge=0, le=1)
    temp: float
    apparent_temp: float
    humidity: float = Field(..., ge=0.0, le=1.0)
    is_tou: int = Field(..., ge=0, le=1)
    hour: int = Field(..., ge=0, le=23)
    dayofweek: int = Field(..., ge=0, le=6)
    price_band: str
    acorn_group: str


class DemandPredictionResponse(BaseModel):
    predicted_kwh: float
    raw_model_prediction: float
    hour_correction_applied: float
    is_peak_period: bool
    tariff_type: str
    hour: int
    price_band: str
    acorn_group: str
    model_used: str
    prediction_id: Optional[int] = None


class ActualUpdateInput(BaseModel):
    actual_kwh: float = Field(..., ge=0.0)


class BatchPredictionInput(BaseModel):
    records: List[DemandPredictionInput] = Field(..., min_length=1, max_length=168)


class BatchPredictionResponse(BaseModel):
    total_records: int
    total_predicted_kwh: float
    peak_period_predicted_kwh: float
    predictions: List[DemandPredictionResponse]


class PortfolioCreateRequest(BaseModel):
    portfolio_name: str = Field(default="Default Portfolio", min_length=1, max_length=120)
    household_count: Optional[int] = Field(default=None, ge=1)
    allocated_capacity_kw: float = Field(default=50.0, gt=0.0)
    household_ids: Optional[List[str]] = None


class PortfolioUpdateRequest(BaseModel):
    portfolio_name: Optional[str] = Field(default=None, max_length=120)
    household_count: Optional[int] = Field(default=None, ge=1)
    allocated_capacity_kw: Optional[float] = Field(default=None, gt=0.0)
    household_ids: Optional[List[str]] = None


class ScenarioRunRequest(BaseModel):
    scenario_name: str = Field(..., min_length=1, max_length=120)
    scenario_type: str
    lag_24: float = Field(default=0.425, ge=0.0)
    lag_48: float = Field(default=0.380, ge=0.0)
    lag_168: float = Field(default=0.450, ge=0.0)
    rolling_mean_24: float = Field(default=0.365, ge=0.0)
    is_weekend: int = Field(default=0, ge=0, le=1)
    holiday: int = Field(default=0, ge=0, le=1)
    temp: float = 10.0
    apparent_temp: float = 8.0
    humidity: float = Field(default=0.75, ge=0.0, le=1.0)
    is_tou: int = Field(default=1, ge=0, le=1)
    hour: int = Field(default=18, ge=0, le=23)
    dayofweek: int = Field(default=2, ge=0, le=6)
    price_band: str = "High"
    acorn_group: str = "Comfortable"
    scenario_temp: Optional[float] = None
    scenario_apparent_temp: Optional[float] = None
    scenario_humidity: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    scenario_is_weekend: Optional[int] = Field(default=None, ge=0, le=1)
    scenario_holiday: Optional[int] = Field(default=None, ge=0, le=1)
    festival_name: Optional[str] = None
    festival_adjustment_pct: Optional[float] = None
    scenario_capacity_kw: Optional[float] = Field(default=None, gt=0.0)
    demand_reduction_pct: Optional[float] = None
    additional_household_count: Optional[int] = None
    save_to_history: bool = True
    portfolio_id: Optional[int] = None


# ---------------------------------------------------------------------------
# Inference & Validation Helpers
# ---------------------------------------------------------------------------
def _predict_record(item: DemandPredictionInput) -> DemandPredictionResponse:
    """Run the LightGBM pipeline and apply the October seasonal hourly residual correction."""
    row_df = pd.DataFrame([item.model_dump()])
    raw_pred = float(pipeline.predict(row_df)[0])
    correction = float(hour_correction.get(item.hour, hour_correction.get(str(item.hour), 0.0)))
    final_pred = max(raw_pred + correction, 0.0)

    return DemandPredictionResponse(
        predicted_kwh=round(final_pred, 4),
        raw_model_prediction=round(raw_pred, 4),
        hour_correction_applied=round(correction, 4),
        is_peak_period=item.hour in (17, 18, 19),
        tariff_type="Time-of-Use" if item.is_tou == 1 else "Standard Flat",
        hour=item.hour,
        price_band=item.price_band,
        acorn_group=item.acorn_group,
        model_used=model_name,
    )


def _resolve_selected_households(
    household_ids: Optional[List[str]], household_count: Optional[int]
) -> List[str]:
    """Validate and resolve explicit household IDs or first-N deterministic slice."""
    all_ids = db.get_all_household_ids()
    all_set = set(all_ids)
    total = len(all_set)
    if household_ids is not None:
        invalid = [hid for hid in household_ids if hid not in all_set]
        if invalid:
            raise HTTPException(status_code=422, detail=f"Invalid household IDs: {invalid[:5]}")
        selected = list(dict.fromkeys(household_ids))
        if not selected:
            raise HTTPException(status_code=422, detail="Selected household list cannot be empty.")
        return selected
    if household_count is None:
        raise HTTPException(status_code=422, detail="Provide household_count or household_ids.")
    if household_count > total:
        raise HTTPException(status_code=422, detail=f"household_count ({household_count}) exceeds {total}.")
    return all_ids[:household_count]


def _require_snapshot(key: str) -> Dict[str, Any]:
    """Load a precomputed analytics snapshot or return a helpful 503 if unseeded."""
    data = db.get_analytics_snapshot(key)
    if data is None:
        raise HTTPException(
            status_code=503,
            detail=f"Snapshot '{key}' not found in MySQL. Run 'python seed.py' to populate analytics.",
        )
    return data


# ---------------------------------------------------------------------------
# Health, Users & Model Endpoints
# ---------------------------------------------------------------------------
@app.get("/")
def root() -> Dict[str, Any]:
    """Service metadata and endpoint directory."""
    return {
        "service": "PeakSignal Day-Ahead Demand Forecasting API",
        "version": "3.0.0",
        "status": "online",
        "database": "MySQL 8",
        "documentation": "/docs",
        "model_architecture": model_name,
    }


@app.get("/health")
@app.get("/api/status")
def health_check() -> Dict[str, Any]:
    """Confirm LightGBM model and MySQL database connectivity."""
    db_ok = db.check_db_connection()
    return {
        "status": "healthy" if db_ok else "degraded",
        "model_loaded": pipeline is not None,
        "database_connected": db_ok,
        "features_count": len(feature_cols),
        "hour_corrections_count": len(hour_correction),
    }


@app.get("/api/users")
def list_users() -> List[Dict[str, Any]]:
    """Return seeded planner and analyst roles for the UI role selector."""
    return db.get_users()


@app.get("/model-info")
def model_info() -> Dict[str, Any]:
    """Return model schema, features, and 24-hour seasonal corrections."""
    return {
        "model_name": model_name,
        "features": feature_cols,
        "seasonal_hour_corrections": {int(k): round(float(v), 4) for k, v in hour_correction.items()},
        "peak_hours_uk": [17, 18, 19],
        "training_protocol": "Jan-Sep Train -> October Validation Selection -> Re-fit Jan-Oct -> Nov-Dec Test",
    }


# ---------------------------------------------------------------------------
# Prediction Endpoints
# ---------------------------------------------------------------------------
@app.post("/predict", response_model=DemandPredictionResponse)
def predict_single(
    data: DemandPredictionInput,
    save_history: bool = Query(default=True),
    source: str = Query(default="live_forecast"),
    actor: Dict[str, Any] = Depends(resolve_actor),
) -> DemandPredictionResponse:
    """Predict day-ahead household demand; saving to history requires 'planner' role."""
    if save_history and actor["role"] != "planner":
        raise HTTPException(
            status_code=403,
            detail="Read-only 'analyst' role cannot save predictions to history.",
        )
    res = _predict_record(data)
    if save_history:
        res.prediction_id = db.save_prediction_record(
            predicted_kwh=res.predicted_kwh,
            raw_model_prediction=res.raw_model_prediction,
            hour_correction_applied=res.hour_correction_applied,
            is_peak_period=res.is_peak_period,
            model_used=res.model_used,
            input_data=data.model_dump(),
            source=source,
            created_by=int(actor["user_id"]),
        )
    return res


@app.post("/predict/batch", response_model=BatchPredictionResponse)
def predict_batch(payload: BatchPredictionInput) -> BatchPredictionResponse:
    """Run vectorized batch inference for up to 168 hourly feature vectors in one pipeline call."""
    records = payload.records
    batch_df = pd.DataFrame([item.model_dump() for item in records])
    raw_preds = pipeline.predict(batch_df)
    results: List[DemandPredictionResponse] = []
    total_kwh = 0.0
    peak_kwh = 0.0
    for item, raw_val in zip(records, raw_preds):
        raw_pred = float(raw_val)
        correction = float(hour_correction.get(item.hour, hour_correction.get(str(item.hour), 0.0)))
        final_pred = round(max(raw_pred + correction, 0.0), 4)
        is_peak = item.hour in (17, 18, 19)
        total_kwh += final_pred
        if is_peak:
            peak_kwh += final_pred
        results.append(
            DemandPredictionResponse(
                predicted_kwh=final_pred,
                raw_model_prediction=round(raw_pred, 4),
                hour_correction_applied=round(correction, 4),
                is_peak_period=is_peak,
                tariff_type="Time-of-Use" if item.is_tou == 1 else "Standard Flat",
                hour=item.hour,
                price_band=item.price_band,
                acorn_group=item.acorn_group,
                model_used=model_name,
            )
        )
    return BatchPredictionResponse(
        total_records=len(results),
        total_predicted_kwh=round(total_kwh, 4),
        peak_period_predicted_kwh=round(peak_kwh, 4),
        predictions=results,
    )


# ---------------------------------------------------------------------------
# Analytics & Presets Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/dashboard/summary")
def dashboard_summary(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """Consolidated dashboard summary: houses, consumption, coincident peak, accuracy, and overview series."""
    return db.get_dashboard_summary(portfolio_id=portfolio_id)


@app.get("/analytics/overview")
def analytics_overview() -> Dict[str, Any]:
    """Return precomputed overview KPIs, test series, and distributions."""
    return _require_snapshot("overview")


@app.get("/analytics/explorer")
def analytics_explorer(
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    tariff: str = Query(default="all"),
    acorn: str = Query(default="all"),
) -> Dict[str, Any]:
    """Return filtered historical aggregations and 7x24 heatmap from MySQL."""
    return db.get_explorer_analytics(start_date=start_date, end_date=end_date, tariff=tariff, acorn=acorn)


@app.get("/analytics/peak-load")
def analytics_peak_load(
    elevated_threshold: float = Query(default=0.65, ge=0.1, le=5.0),
    critical_threshold: float = Query(default=0.85, ge=0.1, le=5.0),
) -> Dict[str, Any]:
    """Return diurnal risk classifications and recent 30-day evening peaks."""
    return db.get_peak_load_analytics(elevated_threshold=elevated_threshold, critical_threshold=critical_threshold)


@app.get("/analytics/model-insights")
def analytics_model_insights() -> Dict[str, Any]:
    """Return validation/test leaderboards, feature importance, and residual distributions."""
    return _require_snapshot("model_insights")


@app.get("/analytics/presets")
def analytics_presets() -> Dict[str, Any]:
    """Return real held-out test presets from the model_insights snapshot."""
    return {"presets": _require_snapshot("model_insights")["presets"]}


# ---------------------------------------------------------------------------
# Prediction History CRUD Endpoints
# ---------------------------------------------------------------------------
@app.get("/predictions/history")
def list_prediction_history(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    search: str = Query(default=""),
    peak_only: bool = Query(default=False),
) -> Dict[str, Any]:
    """Return paginated prediction history with joined input features."""
    return db.get_prediction_history(limit=limit, offset=offset, search=search, peak_only=peak_only)


@app.patch("/predictions/history/{prediction_id}/actual")
def record_actual_demand(
    prediction_id: int,
    body: ActualUpdateInput,
    _user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Record observed actual kWh on a saved prediction (planner only)."""
    if not db.update_prediction_actual(prediction_id, body.actual_kwh):
        raise HTTPException(status_code=404, detail="Prediction record not found.")
    return {"status": "updated", "id": prediction_id, "actual_kwh": body.actual_kwh}


@app.delete("/predictions/history/{prediction_id}")
def remove_prediction_record(
    prediction_id: int,
    _user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Delete one saved prediction record (planner only)."""
    if not db.delete_prediction_record(prediction_id):
        raise HTTPException(status_code=404, detail="Prediction record not found.")
    return {"status": "deleted", "id": prediction_id}


@app.delete("/predictions/history")
def remove_all_prediction_history(_user_id: int = Depends(require_planner)) -> Dict[str, Any]:
    """Soft-delete all saved prediction records as one restorable batch (planner only)."""
    deleted_count, batch_id = db.clear_prediction_history()
    return {"status": "cleared", "deleted_count": deleted_count, "batch_id": batch_id}


@app.post("/predictions/history/{prediction_id}/restore")
def restore_prediction_record_endpoint(
    prediction_id: int,
    _user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Restore a soft-deleted prediction record (planner only)."""
    if not db.restore_prediction_record(prediction_id):
        raise HTTPException(status_code=404, detail="Soft-deleted prediction record not found.")
    return {"status": "restored", "id": prediction_id}


@app.post("/predictions/history/restore-batch")
def restore_prediction_batch_endpoint(
    payload: Dict[str, Any],
    _user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Restore a soft-deleted prediction history batch (planner only)."""
    batch_id = str(payload.get("batch_id") or "").strip()
    if not batch_id:
        raise HTTPException(status_code=400, detail="batch_id is required.")
    restored_count = db.restore_prediction_batch(batch_id)
    if restored_count == 0:
        raise HTTPException(status_code=404, detail="No soft-deleted prediction records found for batch_id.")
    return {"status": "restored", "batch_id": batch_id, "restored_count": restored_count}


# ---------------------------------------------------------------------------
# Portfolio Management & Capacity Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/portfolio")
def get_portfolio() -> Dict[str, Any]:
    """Return active portfolio config or unconfigured notice."""
    total = db.get_total_household_count()
    portfolio = db.get_active_portfolio()
    if portfolio is None:
        return {"configured": False, "total_available": total, "message": "No portfolio configured."}
    return {"configured": True, "total_available": total, **portfolio}


@app.get("/api/portfolios")
def list_all_portfolios() -> List[Dict[str, Any]]:
    """Return all saved portfolios."""
    return db.get_all_portfolios()


@app.post("/api/portfolios/{portfolio_id}/activate")
def activate_portfolio_endpoint(
    portfolio_id: int,
    _user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Set the chosen portfolio as active (planner only)."""
    if not db.set_active_portfolio(portfolio_id):
        raise HTTPException(status_code=404, detail=f"Portfolio {portfolio_id} not found.")
    return {"status": "activated", "portfolio_id": portfolio_id}


@app.delete("/api/portfolios/{portfolio_id}")
def delete_portfolio_endpoint(
    portfolio_id: int,
    _user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Soft-delete a portfolio while preserving its household memberships (planner only)."""
    ok, reverted_to_portfolio_id = db.delete_portfolio(portfolio_id)
    if not ok:
        raise HTTPException(status_code=404, detail=f"Portfolio {portfolio_id} not found.")
    return {
        "status": "deleted",
        "portfolio_id": portfolio_id,
        "reverted_to_portfolio_id": reverted_to_portfolio_id,
    }


@app.post("/api/portfolios/{portfolio_id}/restore")
def restore_portfolio_endpoint(
    portfolio_id: int,
    _user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Restore a soft-deleted portfolio and set it active (planner only)."""
    restored = db.restore_portfolio(portfolio_id)
    if not restored:
        raise HTTPException(status_code=404, detail=f"Soft-deleted portfolio {portfolio_id} not found.")
    return {"status": "restored", "portfolio": restored}


class HouseholdCreateRequest(BaseModel):
    household_id: str = Field(..., min_length=3, max_length=32, description="Unique Meter ID (e.g. MAC009901)")
    acorn_group: str = Field(default="Comfortable", min_length=2, max_length=32)
    is_tou: int = Field(default=0, ge=0, le=1)
    overall_mean_kwh: float = Field(default=0.45, ge=0.0, le=50.0)
    peak_hour_mean_kwh: float = Field(default=0.75, ge=0.0, le=50.0)
    max_kwh: float = Field(default=2.5, ge=0.0, le=100.0)
    add_to_active_portfolio: bool = Field(default=True)


@app.get("/api/portfolio/available-households")
def list_available_households() -> List[Dict[str, Any]]:
    """List all community households with ACORN, tariff flags, and summary load stats."""
    return db.get_available_households_metadata()


@app.post("/api/portfolio/households", status_code=201)
def create_household_endpoint(
    body: HouseholdCreateRequest,
    _user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Add a new house/smart meter to the community (planner only)."""
    hid = body.household_id.strip().upper()
    if not hid.replace("_", "").replace("-", "").isalnum():
        raise HTTPException(status_code=422, detail="Meter ID must contain only letters, numbers, '-' or '_'.")
    try:
        created = db.create_household(
            household_id=hid,
            acorn_group=body.acorn_group,
            is_tou=body.is_tou,
            overall_mean_kwh=body.overall_mean_kwh,
            peak_hour_mean_kwh=body.peak_hour_mean_kwh,
            max_kwh=max(body.max_kwh, body.peak_hour_mean_kwh, body.overall_mean_kwh),
            add_to_active_portfolio=body.add_to_active_portfolio,
        )
        return {"status": "created", "total_available": db.get_total_household_count(), **created}
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@app.post("/api/portfolio", status_code=201)
def create_portfolio_endpoint(
    body: PortfolioCreateRequest,
    user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Create a new active portfolio (planner only)."""
    selected = _resolve_selected_households(body.household_ids, body.household_count)
    created = db.create_portfolio(
        body.portfolio_name, selected, capacity_kw=body.allocated_capacity_kw, created_by=user_id
    )
    return {"configured": True, "total_available": db.get_total_household_count(), **created}


@app.put("/api/portfolio/{portfolio_id}")
def update_portfolio_endpoint(
    portfolio_id: int,
    body: PortfolioUpdateRequest,
    _user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Update an existing portfolio's name, capacity, or members (planner only)."""
    if body.household_ids is None and body.household_count is None:
        existing = db.get_portfolio_by_id(portfolio_id)
        if existing is None:
            raise HTTPException(status_code=404, detail=f"Portfolio {portfolio_id} not found.")
        selected = existing["household_ids"]
    else:
        selected = _resolve_selected_households(body.household_ids, body.household_count)
    updated = db.update_portfolio(
        portfolio_id, body.portfolio_name or "Default Portfolio", selected, capacity_kw=body.allocated_capacity_kw
    )
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Portfolio {portfolio_id} not found.")
    return {"configured": True, "total_available": db.get_total_household_count(), **updated}


@app.get("/api/portfolio/households")
def list_portfolio_households() -> Dict[str, Any]:
    """List household IDs belonging to the active portfolio."""
    portfolio = db.get_active_portfolio()
    if portfolio is None:
        ids = db.get_all_household_ids()
        return {"portfolio_id": None, "household_ids": ids, "count": len(ids)}
    return {
        "portfolio_id": portfolio["id"],
        "portfolio_name": portfolio["portfolio_name"],
        "household_ids": portfolio["household_ids"],
        "count": portfolio["household_count"],
        "allocated_capacity_kw": portfolio["allocated_capacity_kw"],
    }


@app.get("/api/portfolio/insights")
def portfolio_insights_endpoint() -> Dict[str, Any]:
    """Return portfolio demand scaling insights."""
    return db.get_portfolio_insights()


@app.get("/api/portfolio/capacity")
def portfolio_capacity_endpoint(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """Return coincident peak, headroom, and utilization adequacy metrics."""
    return db.get_portfolio_capacity_adequacy(portfolio_id)


@app.get("/api/portfolio/daily-curve")
def portfolio_daily_curve_endpoint(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """Return the 24-hour historical-average kW profile for the active or specified portfolio."""
    return db.get_portfolio_daily_curve(portfolio_id)


@app.get("/api/portfolio/peak-contributors")
def portfolio_peak_contributors_endpoint(
    portfolio_id: Optional[int] = None,
    limit: int = Query(default=15, ge=1, le=180),
) -> Dict[str, Any]:
    """Rank households contributing most to evening peak demand."""
    return db.get_portfolio_peak_contributors(portfolio_id=portfolio_id, limit=limit)


@app.get("/api/portfolio/households/{household_id}/profile")
def household_demand_profile_endpoint(
    household_id: str, portfolio_id: Optional[int] = None
) -> Dict[str, Any]:
    """Return a household's 24-hour curve compared to the active portfolio."""
    res = db.get_household_demand_profile(household_id, portfolio_id=portfolio_id)
    if not res.get("found"):
        raise HTTPException(status_code=404, detail=res.get("error", "Household not found."))
    return res


@app.get("/api/reports/capacity-plan")
def capacity_planning_report_endpoint(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """Compile executive residential capacity planning report."""
    return db.generate_capacity_planning_report(portfolio_id=portfolio_id)


# ---------------------------------------------------------------------------
# Scenario Simulation Endpoints
# ---------------------------------------------------------------------------
def _compute_scenario_outcome(body: ScenarioRunRequest, baseline_kwh: float, port: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Evaluate ML weather/calendar perturbation or manual planner % adjustment."""
    current_cap = port["allocated_capacity_kw"] if port else 50.0
    current_hh = port["household_count"] if port else 60
    stype = body.scenario_type
    is_manual = stype in ("festival", "rainy", "hot", "weekend", "capacity", "reduction", "scaling")

    if stype == "festival":
        adj = body.festival_adjustment_pct or 0.0
        scenario_kwh = round(baseline_kwh * (1.0 + adj / 100.0), 4)
        note = f"Manual planner adjustment (not ML): {adj:+.1f}% applied to ML baseline ({baseline_kwh:.4f} kWh) for '{body.festival_name or 'Festival'}'."
        params = {"festival_name": body.festival_name, "festival_adjustment_pct": adj, "baseline_kwh": baseline_kwh}
    elif stype == "capacity":
        alt_cap = body.scenario_capacity_kw or current_cap
        scenario_kwh = baseline_kwh
        note = f"Manual planner adjustment (not ML): compares {current_cap} kW vs {alt_cap} kW capacity at ML baseline ({baseline_kwh:.4f} kWh)."
        params = {"current_capacity_kw": current_cap, "alternative_capacity_kw": alt_cap, "baseline_kwh": baseline_kwh}
    elif stype == "reduction":
        red = body.demand_reduction_pct or 10.0
        scenario_kwh = round(baseline_kwh * (1.0 - red / 100.0), 4)
        note = f"Manual planner adjustment (not ML): -{red:.1f}% curtailment applied to ML baseline ({baseline_kwh:.4f} kWh)."
        params = {"demand_reduction_pct": red, "baseline_kwh": baseline_kwh}
    elif stype == "scaling":
        add_hh = body.additional_household_count or 15
        scenario_kwh = round(baseline_kwh * ((current_hh + add_hh) / max(1, current_hh)), 4)
        note = f"Manual planner adjustment (not ML): scales {current_hh} to {current_hh + add_hh} homes from ML baseline ({baseline_kwh:.4f} kWh)."
        params = {"current_households": current_hh, "additional_households": add_hh, "total_households": current_hh + add_hh, "baseline_kwh": baseline_kwh}
    else:
        s_in = DemandPredictionInput(
            lag_24=body.lag_24, lag_48=body.lag_48, lag_168=body.lag_168, rolling_mean_24=body.rolling_mean_24,
            is_weekend=body.scenario_is_weekend if body.scenario_is_weekend is not None else body.is_weekend,
            holiday=body.scenario_holiday if body.scenario_holiday is not None else body.holiday,
            temp=body.scenario_temp if body.scenario_temp is not None else body.temp,
            apparent_temp=body.scenario_apparent_temp if body.scenario_apparent_temp is not None else body.apparent_temp,
            humidity=body.scenario_humidity if body.scenario_humidity is not None else body.humidity,
            is_tou=body.is_tou, hour=body.hour, dayofweek=body.dayofweek, price_band=body.price_band, acorn_group=body.acorn_group,
        )
        scenario_kwh = _predict_record(s_in).predicted_kwh
        note = "ML LightGBM weather/calendar counterfactual compared against baseline." if not is_manual else "Manual planner adjustment (not ML): weather/calendar preset."
        params = {"temp": s_in.temp, "apparent_temp": s_in.apparent_temp, "humidity": s_in.humidity, "is_weekend": s_in.is_weekend, "holiday": s_in.holiday, "baseline_kwh": baseline_kwh}

    eff_cap = body.scenario_capacity_kw if stype == "capacity" and body.scenario_capacity_kw else current_cap
    return {"scenario_kwh": scenario_kwh, "is_manual": is_manual, "note": note, "params": params, "eff_cap": eff_cap, "hh_count": current_hh}


@app.post("/api/scenarios/run")
def run_scenario(
    body: ScenarioRunRequest,
    actor: Dict[str, Any] = Depends(resolve_actor),
) -> Dict[str, Any]:
    """Run a day-ahead scenario simulation and optionally save to MySQL (planner only to save)."""
    valid_types = {"normal", "rainy", "hot", "cold", "festival", "weekend", "custom", "capacity", "reduction", "scaling"}
    if body.scenario_type not in valid_types:
        raise HTTPException(status_code=422, detail=f"Invalid scenario_type '{body.scenario_type}'.")
    if body.save_to_history and actor["role"] != "planner":
        raise HTTPException(status_code=403, detail="Read-only 'analyst' role cannot save scenario runs.")

    base_in = DemandPredictionInput(
        lag_24=body.lag_24, lag_48=body.lag_48, lag_168=body.lag_168, rolling_mean_24=body.rolling_mean_24,
        is_weekend=body.is_weekend, holiday=body.holiday, temp=body.temp, apparent_temp=body.apparent_temp,
        humidity=body.humidity, is_tou=body.is_tou, hour=body.hour, dayofweek=body.dayofweek,
        price_band=body.price_band, acorn_group=body.acorn_group,
    )
    baseline_kwh = _predict_record(base_in).predicted_kwh
    port = db.get_active_portfolio()
    out = _compute_scenario_outcome(body, baseline_kwh, port)

    abs_diff = round(out["scenario_kwh"] - baseline_kwh, 4)
    pct_diff = round((abs_diff / baseline_kwh * 100), 2) if baseline_kwh != 0 else 0.0
    eff_cap = out["eff_cap"]
    hh_count = out["hh_count"]
    scen_hh_count = (
        out["params"].get("total_households", hh_count)
        if body.scenario_type == "scaling"
        else hh_count
    )
    baseline_group_kw = round(baseline_kwh * hh_count, 2)
    scenario_group_kw = round(out["scenario_kwh"] * hh_count, 2)
    group_diff_kw = round(scenario_group_kw - baseline_group_kw, 2)
    baseline_headroom = round(eff_cap - baseline_group_kw, 2)

    util = round((out["scenario_kwh"] * hh_count / eff_cap * 100), 1) if eff_cap > 0 else 100.0
    headroom = round(eff_cap - (out["scenario_kwh"] * hh_count), 2)
    status = db.classify_capacity(util)
    baseline_util = round((baseline_kwh * hh_count / eff_cap * 100), 1) if eff_cap > 0 else 100.0
    baseline_status = db.classify_capacity(baseline_util)
    is_peak = body.hour in (17, 18, 19)
    meta = {
        "hour": body.hour, "dayofweek": body.dayofweek, "price_band": body.price_band,
        "acorn_group": body.acorn_group, "effective_capacity_kw": eff_cap,
        "scenario_utilization_pct": util, "scenario_headroom_kw": headroom,
        "status": status, "thresholds": dict(db.CAPACITY_THRESHOLDS),
    }

    run_id = None
    if body.save_to_history:
        run_id = db.save_scenario_run(
            scenario_name=body.scenario_name, scenario_type=body.scenario_type,
            baseline_prediction=baseline_kwh, scenario_prediction=out["scenario_kwh"],
            is_peak_period=is_peak, is_festival_adjustment=out["is_manual"], festival_note=out["note"],
            scenario_parameters=out["params"], result_metadata=meta,
            portfolio_id=body.portfolio_id or (port["id"] if port else None),
            created_by=int(actor["user_id"]),
        )

    return {
        "run_id": run_id, "scenario_name": body.scenario_name, "scenario_type": body.scenario_type,
        "baseline_prediction_kwh": baseline_kwh, "scenario_prediction_kwh": out["scenario_kwh"],
        "absolute_difference_kwh": abs_diff, "percentage_difference": pct_diff,
        "household_count": hh_count, "scenario_household_count": scen_hh_count,
        "baseline_group_kw": baseline_group_kw, "scenario_group_kw": scenario_group_kw,
        "group_difference_kw": group_diff_kw, "baseline_headroom_kw": baseline_headroom,
        "is_peak_period": is_peak, "is_festival_adjustment": out["is_manual"],
        "festival_note": out["note"], "effective_capacity_kw": eff_cap,
        "scenario_utilization_pct": util, "scenario_headroom_kw": headroom,
        "status": status, "baseline_utilization_pct": baseline_util, "baseline_status": baseline_status,
        "thresholds": dict(db.CAPACITY_THRESHOLDS),
        "scenario_parameters": out["params"], "hour": body.hour, "saved_to_history": run_id is not None,
    }


@app.get("/api/scenarios/history")
def list_scenario_history(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> Dict[str, Any]:
    """Return paginated scenario simulation runs."""
    return db.get_scenario_history(limit=limit, offset=offset)


@app.delete("/api/scenarios/history/{run_id}")
def remove_scenario_run(run_id: int, _user_id: int = Depends(require_planner)) -> Dict[str, Any]:
    """Soft-delete one scenario run (planner only)."""
    if not db.delete_scenario_run(run_id):
        raise HTTPException(status_code=404, detail=f"Scenario run {run_id} not found.")
    return {"status": "deleted", "id": run_id}


@app.post("/api/scenarios/history/{run_id}/restore")
def restore_scenario_run_endpoint(
    run_id: int,
    _user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Restore a soft-deleted scenario run (planner only)."""
    if not db.restore_scenario_run(run_id):
        raise HTTPException(status_code=404, detail=f"Soft-deleted scenario run {run_id} not found.")
    return {"status": "restored", "id": run_id}


@app.get("/api/deleted")
def get_recently_deleted_endpoint(limit: int = Query(default=20, ge=1, le=100)) -> Dict[str, Any]:
    """Return recently soft-deleted predictions, batches, portfolios, and scenarios for Undo/Restore."""
    return db.list_recently_deleted(limit=limit)


@app.post("/api/admin/purge-deleted")
def purge_soft_deleted_endpoint(
    older_than_days: int = 30,
    _user_id: int = Depends(require_planner),
) -> Dict[str, Any]:
    """Permanently purge soft-deleted records older than older_than_days (planner only)."""
    if older_than_days < 0:
        raise HTTPException(status_code=400, detail="older_than_days must be >= 0.")
    counts = db.purge_soft_deleted(older_than_days=older_than_days)
    return {"status": "purged", "older_than_days": older_than_days, "purged_counts": counts}
