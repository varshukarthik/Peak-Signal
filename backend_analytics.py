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
