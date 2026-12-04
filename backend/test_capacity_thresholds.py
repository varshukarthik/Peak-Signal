"""
Unit & Integration Tests for Unified Capacity Thresholds (Phase 2).
Tests boundary values (79.9, 80.0, 99.9, 100.0, 100.1), negative headroom,
default 60-home portfolio (88.5% -> 'Getting close'), and scenario baseline vs
scenario status consistency against the live MySQL FastAPI backend.
"""

import json
import sys
import urllib.request

import db

BASE = "http://127.0.0.1:8000"
PLANNER = {"Content-Type": "application/json", "X-User-Id": "1", "X-User-Role": "planner"}


def post_json(path: str, body: dict):
    req = urllib.request.Request(
        BASE + path, data=json.dumps(body).encode("utf-8"), headers=PLANNER, method="POST"
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8"))


def get_json(path: str):
    with urllib.request.urlopen(BASE + path, timeout=20) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8"))


def main() -> int:
    # 1. Constants & boundary values for classify_capacity()
    assert db.CAPACITY_WARN_PCT == 80.0
    assert db.CAPACITY_LIMIT_PCT == 100.0
    cases = [
        (0.0, "OK"),
        (79.9, "OK"),
        (80.0, "Getting close"),
        (88.5, "Getting close"),
        (99.9, "Getting close"),
        (100.0, "Getting close"),
        (100.1, "Over limit"),
        (150.0, "Over limit"),
    ]
    for pct, expected in cases:
        got = db.classify_capacity(pct)
        assert got == expected, f"classify_capacity({pct}) -> {got}, expected {expected}"
        print(f"[PASS] classify_capacity({pct}) == {got!r}")

    # 2. Negative headroom check (coincident peak > allocated capacity -> Over limit)
    neg_headroom_util = round((60.0 / 50.0) * 100, 1)  # 120.0%, headroom = -10.0 kW
    assert db.classify_capacity(neg_headroom_util) == "Over limit"
    print(f"[PASS] negative headroom (-10.0 kW, {neg_headroom_util}%) == 'Over limit'")

    # 3. Live default portfolio (88.5% -> 'Getting close') + consistency across endpoints
    _, cap = get_json("/api/portfolio/capacity")
    _, peak = get_json("/api/portfolio/peak-contributors")
    _, rep = get_json("/api/reports/capacity-plan")
    assert 80.0 <= cap["utilization_pct"] <= 100.0, f"Expected Getting close [80.0, 100.0], got {cap['utilization_pct']}"
    assert cap["status"] == "Getting close", f"Expected 'Getting close', got {cap['status']}"
    assert cap["thresholds"] == {"warn_pct": 80.0, "limit_pct": 100.0}
    assert peak["status"] == cap["status"]
    assert peak["thresholds"] == cap["thresholds"]
    assert rep["status"] == cap["status"]
    assert rep["portfolio"]["status"] == cap["status"]
    assert rep["thresholds"] == cap["thresholds"]
    print(f"[PASS] default 60-home portfolio ({cap['utilization_pct']}%) == {cap['status']!r} across capacity/peak/report")

    # 4. Scenario baseline vs scenario status consistency
    _, scen = post_json("/api/scenarios/run", {
        "scenario_name": "Phase 2 Threshold Consistency",
        "scenario_type": "capacity",
        "scenario_capacity_kw": 30.0,
        "hour": 18,
        "save_to_history": False,
    })
    expected_base_status = db.classify_capacity(scen["baseline_utilization_pct"])
    expected_scen_status = db.classify_capacity(scen["scenario_utilization_pct"])
    assert scen["baseline_status"] == expected_base_status
    assert scen["status"] == expected_scen_status
    assert scen["thresholds"] == {"warn_pct": 80.0, "limit_pct": 100.0}
    print(f"[PASS] scenario baseline ({scen['baseline_utilization_pct']}% -> {scen['baseline_status']}) & scenario ({scen['scenario_utilization_pct']}% -> {scen['status']})")

    # 5. Scenario test where baseline = OK (<80%) and scenario = Over limit (>100%)
    _, scen_cross = post_json("/api/scenarios/run", {
        "scenario_name": "Phase 2 OK-to-Over-Limit",
        "scenario_type": "festival",
        "festival_name": "Extreme Surge Test",
        "festival_adjustment_pct": 150.0,
        "lag_24": 0.35,
        "lag_48": 0.35,
        "lag_168": 0.35,
        "rolling_mean_24": 0.32,
        "hour": 18,
        "save_to_history": False,
    })
    assert scen_cross["baseline_status"] == "OK", f"Expected baseline OK, got {scen_cross['baseline_status']} ({scen_cross['baseline_utilization_pct']}%)"
    assert scen_cross["status"] == "Over limit", f"Expected scenario Over limit, got {scen_cross['status']} ({scen_cross['scenario_utilization_pct']}%)"
    print(f"[PASS] scenario cross-boundary: baseline={scen_cross['baseline_status']} ({scen_cross['baseline_utilization_pct']}%) -> scenario={scen_cross['status']} ({scen_cross['scenario_utilization_pct']}%)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
