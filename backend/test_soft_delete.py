"""Phase 4 integration tests for soft-delete, batch restore, empty-state, and purge."""

import os
import sys
import requests

BASE = os.getenv("PEAKSIGNAL_BASE_URL", "http://127.0.0.1:8000")
HEADERS = {"X-User-Id": "1", "X-User-Role": "planner"}  # Planner user

SAMPLE_PREDICT = {
    "lag_24": 0.62, "lag_48": 0.58, "lag_168": 0.65, "rolling_mean_24": 0.49,
    "is_weekend": 0, "holiday": 0, "temp": 5.4, "apparent_temp": 3.2,
    "humidity": 0.82, "is_tou": 1, "hour": 18, "dayofweek": 2,
    "price_band": "High", "acorn_group": "Comfortable",
}


def main() -> None:
    print("1. Testing single prediction soft-delete & restore...")
    r = requests.get(f"{BASE}/predictions/history?limit=5", headers=HEADERS, timeout=10)
    assert r.status_code == 200, r.text
    hist = r.json()
    created_pred_ids = []
    if hist["total"] == 0:
        for _ in range(2):
            pr = requests.post(f"{BASE}/predict", json=SAMPLE_PREDICT, headers=HEADERS, timeout=10)
            assert pr.status_code == 200, pr.text
            if pr.json().get("prediction_id"):
                created_pred_ids.append(pr.json()["prediction_id"])
        hist = requests.get(f"{BASE}/predictions/history?limit=5", headers=HEADERS, timeout=10).json()
    assert hist["total"] >= 1, "Expected at least 1 prediction record"
    orig_total = hist["total"]
    target_pred = hist["records"][0]
    pred_id = target_pred["id"]

    # Delete once
    d1 = requests.delete(f"{BASE}/predictions/history/{pred_id}", headers=HEADERS, timeout=10)
    assert d1.status_code == 200, d1.text
    # Delete twice -> idempotent 200 (already soft-deleted); non-existent -> 404
    d2 = requests.delete(f"{BASE}/predictions/history/{pred_id}", headers=HEADERS, timeout=10)
    assert d2.status_code == 200, f"Expected idempotent 200 on re-delete, got {d2.status_code}"
    d_missing = requests.delete(f"{BASE}/predictions/history/999999999", headers=HEADERS, timeout=10)
    assert d_missing.status_code == 404, f"Expected 404 for missing ID, got {d_missing.status_code}"

    # Verify disappeared
    after_del = requests.get(f"{BASE}/predictions/history?limit=5", headers=HEADERS, timeout=10).json()
    assert after_del["total"] == orig_total - 1
    assert all(rec["id"] != pred_id for rec in after_del["records"])

    # Restore
    res1 = requests.post(f"{BASE}/predictions/history/{pred_id}/restore", headers=HEADERS, timeout=10)
    assert res1.status_code == 200, res1.text
    after_res = requests.get(f"{BASE}/predictions/history?limit=50", headers=HEADERS, timeout=10).json()
    assert after_res["total"] == orig_total
    restored_rec = next((rec for rec in after_res["records"] if rec["id"] == pred_id), None)
    assert restored_rec is not None
    assert restored_rec["predicted_kwh"] == target_pred["predicted_kwh"]
    assert restored_rec["actual_kwh"] == target_pred["actual_kwh"]
    print("   PASS: Single prediction delete + idempotency + restore")

    print("2. Testing bulk clear-all & restore-batch...")
    clr = requests.delete(f"{BASE}/predictions/history", headers=HEADERS, timeout=10)
    assert clr.status_code == 200, clr.text
    clr_data = clr.json()
    batch_id = clr_data.get("batch_id")
    assert batch_id, f"Expected batch_id in {clr_data}"
    assert clr_data["deleted_count"] == orig_total

    empty_hist = requests.get(f"{BASE}/predictions/history?limit=5", headers=HEADERS, timeout=10).json()
    assert empty_hist["total"] == 0, f"Expected 0 after clear, got {empty_hist['total']}"

    rb = requests.post(
        f"{BASE}/predictions/history/restore-batch",
        json={"batch_id": batch_id},
        headers=HEADERS,
        timeout=10,
    )
    assert rb.status_code == 200, rb.text
    assert rb.json()["restored_count"] == orig_total
    restored_hist = requests.get(f"{BASE}/predictions/history?limit=5", headers=HEADERS, timeout=10).json()
    assert restored_hist["total"] == orig_total
    print("   PASS: Bulk clear-all + restore-batch")

    print("2b. Testing single-delete + clear-all + restore-batch (single-deleted stays deleted) & PATCH 404...")
    # Create a 2nd temporary prediction if only 1 exists so we have >=2
    extra_pred_id = None
    if orig_total < 2:
        pr2 = requests.post(f"{BASE}/predict", json=SAMPLE_PREDICT, headers=HEADERS, timeout=10)
        assert pr2.status_code == 200, pr2.text
        extra_pred_id = pr2.json().get("prediction_id")
        if extra_pred_id:
            created_pred_ids.append(extra_pred_id)
    # Delete pred_id individually
    assert requests.delete(f"{BASE}/predictions/history/{pred_id}", headers=HEADERS, timeout=10).status_code == 200
    # PATCH actual on soft-deleted prediction must return 404
    patch_del = requests.patch(
        f"{BASE}/predictions/history/{pred_id}/actual",
        json={"actual_kwh": 0.5},
        headers=HEADERS,
        timeout=10,
    )
    assert patch_del.status_code == 404, f"Expected 404 on PATCH deleted prediction, got {patch_del.status_code}"
    # Clear remaining predictions
    clr2 = requests.delete(f"{BASE}/predictions/history", headers=HEADERS, timeout=10).json()
    batch2 = clr2["batch_id"]
    # Restore batch -> pred_id must STILL be deleted
    assert requests.post(
        f"{BASE}/predictions/history/restore-batch",
        json={"batch_id": batch2},
        headers=HEADERS,
        timeout=10,
    ).status_code == 200
    after_rb2 = requests.get(f"{BASE}/predictions/history?limit=50", headers=HEADERS, timeout=10).json()
    assert all(rec["id"] != pred_id for rec in after_rb2["records"]), "Individually deleted row was wrongly restored by restore-batch!"
    # Restore pred_id individually so baseline is restored
    assert requests.post(f"{BASE}/predictions/history/{pred_id}/restore", headers=HEADERS, timeout=10).status_code == 200
    print("   PASS: Single-deleted row stayed deleted after restore-batch + PATCH on deleted returned 404")

    print("2c. Testing analyst 403 on all restore endpoints & purge...")
    ANALYST_HDR = {"X-User-Id": "2", "X-User-Role": "analyst"}
    for method_path, payload in [
        (f"/predictions/history/{pred_id}/restore", None),
        ("/predictions/history/restore-batch", {"batch_id": "dummy"}),
        ("/api/portfolios/1/restore", None),
        ("/api/scenarios/history/1/restore", None),
        ("/api/admin/purge-deleted?older_than_days=30", None),
    ]:
        ar = requests.post(f"{BASE}{method_path}", json=payload, headers=ANALYST_HDR, timeout=10)
        assert ar.status_code == 403, f"Expected 403 for analyst on {method_path}, got {ar.status_code}"
    print("   PASS: Analyst gets 403 on all 4 restore endpoints + /api/admin/purge-deleted")

    print("3. Testing portfolio soft-delete, scenario labels, last-portfolio empty state & restore...")
    # Clean up any leftover temp portfolios from prior failed test runs
    init_ports_raw = requests.get(f"{BASE}/api/portfolios", headers=HEADERS, timeout=10).json()
    init_ports_all = init_ports_raw if isinstance(init_ports_raw, list) else init_ports_raw["portfolios"]
    for lp in init_ports_all:
        if lp.get("portfolio_name") == "Temp SoftDelete Test":
            requests.delete(f"{BASE}/api/portfolios/{lp['id']}", headers=HEADERS, timeout=10)
            requests.post(f"{BASE}/api/admin/purge-deleted?older_than_days=0", headers=HEADERS, timeout=10)

    # Record initial portfolios
    init_ports_raw = requests.get(f"{BASE}/api/portfolios", headers=HEADERS, timeout=10).json()
    init_ports = init_ports_raw if isinstance(init_ports_raw, list) else init_ports_raw["portfolios"]
    assert len(init_ports) >= 1
    orig_active = next((p for p in init_ports if p["is_active"]), init_ports[0])

    # Create temporary 2-home portfolio
    hh_res = requests.get(f"{BASE}/api/portfolio/available-households", headers=HEADERS, timeout=10).json()
    hh_list = hh_res if isinstance(hh_res, list) else hh_res["households"]
    two_hhs = [h["household_id"] for h in hh_list[:2]]
    cp = requests.post(
        f"{BASE}/api/portfolio",
        json={
            "portfolio_name": "Temp SoftDelete Test",
            "household_count": 2,
            "household_ids": two_hhs,
            "allocated_capacity_kw": 12.0,
        },
        headers=HEADERS,
        timeout=10,
    )
    assert cp.status_code in (200, 201), cp.text
    temp_port_id = cp.json()["id"]

    # Save a scenario run under this temporary portfolio
    sc = requests.post(
        f"{BASE}/api/scenarios/run",
        json={
            "scenario_type": "normal",
            "scenario_name": "Temp SoftDelete Scenario",
            "temperature": 10.0,
            "humidity": 0.75,
            "hour": 18,
            "save_to_history": True,
        },
        headers=HEADERS,
        timeout=10,
    )
    assert sc.status_code in (200, 201), sc.text
    temp_scen_id = sc.json().get("run_id") or sc.json().get("id")
    assert temp_scen_id is not None

    # Soft-delete the temporary portfolio
    dp = requests.delete(f"{BASE}/api/portfolios/{temp_port_id}", headers=HEADERS, timeout=10)
    assert dp.status_code == 200, dp.text
    dp_data = dp.json()
    assert dp_data["reverted_to_portfolio_id"] is not None

    # Deleted portfolio must not appear in list or be activatable, and must appear in /api/deleted
    ports_after_raw = requests.get(f"{BASE}/api/portfolios", headers=HEADERS, timeout=10).json()
    ports_after = ports_after_raw if isinstance(ports_after_raw, list) else ports_after_raw["portfolios"]
    assert all(p["id"] != temp_port_id for p in ports_after)
    assert sum(1 for p in ports_after if p["is_active"]) <= 1, "Multiple active portfolios!"
    del_feed = requests.get(f"{BASE}/api/deleted", headers=HEADERS, timeout=10).json()
    assert any(p["id"] == temp_port_id for p in del_feed["portfolios"]), "Deleted portfolio missing from /api/deleted"
    act_del = requests.post(f"{BASE}/api/portfolios/{temp_port_id}/activate", headers=HEADERS, timeout=10)
    assert act_del.status_code == 404

    # Creating a new portfolio with the same name as a soft-deleted one must succeed
    dup_name_res = requests.post(
        f"{BASE}/api/portfolio",
        json={
            "portfolio_name": "Temp SoftDelete Test",
            "household_count": 2,
            "household_ids": two_hhs,
            "allocated_capacity_kw": 12.0,
        },
        headers=HEADERS,
        timeout=10,
    )
    assert dup_name_res.status_code in (200, 201), dup_name_res.text
    dup_port_id = dup_name_res.json()["id"]
    requests.delete(f"{BASE}/api/portfolios/{dup_port_id}", headers=HEADERS, timeout=10)

    # Scenario history must label its portfolio as "Portfolio deleted (restorable)"
    scen_hist = requests.get(f"{BASE}/api/scenarios/history?limit=10", headers=HEADERS, timeout=10).json()
    temp_run = next((r for r in scen_hist["records"] if r["id"] == temp_scen_id), None)
    assert temp_run is not None
    assert temp_run["portfolio_name"] == "Portfolio deleted (restorable)", f"Got {temp_run['portfolio_name']}"

    # Check NULL portfolio_id scenario shows "Unknown portfolio"
    null_runs = [r for r in scen_hist["records"] if r.get("portfolio_id") is None]
    if null_runs:
        assert null_runs[0]["portfolio_name"] == "Unknown portfolio", f"Got {null_runs[0]['portfolio_name']}"

    # Restore the temporary portfolio -> memberships intact & scenario label restored
    rp = requests.post(f"{BASE}/api/portfolios/{temp_port_id}/restore", headers=HEADERS, timeout=10)
    assert rp.status_code == 200, rp.text
    rp_port = rp.json()["portfolio"]
    assert rp_port["household_count"] == 2
    assert set(rp_port["household_ids"]) == set(two_hhs)

    scen_hist2 = requests.get(f"{BASE}/api/scenarios/history?limit=10", headers=HEADERS, timeout=10).json()
    temp_run2 = next((r for r in scen_hist2["records"] if r["id"] == temp_scen_id), None)
    assert temp_run2["portfolio_name"] == "Temp SoftDelete Test"
    print("   PASS: Portfolio soft-delete, fallback activation, scenario label, and restore")

    print("4. Testing scenario run soft-delete & restore...")
    ds = requests.delete(f"{BASE}/api/scenarios/history/{temp_scen_id}", headers=HEADERS, timeout=10)
    assert ds.status_code == 200, ds.text
    scen_hist3 = requests.get(f"{BASE}/api/scenarios/history?limit=10", headers=HEADERS, timeout=10).json()
    assert all(r["id"] != temp_scen_id for r in scen_hist3["records"])

    rs = requests.post(f"{BASE}/api/scenarios/history/{temp_scen_id}/restore", headers=HEADERS, timeout=10)
    assert rs.status_code == 200, rs.text
    scen_hist4 = requests.get(f"{BASE}/api/scenarios/history?limit=10", headers=HEADERS, timeout=10).json()
    assert any(r["id"] == temp_scen_id for r in scen_hist4["records"])
    print("   PASS: Scenario soft-delete & restore")

    print("5. Testing deleting ALL portfolios (empty state configured: false, no All Households fallback)...")
    all_now_raw = requests.get(f"{BASE}/api/portfolios", headers=HEADERS, timeout=10).json()
    all_now = all_now_raw if isinstance(all_now_raw, list) else all_now_raw["portfolios"]
    deleted_ids = [p["id"] for p in all_now]
    for pid in deleted_ids:
        res = requests.delete(f"{BASE}/api/portfolios/{pid}", headers=HEADERS, timeout=10)
        assert res.status_code == 200, res.text

    for ep in [
        "/api/portfolio",
        "/api/portfolio/capacity",
        "/api/portfolio/insights",
        "/api/portfolio/peak-contributors",
        "/api/reports/capacity-plan",
        "/api/portfolio/daily-curve",
    ]:
        resp = requests.get(f"{BASE}{ep}", headers=HEADERS, timeout=10)
        assert resp.status_code == 200, f"{ep} returned {resp.status_code}: {resp.text}"
        data = resp.json()
        assert data.get("configured") is False, f"{ep} did not return configured: false -> {data}"
        assert "All Households" not in str(data), f"{ep} fell back to All Households!"

    # Restore original portfolios (keep temp_port_id soft-deleted for purge test)
    for pid in deleted_ids:
        if pid == temp_port_id:
            continue
        rr = requests.post(f"{BASE}/api/portfolios/{pid}/restore", headers=HEADERS, timeout=10)
        assert rr.status_code == 200, rr.text

    # Reactivate original active portfolio
    requests.post(f"{BASE}/api/portfolios/{orig_active['id']}/activate", headers=HEADERS, timeout=10)
    print("   PASS: Last portfolio deletion returns configured: false across all 6 endpoints")

    print("6. Testing purge_soft_deleted retention...")
    # Soft-delete temp_scen_id (and any temp predictions created by this test)
    requests.delete(f"{BASE}/api/scenarios/history/{temp_scen_id}", headers=HEADERS, timeout=10)
    for cpid in created_pred_ids:
        requests.delete(f"{BASE}/predictions/history/{cpid}", headers=HEADERS, timeout=10)
    # 30-day purge must NOT delete newly soft-deleted rows
    p30 = requests.post(f"{BASE}/api/admin/purge-deleted?older_than_days=30", headers=HEADERS, timeout=10)
    assert p30.status_code == 200, p30.text
    assert p30.json()["purged_counts"]["portfolios"] == 0
    assert p30.json()["purged_counts"]["scenario_runs"] == 0

    # 0-day purge MUST permanently remove our temporary soft-deleted rows
    p0 = requests.post(f"{BASE}/api/admin/purge-deleted?older_than_days=0", headers=HEADERS, timeout=10)
    assert p0.status_code == 200, p0.text
    counts0 = p0.json()["purged_counts"]
    assert counts0["portfolios"] >= 1
    assert counts0["scenario_runs"] >= 1
    print(f"   PASS: Purge retention verified (30d=0 purged, 0d={counts0})")

    print("\nALL PHASE 4 SOFT-DELETE TESTS PASSED!")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        import traceback
        traceback.print_exc()
        print(f"FAILED: {exc}", file=sys.stderr)
        sys.exit(1)
