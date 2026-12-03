"""
Phase 3 Verification: GET /api/portfolio/daily-curve
- Verifies 24h structure, basis field, and plausible peak hour (17:00-20:00)
- Verifies curve updates on portfolio switch
- Verifies exact 24-hour sum against a manual SQL query on a 3-household portfolio
- Verifies empty-portfolio edge case
"""

import json
import sys
import urllib.request

import db

BASE = "http://127.0.0.1:8000"
PLANNER = {"Content-Type": "application/json", "X-User-Id": "1", "X-User-Role": "planner"}


def call(method: str, path: str, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, headers=PLANNER, method=method)
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8"))


def main() -> int:
    # 1. Default 60-home portfolio
    _, d60 = call("GET", "/api/portfolio/daily-curve")
    _, cap = call("GET", "/api/portfolio/capacity")
    assert d60["household_count"] == 60
    assert d60["hours"] == list(range(24))
    assert len(d60["kw"]) == 24 and len(d60["utilization_pct"]) == 24 and len(d60["status"]) == 24
    assert "historical profile" in d60["basis"]
    assert d60["peak_hour"] in (17, 18, 19, 20), f"Unexpected peak_hour={d60['peak_hour']}"
    avg_17_19 = round(sum(d60["kw"][17:20]) / 3, 2)
    assert abs(avg_17_19 - cap["coincident_peak_kw"]) <= 0.05, f"Expected 17-19 mean {avg_17_19} ~= {cap['coincident_peak_kw']}"
    print(
        f"[PASS] 60-home daily-curve: peak_hour={d60['peak_hour']}:00, "
        f"hourly_avg_peak={d60['peak_kw']} kW ({d60['peak_utilization_pct']}%, {d60['peak_status']}) "
        f"vs 17-19 window capacity_peak={cap['coincident_peak_kw']} kW ({cap['utilization_pct']}%, {cap['status']})"
    )

    # 2. Switch to a 3-household portfolio and compare with manual SQL
    _, orig = call("GET", "/api/portfolio")
    orig_id = orig["id"]
    test_ids = ["MAC000010", "MAC000021", "MAC000030"]
    _, created = call("POST", "/api/portfolio", {
        "portfolio_name": "Phase3 3-Home Verify",
        "household_ids": test_ids,
        "allocated_capacity_kw": 5.0,
    })
    pid = created["id"]

    try:
        _, d3 = call("GET", "/api/portfolio/daily-curve")
        assert d3["portfolio_id"] == pid and d3["household_count"] == 3
        assert d3["kw"] != d60["kw"], "Daily curve must change on portfolio switch"

        sql = (
            "SELECT hour, ROUND(SUM(mean_kwh), 3) AS manual_kw "
            "FROM household_hourly_profiles "
            "WHERE household_id IN ('MAC000010', 'MAC000021', 'MAC000030') "
            "GROUP BY hour ORDER BY hour"
        )
        manual_rows = db.fetch_all(sql)
        manual_kw = [float(r["manual_kw"]) for r in manual_rows]
        assert d3["kw"] == manual_kw, f"API kw {d3['kw']} != manual SQL {manual_kw}"
        print(f"[PASS] 3-home manual SQL match! SQL: {sql}")
        print(f"       Hours 17-19 (API vs SQL): {list(zip([17, 18, 19], d3['kw'][17:20], manual_kw[17:20]))}")
        print(f"       3-home peak_hour={d3['peak_hour']}:00, peak_kw={d3['peak_kw']} kW")
    finally:
        call("POST", f"/api/portfolios/{orig_id}/activate", {})
        call("DELETE", f"/api/portfolios/{pid}")

    # 3. Empty portfolio handling (0 households)
    orig_resolve = db._resolve_portfolio_scope
    try:
        db._resolve_portfolio_scope = lambda _pid=None: ({"id": 999, "portfolio_name": "Empty Test", "allocated_capacity_kw": 50.0}, [])
        empty_res = db.get_portfolio_daily_curve()
        assert empty_res["configured"] is False
        assert empty_res["household_count"] == 0
        assert empty_res["kw"] == []
        print("[PASS] empty portfolio daily-curve returns configured=False, household_count=0, kw=[]")
    finally:
        db._resolve_portfolio_scope = orig_resolve

    return 0


if __name__ == "__main__":
    sys.exit(main())
