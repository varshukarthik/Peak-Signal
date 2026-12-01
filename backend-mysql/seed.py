"""
PeakSignal MySQL 8 One-Time ETL & Seeder
Module: seed.py

Reads data/processed/hourly_2013_final.csv and best_model_pipeline.pkl once,
then populates households, household_hourly_profiles, household_peak_stats,
explorer_daily_hourly_agg, analytics_snapshots, and a default portfolio.

Usage:
    python seed.py
"""

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple

import joblib
import numpy as np
import pandas as pd

import db

ROOT_DIR = Path(__file__).resolve().parent.parent

CSV_CANDIDATES = [
    ROOT_DIR / "data" / "processed" / "hourly_2013_final.csv",
    Path("data/processed/hourly_2013_final.csv"),
]

MODEL_CANDIDATES = [
    ROOT_DIR / "models" / "best_model_pipeline.pkl",
    ROOT_DIR / "best_model_pipeline.pkl",
    Path("best_model_pipeline.pkl"),
]

VALIDATION_LEADERBOARD = [
    {"model": "Last Week (Naive)", "house_mae": 0.2518, "house_wape": 54.44, "house_rmse": 0.5004, "house_r2": 0.2362, "group_wape": 10.78, "peak_wape": 10.99},
    {"model": "4-Week Average", "house_mae": 0.2159, "house_wape": 46.67, "house_rmse": 0.4098, "house_r2": 0.4877, "group_wape": 8.01, "peak_wape": 7.61},
    {"model": "Ridge Regression", "house_mae": 0.2132, "house_wape": 46.08, "house_rmse": 0.3826, "house_r2": 0.5534, "group_wape": 7.57, "peak_wape": 7.16},
    {"model": "Random Forest", "house_mae": 0.2023, "house_wape": 43.74, "house_rmse": 0.3821, "house_r2": 0.5547, "group_wape": 10.14, "peak_wape": 12.71},
    {"model": "LightGBM", "house_mae": 0.2012, "house_wape": 43.50, "house_rmse": 0.3764, "house_r2": 0.5678, "group_wape": 7.15, "peak_wape": 7.40},
]

TEST_BENCHMARK = [
    {"model": "Last Week (Naive)", "house_mae": 0.2923, "house_wape": 52.15, "house_rmse": 0.5847, "house_r2": 0.3494, "group_wape": 8.74, "peak_wape": 6.26},
    {"model": "4-Week Average", "house_mae": 0.2540, "house_wape": 45.30, "house_rmse": 0.4932, "house_r2": 0.5371, "group_wape": 9.50, "peak_wape": 7.00},
    {"model": "LightGBM (Raw)", "house_mae": 0.2410, "house_wape": 42.98, "house_rmse": 0.4575, "house_r2": 0.6017, "group_wape": 7.62, "peak_wape": 7.00},
    {"model": "LightGBM + Hour Calibration", "house_mae": 0.2427, "house_wape": 43.30, "house_rmse": 0.4571, "house_r2": 0.6024, "group_wape": 7.08, "peak_wape": 5.74},
]


def _find_existing(candidates: List[Path], label: str) -> Path:
    """Locate the first existing file from candidate paths."""
    for path in candidates:
        if path.exists():
            return path
    raise FileNotFoundError(f"Could not find {label} in: {[str(p) for p in candidates]}")


def _batch_execute(sql: str, rows: List[Tuple[Any, ...]], batch_size: int = 2000) -> None:
    """Insert rows in chunks so MySQL max_allowed_packet is never exceeded."""
    conn = db.get_connection()
    try:
        cur = conn.cursor()
        for start in range(0, len(rows), batch_size):
            cur.executemany(sql, rows[start : start + batch_size])
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        cur.close()
        conn.close()


def load_dataset() -> pd.DataFrame:
    """Load the 2013 processed smart meter CSV and derive UK calendar columns."""
    csv_path = _find_existing(CSV_CANDIDATES, "hourly_2013_final.csv")
    usecols = ["timestamp", "household", "kwh", "is_tou", "acorn_group", "holiday", "temp", "apparent_temp", "humidity", "price_band"]
    dtypes = {"household": "category", "kwh": "float32", "is_tou": "int8", "acorn_group": "category", "holiday": "int8", "temp": "float32", "apparent_temp": "float32", "humidity": "float32", "price_band": "category"}
    df = pd.read_csv(csv_path, usecols=usecols, dtype=dtypes)
    df["timestamp"] = pd.to_datetime(df["timestamp"])
    ts_uk = df["timestamp"].dt.tz_localize("UTC").dt.tz_convert("Europe/London")
    df["hour"] = ts_uk.dt.hour
    df["dayofweek"] = ts_uk.dt.dayofweek
    df["is_weekend"] = (df["dayofweek"] >= 5).astype(int)
    df["obs_date"] = ts_uk.dt.strftime("%Y-%m-%d")
    df["month_label"] = ts_uk.dt.strftime("%Y-%m")
    df["is_peak"] = df["hour"].isin([17, 18, 19]).astype(int)
    return df


def seed_users() -> None:
    """Ensure default planner and analyst users exist."""
    db.execute_write(
        "INSERT IGNORE INTO users (id, username, display_name, role) VALUES (1, 'planner_default', 'Grid Planner', 'planner'), (2, 'analyst_default', 'Grid Analyst', 'analyst')"
    )


def seed_households_and_profiles(df: pd.DataFrame) -> List[str]:
    """Populate households, household_hourly_profiles, and household_peak_stats."""
    uniq = df.drop_duplicates("household").sort_values("household")
    hh_rows = [(str(r["household"]), str(r["acorn_group"]), int(r["is_tou"])) for _, r in uniq.iterrows()]
    _batch_execute(
        "INSERT INTO households (household_id, acorn_group, is_tou) VALUES (%s, %s, %s) ON DUPLICATE KEY UPDATE acorn_group=VALUES(acorn_group), is_tou=VALUES(is_tou)",
        hh_rows,
    )

    prof = df.groupby(["household", "hour"], as_index=False, observed=False).agg(mean_kwh=("kwh", "mean"), max_kwh=("kwh", "max"))
    prof_rows = [(str(r["household"]), int(r["hour"]), round(float(r["mean_kwh"]), 4), round(float(r["max_kwh"]), 4)) for _, r in prof.iterrows()]
    _batch_execute(
        "INSERT INTO household_hourly_profiles (household_id, hour, mean_kwh, max_kwh) VALUES (%s, %s, %s, %s) ON DUPLICATE KEY UPDATE mean_kwh=VALUES(mean_kwh), max_kwh=VALUES(max_kwh)",
        prof_rows,
    )

    overall = df.groupby("household", as_index=False, observed=False).agg(overall_mean_kwh=("kwh", "mean"), max_kwh=("kwh", "max"))
    peak = df[df["is_peak"] == 1].groupby("household", as_index=False, observed=False).agg(peak_hour_mean_kwh=("kwh", "mean"))
    stats = overall.merge(peak, on="household")
    stats_rows = [(str(r["household"]), round(float(r["overall_mean_kwh"]), 4), round(float(r["peak_hour_mean_kwh"]), 4), round(float(r["max_kwh"]), 4)) for _, r in stats.iterrows()]
    _batch_execute(
        "INSERT INTO household_peak_stats (household_id, overall_mean_kwh, peak_hour_mean_kwh, max_kwh) VALUES (%s, %s, %s, %s) ON DUPLICATE KEY UPDATE overall_mean_kwh=VALUES(overall_mean_kwh), peak_hour_mean_kwh=VALUES(peak_hour_mean_kwh), max_kwh=VALUES(max_kwh)",
        stats_rows,
    )
    print(f"[seed] Seeded {len(hh_rows)} households, {len(prof_rows)} hourly profiles, {len(stats_rows)} peak stats.")
    return [row[0] for row in hh_rows]


def seed_explorer_agg(df: pd.DataFrame) -> None:
    """Populate pre-aggregated daily/hourly slices in explorer_daily_hourly_agg."""
    agg = df.groupby(["obs_date", "month_label", "dayofweek", "hour", "is_weekend", "is_peak", "is_tou", "acorn_group"], as_index=False, observed=True).agg(
        sum_kwh=("kwh", "sum"), max_kwh=("kwh", "max"), row_count=("kwh", "count")
    )
    rows = [
        (str(r["obs_date"]), str(r["month_label"]), int(r["dayofweek"]), int(r["hour"]), int(r["is_weekend"]), int(r["is_peak"]), int(r["is_tou"]), str(r["acorn_group"]), round(float(r["sum_kwh"]), 4), round(float(r["max_kwh"]), 4), int(r["row_count"]))
        for _, r in agg.iterrows()
    ]
    db.execute_write("DELETE FROM explorer_daily_hourly_agg")
    _batch_execute(
        "INSERT INTO explorer_daily_hourly_agg (obs_date, month_label, dayofweek, hour, is_weekend, is_peak, is_tou, acorn_group, sum_kwh, max_kwh, row_count) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
        rows,
    )
    print(f"[seed] Seeded {len(rows)} explorer_daily_hourly_agg rows.")


def _score_test_window(df: pd.DataFrame, pipeline: Any, hour_correction: Dict[Any, float]) -> Tuple[str, pd.DataFrame]:
    """Generate held-out Nov-Dec predictions on MAC000010 for overview & model insights."""
    sample_house = "MAC000010" if "MAC000010" in df["household"].values else str(df["household"].iloc[0])
    hdf = df[df["household"] == sample_house].sort_values("timestamp").copy()
    hdf["lag_24"] = hdf["kwh"].shift(24)
    hdf["lag_48"] = hdf["kwh"].shift(48)
    hdf["lag_168"] = hdf["kwh"].shift(168)
    hdf["rolling_mean_24"] = hdf["kwh"].shift(24).rolling(24, min_periods=1).mean()
    hdf = hdf.dropna().reset_index(drop=True)

    test_df = hdf[hdf["timestamp"] >= "2013-11-01"].copy()
    if len(test_df) == 0:
        test_df = hdf.tail(240).copy()

    feature_cols = ["lag_24", "lag_48", "lag_168", "rolling_mean_24", "is_weekend", "holiday", "temp", "apparent_temp", "humidity", "is_tou", "hour", "dayofweek", "price_band", "acorn_group"]
    raw_preds = pipeline.predict(test_df[feature_cols])
    corr = test_df["hour"].map(lambda h: float(hour_correction.get(h, hour_correction.get(str(h), 0.0)))).values
    test_df["predicted_kwh"] = np.clip(raw_preds + corr, 0.0, None)
    test_df["residual"] = test_df["kwh"] - test_df["predicted_kwh"]
    return sample_house, test_df


def _write_snapshot(key: str, payload: Dict[str, Any]) -> None:
    """Upsert a JSON snapshot into analytics_snapshots."""
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    db.execute_write(
        "INSERT INTO analytics_snapshots (cache_key, payload_json, updated_at) VALUES (%s, %s, %s) ON DUPLICATE KEY UPDATE payload_json=VALUES(payload_json), updated_at=VALUES(updated_at)",
        (key, json.dumps(payload), now),
    )


def seed_snapshots(df: pd.DataFrame, sample_house: str, test_df: pd.DataFrame, pipeline: Any, hour_correction: Dict[Any, float]) -> None:
    """Precompute and store overview and model_insights snapshots."""
    series = [
        {"timestamp": r["timestamp"].strftime("%Y-%m-%d %H:%M"), "label": r["timestamp"].strftime("%b %d %H:00"), "actual_kwh": round(float(r["kwh"]), 4), "predicted_kwh": round(float(r["predicted_kwh"]), 4), "hour": int(r["hour"]), "temp": round(float(r["temp"]), 1), "is_peak": bool(r["is_peak"])}
        for _, r in test_df.tail(72).iterrows()
    ]
    latest_actual = series[-2]["actual_kwh"] if len(series) >= 2 else 0.0
    next_forecast = series[-1]["predicted_kwh"] if len(series) >= 1 else 0.0
    pct_change = round(((next_forecast - latest_actual) / latest_actual * 100), 2) if latest_actual > 0 else 0.0

    hourly = df.groupby("hour")["kwh"].agg(["mean", "median", "max"]).reset_index()
    hourly_dist = [{"hour": int(r["hour"]), "label": f"{int(r['hour']):02d}:00", "mean_kwh": round(float(r["mean"]), 4), "median_kwh": round(float(r["median"]), 4), "max_kwh": round(float(r["max"]), 4), "is_peak": int(r["hour"]) in (17, 18, 19)} for _, r in hourly.iterrows()]

    day_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    weekly = df.groupby("dayofweek")["kwh"].mean().reset_index().merge(df[df["is_peak"] == 1].groupby("dayofweek")["kwh"].mean().reset_index(), on="dayofweek", suffixes=("_avg", "_peak"))
    weekly_pattern = [{"day": day_names[int(r["dayofweek"])], "avg_kwh": round(float(r["kwh_avg"]), 4), "peak_kwh": round(float(r["kwh_peak"]), 4)} for _, r in weekly.iterrows()]

    overview_payload = {
        "kpis": {
            "latest_actual_kwh": latest_actual, "latest_timestamp": series[-2]["timestamp"] if len(series) >= 2 else "",
            "next_hour_forecast_kwh": next_forecast, "next_hour_timestamp": series[-1]["timestamp"] if len(series) >= 1 else "",
            "demand_change_pct": pct_change, "sample_household": sample_house,
            "dataset_households": int(df["household"].nunique()), "dataset_rows": int(len(df)), "dataset_mean_kwh": round(float(df["kwh"].mean()), 4),
        },
        "actual_vs_predicted": series, "hourly_distribution": hourly_dist, "weekly_pattern": weekly_pattern,
        "peak_vs_offpeak": [
            {"period": "Peak (17:00-19:00)", "mean_kwh": round(float(df[df["is_peak"] == 1]["kwh"].mean()), 4)},
            {"period": "Off-Peak (Other Hours)", "mean_kwh": round(float(df[df["is_peak"] == 0]["kwh"].mean()), 4)},
        ],
    }
    _write_snapshot("overview", overview_payload)

    step = max(1, len(test_df) // 250)
    scatter = [{"actual": round(float(r["kwh"]), 4), "predicted": round(float(r["predicted_kwh"]), 4), "residual": round(float(r["residual"]), 4), "hour": int(r["hour"])} for _, r in test_df.iloc[::step].head(250).iterrows()]
    hist_counts, bin_edges = np.histogram(test_df["residual"].values, bins=20, range=(-1.5, 1.5))
    residual_hist = [{"bin": f"{bin_edges[i]:.2f} to {bin_edges[i+1]:.2f}", "midpoint": round(float((bin_edges[i] + bin_edges[i + 1]) / 2), 2), "count": int(hist_counts[i])} for i in range(len(hist_counts))]

    presets = []
    for label, sub in [
        ("Winter Evening Peak (18:00)", test_df[test_df["hour"] == 18].tail(1)),
        ("Morning Ramp-Up (09:00)", test_df[test_df["hour"] == 9].tail(1)),
        ("Weekend Afternoon (14:00)", test_df[(test_df["is_weekend"] == 1) & (test_df["hour"] == 14)].tail(1)),
        ("Overnight Baseload (03:00)", test_df[test_df["hour"] == 3].tail(1)),
    ]:
        if len(sub) > 0:
            r = sub.iloc[0]
            presets.append({
                "name": label, "household": str(r["household"]), "timestamp": r["timestamp"].strftime("%Y-%m-%d %H:%M"), "actual_kwh": round(float(r["kwh"]), 4),
                "features": {"lag_24": round(float(r["lag_24"]), 4), "lag_48": round(float(r["lag_48"]), 4), "lag_168": round(float(r["lag_168"]), 4), "rolling_mean_24": round(float(r["rolling_mean_24"]), 4), "is_weekend": int(r["is_weekend"]), "holiday": int(r["holiday"]), "temp": round(float(r["temp"]), 2), "apparent_temp": round(float(r["apparent_temp"]), 2), "humidity": round(float(r["humidity"]), 2), "is_tou": int(r["is_tou"]), "hour": int(r["hour"]), "dayofweek": int(r["dayofweek"]), "price_band": str(r["price_band"]), "acorn_group": str(r["acorn_group"])},
            })

    prep = pipeline.named_steps["preprocessor"]
    model = pipeline.named_steps["model"]
    feature_importance = [{"feature": n.replace("num__", "").replace("cat__", ""), "importance": int(imp)} for n, imp in sorted(zip(list(prep.get_feature_names_out()), list(model.feature_importances_)), key=lambda x: -x[1])[:15]]
    correction_curve = [{"hour": h, "label": f"{h:02d}:00", "correction_kwh": round(float(hour_correction.get(h, hour_correction.get(str(h), 0.0))), 4)} for h in range(24)]

    _write_snapshot("model_insights", {
        "selected_model": "LightGBM + October Hour Calibration",
        "splits": {"train": {"period": "Jan - Sep 2013", "samples": 1146535}, "validation": {"period": "October 2013", "samples": 133759}, "test": {"period": "Nov - Dec 2013", "samples": 263003}},
        "validation_leaderboard": VALIDATION_LEADERBOARD, "test_benchmark": TEST_BENCHMARK,
        "feature_importance": feature_importance, "hour_correction_curve": correction_curve,
        "scatter_sample": scatter, "residual_histogram": residual_hist, "presets": presets,
    })
    print("[seed] Wrote overview and model_insights snapshots.")


def seed_default_portfolio(household_ids: List[str]) -> None:
    """Create a default 60-household portfolio if none exists yet."""
    if db.get_all_portfolios():
        return
    initial_ids = household_ids[: min(60, len(household_ids))]
    if initial_ids:
        db.create_portfolio("Default 60-Home Portfolio", initial_ids, capacity_kw=50.0, created_by=1)
        print(f"[seed] Created default portfolio with {len(initial_ids)} households.")


def seed_from_sqlite() -> List[str]:
    """Fallback seeder: migrate precomputed tables from Peak-Signal/peaksignal.db when CSV is absent."""
    sqlite_path = ROOT_DIR / "peaksignal.db"
    if not sqlite_path.exists():
        raise FileNotFoundError(f"Neither hourly_2013_final.csv nor {sqlite_path} was found.")

    print(f"[seed] hourly_2013_final.csv not found; falling back to precomputed tables in {sqlite_path.name}.")
    sconn = sqlite3.connect(sqlite_path)
    sconn.row_factory = sqlite3.Row
    try:
        hh_rows = [(str(r["household_id"]), str(r["acorn_group"] or "Unknown"), int(r["is_tou"] or 0)) for r in sconn.execute("SELECT household_id, acorn_group, is_tou FROM household_ids ORDER BY household_id")]
        _batch_execute("INSERT INTO households (household_id, acorn_group, is_tou) VALUES (%s, %s, %s) ON DUPLICATE KEY UPDATE acorn_group=VALUES(acorn_group), is_tou=VALUES(is_tou)", hh_rows)

        prof_rows = [(str(r["household_id"]), int(r["hour"]), round(float(r["mean_kwh"]), 4), round(float(r["max_kwh"]), 4)) for r in sconn.execute("SELECT household_id, hour, mean_kwh, max_kwh FROM household_hourly_profile")]
        _batch_execute("INSERT INTO household_hourly_profiles (household_id, hour, mean_kwh, max_kwh) VALUES (%s, %s, %s, %s) ON DUPLICATE KEY UPDATE mean_kwh=VALUES(mean_kwh), max_kwh=VALUES(max_kwh)", prof_rows)

        stats_rows = [(str(r["household_id"]), round(float(r["overall_mean_kwh"]), 4), round(float(r["peak_hour_mean_kwh"]), 4), round(float(r["max_kwh"]), 4)) for r in sconn.execute("SELECT household_id, overall_mean_kwh, peak_hour_mean_kwh, max_kwh FROM household_peak_stats")]
        _batch_execute("INSERT INTO household_peak_stats (household_id, overall_mean_kwh, peak_hour_mean_kwh, max_kwh) VALUES (%s, %s, %s, %s) ON DUPLICATE KEY UPDATE overall_mean_kwh=VALUES(overall_mean_kwh), peak_hour_mean_kwh=VALUES(peak_hour_mean_kwh), max_kwh=VALUES(max_kwh)", stats_rows)

        exp_rows = [(str(r["date"]), str(r["month"]), int(r["dayofweek"]), int(r["hour"]), int(r["is_weekend"]), int(r["is_peak"]), int(r["is_tou"]), str(r["acorn_group"]), round(float(r["sum_kwh"]), 4), round(float(r["max_kwh"]), 4), int(r["row_count"])) for r in sconn.execute("SELECT date, month, dayofweek, hour, is_weekend, is_peak, is_tou, acorn_group, sum_kwh, max_kwh, row_count FROM explorer_agg")]
        db.execute_write("DELETE FROM explorer_daily_hourly_agg")
        _batch_execute("INSERT INTO explorer_daily_hourly_agg (obs_date, month_label, dayofweek, hour, is_weekend, is_peak, is_tou, acorn_group, sum_kwh, max_kwh, row_count) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)", exp_rows)

        for r in sconn.execute("SELECT cache_key, payload_json FROM analytics_cache"):
            _write_snapshot(str(r["cache_key"]), json.loads(r["payload_json"]))

        print(f"[seed] Migrated {len(hh_rows)} households, {len(prof_rows)} profiles, {len(stats_rows)} stats, {len(exp_rows)} explorer rows from peaksignal.db.")
        return [row[0] for row in hh_rows]
    finally:
        sconn.close()


def main() -> None:
    """Run the full MySQL seed pipeline (CSV primary, peaksignal.db fallback)."""
    seed_users()
    try:
        df = load_dataset()
        household_ids = seed_households_and_profiles(df)
        seed_explorer_agg(df)
        model_path = _find_existing(MODEL_CANDIDATES, "best_model_pipeline.pkl")
        bundle = joblib.load(model_path)
        sample_house, test_df = _score_test_window(df, bundle["pipeline"], bundle.get("hour_correction", {}))
        seed_snapshots(df, sample_house, test_df, bundle["pipeline"], bundle.get("hour_correction", {}))
    except FileNotFoundError:
        try:
            household_ids = seed_from_sqlite()
        except FileNotFoundError as exc:
            print(
                f"[seed] ERROR: {exc}\n"
                "[seed] Place hourly_2013_final.csv at Peak-Signal/data/processed/hourly_2013_final.csv "
                "or ensure Peak-Signal/peaksignal.db exists, then re-run python seed.py."
            )
            raise SystemExit(1)

    seed_default_portfolio(household_ids)
    print("[seed] Complete.")


if __name__ == "__main__":
    main()

