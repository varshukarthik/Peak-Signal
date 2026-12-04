"""
PeakSignal: SQLite-Accelerated Historical Analytics, Model Insights & Prediction History
Module: backend_analytics.py

Pre-aggregates data/processed/hourly_2013_final.csv into SQLite (peaksignal.db) so
FastAPI endpoints serve Overview, Explorer, Peak Load, and Model Insights in milliseconds
without loading the 114 MB CSV on every startup or request.
"""

from pathlib import Path
from typing import Dict, Any, List, Optional
import json
import sqlite3
from datetime import datetime, timezone
import numpy as np
import pandas as pd

DB_PATH = Path("peaksignal.db")

DATA_PATHS = [
    Path("data/processed/hourly_2013_final.csv"),
    Path("../data/processed/hourly_2013_final.csv"),
]

# Actual evaluation results recorded in notebooks/PeakSignal_final_end_to_end.ipynb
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


def _get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Initialize SQLite tables for prediction history and pre-computed analytics."""
    conn = _get_conn()
    try:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS prediction_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                source TEXT NOT NULL DEFAULT 'live_forecast',
                predicted_kwh REAL NOT NULL,
                raw_model_prediction REAL NOT NULL,
                hour_correction_applied REAL NOT NULL,
                is_peak_period INTEGER NOT NULL,
                model_used TEXT NOT NULL,
                actual_kwh REAL,
                input_json TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS analytics_cache (
                cache_key TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS explorer_agg (
                date TEXT NOT NULL,
                month TEXT NOT NULL,
                dayofweek INTEGER NOT NULL,
                hour INTEGER NOT NULL,
                is_weekend INTEGER NOT NULL,
                is_peak INTEGER NOT NULL,
                is_tou INTEGER NOT NULL,
                acorn_group TEXT NOT NULL,
                sum_kwh REAL NOT NULL,
                max_kwh REAL NOT NULL,
                row_count INTEGER NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_explorer_date ON explorer_agg(date);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_explorer_filters ON explorer_agg(is_tou, acorn_group, date);")
        conn.commit()
    finally:
        conn.close()


def save_prediction_record(
    predicted_kwh: float,
    raw_model_prediction: float,
    hour_correction_applied: float,
    is_peak_period: bool,
    model_used: str,
    input_data: Dict[str, Any],
    source: str = "live_forecast",
    actual_kwh: Optional[float] = None,
) -> int:
    conn = _get_conn()
    try:
        cur = conn.execute(
            """
            INSERT INTO prediction_history (
                created_at, source, predicted_kwh, raw_model_prediction,
                hour_correction_applied, is_peak_period, model_used, actual_kwh, input_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                datetime.now(timezone.utc).isoformat(),
                source,
                float(predicted_kwh),
                float(raw_model_prediction),
                float(hour_correction_applied),
                1 if is_peak_period else 0,
                model_used,
                actual_kwh,
                json.dumps(input_data),
            ),
        )
        conn.commit()
        return int(cur.lastrowid)
    finally:
        conn.close()


def get_prediction_history(limit: int = 100, offset: int = 0, search: str = "", peak_only: bool = False) -> Dict[str, Any]:
    conn = _get_conn()
    try:
        where_clauses = []
        params: List[Any] = []
        if peak_only:
            where_clauses.append("is_peak_period = 1")
        if search.strip():
            where_clauses.append("(input_json LIKE ? OR model_used LIKE ? OR source LIKE ?)")
            like = f"%{search.strip()}%"
            params.extend([like, like, like])

        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        total_row = conn.execute(f"SELECT COUNT(*) AS cnt FROM prediction_history {where_sql}", params).fetchone()
        total = int(total_row["cnt"]) if total_row else 0

        rows = conn.execute(
            f"""
            SELECT * FROM prediction_history
            {where_sql}
            ORDER BY id DESC
            LIMIT ? OFFSET ?
            """,
            params + [limit, offset],
        ).fetchall()

        records = []
        for r in rows:
            pred_val = float(r["predicted_kwh"])
            act_val = float(r["actual_kwh"]) if r["actual_kwh"] is not None else None
            abs_err = round(abs(act_val - pred_val), 4) if act_val is not None else None
            records.append({
                "id": r["id"],
                "created_at": r["created_at"],
                "source": r["source"],
                "predicted_kwh": round(pred_val, 4),
                "raw_model_prediction": round(float(r["raw_model_prediction"]), 4),
                "hour_correction_applied": round(float(r["hour_correction_applied"]), 4),
                "is_peak_period": bool(r["is_peak_period"]),
                "model_used": r["model_used"],
                "actual_kwh": round(act_val, 4) if act_val is not None else None,
                "absolute_error": abs_err,
                "input_features": json.loads(r["input_json"]),
            })
        return {"total": total, "records": records}
    finally:
        conn.close()


def update_prediction_actual(prediction_id: int, actual_kwh: float) -> bool:
    conn = _get_conn()
    try:
        cur = conn.execute(
            "UPDATE prediction_history SET actual_kwh = ? WHERE id = ?",
            (float(actual_kwh), prediction_id),
        )
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def delete_prediction_record(prediction_id: int) -> bool:
    conn = _get_conn()
    try:
        cur = conn.execute("DELETE FROM prediction_history WHERE id = ?", (prediction_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def clear_prediction_history() -> int:
    conn = _get_conn()
    try:
        cur = conn.execute("DELETE FROM prediction_history")
        conn.commit()
        return int(cur.rowcount)
    finally:
        conn.close()


class AnalyticsCache:
    """Serves pre-computed analytics and fast SQLite aggregations in milliseconds."""

    def _find_data_path(self) -> Path:
        for p in DATA_PATHS:
            if p.exists():
                return p
        raise FileNotFoundError("Dataset data/processed/hourly_2013_final.csv not found.")

    def _read_cache(self, key: str) -> Optional[Dict[str, Any]]:
        conn = _get_conn()
        try:
            row = conn.execute(
                "SELECT payload_json FROM analytics_cache WHERE cache_key = ?",
                (key,),
            ).fetchone()
            return json.loads(row["payload_json"]) if row else None
        finally:
            conn.close()

    def _write_cache(self, key: str, payload: Dict[str, Any]) -> None:
        conn = _get_conn()
        try:
            conn.execute(
                """
                INSERT INTO analytics_cache (cache_key, payload_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(cache_key) DO UPDATE SET
                    payload_json = excluded.payload_json,
                    updated_at = excluded.updated_at
                """,
                (key, json.dumps(payload), datetime.now(timezone.utc).isoformat()),
            )
            conn.commit()
        finally:
            conn.close()

    def is_seeded(self) -> bool:
        conn = _get_conn()
        try:
            c1 = conn.execute("SELECT COUNT(*) AS cnt FROM analytics_cache").fetchone()["cnt"]
            c2 = conn.execute("SELECT COUNT(*) AS cnt FROM explorer_agg").fetchone()["cnt"]
            return c1 >= 2 and c2 > 0
        finally:
            conn.close()

    def seed_from_csv(self, pipeline: Any, hour_correction: Dict[Any, float]) -> None:
        """One-time ETL: reads hourly_2013_final.csv once and populates SQLite tables."""
        init_db()
        path = self._find_data_path()
        usecols = [
            "timestamp", "household", "kwh", "is_tou", "acorn_group",
            "holiday", "temp", "apparent_temp", "humidity", "price_band",
        ]
        dtypes = {
            "household": "category",
            "kwh": "float32",
            "is_tou": "int8",
            "acorn_group": "category",
            "holiday": "int8",
            "temp": "float32",
            "apparent_temp": "float32",
            "humidity": "float32",
            "price_band": "category",
        }
        df = pd.read_csv(path, usecols=usecols, dtype=dtypes)
        df["timestamp"] = pd.to_datetime(df["timestamp"])
        ts_uk = df["timestamp"].dt.tz_localize("UTC").dt.tz_convert("Europe/London")
        df["hour"] = ts_uk.dt.hour
        df["dayofweek"] = ts_uk.dt.dayofweek
        df["is_weekend"] = (df["dayofweek"] >= 5).astype(int)
        df["date"] = ts_uk.dt.strftime("%Y-%m-%d")
        df["month"] = ts_uk.dt.strftime("%Y-%m")
        df["is_peak"] = df["hour"].isin([17, 18, 19]).astype(int)

        # 1. Populate compact explorer_agg table (~35k rows instead of 1.57M)
        agg_df = (
            df.groupby(
                ["date", "month", "dayofweek", "hour", "is_weekend", "is_peak", "is_tou", "acorn_group"],
                as_index=False,
            )
            .agg(
                sum_kwh=("kwh", "sum"),
                max_kwh=("kwh", "max"),
                row_count=("kwh", "count"),
            )
        )
        conn = _get_conn()
        try:
            conn.execute("DELETE FROM explorer_agg")
            agg_df.to_sql("explorer_agg", conn, if_exists="append", index=False, chunksize=5000)
            conn.commit()
        finally:
            conn.close()

        # 2. Compute real test-set evaluation on MAC000010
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

        feature_cols = [
            "lag_24", "lag_48", "lag_168", "rolling_mean_24",
            "is_weekend", "holiday", "temp", "apparent_temp", "humidity", "is_tou",
            "hour", "dayofweek", "price_band", "acorn_group",
        ]
        raw_preds = pipeline.predict(test_df[feature_cols])
        corr = test_df["hour"].map(lambda h: float(hour_correction.get(h, hour_correction.get(str(h), 0.0)))).values
        test_df["predicted_kwh"] = np.clip(raw_preds + corr, 0.0, None)
        test_df["residual"] = test_df["kwh"] - test_df["predicted_kwh"]

        series = [
            {
                "timestamp": r["timestamp"].strftime("%Y-%m-%d %H:%M"),
                "label": r["timestamp"].strftime("%b %d %H:00"),
                "actual_kwh": round(float(r["kwh"]), 4),
                "predicted_kwh": round(float(r["predicted_kwh"]), 4),
                "hour": int(r["hour"]),
                "temp": round(float(r["temp"]), 1),
                "is_peak": bool(r["is_peak"]),
            }
            for _, r in test_df.tail(72).iterrows()
        ]

        # 3. Cache Overview payload
        latest_actual = series[-2]["actual_kwh"] if len(series) >= 2 else 0.0
        next_forecast = series[-1]["predicted_kwh"] if len(series) >= 1 else 0.0
        pct_change = round(((next_forecast - latest_actual) / latest_actual * 100), 2) if latest_actual > 0 else 0.0

        hourly = df.groupby("hour")["kwh"].agg(["mean", "median", "max"]).reset_index()
        hourly_dist = [
            {
                "hour": int(r["hour"]),
                "label": f"{int(r['hour']):02d}:00",
                "mean_kwh": round(float(r["mean"]), 4),
                "median_kwh": round(float(r["median"]), 4),
                "max_kwh": round(float(r["max"]), 4),
                "is_peak": int(r["hour"]) in (17, 18, 19),
            }
            for _, r in hourly.iterrows()
        ]

        day_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
        weekly = df.groupby("dayofweek")["kwh"].mean().reset_index()
        weekly_peak = df[df["is_peak"] == 1].groupby("dayofweek")["kwh"].mean().reset_index()
        weekly_merged = weekly.merge(weekly_peak, on="dayofweek", suffixes=("_avg", "_peak"))
        weekly_pattern = [
            {
                "day": day_names[int(r["dayofweek"])],
                "avg_kwh": round(float(r["kwh_avg"]), 4),
                "peak_kwh": round(float(r["kwh_peak"]), 4),
            }
            for _, r in weekly_merged.iterrows()
        ]

        peak_mean = float(df[df["is_peak"] == 1]["kwh"].mean())
        offpeak_mean = float(df[df["is_peak"] == 0]["kwh"].mean())

        overview_payload = {
            "kpis": {
                "latest_actual_kwh": latest_actual,
                "latest_timestamp": series[-2]["timestamp"] if len(series) >= 2 else "",
                "next_hour_forecast_kwh": next_forecast,
                "next_hour_timestamp": series[-1]["timestamp"] if len(series) >= 1 else "",
                "demand_change_pct": pct_change,
                "sample_household": sample_house,
                "dataset_households": int(df["household"].nunique()),
                "dataset_rows": int(len(df)),
                "dataset_mean_kwh": round(float(df["kwh"].mean()), 4),
            },
            "actual_vs_predicted": series,
            "hourly_distribution": hourly_dist,
            "weekly_pattern": weekly_pattern,
            "peak_vs_offpeak": [
                {"period": "Peak (17:00–19:00)", "mean_kwh": round(peak_mean, 4)},
                {"period": "Off-Peak (Other Hours)", "mean_kwh": round(offpeak_mean, 4)},
            ],
        }
        self._write_cache("overview", overview_payload)

        # 4. Cache Model Insights payload
        step = max(1, len(test_df) // 250)
        scatter = [
            {
                "actual": round(float(r["kwh"]), 4),
                "predicted": round(float(r["predicted_kwh"]), 4),
                "residual": round(float(r["residual"]), 4),
                "hour": int(r["hour"]),
            }
            for _, r in test_df.iloc[::step].head(250).iterrows()
        ]
        hist_counts, bin_edges = np.histogram(test_df["residual"].values, bins=20, range=(-1.5, 1.5))
        residual_hist = [
            {
                "bin": f"{bin_edges[i]:.2f} to {bin_edges[i+1]:.2f}",
                "midpoint": round(float((bin_edges[i] + bin_edges[i + 1]) / 2), 2),
                "count": int(hist_counts[i]),
            }
            for i in range(len(hist_counts))
        ]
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
                    "name": label,
                    "household": str(r["household"]),
                    "timestamp": r["timestamp"].strftime("%Y-%m-%d %H:%M"),
                    "actual_kwh": round(float(r["kwh"]), 4),
                    "features": {
                        "lag_24": round(float(r["lag_24"]), 4),
                        "lag_48": round(float(r["lag_48"]), 4),
                        "lag_168": round(float(r["lag_168"]), 4),
                        "rolling_mean_24": round(float(r["rolling_mean_24"]), 4),
                        "is_weekend": int(r["is_weekend"]),
                        "holiday": int(r["holiday"]),
                        "temp": round(float(r["temp"]), 2),
                        "apparent_temp": round(float(r["apparent_temp"]), 2),
                        "humidity": round(float(r["humidity"]), 2),
                        "is_tou": int(r["is_tou"]),
                        "hour": int(r["hour"]),
                        "dayofweek": int(r["dayofweek"]),
                        "price_band": str(r["price_band"]),
                        "acorn_group": str(r["acorn_group"]),
                    },
                })

        prep = pipeline.named_steps["preprocessor"]
        model = pipeline.named_steps["model"]
        feat_names = list(prep.get_feature_names_out())
        imps = list(model.feature_importances_)
        feature_importance = [
            {"feature": n.replace("num__", "").replace("cat__", ""), "importance": int(imp)}
            for n, imp in sorted(zip(feat_names, imps), key=lambda x: -x[1])[:15]
        ]
        correction_curve = [
            {
                "hour": h,
                "label": f"{h:02d}:00",
                "correction_kwh": round(float(hour_correction.get(h, hour_correction.get(str(h), 0.0))), 4),
            }
            for h in range(24)
        ]

        model_insights_payload = {
            "selected_model": "LightGBM + October Hour Calibration",
            "splits": {
                "train": {"period": "Jan – Sep 2013", "samples": 1146535},
                "validation": {"period": "October 2013", "samples": 133759},
                "test": {"period": "Nov – Dec 2013", "samples": 263003},
            },
            "validation_leaderboard": VALIDATION_LEADERBOARD,
            "test_benchmark": TEST_BENCHMARK,
            "feature_importance": feature_importance,
            "hour_correction_curve": correction_curve,
            "scatter_sample": scatter,
            "residual_histogram": residual_hist,
            "presets": presets,
        }
        self._write_cache("model_insights", model_insights_payload)

    def _ensure_seeded(self, pipeline: Any = None, hour_correction: Optional[Dict[Any, float]] = None) -> None:
        if not self.is_seeded():
            if pipeline is None or hour_correction is None:
                raise RuntimeError("Analytics DB not seeded and pipeline not provided.")
            self.seed_from_csv(pipeline, hour_correction)

    def get_overview(self, pipeline: Any, hour_correction: Dict[Any, float]) -> Dict[str, Any]:
        self._ensure_seeded(pipeline, hour_correction)
        cached = self._read_cache("overview")
        if cached is not None:
            return cached
        self.seed_from_csv(pipeline, hour_correction)
        return self._read_cache("overview") or {}

    def get_model_insights(self, pipeline: Any, hour_correction: Dict[Any, float]) -> Dict[str, Any]:
        self._ensure_seeded(pipeline, hour_correction)
        cached = self._read_cache("model_insights")
        if cached is not None:
            return cached
        self.seed_from_csv(pipeline, hour_correction)
        return self._read_cache("model_insights") or {}

    def get_explorer(
        self,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        tariff: str = "all",
        acorn: str = "all",
    ) -> Dict[str, Any]:
        where_clauses = []
        params: List[Any] = []
        if start_date:
            where_clauses.append("date >= ?")
            params.append(start_date)
        if end_date:
            where_clauses.append("date <= ?")
            params.append(end_date)
        if tariff == "tou":
            where_clauses.append("is_tou = 1")
        elif tariff == "flat":
            where_clauses.append("is_tou = 0")
        if acorn in ("Affluent", "Comfortable"):
            where_clauses.append("acorn_group = ?")
            params.append(acorn)

        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        conn = _get_conn()
        try:
            tot_row = conn.execute(
                f"SELECT COALESCE(SUM(row_count), 0) AS cnt FROM explorer_agg {where_sql}",
                params,
            ).fetchone()
            rows_matched = int(tot_row["cnt"]) if tot_row else 0
            if rows_matched == 0:
                return {
                    "rows_matched": 0,
                    "hourly": [],
                    "daily": [],
                    "monthly": [],
                    "weekday_vs_weekend": [],
                    "heatmap": [],
                    "insights": ["No historical records match the selected filters."],
                }

            hourly_rows = conn.execute(
                f"SELECT hour, SUM(sum_kwh)/SUM(row_count) AS mean_kwh FROM explorer_agg {where_sql} GROUP BY hour ORDER BY hour",
                params,
            ).fetchall()
            hourly_list = [
                {"hour": int(r["hour"]), "label": f"{int(r['hour']):02d}:00", "mean_kwh": round(float(r["mean_kwh"]), 4)}
                for r in hourly_rows
            ]

            daily_rows = conn.execute(
                f"SELECT date, SUM(sum_kwh)/SUM(row_count) AS mean_kwh, MAX(max_kwh) AS max_kwh FROM explorer_agg {where_sql} GROUP BY date ORDER BY date",
                params,
            ).fetchall()
            if len(daily_rows) > 90:
                step = max(1, len(daily_rows) // 90)
                daily_rows = daily_rows[::step]
            daily_list = [
                {"date": str(r["date"]), "mean_kwh": round(float(r["mean_kwh"]), 4), "max_kwh": round(float(r["max_kwh"]), 4)}
                for r in daily_rows
            ]

            monthly_rows = conn.execute(
                f"SELECT month, SUM(sum_kwh)/SUM(row_count) AS mean_kwh, SUM(sum_kwh) AS total_kwh FROM explorer_agg {where_sql} GROUP BY month ORDER BY month",
                params,
            ).fetchall()
            monthly_list = [
                {"month": str(r["month"]), "mean_kwh": round(float(r["mean_kwh"]), 4), "total_kwh": round(float(r["total_kwh"]), 1)}
                for r in monthly_rows
            ]

            wd_rows = conn.execute(
                f"""
                SELECT hour,
                       SUM(CASE WHEN is_weekend = 0 THEN sum_kwh ELSE 0 END) / NULLIF(SUM(CASE WHEN is_weekend = 0 THEN row_count ELSE 0 END), 0) AS weekday_kwh,
                       SUM(CASE WHEN is_weekend = 1 THEN sum_kwh ELSE 0 END) / NULLIF(SUM(CASE WHEN is_weekend = 1 THEN row_count ELSE 0 END), 0) AS weekend_kwh
                FROM explorer_agg {where_sql}
                GROUP BY hour ORDER BY hour
                """,
                params,
            ).fetchall()
            wd_we_list = [
                {
                    "hour": int(r["hour"]),
                    "label": f"{int(r['hour']):02d}:00",
                    "weekday_kwh": round(float(r["weekday_kwh"] or 0.0), 4),
                    "weekend_kwh": round(float(r["weekend_kwh"] or 0.0), 4),
                }
                for r in wd_rows
            ]

            day_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
            hm_rows = conn.execute(
                f"SELECT dayofweek, hour, SUM(sum_kwh)/SUM(row_count) AS mean_kwh FROM explorer_agg {where_sql} GROUP BY dayofweek, hour ORDER BY dayofweek, hour",
                params,
            ).fetchall()
            heatmap = [
                {
                    "dayofweek": int(r["dayofweek"]),
                    "day": day_names[int(r["dayofweek"])],
                    "hour": int(r["hour"]),
                    "mean_kwh": round(float(r["mean_kwh"]), 4),
                }
                for r in hm_rows
            ]

            peak_row = conn.execute(
                f"""
                SELECT
                    SUM(CASE WHEN is_peak = 1 THEN sum_kwh ELSE 0 END) / NULLIF(SUM(CASE WHEN is_peak = 1 THEN row_count ELSE 0 END), 0) AS peak_mean,
                    SUM(CASE WHEN is_peak = 0 THEN sum_kwh ELSE 0 END) / NULLIF(SUM(CASE WHEN is_peak = 0 THEN row_count ELSE 0 END), 0) AS off_mean
                FROM explorer_agg {where_sql}
                """,
                params,
            ).fetchone()
            peak_mean = float(peak_row["peak_mean"] or 0.0)
            off_mean = float(peak_row["off_mean"] or 0.0)
            ratio = round(peak_mean / off_mean, 2) if off_mean > 0 else 1.0

            peak_hr = max(hourly_list, key=lambda x: x["mean_kwh"])
            low_hr = min(hourly_list, key=lambda x: x["mean_kwh"])
            insights = [
                f"Highest average demand occurs at {peak_hr['label']} ({peak_hr['mean_kwh']:.3f} kWh/household), while lowest demand is at {low_hr['label']} ({low_hr['mean_kwh']:.3f} kWh).",
                f"UK Peak hours (17:00–19:00) average {peak_mean:.3f} kWh, which is {ratio}x higher than off-peak hours ({off_mean:.3f} kWh).",
                f"Filtered slice covers {rows_matched:,} hourly meter observations served directly from SQLite.",
            ]

            return {
                "rows_matched": rows_matched,
                "hourly": hourly_list,
                "daily": daily_list,
                "monthly": monthly_list,
                "weekday_vs_weekend": wd_we_list,
                "heatmap": heatmap,
                "insights": insights,
            }
        finally:
            conn.close()

    def get_peak_load(self, elevated_threshold: float = 0.65, critical_threshold: float = 0.85) -> Dict[str, Any]:
        conn = _get_conn()
        try:
            hourly_rows = conn.execute(
                "SELECT hour, SUM(sum_kwh)/SUM(row_count) AS mean_kwh FROM explorer_agg GROUP BY hour ORDER BY hour"
            ).fetchall()
            hourly_list = [
                {
                    "hour": int(r["hour"]),
                    "label": f"{int(r['hour']):02d}:00",
                    "mean_kwh": round(float(r["mean_kwh"]), 4),
                    "status": (
                        "Critical" if r["mean_kwh"] >= critical_threshold
                        else "Elevated" if r["mean_kwh"] >= elevated_threshold
                        else "Normal"
                    ),
                }
                for r in hourly_rows
            ]

            daily_rows = conn.execute(
                """
                SELECT date,
                       SUM(sum_kwh)/SUM(row_count) AS daily_mean_kwh,
                       MAX(max_kwh) AS single_household_max_kwh,
                       SUM(CASE WHEN is_peak = 1 THEN sum_kwh ELSE 0 END) / NULLIF(SUM(CASE WHEN is_peak = 1 THEN row_count ELSE 0 END), 0) AS peak_period_kwh
                FROM explorer_agg
                GROUP BY date
                ORDER BY date
                """
            ).fetchall()

            recent_days = [
                {
                    "date": str(r["date"]),
                    "daily_mean_kwh": round(float(r["daily_mean_kwh"]), 4),
                    "peak_period_kwh": round(float(r["peak_period_kwh"] or 0.0), 4),
                    "single_household_max_kwh": round(float(r["single_household_max_kwh"]), 3),
                    "status": (
                        "Critical" if (r["peak_period_kwh"] or 0.0) >= critical_threshold
                        else "Elevated" if (r["peak_period_kwh"] or 0.0) >= elevated_threshold
                        else "Normal"
                    ),
                }
                for r in daily_rows[-30:]
            ]

            critical_count = sum(1 for r in daily_rows if (r["peak_period_kwh"] or 0.0) >= critical_threshold)
            elevated_count = sum(
                1 for r in daily_rows
                if elevated_threshold <= (r["peak_period_kwh"] or 0.0) < critical_threshold
            )

            sorted_peaks = sorted(
                [r for r in daily_rows if (r["peak_period_kwh"] or 0.0) >= elevated_threshold],
                key=lambda x: float(x["peak_period_kwh"] or 0.0),
                reverse=True,
            )[:10]

            alerts = [
                {
                    "date": str(r["date"]),
                    "peak_period_kwh": round(float(r["peak_period_kwh"] or 0.0), 4),
                    "daily_mean_kwh": round(float(r["daily_mean_kwh"]), 4),
                    "severity": "Critical" if (r["peak_period_kwh"] or 0.0) >= critical_threshold else "Elevated",
                }
                for r in sorted_peaks
            ]

            peak_hr = max(hourly_list, key=lambda x: x["mean_kwh"])
            low_hr = min(hourly_list, key=lambda x: x["mean_kwh"])
            single_max = max((float(r["single_household_max_kwh"]) for r in daily_rows), default=0.0)

            return {
                "summary": {
                    "peak_hour_avg_kwh": peak_hr["mean_kwh"],
                    "peak_hour": peak_hr["hour"],
                    "lowest_hour_avg_kwh": low_hr["mean_kwh"],
                    "lowest_hour": low_hr["hour"],
                    "single_meter_max_kwh": round(single_max, 3),
                    "elevated_threshold": elevated_threshold,
                    "critical_threshold": critical_threshold,
                    "critical_days_count": critical_count,
                    "elevated_days_count": elevated_count,
                },
                "hourly_profile": hourly_list,
                "daily_peaks_recent": recent_days,
                "high_demand_alerts": alerts,
            }
        finally:
            conn.close()


analytics_cache = AnalyticsCache()


# ---------------------------------------------------------------------------
# All 180 known household MAC IDs (sorted, deterministic fallback list)
# ---------------------------------------------------------------------------
_ALL_KNOWN_MAC_IDS: List[str] = [
    "MAC000010","MAC000021","MAC000030","MAC000040","MAC000043","MAC000089",
    "MAC000091","MAC000110","MAC000112","MAC000119","MAC000130","MAC000135",
    "MAC000149","MAC000160","MAC000173","MAC000178","MAC000193","MAC000195",
    "MAC000208","MAC000216","MAC000227","MAC000234","MAC000243","MAC000246",
    "MAC000258","MAC000266","MAC000275","MAC000284","MAC000288","MAC000296",
    "MAC000306","MAC000315","MAC000319","MAC000326","MAC000334","MAC000338",
    "MAC000347","MAC000353","MAC000366","MAC000374","MAC000383","MAC000391",
    "MAC000399","MAC000403","MAC000412","MAC000420","MAC000432","MAC000445",
    "MAC000452","MAC000463","MAC000470","MAC000479","MAC000487","MAC000492",
    "MAC000500","MAC000510","MAC000516","MAC000525","MAC000534","MAC000539",
    "MAC000548","MAC000556","MAC000561","MAC000570","MAC000579","MAC000588",
    "MAC000592","MAC000601","MAC000610","MAC000618","MAC000623","MAC000632",
    "MAC000641","MAC000650","MAC000659","MAC000667","MAC000673","MAC000682",
    "MAC000691","MAC000700","MAC000705","MAC000714","MAC000723","MAC000732",
    "MAC000741","MAC000746","MAC000755","MAC000764","MAC000773","MAC000778",
    "MAC000787","MAC000796","MAC000801","MAC000810","MAC000819","MAC000828",
    "MAC000833","MAC000842","MAC000851","MAC000860","MAC000865","MAC000874",
    "MAC000883","MAC000892","MAC000897","MAC000906","MAC000915","MAC000924",
    "MAC000929","MAC000938","MAC000947","MAC000956","MAC000961","MAC000970",
    "MAC001000","MAC001009","MAC001018","MAC001027","MAC001032","MAC001041",
    "MAC001050","MAC001059","MAC001064","MAC001073","MAC001082","MAC001091",
    "MAC001096","MAC001105","MAC001114","MAC001123","MAC001128","MAC001137",
    "MAC001146","MAC001155","MAC001160","MAC001169","MAC001178","MAC001187",
    "MAC001192","MAC001201","MAC001210","MAC001219","MAC001224","MAC001233",
    "MAC001242","MAC001251","MAC001256","MAC001265","MAC001274","MAC001283",
    "MAC001288","MAC001297","MAC001306","MAC001315","MAC001320","MAC001329",
    "MAC001338","MAC001347","MAC001352","MAC001361","MAC001370","MAC001379",
    "MAC001384","MAC001393","MAC001402","MAC001411","MAC001416","MAC001425",
    "MAC001434","MAC001443","MAC001448","MAC001457","MAC005523",
]

_CSV_PATHS_FOR_HOUSEHOLDS = [
    Path("data/processed/hourly_2013_final.csv"),
    Path("../data/processed/hourly_2013_final.csv"),
    Path("C:/Users/aditi/OneDrive/Desktop/Project/hourly_2013_final.csv"),
]


def _new_tables_init(conn: sqlite3.Connection) -> None:
    """Add portfolio and scenario tables (idempotent + safe migrations)."""
    conn.execute("""
        CREATE TABLE IF NOT EXISTS household_ids (
            household_id TEXT PRIMARY KEY,
            acorn_group   TEXT,
            is_tou        INTEGER
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS household_portfolios (
            id                    INTEGER PRIMARY KEY AUTOINCREMENT,
            portfolio_name        TEXT    NOT NULL DEFAULT 'Default Portfolio',
            household_count       INTEGER NOT NULL,
            allocated_capacity_kw REAL    NOT NULL DEFAULT 50.0,
            is_active             INTEGER NOT NULL DEFAULT 1,
            created_at            TEXT    NOT NULL,
            updated_at            TEXT    NOT NULL
        )
    """)
    # Safe migration for existing DBs
    cols = [r["name"] for r in conn.execute("PRAGMA table_info(household_portfolios)").fetchall()]
    if "allocated_capacity_kw" not in cols:
        conn.execute("ALTER TABLE household_portfolios ADD COLUMN allocated_capacity_kw REAL NOT NULL DEFAULT 50.0")
    if "is_active" not in cols:
        conn.execute("ALTER TABLE household_portfolios ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1")

    conn.execute("""
        CREATE TABLE IF NOT EXISTS portfolio_households (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            portfolio_id INTEGER NOT NULL REFERENCES household_portfolios(id) ON DELETE CASCADE,
            household_id TEXT    NOT NULL,
            added_at     TEXT    NOT NULL
        )
    """)
    conn.execute("""
        CREATE INDEX IF NOT EXISTS idx_portfolio_households
        ON portfolio_households(portfolio_id)
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS scenario_runs (
            id                       INTEGER PRIMARY KEY AUTOINCREMENT,
            portfolio_id             INTEGER,
            scenario_name            TEXT    NOT NULL,
            scenario_type            TEXT    NOT NULL,
            baseline_prediction      REAL    NOT NULL,
            scenario_prediction      REAL    NOT NULL,
            absolute_difference      REAL    NOT NULL,
            percentage_difference    REAL    NOT NULL,
            is_peak_period           INTEGER NOT NULL DEFAULT 0,
            is_festival_adjustment   INTEGER NOT NULL DEFAULT 0,
            festival_note            TEXT,
            scenario_parameters_json TEXT    NOT NULL DEFAULT '{}',
            result_metadata_json     TEXT    NOT NULL DEFAULT '{}',
            created_at               TEXT    NOT NULL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS household_hourly_profile (
            household_id TEXT    NOT NULL,
            hour         INTEGER NOT NULL,
            mean_kwh     REAL    NOT NULL,
            max_kwh      REAL    NOT NULL,
            PRIMARY KEY (household_id, hour)
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS household_peak_stats (
            household_id         TEXT PRIMARY KEY,
            acorn_group          TEXT NOT NULL,
            is_tou               INTEGER NOT NULL,
            overall_mean_kwh     REAL NOT NULL,
            peak_hour_mean_kwh   REAL NOT NULL,
            max_kwh              REAL NOT NULL
        )
    """)


# Extend init_db to create new tables
_original_init_db = init_db


def init_db() -> None:  # type: ignore[no-redef]
    """Initialize all SQLite tables (original + portfolio/scenario)."""
    _original_init_db()
    conn = _get_conn()
    try:
        conn.execute("PRAGMA journal_mode=WAL;")
        _new_tables_init(conn)
        conn.commit()
    finally:
        conn.close()
    seed_household_ids()
    seed_household_profiles()


# ---------------------------------------------------------------------------
# Household ID seeding
# ---------------------------------------------------------------------------
def seed_household_ids() -> None:
    """Populate household_ids table from CSV or fallback list (idempotent)."""
    conn = _get_conn()
    try:
        count = conn.execute("SELECT COUNT(*) AS cnt FROM household_ids").fetchone()["cnt"]
        if count > 0:
            return  # Already seeded
    finally:
        conn.close()

    # Try reading from CSV
    rows: List[tuple] = []
    for csv_path in _CSV_PATHS_FOR_HOUSEHOLDS:
        if csv_path.exists():
            try:
                df = pd.read_csv(
                    csv_path,
                    usecols=["household", "acorn_group", "is_tou"],
                    dtype={"household": "category", "acorn_group": "category", "is_tou": "int8"},
                )
                uniq = df.drop_duplicates("household").sort_values("household")
                rows = [
                    (str(r["household"]), str(r["acorn_group"]), int(r["is_tou"]))
                    for _, r in uniq.iterrows()
                ]
                break
            except Exception as exc:
                print(f"[seed_household_ids] CSV parse error at {csv_path}: {exc}")

    # Fallback to hardcoded list
    if not rows:
        rows = [(mac_id, "Unknown", 0) for mac_id in sorted(_ALL_KNOWN_MAC_IDS)]

    conn = _get_conn()
    try:
        conn.executemany(
            "INSERT OR IGNORE INTO household_ids (household_id, acorn_group, is_tou) VALUES (?, ?, ?)",
            rows,
        )
        conn.commit()
        print(f"[seed_household_ids] Seeded {len(rows)} household IDs.")
    finally:
        conn.close()


def seed_household_profiles() -> None:
    """Precompute household diurnal profiles and peak statistics from CSV (idempotent)."""
    conn = _get_conn()
    try:
        c1 = conn.execute("SELECT COUNT(*) AS cnt FROM household_hourly_profile").fetchone()["cnt"]
        c2 = conn.execute("SELECT COUNT(*) AS cnt FROM household_peak_stats").fetchone()["cnt"]
        if c1 >= 4320 and c2 >= 180:
            return
    finally:
        conn.close()

    csv_path = None
    for p in _CSV_PATHS_FOR_HOUSEHOLDS:
        if p.exists():
            csv_path = p
            break

    if not csv_path:
        return

    try:
        df = pd.read_csv(
            csv_path,
            usecols=["household", "timestamp", "kwh", "acorn_group", "is_tou"],
            dtype={"household": "category", "kwh": "float32", "acorn_group": "category", "is_tou": "int8"},
        )
        df["timestamp"] = pd.to_datetime(df["timestamp"])
        df["hour"] = df["timestamp"].dt.hour
        df["is_peak"] = df["hour"].isin([17, 18, 19]).astype(int)

        prof = df.groupby(["household", "hour"], as_index=False, observed=False).agg(
            mean_kwh=("kwh", "mean"),
            max_kwh=("kwh", "max"),
        )
        prof_rows = [
            (str(r["household"]), int(r["hour"]), round(float(r["mean_kwh"]), 4), round(float(r["max_kwh"]), 4))
            for _, r in prof.iterrows()
        ]

        meta = df.drop_duplicates("household")[["household", "acorn_group", "is_tou"]]
        overall = df.groupby("household", as_index=False, observed=False).agg(
            overall_mean_kwh=("kwh", "mean"),
            max_kwh=("kwh", "max"),
        )
        peak = df[df["is_peak"] == 1].groupby("household", as_index=False, observed=False).agg(
            peak_hour_mean_kwh=("kwh", "mean")
        )
        merged = meta.merge(overall, on="household").merge(peak, on="household")
        stats_rows = [
            (
                str(r["household"]),
                str(r["acorn_group"]),
                int(r["is_tou"]),
                round(float(r["overall_mean_kwh"]), 4),
                round(float(r["peak_hour_mean_kwh"]), 4),
                round(float(r["max_kwh"]), 4),
            )
            for _, r in merged.iterrows()
        ]

        conn = _get_conn()
        try:
            conn.executemany("INSERT OR REPLACE INTO household_hourly_profile VALUES (?, ?, ?, ?)", prof_rows)
            conn.executemany("INSERT OR REPLACE INTO household_peak_stats VALUES (?, ?, ?, ?, ?, ?)", stats_rows)
            conn.commit()
            print(f"[seed_household_profiles] Seeded {len(prof_rows)} profiles and {len(stats_rows)} stats.")
        finally:
            conn.close()
    except Exception as e:
        print(f"[seed_household_profiles] Seeding error: {e}")


# ---------------------------------------------------------------------------
# Portfolio DB helpers
# ---------------------------------------------------------------------------
def get_all_household_ids() -> List[str]:
    conn = _get_conn()
    try:
        rows = conn.execute("SELECT household_id FROM household_ids ORDER BY household_id").fetchall()
        return [r["household_id"] for r in rows]
    finally:
        conn.close()


def get_available_households_metadata() -> List[Dict[str, Any]]:
    """Returns all available households with demographic segment, tariff type, and summary load stats."""
    conn = _get_conn()
    try:
        rows = conn.execute(
            """
            SELECT
                h.household_id,
                h.acorn_group,
                h.is_tou,
                p.overall_mean_kwh,
                p.peak_hour_mean_kwh,
                p.max_kwh
            FROM household_ids h
            LEFT JOIN household_peak_stats p ON h.household_id = p.household_id
            ORDER BY h.household_id
            """
        ).fetchall()
        return [
            {
                "household_id": str(r["household_id"]),
                "acorn_group": str(r["acorn_group"]) if r["acorn_group"] else "Unknown",
                "is_tou": int(r["is_tou"]) if r["is_tou"] is not None else 0,
                "overall_mean_kwh": round(float(r["overall_mean_kwh"]), 3) if r["overall_mean_kwh"] is not None else None,
                "peak_hour_mean_kwh": round(float(r["peak_hour_mean_kwh"]), 3) if r["peak_hour_mean_kwh"] is not None else None,
                "max_kwh": round(float(r["max_kwh"]), 3) if r["max_kwh"] is not None else None,
            }
            for r in rows
        ]
    finally:
        conn.close()


def get_total_household_count() -> int:
    conn = _get_conn()
    try:
        row = conn.execute("SELECT COUNT(*) AS cnt FROM household_ids").fetchone()
        return int(row["cnt"]) if row else 0
    finally:
        conn.close()


def get_all_portfolios() -> List[Dict[str, Any]]:
    """Returns all saved portfolios with capacity and active status."""
    conn = _get_conn()
    try:
        rows = conn.execute(
            "SELECT * FROM household_portfolios ORDER BY updated_at DESC"
        ).fetchall()
        result = []
        for r in rows:
            pid = int(r["id"])
            hh_count = conn.execute(
                "SELECT COUNT(*) AS cnt FROM portfolio_households WHERE portfolio_id = ?",
                (pid,),
            ).fetchone()["cnt"]
            result.append({
                "id": pid,
                "portfolio_name": r["portfolio_name"],
                "household_count": int(hh_count),
                "allocated_capacity_kw": float(r["allocated_capacity_kw"]) if "allocated_capacity_kw" in r.keys() and r["allocated_capacity_kw"] is not None else 50.0,
                "is_active": bool(r["is_active"]) if "is_active" in r.keys() and r["is_active"] is not None else True,
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            })
        return result
    finally:
        conn.close()


def set_active_portfolio(portfolio_id: int) -> bool:
    """Switches the active portfolio."""
    conn = _get_conn()
    try:
        exists = conn.execute("SELECT id FROM household_portfolios WHERE id = ?", (portfolio_id,)).fetchone()
        if not exists:
            return False
        conn.execute("UPDATE household_portfolios SET is_active = 0")
        conn.execute("UPDATE household_portfolios SET is_active = 1 WHERE id = ?", (portfolio_id,))
        conn.commit()
        return True
    finally:
        conn.close()


def delete_portfolio(portfolio_id: int) -> bool:
    """Deletes a portfolio and all its household mappings."""
    conn = _get_conn()
    try:
        cur = conn.execute("DELETE FROM household_portfolios WHERE id = ?", (portfolio_id,))
        conn.execute("DELETE FROM portfolio_households WHERE portfolio_id = ?", (portfolio_id,))
        conn.commit()
        # If deleted active portfolio, activate most recent remaining
        rem = conn.execute("SELECT id FROM household_portfolios ORDER BY updated_at DESC LIMIT 1").fetchone()
        if rem:
            conn.execute("UPDATE household_portfolios SET is_active = 1 WHERE id = ?", (rem["id"],))
            conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def get_active_portfolio() -> Optional[Dict[str, Any]]:
    conn = _get_conn()
    try:
        row = conn.execute(
            "SELECT * FROM household_portfolios WHERE is_active = 1 ORDER BY updated_at DESC LIMIT 1"
        ).fetchone()
        if row is None:
            row = conn.execute(
                "SELECT * FROM household_portfolios ORDER BY updated_at DESC LIMIT 1"
            ).fetchone()
        if row is None:
            return None
        portfolio_id = int(row["id"])
        hh_rows = conn.execute(
            "SELECT household_id FROM portfolio_households WHERE portfolio_id = ? ORDER BY household_id",
            (portfolio_id,),
        ).fetchall()
        cap = float(row["allocated_capacity_kw"]) if "allocated_capacity_kw" in row.keys() and row["allocated_capacity_kw"] is not None else 50.0
        return {
            "id": portfolio_id,
            "portfolio_name": row["portfolio_name"],
            "household_count": int(row["household_count"]),
            "allocated_capacity_kw": cap,
            "is_active": bool(row["is_active"]) if "is_active" in row.keys() and row["is_active"] is not None else True,
            "household_ids": [r["household_id"] for r in hh_rows],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }
    finally:
        conn.close()


def create_portfolio(
    name: str,
    count: int,
    household_ids: List[str],
    capacity_kw: float = 50.0,
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    conn = _get_conn()
    try:
        # Deactivate others so newly created becomes active
        conn.execute("UPDATE household_portfolios SET is_active = 0")
        cur = conn.execute(
            """
            INSERT INTO household_portfolios
            (portfolio_name, household_count, allocated_capacity_kw, is_active, created_at, updated_at)
            VALUES (?, ?, ?, 1, ?, ?)
            """,
            (name, count, float(capacity_kw), now, now),
        )
        portfolio_id = int(cur.lastrowid)
        conn.executemany(
            "INSERT INTO portfolio_households (portfolio_id, household_id, added_at) VALUES (?, ?, ?)",
            [(portfolio_id, hid, now) for hid in household_ids],
        )
        conn.commit()
        return {
            "id": portfolio_id,
            "portfolio_name": name,
            "household_count": count,
            "allocated_capacity_kw": float(capacity_kw),
            "is_active": True,
            "household_ids": household_ids,
            "created_at": now,
            "updated_at": now,
        }
    finally:
        conn.close()


def update_portfolio(
    portfolio_id: int,
    name: str,
    count: int,
    household_ids: List[str],
    capacity_kw: Optional[float] = None,
) -> Optional[Dict[str, Any]]:
    now = datetime.now(timezone.utc).isoformat()
    conn = _get_conn()
    try:
        row = conn.execute("SELECT * FROM household_portfolios WHERE id = ?", (portfolio_id,)).fetchone()
        if row is None:
            return None
        current_cap = float(row["allocated_capacity_kw"]) if "allocated_capacity_kw" in row.keys() and row["allocated_capacity_kw"] is not None else 50.0
        final_cap = float(capacity_kw) if capacity_kw is not None else current_cap

        conn.execute(
            """
            UPDATE household_portfolios
            SET portfolio_name = ?, household_count = ?, allocated_capacity_kw = ?, updated_at = ?
            WHERE id = ?
            """,
            (name, count, final_cap, now, portfolio_id),
        )
        conn.execute("DELETE FROM portfolio_households WHERE portfolio_id = ?", (portfolio_id,))
        conn.executemany(
            "INSERT INTO portfolio_households (portfolio_id, household_id, added_at) VALUES (?, ?, ?)",
            [(portfolio_id, hid, now) for hid in household_ids],
        )
        conn.commit()
        return {
            "id": portfolio_id,
            "portfolio_name": name,
            "household_count": count,
            "allocated_capacity_kw": final_cap,
            "household_ids": household_ids,
            "updated_at": now,
        }
    finally:
        conn.close()


def get_portfolio_capacity_adequacy(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """
    Calculates residential portfolio capacity adequacy:
    - Headroom H = C - P (kW)
    - Utilization U = (P / C) * 100 (%)
    - Status: Sufficient / Limited Headroom / Exceeded
    - Units: kWh for hourly energy; kW for hourly average power.
    """
    portfolio = get_active_portfolio() if portfolio_id is None else None
    if portfolio_id is not None:
        conn = _get_conn()
        try:
            row = conn.execute("SELECT * FROM household_portfolios WHERE id = ?", (portfolio_id,)).fetchone()
            if row:
                hh_rows = conn.execute(
                    "SELECT household_id FROM portfolio_households WHERE portfolio_id = ?",
                    (portfolio_id,),
                ).fetchall()
                portfolio = {
                    "id": int(row["id"]),
                    "portfolio_name": row["portfolio_name"],
                    "household_count": int(row["household_count"]),
                    "allocated_capacity_kw": float(row["allocated_capacity_kw"] or 50.0),
                    "household_ids": [r["household_id"] for r in hh_rows],
                }
        finally:
            conn.close()

    total_avail = get_total_household_count() or 180
    monitored_count = portfolio["household_count"] if portfolio else total_avail
    allocated_cap = portfolio["allocated_capacity_kw"] if portfolio else 50.0
    p_name = portfolio["portfolio_name"] if portfolio else "All Households"
    h_ids = portfolio["household_ids"] if portfolio and portfolio.get("household_ids") else get_all_household_ids()

    # Calculate coincident peak for this specific portfolio from household_peak_stats
    conn = _get_conn()
    try:
        placeholders = ",".join("?" for _ in h_ids)
        row = conn.execute(
            f"SELECT COALESCE(SUM(peak_hour_mean_kwh), 0) AS peak_sum, COALESCE(AVG(peak_hour_mean_kwh), 0) AS peak_avg FROM household_peak_stats WHERE household_id IN ({placeholders})",
            h_ids,
        ).fetchone()
        coincident_peak_kw = round(float(row["peak_sum"]), 2)
        if coincident_peak_kw == 0.0:
            # Fallback scaling if stats not yet seeded
            coincident_peak_kw = round(0.7264 * monitored_count, 2)

        per_hh_peak_avg_kw = round(float(row["peak_avg"]) if row["peak_avg"] else (coincident_peak_kw / max(1, monitored_count)), 3)

        headroom_kw = round(allocated_cap - coincident_peak_kw, 2)
        utilization_pct = round((coincident_peak_kw / allocated_cap * 100), 1) if allocated_cap > 0 else 100.0

        if coincident_peak_kw > allocated_cap:
            status = "Exceeded"
            status_desc = f"Capacity Exceeded — Peak demand ({coincident_peak_kw} kW) exceeds allocated capacity ({allocated_cap} kW) by {abs(headroom_kw)} kW."
        elif utilization_pct >= 85.0:
            status = "Limited Headroom"
            status_desc = f"Limited Headroom — Portfolio utilizes {utilization_pct}% of allocated {allocated_cap} kW capacity."
        else:
            status = "Sufficient"
            status_desc = f"Sufficient Capacity — {headroom_kw} kW headroom remaining ({utilization_pct}% utilization)."

        alerts = []
        if status == "Exceeded":
            alerts.append({
                "severity": "Critical",
                "type": "capacity_exceeded",
                "message": f"Coincident peak demand ({coincident_peak_kw} kW) exceeds the configured capacity limit of {allocated_cap} kW.",
                "remedy": "Consider demand response curtailment or expanding allocated microgrid capacity."
            })
        elif status == "Limited Headroom":
            alerts.append({
                "severity": "Warning",
                "type": "limited_headroom",
                "message": f"Peak demand utilization is at {utilization_pct}%, leaving only {headroom_kw} kW of safety headroom.",
                "remedy": "Monitor evening ramp-up between 17:00 and 19:00 closely."
            })

        return {
            "portfolio_id": portfolio["id"] if portfolio else None,
            "portfolio_name": p_name,
            "monitored_households": monitored_count,
            "total_available": total_avail,
            "coverage_pct": round((monitored_count / total_avail) * 100, 1),
            "allocated_capacity_kw": allocated_cap,
            "coincident_peak_kw": coincident_peak_kw,
            "per_hh_peak_avg_kw": per_hh_peak_avg_kw,
            "headroom_kw": headroom_kw,
            "utilization_pct": utilization_pct,
            "status": status,
            "status_description": status_desc,
            "alerts": alerts,
            "measurement_note": "Energy is recorded in 1-hour kWh intervals. For a 1-hour interval, 1 kWh of electrical energy corresponds to 1 kW of average power draw.",
        }
    finally:
        conn.close()


def get_portfolio_peak_contributors(portfolio_id: Optional[int] = None, limit: int = 15) -> Dict[str, Any]:
    """
    Ranks individual households in the active portfolio by their contribution to the coincident peak period (17:00–19:00).
    """
    portfolio = get_active_portfolio() if portfolio_id is None else None
    if portfolio_id is not None:
        conn = _get_conn()
        try:
            row = conn.execute("SELECT * FROM household_portfolios WHERE id = ?", (portfolio_id,)).fetchone()
            if row:
                hh_rows = conn.execute("SELECT household_id FROM portfolio_households WHERE portfolio_id = ?", (portfolio_id,)).fetchall()
                portfolio = {"id": int(row["id"]), "household_ids": [r["household_id"] for r in hh_rows], "household_count": int(row["household_count"])}
        finally:
            conn.close()

    h_ids = portfolio["household_ids"] if portfolio and portfolio.get("household_ids") else get_all_household_ids()

    conn = _get_conn()
    try:
        placeholders = ",".join("?" for _ in h_ids)
        total_peak_row = conn.execute(
            f"SELECT COALESCE(SUM(peak_hour_mean_kwh), 0) AS total_peak FROM household_peak_stats WHERE household_id IN ({placeholders})",
            h_ids,
        ).fetchone()
        portfolio_total_peak = float(total_peak_row["total_peak"]) or 1.0

        rows = conn.execute(
            f"""
            SELECT household_id, acorn_group, is_tou, overall_mean_kwh, peak_hour_mean_kwh, max_kwh
            FROM household_peak_stats
            WHERE household_id IN ({placeholders})
            ORDER BY peak_hour_mean_kwh DESC
            LIMIT ?
            """,
            h_ids + [limit],
        ).fetchall()

        contributors = []
        for rank, r in enumerate(rows, 1):
            pk = float(r["peak_hour_mean_kwh"])
            ov = float(r["overall_mean_kwh"])
            share = round((pk / portfolio_total_peak) * 100, 2)
            ratio = round(pk / ov, 2) if ov > 0 else 1.0
            contributors.append({
                "rank": rank,
                "household_id": r["household_id"],
                "acorn_group": r["acorn_group"],
                "tariff": "Dynamic ToU" if r["is_tou"] == 1 else "Standard Flat",
                "peak_draw_kw": round(pk, 3),
                "overall_mean_kw": round(ov, 3),
                "max_observed_kw": round(float(r["max_kwh"]), 3),
                "peak_to_average_ratio": ratio,
                "portfolio_peak_share_pct": share,
            })

        top_share = round(sum(c["portfolio_peak_share_pct"] for c in contributors[:5]), 1)
        insights = [
            f"UK Peak Period (17:00–19:00) drives the highest coincident stress across the {len(h_ids)} portfolio households.",
            f"The top 5 peak-demand households contribute {top_share}% of the total portfolio peak demand.",
            f"{contributors[0]['household_id']} is the highest single peak contributor at {contributors[0]['peak_draw_kw']} kW average draw ({contributors[0]['portfolio_peak_share_pct']}% of portfolio).",
        ] if contributors else ["No household statistics available."]

        return {
            "portfolio_household_count": len(h_ids),
            "portfolio_coincident_peak_kw": round(portfolio_total_peak, 2),
            "portfolio_name": portfolio.get("portfolio_name", "Active Portfolio") if portfolio else "All Households",
            "total_households": len(h_ids),
            "portfolio_peak_kw": round(portfolio_total_peak, 2),
            "contributors": contributors,
            "top_contributors": contributors,
            "insights": insights,
        }
    finally:
        conn.close()


def get_household_demand_profile(household_id: str, portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """
    Returns the 24-hour diurnal load curve for an individual household alongside the portfolio average.
    """
    conn = _get_conn()
    try:
        # 1. Individual household hourly curve
        rows = conn.execute(
            "SELECT hour, mean_kwh, max_kwh FROM household_hourly_profile WHERE household_id = ? ORDER BY hour",
            (household_id,),
        ).fetchall()
        if not rows:
            return {"found": False, "error": f"Household {household_id} not found."}

        stats_row = conn.execute(
            "SELECT * FROM household_peak_stats WHERE household_id = ?",
            (household_id,),
        ).fetchone()

        # 2. Portfolio mean hourly curve
        portfolio = get_active_portfolio() if portfolio_id is None else None
        h_ids = portfolio["household_ids"] if portfolio and portfolio.get("household_ids") else get_all_household_ids()
        placeholders = ",".join("?" for _ in h_ids)

        port_rows = conn.execute(
            f"SELECT hour, AVG(mean_kwh) AS port_mean FROM household_hourly_profile WHERE household_id IN ({placeholders}) GROUP BY hour ORDER BY hour",
            h_ids,
        ).fetchall()
        port_means = {int(r["hour"]): round(float(r["port_mean"]), 4) for r in port_rows}

        hourly_series = []
        for r in rows:
            h = int(r["hour"])
            hh_mean = round(float(r["mean_kwh"]), 4)
            p_mean = port_means.get(h, hh_mean)
            hourly_series.append({
                "hour": h,
                "label": f"{h:02d}:00",
                "household_kwh": hh_mean,
                "portfolio_avg_kwh": p_mean,
                "is_peak": h in [17, 18, 19],
            })

        hh_overall = float(stats_row["overall_mean_kwh"]) if stats_row else 0.5
        hh_peak = float(stats_row["peak_hour_mean_kwh"]) if stats_row else 0.7
        hh_max = float(stats_row["max_kwh"]) if stats_row else 1.0
        hh_peak_hour = int(stats_row["peak_hour"]) if stats_row and "peak_hour" in stats_row.keys() else 18
        port_overall = sum(port_means.values()) / max(1, len(port_means))

        # Classification
        if hh_overall > port_overall * 1.15:
            vs_portfolio = "Higher"
        elif hh_overall < port_overall * 0.85:
            vs_portfolio = "Lower"
        else:
            vs_portfolio = "Similar"

        is_peak_contributor = hh_peak > hh_overall * 1.4
        hh_values = [float(r["mean_kwh"]) for r in rows]
        demand_pattern = "Variable" if (max(hh_values) - min(hh_values)) > hh_overall else "Consistent"

        classifications = []
        if hh_overall > port_overall * 1.15:
            classifications.append("Higher than Portfolio Average")
        elif hh_overall < port_overall * 0.85:
            classifications.append("Lower than Portfolio Average")
        else:
            classifications.append("Representative Consumption")
        if is_peak_contributor:
            classifications.append("High Peak Contributor")
        else:
            classifications.append("Flat Load Profile")

        return {
            "found": True,
            "household_id": household_id,
            "acorn_group": str(stats_row["acorn_group"]) if stats_row else "Unknown",
            "tariff": "Dynamic ToU" if stats_row and stats_row["is_tou"] == 1 else "Standard Flat",
            "stats": {
                "daily_mean_kwh": round(hh_overall, 4),
                "peak_hour": hh_peak_hour,
                "peak_kwh": round(hh_peak, 4),
                "peak_to_mean_ratio": round(hh_peak / hh_overall, 2) if hh_overall > 0 else 1.0,
            },
            "classification": {
                "vs_portfolio": vs_portfolio,
                "is_peak_contributor": is_peak_contributor,
                "demand_pattern": demand_pattern,
            },
            # Legacy flat fields preserved for compatibility
            "overall_mean_kw": round(hh_overall, 3),
            "peak_hour_mean_kw": round(hh_peak, 3),
            "max_observed_kw": round(hh_max, 3),
            "portfolio_mean_kw": round(port_overall, 3),
            "classifications": classifications,
            "hourly_profile": hourly_series,
        }
    finally:
        conn.close()


def generate_capacity_planning_report(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """Compiles an executive residential portfolio capacity planning report."""
    adequacy = get_portfolio_capacity_adequacy(portfolio_id)
    contributors = get_portfolio_peak_contributors(portfolio_id, limit=10)
    conn = _get_conn()
    try:
        # Load 5 latest scenario runs for context
        runs = conn.execute(
            "SELECT * FROM scenario_runs ORDER BY id DESC LIMIT 5"
        ).fetchall()
        scenarios_summary = [
            {
                "name": r["scenario_name"],
                "type": r["scenario_type"],
                "baseline_kwh": round(float(r["baseline_prediction"]), 3),
                "scenario_kwh": round(float(r["scenario_prediction"]), 3),
                "delta_pct": round(float(r["percentage_difference"]), 1),
                "is_illustrative": bool(r["is_festival_adjustment"]),
            }
            for r in runs
        ]

        return {
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            "portfolio": adequacy,
            "peak_analysis": contributors,
            "recent_scenarios": scenarios_summary,
            "methodology": {
                "dataset": "London Smart Meter Trial (180 residential households, 2013)",
                "interval": "Hourly energy observations (kWh) treated as average power (kW) over the 1-hour interval",
                "peak_definition": "UK local clock hours 17:00–19:00 (5:00–8:00 PM)",
                "coincident_aggregation": "Calculated by summing simultaneous demands at identical clock timestamps, preventing non-coincident peak inflation",
            },
        }
    finally:
        conn.close()


def get_portfolio_insights(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """
    Returns aggregate demand analytics scaled to the configured portfolio size.
    Uses explorer_agg (all households) and applies a ratio = portfolio_count / total_households.
    """
    total_available = get_total_household_count() or 180

    portfolio = get_active_portfolio() if portfolio_id is None else None
    if portfolio_id is not None:
        conn = _get_conn()
        try:
            row = conn.execute("SELECT * FROM household_portfolios WHERE id = ?", (portfolio_id,)).fetchone()
            portfolio = dict(row) if row else None
        finally:
            conn.close()

    monitored = portfolio["household_count"] if portfolio else total_available
    ratio = monitored / total_available if total_available > 0 else 1.0
    coverage_pct = round(ratio * 100, 1)

    conn = _get_conn()
    try:
        # Aggregate peak-period (17-19h) mean per household from explorer_agg
        peak_row = conn.execute(
            "SELECT SUM(sum_kwh)/SUM(row_count) AS peak_avg FROM explorer_agg WHERE is_peak = 1"
        ).fetchone()
        per_hh_peak_avg = round(float(peak_row["peak_avg"] or 0.0), 4)

        # Estimated aggregate peak = per-household avg * monitored count
        est_aggregate_peak = round(per_hh_peak_avg * monitored, 2)

        # Daily mean per household (all hours)
        daily_row = conn.execute(
            "SELECT SUM(sum_kwh)/SUM(row_count) AS daily_avg FROM explorer_agg"
        ).fetchone()
        per_hh_daily_avg = round(float(daily_row["daily_avg"] or 0.0), 4)

        insights = [
            f"Portfolio covers {monitored} of {total_available} available households ({coverage_pct}%).",
            f"Per-household peak-period average: {per_hh_peak_avg} kWh (UK peak 17:00–19:00).",
            f"Estimated aggregate portfolio peak: {est_aggregate_peak} kWh across {monitored} households.",
            f"Per-household overall mean consumption: {per_hh_daily_avg} kWh/hour.",
        ]

        return {
            "monitored_households": monitored,
            "total_available": total_available,
            "coverage_pct": coverage_pct,
            "per_hh_peak_avg_kwh": per_hh_peak_avg,
            "est_aggregate_peak_kwh": est_aggregate_peak,
            "per_hh_daily_avg_kwh": per_hh_daily_avg,
            "insights": insights,
            "portfolio_name": portfolio["portfolio_name"] if portfolio else "All Households",
        }
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Scenario run DB helpers
# ---------------------------------------------------------------------------
def save_scenario_run(
    scenario_name: str,
    scenario_type: str,
    baseline_prediction: float,
    scenario_prediction: float,
    is_peak_period: bool,
    is_festival_adjustment: bool,
    festival_note: Optional[str],
    scenario_parameters: Dict[str, Any],
    result_metadata: Dict[str, Any],
    portfolio_id: Optional[int] = None,
) -> int:
    abs_diff = round(scenario_prediction - baseline_prediction, 4)
    pct_diff = round((abs_diff / baseline_prediction * 100), 2) if baseline_prediction != 0 else 0.0
    now = datetime.now(timezone.utc).isoformat()
    conn = _get_conn()
    try:
        cur = conn.execute(
            """
            INSERT INTO scenario_runs (
                portfolio_id, scenario_name, scenario_type,
                baseline_prediction, scenario_prediction,
                absolute_difference, percentage_difference,
                is_peak_period, is_festival_adjustment, festival_note,
                scenario_parameters_json, result_metadata_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                portfolio_id, scenario_name, scenario_type,
                float(baseline_prediction), float(scenario_prediction),
                abs_diff, pct_diff,
                1 if is_peak_period else 0,
                1 if is_festival_adjustment else 0,
                festival_note,
                json.dumps(scenario_parameters),
                json.dumps(result_metadata),
                now,
            ),
        )
        conn.commit()
        return int(cur.lastrowid)
    finally:
        conn.close()


def get_scenario_history(limit: int = 50, offset: int = 0) -> Dict[str, Any]:
    conn = _get_conn()
    try:
        total = int(conn.execute("SELECT COUNT(*) AS cnt FROM scenario_runs").fetchone()["cnt"])
        rows = conn.execute(
            "SELECT * FROM scenario_runs ORDER BY id DESC LIMIT ? OFFSET ?",
            (limit, offset),
        ).fetchall()
        records = []
        for r in rows:
            records.append({
                "id": int(r["id"]),
                "portfolio_id": r["portfolio_id"],
                "scenario_name": r["scenario_name"],
                "scenario_type": r["scenario_type"],
                "baseline_prediction": round(float(r["baseline_prediction"]), 4),
                "scenario_prediction": round(float(r["scenario_prediction"]), 4),
                "absolute_difference": round(float(r["absolute_difference"]), 4),
                "percentage_difference": round(float(r["percentage_difference"]), 2),
                "is_peak_period": bool(r["is_peak_period"]),
                "is_festival_adjustment": bool(r["is_festival_adjustment"]),
                "festival_note": r["festival_note"],
                "scenario_parameters": json.loads(r["scenario_parameters_json"]),
                "result_metadata": json.loads(r["result_metadata_json"]),
                "created_at": r["created_at"],
            })
        return {"total": total, "records": records}
    finally:
        conn.close()


def delete_scenario_run(run_id: int) -> bool:
    conn = _get_conn()
    try:
        cur = conn.execute("DELETE FROM scenario_runs WHERE id = ?", (run_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()

