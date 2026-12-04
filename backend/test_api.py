"""
PeakSignal MySQL FastAPI Automated Verification Suite
Module: test_api.py

Tests every endpoint (success cases), analyst 403 write blocks, and 422 validation.
Run with uvicorn running on http://127.0.0.1:8000:
    python test_api.py
"""

import json
import sys
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:8000"
PLANNER = {"Content-Type": "application/json", "X-User-Id": "1", "X-User-Role": "planner"}
ANALYST = {"Content-Type": "application/json", "X-User-Id": "2", "X-User-Role": "analyst"}

SAMPLE_PREDICT = {
    "lag_24": 0.62, "lag_48": 0.58, "lag_168": 0.65, "rolling_mean_24": 0.49,
    "is_weekend": 0, "holiday": 0, "temp": 5.4, "apparent_temp": 3.2,
    "humidity": 0.82, "is_tou": 1, "hour": 18, "dayofweek": 2,
    "price_band": "High", "acorn_group": "Comfortable",
}


def call(method: str, path: str, body=None, headers=None):
    """Send an HTTP request and return (status_code, parsed_json)."""
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, headers=headers or PLANNER, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read().decode("utf-8"))


def run_suite() -> int:
    """Execute all endpoint checks and print a pass/fail summary."""
    results = []

    def check(name: str, ok: bool, detail: str = "") -> None:
        results.append((name, ok, detail))
        print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" -> {detail}" if detail else ""))

    # 1. Read endpoints
    s, d = call("GET", "/")
    check("GET /", s == 200 and d.get("database") == "MySQL 8")

    s, d = call("GET", "/health")
    check("GET /health", s == 200 and d.get("database_connected") is True)

    s, d = call("GET", "/api/status")
    check("GET /api/status", s == 200 and d.get("model_loaded") is True)

    s, d = call("GET", "/api/users")
    check("GET /api/users", s == 200 and len(d) >= 2)

    s, d = call("GET", "/model-info")
    check("GET /model-info", s == 200 and len(d.get("features", [])) == 14)

    s, d = call("GET", "/analytics/overview")
    check("GET /analytics/overview", s == 200 and "kpis" in d)

    s, d = call("GET", "/analytics/explorer?tariff=all&acorn=all")
    check("GET /analytics/explorer", s == 200 and d.get("rows_matched", 0) > 0)

    s, d = call("GET", "/analytics/peak-load?elevated_threshold=0.65&critical_threshold=0.85")
    check("GET /analytics/peak-load", s == 200 and len(d.get("hourly_profile", [])) == 24)

    s, d = call("GET", "/analytics/model-insights")
    check("GET /analytics/model-insights", s == 200 and len(d.get("validation_leaderboard", [])) == 5)

    s, d = call("GET", "/analytics/presets")
    check("GET /analytics/presets", s == 200 and len(d.get("presets", [])) >= 1)

    # 2. Validation 422 checks
    bad_payload = dict(SAMPLE_PREDICT, hour=99)
    s, _ = call("POST", "/predict", bad_payload, PLANNER)
    check("POST /predict bad input -> 422", s == 422)

    s, _ = call("POST", "/predict/batch", {"records": [SAMPLE_PREDICT] * 169}, PLANNER)
    check("POST /predict/batch >168 -> 422", s == 422)

    s, d = call("POST", "/predict/batch", {"records": [SAMPLE_PREDICT, SAMPLE_PREDICT]}, PLANNER)
    check("POST /predict/batch (2 records)", s == 200 and d.get("total_records") == 2)

    # 3. Prediction CRUD + Analyst 403
    s, _ = call("POST", "/predict?save_history=true", SAMPLE_PREDICT, ANALYST)
    check("Analyst POST /predict (save) -> 403", s == 403)

    s, d = call("POST", "/predict?save_history=true", SAMPLE_PREDICT, PLANNER)
    pred_id = d.get("prediction_id")
    check("Planner POST /predict (save)", s == 200 and pred_id is not None)

    s, d = call("GET", "/predictions/history?limit=10")
    check("GET /predictions/history", s == 200 and d.get("total", 0) >= 1)

    s, _ = call("PATCH", f"/predictions/history/{pred_id}/actual", {"actual_kwh": 0.75}, ANALYST)
    check("Analyst PATCH /predictions/history/{id}/actual -> 403", s == 403)

    s, _ = call("PATCH", f"/predictions/history/{pred_id}/actual", {"actual_kwh": 0.75}, PLANNER)
    check("Planner PATCH /predictions/history/{id}/actual", s == 200)

    s, _ = call("DELETE", f"/predictions/history/{pred_id}", None, ANALYST)
    check("Analyst DELETE /predictions/history/{id} -> 403", s == 403)

    s, _ = call("DELETE", f"/predictions/history/{pred_id}", None, PLANNER)
    check("Planner DELETE /predictions/history/{id}", s == 200)

    s, _ = call("DELETE", "/predictions/history", None, ANALYST)
    check("Analyst DELETE /predictions/history -> 403", s == 403)

    # 4. Portfolio CRUD + analytics + Analyst 403
    s, d = call("GET", "/api/portfolio")
    check("GET /api/portfolio", s == 200 and d.get("configured") is True)
    orig_port_id = d.get("id")

    s, d = call("GET", "/api/portfolios")
    check("GET /api/portfolios", s == 200 and len(d) >= 1)

    s, d = call("GET", "/api/portfolio/available-households")
    check("GET /api/portfolio/available-households", s == 200 and len(d) == 180)

    s, d = call("GET", "/api/portfolio/households")
    check("GET /api/portfolio/households", s == 200 and d.get("count", 0) > 0)

    s, d = call("GET", "/api/portfolio/insights")
    check("GET /api/portfolio/insights", s == 200 and "est_aggregate_peak_kwh" in d)

    s, d = call("GET", "/api/portfolio/capacity")
    check("GET /api/portfolio/capacity", s == 200 and "headroom_kw" in d)

    s, d = call("GET", "/api/portfolio/peak-contributors?limit=5")
    check("GET /api/portfolio/peak-contributors", s == 200 and len(d.get("contributors", [])) == 5)

    s, d = call("GET", "/api/portfolio/households/MAC000010/profile")
    check("GET /api/portfolio/households/MAC000010/profile", s == 200 and len(d.get("hourly_profile", [])) == 24)

    s, d = call("GET", "/api/reports/capacity-plan")
    check("GET /api/reports/capacity-plan", s == 200 and "methodology" in d)

    s, _ = call("POST", "/api/portfolio", {"portfolio_name": "Blocked", "household_count": 10, "allocated_capacity_kw": 25}, ANALYST)
    check("Analyst POST /api/portfolio -> 403", s == 403)

    s, d = call("POST", "/api/portfolio", {"portfolio_name": "API Test Portfolio", "household_count": 10, "allocated_capacity_kw": 25}, PLANNER)
    new_pid = d.get("id")
    check("Planner POST /api/portfolio", s == 201 and new_pid is not None)

    s, _ = call("PUT", f"/api/portfolio/{new_pid}", {"portfolio_name": "API Test Updated", "household_count": 12, "allocated_capacity_kw": 30}, ANALYST)
    check("Analyst PUT /api/portfolio/{id} -> 403", s == 403)

    s, d = call("PUT", f"/api/portfolio/{new_pid}", {"portfolio_name": "API Test Updated", "household_count": 12, "allocated_capacity_kw": 30}, PLANNER)
    check("Planner PUT /api/portfolio/{id}", s == 200 and d.get("household_count") == 12)

    s, _ = call("POST", f"/api/portfolios/{orig_port_id}/activate", {}, ANALYST)
    check("Analyst POST /api/portfolios/{id}/activate -> 403", s == 403)

    s, _ = call("POST", f"/api/portfolios/{orig_port_id}/activate", {}, PLANNER)
    check("Planner POST /api/portfolios/{id}/activate", s == 200)

    s, _ = call("DELETE", f"/api/portfolios/{new_pid}", None, ANALYST)
    check("Analyst DELETE /api/portfolios/{id} -> 403", s == 403)

    s, _ = call("DELETE", f"/api/portfolios/{new_pid}", None, PLANNER)
    check("Planner DELETE /api/portfolios/{id}", s == 200)

    # 5. Scenario run + history + Analyst 403
    scen_body = {"scenario_name": "Test Festival", "scenario_type": "festival", "festival_name": "Diwali", "festival_adjustment_pct": 15, "save_to_history": True}
    s, _ = call("POST", "/api/scenarios/run", scen_body, ANALYST)
    check("Analyst POST /api/scenarios/run -> 403", s == 403)

    s, d = call("POST", "/api/scenarios/run", scen_body, PLANNER)
    run_id = d.get("run_id")
    check("Planner POST /api/scenarios/run", s == 200 and run_id is not None)

    s, d = call("GET", "/api/scenarios/history?limit=10")
    check("GET /api/scenarios/history", s == 200 and d.get("total", 0) >= 1)

    s, _ = call("DELETE", f"/api/scenarios/history/{run_id}", None, ANALYST)
    check("Analyst DELETE /api/scenarios/history/{id} -> 403", s == 403)

    s, _ = call("DELETE", f"/api/scenarios/history/{run_id}", None, PLANNER)
    check("Planner DELETE /api/scenarios/history/{id}", s == 200)

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nSUMMARY: {passed}/{len(results)} tests passed.")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(run_suite())
