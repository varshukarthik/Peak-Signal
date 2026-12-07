"""
PeakSignal MySQL 8 Database Layer
Module: db.py

Provides connection pooling, parameterized SQL helpers, role checks,
normalized CRUD operations, and analytical queries using mysql-connector-python.
No ORM is used so every SQL query is explicit and easy to inspect.
"""

import contextvars
import copy
import functools
import json
import logging
import os
import threading
import time
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import mysql.connector
from mysql.connector import errors as mysql_errors
from mysql.connector import pooling

logger = logging.getLogger("peaksignal.db")

# Per-request DB timing accumulator (milliseconds, query count)
_DB_METRICS_VAR: contextvars.ContextVar[Optional[Dict[str, float]]] = contextvars.ContextVar(
    "peaksignal_db_metrics", default=None
)


def reset_request_db_metrics() -> contextvars.Token:
    """Initialize per-request DB timing counters and return reset token."""
    return _DB_METRICS_VAR.set({"db_ms": 0.0, "queries": 0})


def get_request_db_metrics() -> Dict[str, float]:
    """Return accumulated DB time (ms) and query count for the current request."""
    m = _DB_METRICS_VAR.get()
    return dict(m) if m is not None else {"db_ms": 0.0, "queries": 0}


def _record_db_timing(elapsed_ms: float) -> None:
    m = _DB_METRICS_VAR.get()
    if m is not None:
        m["db_ms"] += elapsed_ms
        m["queries"] += 1

# Single source of truth for portfolio/scenario capacity utilization thresholds.
# Boundary behaviour (inclusive at both ends of "Getting close"):
#   utilization_pct < 80.0           -> "OK"
#   80.0 <= utilization_pct <= 100.0 -> "Getting close"
#   utilization_pct > 100.0          -> "Over limit"
CAPACITY_WARN_PCT = 80.0
CAPACITY_LIMIT_PCT = 100.0
CAPACITY_THRESHOLDS = {
    "warn_pct": CAPACITY_WARN_PCT,
    "limit_pct": CAPACITY_LIMIT_PCT,
}


def classify_capacity(utilization_pct: float) -> str:
    """Classify utilization % using unified 80% / 100% thresholds."""
    pct = float(utilization_pct)
    if pct > CAPACITY_LIMIT_PCT:
        return "Over limit"
    if pct >= CAPACITY_WARN_PCT:
        return "Getting close"
    return "OK"


def _load_env_file() -> None:
    """Load key=value pairs from .env in this folder if not already set."""
    env_path = Path(__file__).resolve().parent / ".env"
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


_load_env_file()
_POOL: Optional[pooling.MySQLConnectionPool] = None
_CACHE_LOCK = threading.RLock()
_READ_CACHE: Dict[Tuple[Any, ...], Tuple[float, Any]] = {}


def invalidate_read_cache() -> None:
    """Clear all cached read results immediately after any database mutation."""
    with _CACHE_LOCK:
        _READ_CACHE.clear()


def cached_read(ttl_sec: int = 300, use_deepcopy: bool = False):
    """Thread-safe TTL cache for read-only DB queries, invalidated on every write."""
    def decorator(func):
        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            key = (func.__name__, args, tuple(sorted(kwargs.items())))
            now = time.monotonic()
            with _CACHE_LOCK:
                entry = _READ_CACHE.get(key)
                if entry is not None and now < entry[0]:
                    return copy.deepcopy(entry[1]) if use_deepcopy else entry[1]
            result = func(*args, **kwargs)
            stored = copy.deepcopy(result) if use_deepcopy else result
            with _CACHE_LOCK:
                _READ_CACHE[key] = (time.monotonic() + ttl_sec, stored)
            return result
        return wrapper
    return decorator


def _get_pool() -> pooling.MySQLConnectionPool:
    """Create the MySQL connection pool lazily on first database access."""
    global _POOL
    if _POOL is None:
        pool_size = max(1, int(os.getenv("MYSQL_POOL_SIZE", "3")))
        pool_kwargs: Dict[str, Any] = {
            "pool_name": "peaksignal_pool",
            "pool_size": pool_size,
            "pool_reset_session": True,
            "connect_timeout": int(os.getenv("MYSQL_CONNECT_TIMEOUT", "10")),
            "host": os.getenv("MYSQL_HOST", "127.0.0.1"),
            "port": int(os.getenv("MYSQL_PORT", "3306")),
            "user": os.getenv("MYSQL_USER", "root"),
            "password": os.getenv("MYSQL_PASSWORD", ""),
            "database": os.getenv("MYSQL_DATABASE", "peaksignal"),
        }
        ssl_ca = os.getenv("MYSQL_SSL_CA", "").strip()
        if ssl_ca:
            pool_kwargs["ssl_ca"] = ssl_ca
            pool_kwargs["ssl_verify_cert"] = True
        if os.getenv("MYSQL_SSL_DISABLED", "").strip().lower() in ("1", "true", "yes"):
            pool_kwargs["ssl_disabled"] = True
        try:
            _POOL = pooling.MySQLConnectionPool(**pool_kwargs)
        except mysql_errors.OperationalError as exc:
            if exc.errno == 1040 and pool_size > 1:
                logger.warning(
                    "MySQL pool_size=%d hit Too many connections (1040); retrying with pool_size=1",
                    pool_size,
                )
                pool_kwargs["pool_size"] = 1
                _POOL = pooling.MySQLConnectionPool(**pool_kwargs)
            else:
                raise
    return _POOL


def get_connection():
    """Borrow a pooled MySQL connection, reconnecting if the idle socket dropped."""
    conn = _get_pool().get_connection()
    try:
        if not conn.is_connected():
            conn.reconnect(attempts=1, delay=0)
    except Exception:
        pass
    return conn


def _to_float(val: Any, default: float = 0.0) -> float:
    """Convert MySQL Decimal or numeric values safely to Python float."""
    if val is None:
        return default
    return float(val) if isinstance(val, Decimal) else float(val)


def _to_iso(val: Any) -> str:
    """Format MySQL DATETIME/DATE values into clean ISO strings."""
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    return str(val) if val is not None else ""


def _utc_now_naive() -> datetime:
    """Return current UTC timestamp without tzinfo for MySQL DATETIME columns."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _run_select(sql: str, params: Tuple[Any, ...], fetch_many: bool) -> Any:
    """Execute a parameterized SELECT query with one-shot stale-connection retry and timing."""
    t0 = time.perf_counter()
    for attempt in range(2):
        conn = get_connection()
        cur = None
        try:
            cur = conn.cursor(dictionary=True)
            cur.execute(sql, params)
            res = cur.fetchall() if fetch_many else cur.fetchone()
            _record_db_timing((time.perf_counter() - t0) * 1000.0)
            return res
        except (mysql_errors.OperationalError, mysql_errors.InterfaceError) as exc:
            if attempt == 0:
                logger.warning("Transient MySQL read error, retrying once: %s", type(exc).__name__)
                try:
                    conn.reconnect(attempts=1, delay=0)
                except Exception:
                    pass
                continue
            raise
        finally:
            if cur is not None:
                cur.close()
            conn.close()


def fetch_one(sql: str, params: Tuple[Any, ...] = ()) -> Optional[Dict[str, Any]]:
    """Execute a parameterized SELECT query and return one dict row or None."""
    return _run_select(sql, params, fetch_many=False)


def fetch_all(sql: str, params: Tuple[Any, ...] = ()) -> List[Dict[str, Any]]:
    """Execute a parameterized SELECT query and return all rows as dicts."""
    return _run_select(sql, params, fetch_many=True)


def execute_write(sql: str, params: Tuple[Any, ...] = ()) -> Tuple[int, int]:
    """Execute an INSERT/UPDATE/DELETE query and return (rowcount, lastrowid)."""
    t0 = time.perf_counter()
    for attempt in range(2):
        conn = get_connection()
        cur = None
        try:
            cur = conn.cursor()
            cur.execute(sql, params)
            conn.commit()
            invalidate_read_cache()
            _record_db_timing((time.perf_counter() - t0) * 1000.0)
            return cur.rowcount, cur.lastrowid
        except (mysql_errors.OperationalError, mysql_errors.InterfaceError) as exc:
            if attempt == 0:
                logger.warning("Transient MySQL write error, retrying once: %s", type(exc).__name__)
                try:
                    conn.reconnect(attempts=1, delay=0)
                except Exception:
                    pass
                continue
            raise
        finally:
            if cur is not None:
                cur.close()
            conn.close()


def check_db_connection() -> bool:
    """Verify MySQL connectivity with a lightweight query."""
    try:
        row = fetch_one("SELECT 1 AS ok")
        return bool(row and row.get("ok") == 1)
    except Exception as exc:
        logger.warning("Database health check failed: %s: %s", type(exc).__name__, exc)
        return False


# ---------------------------------------------------------------------------
# Users & Role Authorization
# ---------------------------------------------------------------------------
def get_users() -> List[Dict[str, Any]]:
    """Return all seeded planner and analyst users."""
    rows = fetch_all("SELECT id, username, display_name, role FROM users ORDER BY id")
    return [dict(r) for r in rows]


def get_user_by_id(user_id: int) -> Optional[Dict[str, Any]]:
    """Fetch a single user record by ID."""
    return fetch_one("SELECT id, username, display_name, role FROM users WHERE id = %s", (user_id,))


def is_planner_user(user_id: int) -> Tuple[bool, Optional[str]]:
    """Check whether the given user_id exists and holds the 'planner' role."""
    user = get_user_by_id(user_id)
    if user is None:
        return False, None
    return user["role"] == "planner", str(user["role"])


# ---------------------------------------------------------------------------
# Prediction History CRUD (Normalized: prediction_history + prediction_inputs)
# ---------------------------------------------------------------------------
def save_prediction_record(
    predicted_kwh: float,
    raw_model_prediction: float,
    hour_correction_applied: float,
    is_peak_period: bool,
    model_used: str,
    input_data: Dict[str, Any],
    source: str = "live_forecast",
    actual_kwh: Optional[float] = None,
    created_by: int = 1,
) -> int:
    """Insert a forecast header and its 14 normalized input features inside one transaction."""
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO prediction_history (
                created_by, created_at, source, predicted_kwh, raw_model_prediction,
                hour_correction_applied, is_peak_period, model_used, actual_kwh
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                created_by, _utc_now_naive(), source, float(predicted_kwh),
                float(raw_model_prediction), float(hour_correction_applied),
                1 if is_peak_period else 0, model_used, actual_kwh,
            ),
        )
        prediction_id = int(cur.lastrowid)
        cur.execute(
            """
            INSERT INTO prediction_inputs (
                prediction_id, lag_24, lag_48, lag_168, rolling_mean_24,
                is_weekend, holiday, temp, apparent_temp, humidity,
                is_tou, hour, dayofweek, price_band, acorn_group
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                prediction_id,
                float(input_data["lag_24"]), float(input_data["lag_48"]),
                float(input_data["lag_168"]), float(input_data["rolling_mean_24"]),
                int(input_data["is_weekend"]), int(input_data["holiday"]),
                float(input_data["temp"]), float(input_data["apparent_temp"]),
                float(input_data["humidity"]), int(input_data["is_tou"]),
                int(input_data["hour"]), int(input_data["dayofweek"]),
                str(input_data["price_band"]), str(input_data["acorn_group"]),
            ),
        )
        conn.commit()
        invalidate_read_cache()
        return prediction_id
    except Exception:
        conn.rollback()
        raise
    finally:
        cur.close()
        conn.close()


def _format_prediction_row(r: Dict[str, Any]) -> Dict[str, Any]:
    """Map a joined prediction_history + prediction_inputs row to the API JSON shape."""
    pred_val = _to_float(r["predicted_kwh"])
    act_val = _to_float(r["actual_kwh"]) if r["actual_kwh"] is not None else None
    abs_err = round(abs(act_val - pred_val), 4) if act_val is not None else None
    return {
        "id": int(r["id"]),
        "created_at": _to_iso(r["created_at"]),
        "created_by": int(r["created_by"]),
        "source": r["source"],
        "predicted_kwh": round(pred_val, 4),
        "raw_model_prediction": round(_to_float(r["raw_model_prediction"]), 4),
        "hour_correction_applied": round(_to_float(r["hour_correction_applied"]), 4),
        "is_peak_period": bool(r["is_peak_period"]),
        "model_used": r["model_used"],
        "actual_kwh": round(act_val, 4) if act_val is not None else None,
        "absolute_error": abs_err,
        "input_features": {
            "lag_24": _to_float(r["lag_24"]),
            "lag_48": _to_float(r["lag_48"]),
            "lag_168": _to_float(r["lag_168"]),
            "rolling_mean_24": _to_float(r["rolling_mean_24"]),
            "is_weekend": int(r["is_weekend"]),
            "holiday": int(r["holiday"]),
            "temp": _to_float(r["temp"]),
            "apparent_temp": _to_float(r["apparent_temp"]),
            "humidity": _to_float(r["humidity"]),
            "is_tou": int(r["is_tou"]),
            "hour": int(r["hour"]),
            "dayofweek": int(r["dayofweek"]),
            "price_band": r["price_band"],
            "acorn_group": r["acorn_group"],
        },
    }


def get_prediction_history(
    limit: int = 100, offset: int = 0, search: str = "", peak_only: bool = False
) -> Dict[str, Any]:
    """Return paginated prediction history joined with normalized input features."""
    clauses: List[str] = ["ph.is_deleted = 0"]
    params: List[Any] = []
    if peak_only:
        clauses.append("ph.is_peak_period = 1")
    if search.strip():
        like = f"%{search.strip()}%"
        clauses.append(
            "(pi.acorn_group LIKE %s OR pi.price_band LIKE %s OR ph.model_used LIKE %s OR ph.source LIKE %s)"
        )
        params.extend([like, like, like, like])

    where_sql = f"WHERE {' AND '.join(clauses)}"
    count_sql = f"""
        SELECT COUNT(*) AS cnt
        FROM prediction_history ph
        INNER JOIN prediction_inputs pi ON ph.id = pi.prediction_id
        {where_sql}
    """
    total = int(fetch_one(count_sql, tuple(params))["cnt"])

    query_sql = f"""
        SELECT ph.*, pi.lag_24, pi.lag_48, pi.lag_168, pi.rolling_mean_24,
               pi.is_weekend, pi.holiday, pi.temp, pi.apparent_temp, pi.humidity,
               pi.is_tou, pi.hour, pi.dayofweek, pi.price_band, pi.acorn_group
        FROM prediction_history ph
        INNER JOIN prediction_inputs pi ON ph.id = pi.prediction_id
        {where_sql}
        ORDER BY ph.id DESC
        LIMIT %s OFFSET %s
    """
    rows = fetch_all(query_sql, tuple(params + [limit, offset]))
    return {"total": total, "records": [_format_prediction_row(r) for r in rows]}


def update_prediction_actual(prediction_id: int, actual_kwh: float) -> bool:
    """Record observed actual kWh on a non-deleted saved prediction."""
    rowcount, _ = execute_write(
        "UPDATE prediction_history SET actual_kwh = %s WHERE id = %s AND is_deleted = 0",
        (float(actual_kwh), prediction_id),
    )
    return rowcount > 0


def delete_prediction_record(prediction_id: int) -> bool:
    """Soft-delete one prediction (idempotent); prediction_inputs stays intact for restore."""
    row = fetch_one("SELECT id, is_deleted FROM prediction_history WHERE id = %s", (prediction_id,))
    if row is None:
        return False
    if int(row["is_deleted"]) == 0:
        execute_write(
            "UPDATE prediction_history SET is_deleted = 1, deleted_at = UTC_TIMESTAMP(), delete_batch_id = NULL WHERE id = %s",
            (prediction_id,),
        )
    return True


def clear_prediction_history() -> Tuple[int, str]:
    """Soft-delete all active prediction records under a shared delete_batch_id for bulk restore."""
    batch_id = uuid.uuid4().hex
    rowcount, _ = execute_write(
        "UPDATE prediction_history SET is_deleted = 1, deleted_at = UTC_TIMESTAMP(), delete_batch_id = %s WHERE is_deleted = 0",
        (batch_id,),
    )
    return int(rowcount), batch_id


def restore_prediction_record(prediction_id: int) -> bool:
    """Restore a single soft-deleted prediction record."""
    row = fetch_one("SELECT id FROM prediction_history WHERE id = %s", (prediction_id,))
    if row is None:
        return False
    execute_write(
        "UPDATE prediction_history SET is_deleted = 0, deleted_at = NULL, delete_batch_id = NULL WHERE id = %s",
        (prediction_id,),
    )
    return True


def restore_prediction_batch(batch_id: str) -> int:
    """Restore all prediction records soft-deleted together in one bulk clear batch."""
    rowcount, _ = execute_write(
        "UPDATE prediction_history SET is_deleted = 0, deleted_at = NULL, delete_batch_id = NULL WHERE delete_batch_id = %s AND is_deleted = 1",
        (batch_id,),
    )
    return int(rowcount)


# ---------------------------------------------------------------------------
# Precomputed Analytics Snapshots, Explorer & Peak Load Queries
# ---------------------------------------------------------------------------
@cached_read(ttl_sec=3600)
def get_analytics_snapshot(cache_key: str) -> Optional[Dict[str, Any]]:
    """Fetch a precomputed JSON snapshot populated by seed.py."""
    row = fetch_one("SELECT payload_json FROM analytics_snapshots WHERE cache_key = %s", (cache_key,))
    if not row:
        return None
    payload = row["payload_json"]
    return json.loads(payload) if isinstance(payload, str) else payload


def _build_explorer_where(
    start_date: Optional[str], end_date: Optional[str], tariff: str, acorn: str
) -> Tuple[str, Tuple[Any, ...]]:
    """Build parameterized WHERE clause for explorer_daily_hourly_agg filters."""
    clauses: List[str] = []
    params: List[Any] = []
    if start_date:
        clauses.append("obs_date >= %s")
        params.append(start_date)
    if end_date:
        clauses.append("obs_date <= %s")
        params.append(end_date)
    if tariff == "tou":
        clauses.append("is_tou = 1")
    elif tariff == "flat":
        clauses.append("is_tou = 0")
    if acorn and acorn != "all":
        clauses.append("acorn_group = %s")
        params.append(acorn)
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    return where_sql, tuple(params)


@cached_read(ttl_sec=300)
def get_explorer_analytics(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    tariff: str = "all",
    acorn: str = "all",
) -> Dict[str, Any]:
    """Serve filtered hourly, daily, monthly, weekday/weekend, and 7x24 heatmap slices (2 consolidated queries)."""
    where_sql, params = _build_explorer_where(start_date, end_date, tariff, acorn)
    cube_rows = fetch_all(
        f"""
        SELECT dayofweek, hour, is_weekend, is_peak,
               SUM(sum_kwh) AS sum_kwh, SUM(row_count) AS row_count
        FROM explorer_daily_hourly_agg {where_sql}
        GROUP BY dayofweek, hour, is_weekend, is_peak
        """,
        params,
    )
    rows_matched = sum(int(r["row_count"]) for r in cube_rows)
    if rows_matched == 0:
        return {
            "rows_matched": 0, "hourly": [], "daily": [], "monthly": [],
            "weekday_vs_weekend": [], "heatmap": [],
            "insights": ["No historical records match the selected filters."],
        }

    hourly_sum: Dict[int, float] = {}
    hourly_cnt: Dict[int, int] = {}
    wd_sum: Dict[int, float] = {}
    wd_cnt: Dict[int, int] = {}
    we_sum: Dict[int, float] = {}
    we_cnt: Dict[int, int] = {}
    hm_sum: Dict[Tuple[int, int], float] = {}
    hm_cnt: Dict[Tuple[int, int], int] = {}
    peak_sum = 0.0
    peak_cnt = 0
    off_sum = 0.0
    off_cnt = 0

    for r in cube_rows:
        dow = int(r["dayofweek"])
        hr = int(r["hour"])
        is_we = int(r["is_weekend"])
        is_pk = int(r["is_peak"])
        sk = _to_float(r["sum_kwh"])
        rc = int(r["row_count"])

        hourly_sum[hr] = hourly_sum.get(hr, 0.0) + sk
        hourly_cnt[hr] = hourly_cnt.get(hr, 0) + rc
        if is_we == 0:
            wd_sum[hr] = wd_sum.get(hr, 0.0) + sk
            wd_cnt[hr] = wd_cnt.get(hr, 0) + rc
        else:
            we_sum[hr] = we_sum.get(hr, 0.0) + sk
            we_cnt[hr] = we_cnt.get(hr, 0) + rc

        hm_key = (dow, hr)
        hm_sum[hm_key] = hm_sum.get(hm_key, 0.0) + sk
        hm_cnt[hm_key] = hm_cnt.get(hm_key, 0) + rc

        if is_pk == 1:
            peak_sum += sk
            peak_cnt += rc
        else:
            off_sum += sk
            off_cnt += rc

    hourly = [
        {"hour": hr, "label": f"{hr:02d}:00", "mean_kwh": round(hourly_sum[hr] / hourly_cnt[hr], 4)}
        for hr in sorted(hourly_cnt)
    ]
    weekday_vs_weekend = [
        {
            "hour": hr,
            "label": f"{hr:02d}:00",
            "weekday_kwh": round(wd_sum[hr] / wd_cnt[hr], 4) if wd_cnt.get(hr) else 0.0,
            "weekend_kwh": round(we_sum[hr] / we_cnt[hr], 4) if we_cnt.get(hr) else 0.0,
        }
        for hr in sorted(hourly_cnt)
    ]
    day_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    heatmap = [
        {
            "dayofweek": dow,
            "day": day_names[dow],
            "hour": hr,
            "mean_kwh": round(hm_sum[(dow, hr)] / hm_cnt[(dow, hr)], 4),
        }
        for (dow, hr) in sorted(hm_cnt)
    ]

    date_rows = fetch_all(
        f"""
        SELECT obs_date, month_label,
               SUM(sum_kwh) AS sum_kwh, SUM(row_count) AS row_count, MAX(max_kwh) AS max_kwh
        FROM explorer_daily_hourly_agg {where_sql}
        GROUP BY obs_date, month_label
        ORDER BY obs_date
        """,
        params,
    )
    month_sum: Dict[str, float] = {}
    month_cnt: Dict[str, int] = {}
    for r in date_rows:
        m = str(r["month_label"])
        month_sum[m] = month_sum.get(m, 0.0) + _to_float(r["sum_kwh"])
        month_cnt[m] = month_cnt.get(m, 0) + int(r["row_count"])

    monthly = [
        {"month": m, "mean_kwh": round(month_sum[m] / month_cnt[m], 4), "total_kwh": round(month_sum[m], 1)}
        for m in sorted(month_cnt)
    ]
    sampled_dates = date_rows[:: max(1, len(date_rows) // 90)] if len(date_rows) > 90 else date_rows
    daily = [
        {
            "date": _to_iso(r["obs_date"]),
            "mean_kwh": round(_to_float(r["sum_kwh"]) / int(r["row_count"]), 4),
            "max_kwh": round(_to_float(r["max_kwh"]), 4),
        }
        for r in sampled_dates
    ]

    peak_mean = peak_sum / peak_cnt if peak_cnt > 0 else 0.0
    off_mean = off_sum / off_cnt if off_cnt > 0 else 0.0
    ratio = round(peak_mean / off_mean, 2) if off_mean > 0 else 1.0
    peak_hr = max(hourly, key=lambda x: x["mean_kwh"])
    low_hr = min(hourly, key=lambda x: x["mean_kwh"])

    insights = [
        f"Highest average demand occurs at {peak_hr['label']} ({peak_hr['mean_kwh']:.3f} kWh/household), while lowest demand is at {low_hr['label']} ({low_hr['mean_kwh']:.3f} kWh).",
        f"UK Peak hours (17:00-19:00) average {peak_mean:.3f} kWh, which is {ratio}x higher than off-peak hours ({off_mean:.3f} kWh).",
        f"Filtered slice covers {rows_matched:,} hourly meter observations served from MySQL.",
    ]
    return {"rows_matched": rows_matched, "hourly": hourly, "daily": daily, "monthly": monthly, "weekday_vs_weekend": weekday_vs_weekend, "heatmap": heatmap, "insights": insights}


@cached_read(ttl_sec=300)
def get_peak_load_analytics(elevated_threshold: float = 0.65, critical_threshold: float = 0.85) -> Dict[str, Any]:
    """Classify 24-hour diurnal risk and recent 30-day evening peaks against thresholds."""
    hourly_rows = fetch_all("SELECT hour, SUM(sum_kwh)/SUM(row_count) AS mean_kwh FROM explorer_daily_hourly_agg GROUP BY hour ORDER BY hour")
    hourly_list = []
    for r in hourly_rows:
        mean_val = _to_float(r["mean_kwh"])
        status = "Critical" if mean_val >= critical_threshold else "Elevated" if mean_val >= elevated_threshold else "Normal"
        hourly_list.append({"hour": int(r["hour"]), "label": f"{int(r['hour']):02d}:00", "mean_kwh": round(mean_val, 4), "status": status})

    daily_rows = fetch_all(
        """
        SELECT obs_date,
               SUM(sum_kwh)/SUM(row_count) AS daily_mean_kwh,
               MAX(max_kwh) AS single_household_max_kwh,
               SUM(CASE WHEN is_peak = 1 THEN sum_kwh ELSE 0 END) / NULLIF(SUM(CASE WHEN is_peak = 1 THEN row_count ELSE 0 END), 0) AS peak_period_kwh
        FROM explorer_daily_hourly_agg
        GROUP BY obs_date
        ORDER BY obs_date
        """
    )

    recent_days = []
    for r in daily_rows[-30:]:
        pk = _to_float(r["peak_period_kwh"])
        status = "Critical" if pk >= critical_threshold else "Elevated" if pk >= elevated_threshold else "Normal"
        recent_days.append({
            "date": _to_iso(r["obs_date"]),
            "daily_mean_kwh": round(_to_float(r["daily_mean_kwh"]), 4),
            "peak_period_kwh": round(pk, 4),
            "single_household_max_kwh": round(_to_float(r["single_household_max_kwh"]), 3),
            "status": status,
        })

    critical_count = sum(1 for r in daily_rows if _to_float(r["peak_period_kwh"]) >= critical_threshold)
    elevated_count = sum(1 for r in daily_rows if elevated_threshold <= _to_float(r["peak_period_kwh"]) < critical_threshold)
    sorted_peaks = sorted([r for r in daily_rows if _to_float(r["peak_period_kwh"]) >= elevated_threshold], key=lambda x: _to_float(x["peak_period_kwh"]), reverse=True)[:10]
    alerts = [
        {
            "date": _to_iso(r["obs_date"]),
            "peak_period_kwh": round(_to_float(r["peak_period_kwh"]), 4),
            "daily_mean_kwh": round(_to_float(r["daily_mean_kwh"]), 4),
            "severity": "Critical" if _to_float(r["peak_period_kwh"]) >= critical_threshold else "Elevated",
        }
        for r in sorted_peaks
    ]

    peak_hr = max(hourly_list, key=lambda x: x["mean_kwh"]) if hourly_list else {"mean_kwh": 0.0, "hour": 18}
    low_hr = min(hourly_list, key=lambda x: x["mean_kwh"]) if hourly_list else {"mean_kwh": 0.0, "hour": 3}
    single_max = max((_to_float(r["single_household_max_kwh"]) for r in daily_rows), default=0.0)

    return {
        "summary": {
            "peak_hour_avg_kwh": peak_hr["mean_kwh"], "peak_hour": peak_hr["hour"],
            "lowest_hour_avg_kwh": low_hr["mean_kwh"], "lowest_hour": low_hr["hour"],
            "single_meter_max_kwh": round(single_max, 3),
            "elevated_threshold": elevated_threshold, "critical_threshold": critical_threshold,
            "critical_days_count": critical_count, "elevated_days_count": elevated_count,
        },
        "hourly_profile": hourly_list,
        "daily_peaks_recent": recent_days,
        "high_demand_alerts": alerts,
    }


# ---------------------------------------------------------------------------
# Households & Portfolio CRUD
# ---------------------------------------------------------------------------
@cached_read(ttl_sec=300)
def get_all_household_ids() -> List[str]:
    """Return sorted list of all household IDs in the reference table."""
    return [str(r["household_id"]) for r in fetch_all("SELECT household_id FROM households ORDER BY household_id")]


@cached_read(ttl_sec=300)
def get_available_households_metadata() -> List[Dict[str, Any]]:
    """Return all households with ACORN segment, ToU tariff flag, and summary load stats."""
    rows = fetch_all(
        """
        SELECT
            h.household_id,
            h.acorn_group,
            h.is_tou,
            p.overall_mean_kwh,
            p.peak_hour_mean_kwh,
            p.max_kwh
        FROM households h
        LEFT JOIN household_peak_stats p ON h.household_id = p.household_id
        ORDER BY h.household_id
        """
    )
    return [
        {
            "household_id": str(r["household_id"]),
            "acorn_group": str(r["acorn_group"]),
            "is_tou": int(r["is_tou"]),
            "overall_mean_kwh": round(_to_float(r["overall_mean_kwh"]), 3) if r["overall_mean_kwh"] is not None else None,
            "peak_hour_mean_kwh": round(_to_float(r["peak_hour_mean_kwh"]), 3) if r["peak_hour_mean_kwh"] is not None else None,
            "max_kwh": round(_to_float(r["max_kwh"]), 3) if r["max_kwh"] is not None else None,
        }
        for r in rows
    ]


def create_household(
    household_id: str,
    acorn_group: str,
    is_tou: int,
    overall_mean_kwh: float = 0.45,
    peak_hour_mean_kwh: float = 0.75,
    max_kwh: float = 2.5,
    add_to_active_portfolio: bool = True,
) -> Dict[str, Any]:
    """Register a new community household, seed its stats & 24h profile, and optionally add to active portfolio."""
    hid = household_id.strip().upper()
    existing = fetch_one("SELECT household_id FROM households WHERE household_id = %s", (hid,))
    if existing:
        raise ValueError(f"Household '{hid}' already exists in the community.")

    # Standard residential diurnal weights (hours 0..23) peaking at 17:00-19:00
    diurnal_weights = [
        0.55, 0.48, 0.44, 0.42, 0.45, 0.56,
        0.78, 0.98, 0.96, 0.85, 0.78, 0.76,
        0.78, 0.77, 0.80, 0.88, 1.05, 1.32,
        1.42, 1.35, 1.18, 1.02, 0.84, 0.68,
    ]
    avg_w = sum(diurnal_weights) / 24.0
    peak_w = (diurnal_weights[17] + diurnal_weights[18] + diurnal_weights[19]) / 3.0

    conn = get_connection()
    added_to_portfolio_id = None
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute(
            "INSERT INTO households (household_id, acorn_group, is_tou) VALUES (%s, %s, %s)",
            (hid, acorn_group.strip(), int(is_tou)),
        )
        cur.execute(
            """
            INSERT INTO household_peak_stats (household_id, overall_mean_kwh, peak_hour_mean_kwh, max_kwh)
            VALUES (%s, %s, %s, %s)
            """,
            (hid, round(float(overall_mean_kwh), 4), round(float(peak_hour_mean_kwh), 4), round(float(max_kwh), 4)),
        )

        profile_rows = []
        for h in range(24):
            if 17 <= h <= 19:
                mean_h = float(peak_hour_mean_kwh) * (diurnal_weights[h] / peak_w)
            else:
                mean_h = float(overall_mean_kwh) * (diurnal_weights[h] / avg_w)
            mean_h = max(0.0, round(mean_h, 4))
            max_h = max(mean_h, round(float(max_kwh) * (diurnal_weights[h] / max(diurnal_weights)), 4))
            profile_rows.append((hid, h, mean_h, max_h))

        cur.executemany(
            """
            INSERT INTO household_hourly_profiles (household_id, hour, mean_kwh, max_kwh)
            VALUES (%s, %s, %s, %s)
            """,
            profile_rows,
        )

        if add_to_active_portfolio:
            cur.execute("SELECT id FROM portfolios WHERE is_active = 1 AND is_deleted = 0 ORDER BY id DESC LIMIT 1")
            active_row = cur.fetchone()
            if active_row:
                pid = int(active_row["id"])
                cur.execute(
                    "INSERT IGNORE INTO portfolio_households (portfolio_id, household_id) VALUES (%s, %s)",
                    (pid, hid),
                )
                added_to_portfolio_id = pid

        conn.commit()
        invalidate_read_cache()
    except Exception:
        conn.rollback()
        raise
    finally:
        cur.close()
        conn.close()

    return {
        "household_id": hid,
        "acorn_group": acorn_group.strip(),
        "is_tou": int(is_tou),
        "overall_mean_kwh": round(float(overall_mean_kwh), 3),
        "peak_hour_mean_kwh": round(float(peak_hour_mean_kwh), 3),
        "max_kwh": round(float(max_kwh), 3),
        "added_to_portfolio_id": added_to_portfolio_id,
    }


@cached_read(ttl_sec=300)
def get_total_household_count() -> int:
    """Count total reference households."""
    row = fetch_one("SELECT COUNT(*) AS cnt FROM households")
    return int(row["cnt"]) if row else 0


def _hydrate_portfolio(row: Dict[str, Any]) -> Dict[str, Any]:
    """Load child household IDs for a portfolio row without duplicating household_count in DB."""
    pid = int(row["id"])
    hh_rows = fetch_all("SELECT household_id FROM portfolio_households WHERE portfolio_id = %s ORDER BY household_id", (pid,))
    ids = [str(r["household_id"]) for r in hh_rows]
    return {
        "id": pid,
        "portfolio_name": row["portfolio_name"],
        "household_count": len(ids),
        "allocated_capacity_kw": _to_float(row["allocated_capacity_kw"], 50.0),
        "is_active": bool(row["is_active"]),
        "created_by": int(row["created_by"]),
        "household_ids": ids,
        "created_at": _to_iso(row["created_at"]),
        "updated_at": _to_iso(row["updated_at"]),
    }


@cached_read(ttl_sec=300)
def get_all_portfolios() -> List[Dict[str, Any]]:
    """Return all non-deleted portfolios with live member counts via LEFT JOIN."""
    rows = fetch_all(
        """
        SELECT p.id, p.portfolio_name, p.allocated_capacity_kw, p.is_active,
               p.created_by, p.created_at, p.updated_at,
               COUNT(ph.household_id) AS household_count
        FROM portfolios p
        LEFT JOIN portfolio_households ph ON p.id = ph.portfolio_id
        WHERE p.is_deleted = 0
        GROUP BY p.id
        ORDER BY p.updated_at DESC
        """
    )
    return [
        {
            "id": int(r["id"]),
            "portfolio_name": r["portfolio_name"],
            "household_count": int(r["household_count"]),
            "allocated_capacity_kw": _to_float(r["allocated_capacity_kw"], 50.0),
            "is_active": bool(r["is_active"]),
            "created_by": int(r["created_by"]),
            "created_at": _to_iso(r["created_at"]),
            "updated_at": _to_iso(r["updated_at"]),
        }
        for r in rows
    ]


def get_portfolio_by_id(portfolio_id: int) -> Optional[Dict[str, Any]]:
    """Return one non-deleted portfolio with its household_ids list."""
    row = fetch_one("SELECT * FROM portfolios WHERE id = %s AND is_deleted = 0", (portfolio_id,))
    return _hydrate_portfolio(row) if row else None


@cached_read(ttl_sec=300)
def get_active_portfolio() -> Optional[Dict[str, Any]]:
    """Return the active non-deleted portfolio (or most recently updated non-deleted fallback)."""
    row = fetch_one("SELECT * FROM portfolios WHERE is_active = 1 AND is_deleted = 0 ORDER BY updated_at DESC LIMIT 1")
    if row is None:
        row = fetch_one("SELECT * FROM portfolios WHERE is_deleted = 0 ORDER BY updated_at DESC LIMIT 1")
    return _hydrate_portfolio(row) if row else None


def set_active_portfolio(portfolio_id: int) -> bool:
    """Atomically switch which non-deleted portfolio is marked active."""
    if not fetch_one("SELECT id FROM portfolios WHERE id = %s AND is_deleted = 0", (portfolio_id,)):
        return False
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute("UPDATE portfolios SET is_active = 0 WHERE is_deleted = 0")
        cur.execute("UPDATE portfolios SET is_active = 1 WHERE id = %s AND is_deleted = 0", (portfolio_id,))
        conn.commit()
        invalidate_read_cache()
        return True
    except Exception:
        conn.rollback()
        raise
    finally:
        cur.close()
        conn.close()


def delete_portfolio(portfolio_id: int) -> Tuple[bool, Optional[int]]:
    """
    Soft-delete a portfolio (preserving portfolio_households for restore).
    If other non-deleted portfolios remain, activates the most recently updated one.
    Allows deleting the last portfolio (returns fallback_id=None). Idempotent on re-delete.
    """
    row = fetch_one("SELECT id, is_deleted FROM portfolios WHERE id = %s", (portfolio_id,))
    if row is None:
        return False, None
    if int(row["is_deleted"]) == 0:
        execute_write(
            "UPDATE portfolios SET is_deleted = 1, is_active = 0, deleted_at = UTC_TIMESTAMP() WHERE id = %s",
            (portfolio_id,),
        )
    active = fetch_one("SELECT id FROM portfolios WHERE is_active = 1 AND is_deleted = 0 LIMIT 1")
    if active:
        return True, int(active["id"])
    fallback = fetch_one("SELECT id FROM portfolios WHERE is_deleted = 0 ORDER BY updated_at DESC LIMIT 1")
    if fallback:
        fb_id = int(fallback["id"])
        execute_write("UPDATE portfolios SET is_active = 1 WHERE id = %s", (fb_id,))
        return True, fb_id
    return True, None


def restore_portfolio(portfolio_id: int) -> Optional[Dict[str, Any]]:
    """Restore a soft-deleted portfolio with its portfolio_households membership intact."""
    row = fetch_one("SELECT id FROM portfolios WHERE id = %s", (portfolio_id,))
    if row is None:
        return None
    execute_write("UPDATE portfolios SET is_deleted = 0, deleted_at = NULL WHERE id = %s", (portfolio_id,))
    active = fetch_one("SELECT id FROM portfolios WHERE is_active = 1 AND is_deleted = 0 LIMIT 1")
    if not active:
        execute_write("UPDATE portfolios SET is_active = 1 WHERE id = %s", (portfolio_id,))
    return get_portfolio_by_id(portfolio_id)


def create_portfolio(
    name: str, household_ids: List[str], capacity_kw: float = 50.0, created_by: int = 1
) -> Dict[str, Any]:
    """Create a new active portfolio and link its households inside one transaction."""
    now = _utc_now_naive()
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute("UPDATE portfolios SET is_active = 0 WHERE is_deleted = 0")
        cur.execute(
            "INSERT INTO portfolios (portfolio_name, allocated_capacity_kw, is_active, created_by, created_at, updated_at) VALUES (%s, %s, 1, %s, %s, %s)",
            (name, float(capacity_kw), created_by, now, now),
        )
        portfolio_id = int(cur.lastrowid)
        cur.executemany(
            "INSERT INTO portfolio_households (portfolio_id, household_id, added_at) VALUES (%s, %s, %s)",
            [(portfolio_id, hid, now) for hid in household_ids],
        )
        conn.commit()
        invalidate_read_cache()
        return get_portfolio_by_id(portfolio_id) or {}
    except Exception:
        conn.rollback()
        raise
    finally:
        cur.close()
        conn.close()


def update_portfolio(
    portfolio_id: int, name: str, household_ids: List[str], capacity_kw: Optional[float] = None
) -> Optional[Dict[str, Any]]:
    """Update non-deleted portfolio name, capacity, and household membership atomically."""
    existing = fetch_one("SELECT allocated_capacity_kw FROM portfolios WHERE id = %s AND is_deleted = 0", (portfolio_id,))
    if existing is None:
        return None
    final_cap = float(capacity_kw) if capacity_kw is not None else _to_float(existing["allocated_capacity_kw"], 50.0)
    now = _utc_now_naive()
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(
            "UPDATE portfolios SET portfolio_name = %s, allocated_capacity_kw = %s, updated_at = %s WHERE id = %s",
            (name, final_cap, now, portfolio_id),
        )
        cur.execute("DELETE FROM portfolio_households WHERE portfolio_id = %s", (portfolio_id,))
        cur.executemany(
            "INSERT INTO portfolio_households (portfolio_id, household_id, added_at) VALUES (%s, %s, %s)",
            [(portfolio_id, hid, now) for hid in household_ids],
        )
        conn.commit()
        invalidate_read_cache()
        return get_portfolio_by_id(portfolio_id)
    except Exception:
        conn.rollback()
        raise
    finally:
        cur.close()
        conn.close()


# ---------------------------------------------------------------------------
# Portfolio Capacity, Peak Contributors & Household Diurnal Analytics
# ---------------------------------------------------------------------------
def _resolve_portfolio_scope(portfolio_id: Optional[int]) -> Tuple[Optional[Dict[str, Any]], List[str]]:
    """Resolve target portfolio and its household IDs; returns (None, []) when zero portfolios exist."""
    port = get_portfolio_by_id(portfolio_id) if portfolio_id is not None else get_active_portfolio()
    if port is None:
        return None, []
    return port, list(port.get("household_ids") or [])


@cached_read(ttl_sec=300)
def get_portfolio_capacity_adequacy(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """Compute coincident peak (kW), headroom (H = C - P), utilization %, and alert status."""
    port, h_ids = _resolve_portfolio_scope(portfolio_id)
    total_avail = get_total_household_count() or 180
    if port is None or not h_ids:
        return {
            "configured": False,
            "portfolio_id": port["id"] if port else None,
            "portfolio_name": port["portfolio_name"] if port else None,
            "monitored_households": 0,
            "total_available": total_avail,
            "coverage_pct": 0.0,
            "allocated_capacity_kw": port["allocated_capacity_kw"] if port else 0.0,
            "coincident_peak_kw": 0.0,
            "per_hh_peak_avg_kw": 0.0,
            "headroom_kw": 0.0,
            "utilization_pct": 0.0,
            "status": classify_capacity(0.0),
            "thresholds": dict(CAPACITY_THRESHOLDS),
            "status_description": "No active portfolio configured.",
            "alerts": [],
            "measurement_note": "Energy is recorded in 1-hour kWh intervals (1 kWh over 1 h = 1 kW average power).",
        }
    monitored = len(h_ids)
    allocated_cap = port["allocated_capacity_kw"]
    p_name = port["portfolio_name"]

    placeholders = ",".join(["%s"] * len(h_ids))
    row = fetch_one(
        f"SELECT COALESCE(SUM(peak_hour_mean_kwh), 0) AS peak_sum, COALESCE(AVG(peak_hour_mean_kwh), 0) AS peak_avg FROM household_peak_stats WHERE household_id IN ({placeholders})",
        tuple(h_ids),
    )
    coincident_peak = round(_to_float(row["peak_sum"]) if row else 0.0, 2)
    if coincident_peak == 0.0:
        coincident_peak = round(0.7264 * monitored, 2)
    per_hh_avg = round(_to_float(row["peak_avg"]) if row and row["peak_avg"] else (coincident_peak / max(1, monitored)), 3)

    headroom = round(allocated_cap - coincident_peak, 2)
    util_pct = round((coincident_peak / allocated_cap * 100), 1) if allocated_cap > 0 else 100.0
    status = classify_capacity(util_pct)

    alerts: List[Dict[str, str]] = []
    if status == "Over limit":
        desc = f"Over limit - Peak demand ({coincident_peak} kW) exceeds allocated capacity ({allocated_cap} kW) by {abs(headroom)} kW."
        alerts.append({"severity": "Critical", "type": "capacity_exceeded", "message": f"Coincident peak demand ({coincident_peak} kW) exceeds the configured capacity limit of {allocated_cap} kW.", "remedy": "Consider demand response curtailment or expanding allocated microgrid capacity."})
    elif status == "Getting close":
        desc = f"Getting close - Portfolio utilizes {util_pct}% of allocated {allocated_cap} kW capacity."
        alerts.append({"severity": "Warning", "type": "getting_close", "message": f"Peak demand utilization is at {util_pct}%, leaving only {headroom} kW of safety headroom.", "remedy": "Monitor evening ramp-up between 17:00 and 19:00 closely."})
    else:
        desc = f"OK - {headroom} kW headroom remaining ({util_pct}% utilization)."

    return {
        "portfolio_id": port["id"] if port else None, "portfolio_name": p_name,
        "monitored_households": monitored, "total_available": total_avail,
        "coverage_pct": round((monitored / total_avail) * 100, 1),
        "allocated_capacity_kw": allocated_cap, "coincident_peak_kw": coincident_peak,
        "per_hh_peak_avg_kw": per_hh_avg, "headroom_kw": headroom,
        "utilization_pct": util_pct, "status": status, "thresholds": dict(CAPACITY_THRESHOLDS),
        "status_description": desc,
        "alerts": alerts,
        "measurement_note": "Energy is recorded in 1-hour kWh intervals (1 kWh over 1 h = 1 kW average power).",
    }


@cached_read(ttl_sec=300)
def get_portfolio_daily_curve(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """
    Compute the 24-hour historical-average kW profile for the active (or specified) portfolio.

    Aggregation assumption:
      Summing each member household's 2013 mean hourly kWh (from household_hourly_profiles)
      produces an *expected coincident average kW* per clock hour (0..23). Because 1-hour
      energy (kWh) equals average power (kW) over that hour, SUM(mean_kwh) has unit kW.
      This average profile is intentionally distinct from /api/portfolio/capacity's observed
      aggregate peak (coincident_peak_kw, e.g. 44.23 kW for the default 60-home portfolio),
      which sums household peak-window averages and sits higher than the 24h mean curve.
    """
    port, h_ids = _resolve_portfolio_scope(portfolio_id)
    allocated_cap = port["allocated_capacity_kw"] if port else 0.0
    p_name = port["portfolio_name"] if port else None
    hours = list(range(24))
    basis = "average historical profile across all days of 2013 (weekdays and weekends pooled)"
    agg_note = (
        "Computed by summing per-household 2013 hourly mean kWh per clock hour across active portfolio members "
        "(expected coincident average kW per hour; distinct from /api/portfolio/capacity's 17:00-19:00 window mean)."
    )

    if not h_ids:
        return {
            "configured": False,
            "portfolio_id": port["id"] if port else None,
            "portfolio_name": p_name,
            "household_count": 0,
            "allocated_capacity_kw": allocated_cap,
            "hours": hours,
            "kw": [],
            "utilization_pct": [],
            "status": [],
            "thresholds": dict(CAPACITY_THRESHOLDS),
            "peak_hour": None,
            "peak_kw": 0.0,
            "peak_utilization_pct": 0.0,
            "peak_status": classify_capacity(0.0),
            "basis": basis,
            "aggregation_note": agg_note,
        }

    placeholders = ",".join(["%s"] * len(h_ids))
    rows = fetch_all(
        f"""
        SELECT hour, ROUND(SUM(mean_kwh), 3) AS sum_kw, COUNT(DISTINCT household_id) AS hh_cnt
        FROM household_hourly_profiles
        WHERE household_id IN ({placeholders})
        GROUP BY hour
        ORDER BY hour
        """,
        tuple(h_ids),
    )
    by_hour = {int(r["hour"]): _to_float(r["sum_kw"]) for r in rows}
    kw_list = [by_hour.get(h, 0.0) for h in hours]
    util_list = [round((k / allocated_cap * 100), 1) if allocated_cap > 0 else 100.0 for k in kw_list]
    status_list = [classify_capacity(u) for u in util_list]

    max_idx = max(range(24), key=lambda i: kw_list[i]) if kw_list else 0
    peak_kw = kw_list[max_idx] if kw_list else 0.0
    peak_util = util_list[max_idx] if util_list else 0.0

    return {
        "configured": port is not None,
        "portfolio_id": port["id"] if port else None,
        "portfolio_name": p_name,
        "household_count": len(h_ids),
        "allocated_capacity_kw": allocated_cap,
        "hours": hours,
        "kw": kw_list,
        "utilization_pct": util_list,
        "status": status_list,
        "thresholds": dict(CAPACITY_THRESHOLDS),
        "peak_hour": hours[max_idx],
        "peak_kw": peak_kw,
        "peak_utilization_pct": peak_util,
        "peak_status": classify_capacity(peak_util),
        "basis": basis,
        "aggregation_note": agg_note,
    }


@cached_read(ttl_sec=300)
def get_portfolio_peak_contributors(portfolio_id: Optional[int] = None, limit: int = 15) -> Dict[str, Any]:
    """Rank monitored households by evening peak (17:00-19:00) draw via JOIN with households."""
    port, h_ids = _resolve_portfolio_scope(portfolio_id)
    if port is None or not h_ids:
        return {
            "configured": False,
            "portfolio_household_count": 0,
            "portfolio_coincident_peak_kw": 0.0,
            "portfolio_name": port["portfolio_name"] if port else None,
            "total_households": 0,
            "portfolio_peak_kw": 0.0,
            "allocated_capacity_kw": port["allocated_capacity_kw"] if port else 0.0,
            "headroom_kw": 0.0,
            "utilization_pct": 0.0,
            "status": classify_capacity(0.0),
            "thresholds": dict(CAPACITY_THRESHOLDS),
            "contributors": [],
            "top_contributors": [],
            "insights": ["No active portfolio configured."],
        }
    placeholders = ",".join(["%s"] * len(h_ids))
    tot_row = fetch_one(
        f"SELECT COALESCE(SUM(peak_hour_mean_kwh), 0) AS total_peak FROM household_peak_stats WHERE household_id IN ({placeholders})",
        tuple(h_ids),
    )
    total_peak = _to_float(tot_row["total_peak"]) if tot_row else 1.0
    total_peak = total_peak or 1.0

    rows = fetch_all(
        f"""
        SELECT s.household_id, h.acorn_group, h.is_tou,
               s.overall_mean_kwh, s.peak_hour_mean_kwh, s.max_kwh
        FROM household_peak_stats s
        INNER JOIN households h ON s.household_id = h.household_id
        WHERE s.household_id IN ({placeholders})
        ORDER BY s.peak_hour_mean_kwh DESC
        LIMIT %s
        """,
        tuple(h_ids + [limit]),
    )

    contributors = []
    for rank, r in enumerate(rows, 1):
        pk = _to_float(r["peak_hour_mean_kwh"])
        ov = _to_float(r["overall_mean_kwh"])
        contributors.append({
            "rank": rank, "household_id": r["household_id"],
            "acorn_group": r["acorn_group"],
            "tariff": "Dynamic ToU" if int(r["is_tou"]) == 1 else "Standard Flat",
            "peak_draw_kw": round(pk, 3), "overall_mean_kw": round(ov, 3),
            "max_observed_kw": round(_to_float(r["max_kwh"]), 3),
            "peak_to_average_ratio": round(pk / ov, 2) if ov > 0 else 1.0,
            "portfolio_peak_share_pct": round((pk / total_peak) * 100, 2),
        })

    top_share = round(sum(c["portfolio_peak_share_pct"] for c in contributors[:5]), 1)
    insights = (
        [
            f"UK Peak Period (17:00-19:00) drives coincident stress across the {len(h_ids)} portfolio households.",
            f"The top 5 peak-demand households contribute {top_share}% of total portfolio peak demand.",
            f"{contributors[0]['household_id']} is the highest contributor at {contributors[0]['peak_draw_kw']} kW ({contributors[0]['portfolio_peak_share_pct']}%).",
        ]
        if contributors else ["No household statistics available."]
    )
    allocated_cap = port["allocated_capacity_kw"] if port else 50.0
    coincident_peak_kw = round(total_peak, 2)
    headroom_kw = round(allocated_cap - coincident_peak_kw, 2)
    util_pct = round((coincident_peak_kw / allocated_cap * 100), 1) if allocated_cap > 0 else 100.0
    status = classify_capacity(util_pct)

    return {
        "portfolio_household_count": len(h_ids),
        "portfolio_coincident_peak_kw": coincident_peak_kw,
        "portfolio_name": port["portfolio_name"] if port else "All Households",
        "total_households": len(h_ids),
        "portfolio_peak_kw": coincident_peak_kw,
        "allocated_capacity_kw": allocated_cap,
        "headroom_kw": headroom_kw,
        "utilization_pct": util_pct,
        "status": status,
        "thresholds": dict(CAPACITY_THRESHOLDS),
        "contributors": contributors, "top_contributors": contributors, "insights": insights,
    }


@cached_read(ttl_sec=300)
def get_household_demand_profile(household_id: str, portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """Return a single household's 24-hour diurnal curve compared against the active portfolio mean."""
    rows = fetch_all(
        "SELECT hour, mean_kwh, max_kwh FROM household_hourly_profiles WHERE household_id = %s ORDER BY hour",
        (household_id,),
    )
    if not rows:
        return {"found": False, "error": f"Household {household_id} not found."}

    stats_row = fetch_one(
        """
        SELECT s.*, h.acorn_group, h.is_tou
        FROM household_peak_stats s
        INNER JOIN households h ON s.household_id = h.household_id
        WHERE s.household_id = %s
        """,
        (household_id,),
    )
    _, h_ids = _resolve_portfolio_scope(portfolio_id)
    if h_ids:
        placeholders = ",".join(["%s"] * len(h_ids))
        port_rows = fetch_all(
            f"SELECT hour, AVG(mean_kwh) AS port_mean FROM household_hourly_profiles WHERE household_id IN ({placeholders}) GROUP BY hour ORDER BY hour",
            tuple(h_ids),
        )
        port_means = {int(r["hour"]): round(_to_float(r["port_mean"]), 4) for r in port_rows}
    else:
        port_means = {}

    hourly_series = [
        {"hour": int(r["hour"]), "label": f"{int(r['hour']):02d}:00", "household_kwh": round(_to_float(r["mean_kwh"]), 4), "portfolio_avg_kwh": port_means.get(int(r["hour"]), round(_to_float(r["mean_kwh"]), 4)), "is_peak": int(r["hour"]) in (17, 18, 19)}
        for r in rows
    ]
    hh_overall = _to_float(stats_row["overall_mean_kwh"], 0.5) if stats_row else 0.5
    hh_peak = _to_float(stats_row["peak_hour_mean_kwh"], 0.7) if stats_row else 0.7
    hh_max = _to_float(stats_row["max_kwh"], 1.0) if stats_row else 1.0
    port_overall = sum(port_means.values()) / max(1, len(port_means))
    peak_row = max(hourly_series, key=lambda x: x["household_kwh"])

    vs_portfolio = "Higher" if hh_overall > port_overall * 1.15 else "Lower" if hh_overall < port_overall * 0.85 else "Similar"
    is_peak_contrib = hh_peak > hh_overall * 1.4
    vals = [x["household_kwh"] for x in hourly_series]
    demand_pattern = "Variable" if (max(vals) - min(vals)) > hh_overall else "Consistent"
    classifications = [
        f"{vs_portfolio} than Portfolio Average" if vs_portfolio != "Similar" else "Representative Consumption",
        "High Peak Contributor" if is_peak_contrib else "Flat Load Profile",
    ]

    return {
        "found": True, "household_id": household_id,
        "acorn_group": str(stats_row["acorn_group"]) if stats_row else "Unknown",
        "tariff": "Dynamic ToU" if stats_row and int(stats_row["is_tou"]) == 1 else "Standard Flat",
        "stats": {"daily_mean_kwh": round(hh_overall, 4), "peak_hour": peak_row["hour"], "peak_kwh": round(hh_peak, 4), "peak_to_mean_ratio": round(hh_peak / hh_overall, 2) if hh_overall > 0 else 1.0},
        "classification": {"vs_portfolio": vs_portfolio, "is_peak_contributor": is_peak_contrib, "demand_pattern": demand_pattern},
        "overall_mean_kw": round(hh_overall, 3), "peak_hour_mean_kw": round(hh_peak, 3),
        "max_observed_kw": round(hh_max, 3), "portfolio_mean_kw": round(port_overall, 3),
        "classifications": classifications, "hourly_profile": hourly_series,
    }


@cached_read(ttl_sec=300)
def get_portfolio_insights(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """Compute portfolio coverage and scaled evening peak estimate."""
    total_avail = get_total_household_count() or 180
    port, h_ids = _resolve_portfolio_scope(portfolio_id)
    if port is None or not h_ids:
        return {
            "configured": False,
            "monitored_households": 0,
            "total_available": total_avail,
            "coverage_pct": 0.0,
            "per_hh_peak_avg_kwh": 0.0,
            "est_aggregate_peak_kwh": 0.0,
            "per_hh_daily_avg_kwh": 0.0,
            "portfolio_name": port["portfolio_name"] if port else None,
            "insights": ["No active portfolio configured."],
        }
    monitored = len(h_ids)
    coverage_pct = round((monitored / total_avail) * 100, 1)

    agg_row = fetch_one(
        """
        SELECT
            SUM(sum_kwh) / NULLIF(SUM(row_count), 0) AS daily_avg,
            SUM(CASE WHEN is_peak = 1 THEN sum_kwh ELSE 0 END) / NULLIF(SUM(CASE WHEN is_peak = 1 THEN row_count ELSE 0 END), 0) AS peak_avg
        FROM explorer_daily_hourly_agg
        """
    )
    per_hh_peak = round(_to_float(agg_row["peak_avg"]) if agg_row else 0.0, 4)
    per_hh_daily = round(_to_float(agg_row["daily_avg"]) if agg_row else 0.0, 4)
    est_peak = round(per_hh_peak * monitored, 2)

    return {
        "configured": True,
        "monitored_households": monitored, "total_available": total_avail,
        "coverage_pct": coverage_pct, "per_hh_peak_avg_kwh": per_hh_peak,
        "est_aggregate_peak_kwh": est_peak, "per_hh_daily_avg_kwh": per_hh_daily,
        "portfolio_name": port["portfolio_name"],
        "insights": [
            f"Portfolio covers {monitored} of {total_avail} available households ({coverage_pct}%).",
            f"Per-household peak-period average: {per_hh_peak} kWh (UK peak 17:00-19:00).",
            f"Estimated aggregate portfolio peak: {est_peak} kWh across {monitored} households.",
            f"Per-household overall mean consumption: {per_hh_daily} kWh/hour.",
        ],
    }


@cached_read(ttl_sec=300)
def generate_capacity_planning_report(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """Compile capacity adequacy, top peak contributors, and 5 latest non-deleted scenario runs."""
    adequacy = get_portfolio_capacity_adequacy(portfolio_id)
    contributors = get_portfolio_peak_contributors(portfolio_id, limit=10)
    runs = fetch_all("SELECT * FROM scenario_runs WHERE is_deleted = 0 ORDER BY id DESC LIMIT 5")
    recent_scenarios = [
        {
            "name": r["scenario_name"], "type": r["scenario_type"],
            "baseline_kwh": round(_to_float(r["baseline_prediction"]), 3),
            "scenario_kwh": round(_to_float(r["scenario_prediction"]), 3),
            "delta_pct": round(_to_float(r["percentage_difference"]), 1),
            "is_illustrative": bool(r["is_festival_adjustment"]),
        }
        for r in runs
    ]
    return {
        "configured": adequacy.get("configured", True),
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "status": adequacy["status"],
        "thresholds": dict(CAPACITY_THRESHOLDS),
        "portfolio": adequacy, "peak_analysis": contributors, "recent_scenarios": recent_scenarios,
        "methodology": {
            "dataset": "London Smart Meter Trial (180 residential households, 2013)",
            "interval": "Hourly energy observations (kWh) treated as average power (kW) over the 1-hour interval",
            "peak_definition": "UK local clock hours 17:00-19:00 (5:00-8:00 PM)",
            "coincident_aggregation": "Calculated by summing simultaneous demands at identical clock timestamps, preventing non-coincident peak inflation",
        },
    }


# ---------------------------------------------------------------------------
# Scenario Simulation Persistence (Normalized 3-table design)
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
    created_by: int = 1,
) -> int:
    """Persist a scenario run across scenario_runs, scenario_parameters, and scenario_result_metrics."""
    abs_diff = round(scenario_prediction - baseline_prediction, 4)
    pct_diff = round((abs_diff / baseline_prediction * 100), 2) if baseline_prediction != 0 else 0.0
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO scenario_runs (
                portfolio_id, created_by, scenario_name, scenario_type,
                baseline_prediction, scenario_prediction, absolute_difference,
                percentage_difference, is_peak_period, is_festival_adjustment,
                festival_note, created_at
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                portfolio_id, created_by, scenario_name, scenario_type,
                float(baseline_prediction), float(scenario_prediction),
                abs_diff, pct_diff, 1 if is_peak_period else 0,
                1 if is_festival_adjustment else 0, festival_note, _utc_now_naive(),
            ),
        )
        run_id = int(cur.lastrowid)
        p = scenario_parameters
        cur.execute(
            """
            INSERT INTO scenario_parameters (
                run_id, temp, apparent_temp, humidity, is_weekend, holiday,
                festival_name, festival_adjustment_pct, baseline_kwh,
                current_capacity_kw, alternative_capacity_kw, demand_reduction_pct,
                current_households, additional_households, total_households
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                run_id, p.get("temp"), p.get("apparent_temp"), p.get("humidity"),
                p.get("is_weekend"), p.get("holiday"), p.get("festival_name"),
                p.get("festival_adjustment_pct"), p.get("baseline_kwh"),
                p.get("current_capacity_kw"), p.get("alternative_capacity_kw"),
                p.get("demand_reduction_pct"), p.get("current_households"),
                p.get("additional_households"), p.get("total_households"),
            ),
        )
        m = result_metadata
        cur.execute(
            """
            INSERT INTO scenario_result_metrics (
                run_id, target_hour, dayofweek, price_band, acorn_group,
                effective_capacity_kw, scenario_utilization_pct, scenario_headroom_kw
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                run_id, int(m["hour"]), int(m["dayofweek"]), str(m["price_band"]),
                str(m["acorn_group"]), float(m["effective_capacity_kw"]),
                float(m["scenario_utilization_pct"]), float(m["scenario_headroom_kw"]),
            ),
        )
        conn.commit()
        invalidate_read_cache()
        return run_id
    except Exception:
        conn.rollback()
        raise
    finally:
        cur.close()
        conn.close()


def _extract_non_null_params(r: Dict[str, Any]) -> Dict[str, Any]:
    """Reconstruct scenario_parameters dict from typed columns (omitting NULLs)."""
    keys = [
        "temp", "apparent_temp", "humidity", "is_weekend", "holiday",
        "festival_name", "festival_adjustment_pct", "baseline_kwh",
        "current_capacity_kw", "alternative_capacity_kw", "demand_reduction_pct",
        "current_households", "additional_households", "total_households",
    ]
    out: Dict[str, Any] = {}
    for k in keys:
        val = r.get(k)
        if val is not None:
            out[k] = float(val) if isinstance(val, Decimal) else val
    return out


def get_scenario_history(limit: int = 50, offset: int = 0) -> Dict[str, Any]:
    """Return paginated non-deleted scenario runs joined with typed parameters, result metrics, and portfolio label."""
    total = int(fetch_one("SELECT COUNT(*) AS cnt FROM scenario_runs WHERE is_deleted = 0")["cnt"])
    rows = fetch_all(
        """
        SELECT sr.*,
               p.portfolio_name AS joined_portfolio_name,
               p.is_deleted AS portfolio_is_deleted,
               (SELECT COUNT(*) FROM portfolio_households ph WHERE ph.portfolio_id = sr.portfolio_id) AS portfolio_hh_count,
               sp.temp, sp.apparent_temp, sp.humidity, sp.is_weekend, sp.holiday,
               sp.festival_name, sp.festival_adjustment_pct, sp.baseline_kwh,
               sp.current_capacity_kw, sp.alternative_capacity_kw, sp.demand_reduction_pct,
               sp.current_households, sp.additional_households, sp.total_households,
               srm.target_hour, srm.dayofweek, srm.price_band, srm.acorn_group,
               srm.effective_capacity_kw, srm.scenario_utilization_pct, srm.scenario_headroom_kw
        FROM scenario_runs sr
        LEFT JOIN portfolios p ON sr.portfolio_id = p.id
        LEFT JOIN scenario_parameters sp ON sr.id = sp.run_id
        LEFT JOIN scenario_result_metrics srm ON sr.id = srm.run_id
        WHERE sr.is_deleted = 0
        ORDER BY sr.id DESC
        LIMIT %s OFFSET %s
        """,
        (limit, offset),
    )
    records = []
    for r in rows:
        util_pct = _to_float(r["scenario_utilization_pct"], 0.0)
        status = classify_capacity(util_pct)
        if r["portfolio_id"] is None:
            port_label = "Unknown portfolio"
        elif r["portfolio_is_deleted"] is None or int(r["portfolio_is_deleted"]) == 1:
            port_label = "Portfolio deleted (restorable)"
        else:
            port_label = r["joined_portfolio_name"]
        base_pred = round(_to_float(r["baseline_prediction"]), 4)
        scen_pred = round(_to_float(r["scenario_prediction"]), 4)
        hh_count = (
            int(r["current_households"])
            if r["current_households"] is not None
            else (int(r["portfolio_hh_count"]) if r["portfolio_hh_count"] else 60)
        )
        base_group_kw = round(base_pred * hh_count, 2)
        scen_group_kw = round(scen_pred * hh_count, 2)
        group_diff_kw = round(scen_group_kw - base_group_kw, 2)
        records.append({
            "id": int(r["id"]),
            "portfolio_id": r["portfolio_id"],
            "portfolio_name": port_label,
            "created_by": int(r["created_by"]),
            "scenario_name": r["scenario_name"],
            "scenario_type": r["scenario_type"],
            "baseline_prediction": base_pred,
            "scenario_prediction": scen_pred,
            "absolute_difference": round(_to_float(r["absolute_difference"]), 4),
            "percentage_difference": round(_to_float(r["percentage_difference"]), 2),
            "household_count": hh_count,
            "baseline_group_kw": base_group_kw,
            "scenario_group_kw": scen_group_kw,
            "group_difference_kw": group_diff_kw,
            "is_peak_period": bool(r["is_peak_period"]),
            "is_festival_adjustment": bool(r["is_festival_adjustment"]),
            "festival_note": r["festival_note"],
            "status": status,
            "thresholds": dict(CAPACITY_THRESHOLDS),
            "scenario_parameters": _extract_non_null_params(r),
            "result_metadata": {
                "hour": int(r["target_hour"]) if r["target_hour"] is not None else 18,
                "dayofweek": int(r["dayofweek"]) if r["dayofweek"] is not None else 2,
                "price_band": r["price_band"] or "Flat",
                "acorn_group": r["acorn_group"] or "Comfortable",
                "effective_capacity_kw": _to_float(r["effective_capacity_kw"], 50.0),
                "scenario_utilization_pct": util_pct,
                "scenario_headroom_kw": _to_float(r["scenario_headroom_kw"], 0.0),
                "status": status,
                "thresholds": dict(CAPACITY_THRESHOLDS),
            },
            "created_at": _to_iso(r["created_at"]),
        })
    return {"total": total, "records": records}


def delete_scenario_run(run_id: int) -> bool:
    """Soft-delete a scenario run (idempotent); parameters and metrics stay intact for restore."""
    row = fetch_one("SELECT id, is_deleted FROM scenario_runs WHERE id = %s", (run_id,))
    if row is None:
        return False
    if int(row["is_deleted"]) == 0:
        execute_write(
            "UPDATE scenario_runs SET is_deleted = 1, deleted_at = UTC_TIMESTAMP() WHERE id = %s",
            (run_id,),
        )
    return True


def restore_scenario_run(run_id: int) -> bool:
    """Restore a soft-deleted scenario run."""
    row = fetch_one("SELECT id FROM scenario_runs WHERE id = %s", (run_id,))
    if row is None:
        return False
    execute_write("UPDATE scenario_runs SET is_deleted = 0, deleted_at = NULL WHERE id = %s", (run_id,))
    return True


def purge_soft_deleted(older_than_days: int = 30) -> Dict[str, int]:
    """Permanently purge soft-deleted records older than `older_than_days` days."""
    pred_del, _ = execute_write(
        "DELETE FROM prediction_history WHERE is_deleted = 1 AND deleted_at <= UTC_TIMESTAMP() - INTERVAL %s DAY",
        (int(older_than_days),),
    )
    port_del, _ = execute_write(
        "DELETE FROM portfolios WHERE is_deleted = 1 AND deleted_at <= UTC_TIMESTAMP() - INTERVAL %s DAY",
        (int(older_than_days),),
    )
    scen_del, _ = execute_write(
        "DELETE FROM scenario_runs WHERE is_deleted = 1 AND deleted_at <= UTC_TIMESTAMP() - INTERVAL %s DAY",
        (int(older_than_days),),
    )
    return {
        "prediction_history": int(pred_del),
        "portfolios": int(port_del),
        "scenario_runs": int(scen_del),
    }


@cached_read(ttl_sec=120)
def list_recently_deleted(limit: int = 20) -> Dict[str, Any]:
    """Return recently soft-deleted predictions, clear batches, portfolios, and scenario runs."""
    pred_rows = fetch_all(
        """
        SELECT id, predicted_kwh, actual_kwh, created_at, deleted_at
        FROM prediction_history
        WHERE is_deleted = 1 AND delete_batch_id IS NULL
        ORDER BY deleted_at DESC, id DESC
        LIMIT %s
        """,
        (limit,),
    )
    batch_rows = fetch_all(
        """
        SELECT delete_batch_id AS batch_id, COUNT(*) AS item_count, MAX(deleted_at) AS deleted_at
        FROM prediction_history
        WHERE is_deleted = 1 AND delete_batch_id IS NOT NULL
        GROUP BY delete_batch_id
        ORDER BY deleted_at DESC
        LIMIT %s
        """,
        (limit,),
    )
    port_rows = fetch_all(
        """
        SELECT p.id, p.portfolio_name, p.allocated_capacity_kw, p.deleted_at,
               COUNT(ph.household_id) AS household_count
        FROM portfolios p
        LEFT JOIN portfolio_households ph ON p.id = ph.portfolio_id
        WHERE p.is_deleted = 1
        GROUP BY p.id, p.portfolio_name, p.allocated_capacity_kw, p.deleted_at
        ORDER BY p.deleted_at DESC, p.id DESC
        LIMIT %s
        """,
        (limit,),
    )
    scen_rows = fetch_all(
        """
        SELECT id, scenario_name, scenario_type, baseline_prediction, scenario_prediction, deleted_at
        FROM scenario_runs
        WHERE is_deleted = 1
        ORDER BY deleted_at DESC, id DESC
        LIMIT %s
        """,
        (limit,),
    )
    return {
        "predictions": [
            {
                "id": int(r["id"]),
                "predicted_kwh": round(_to_float(r["predicted_kwh"]), 4),
                "actual_kwh": round(_to_float(r["actual_kwh"]), 4) if r["actual_kwh"] is not None else None,
                "created_at": _to_iso(r["created_at"]),
                "deleted_at": _to_iso(r["deleted_at"]),
            }
            for r in pred_rows
        ],
        "prediction_batches": [
            {
                "batch_id": str(r["batch_id"]),
                "count": int(r["item_count"]),
                "deleted_at": _to_iso(r["deleted_at"]),
            }
            for r in batch_rows
        ],
        "portfolios": [
            {
                "id": int(r["id"]),
                "portfolio_name": str(r["portfolio_name"]),
                "allocated_capacity_kw": round(_to_float(r["allocated_capacity_kw"]), 1),
                "household_count": int(r["household_count"]),
                "deleted_at": _to_iso(r["deleted_at"]),
            }
            for r in port_rows
        ],
        "scenarios": [
            {
                "id": int(r["id"]),
                "scenario_name": str(r["scenario_name"]),
                "scenario_type": str(r["scenario_type"]),
                "baseline_prediction": round(_to_float(r["baseline_prediction"]), 4),
                "scenario_prediction": round(_to_float(r["scenario_prediction"]), 4),
                "deleted_at": _to_iso(r["deleted_at"]),
            }
            for r in scen_rows
        ],
    }


@cached_read(ttl_sec=300)
def get_dashboard_summary(portfolio_id: Optional[int] = None) -> Dict[str, Any]:
    """
    Consolidated dashboard summary endpoint payload.
    Combines overview telemetry, portfolio capacity adequacy (coincident peak),
    forecast accuracy benchmarks, and latest stored prediction in one cached call.
    """
    overview = get_analytics_snapshot("overview")
    model_insights = get_analytics_snapshot("model_insights")
    capacity = get_portfolio_capacity_adequacy(portfolio_id)
    portfolio_insights = get_portfolio_insights(portfolio_id)
    total_houses = get_total_household_count()

    agg_row = fetch_one(
        "SELECT COALESCE(SUM(sum_kwh), 0) AS total_kwh, SUM(sum_kwh)/NULLIF(SUM(row_count), 0) AS avg_kwh FROM explorer_daily_hourly_agg"
    )
    total_consumption_kwh = round(_to_float(agg_row["total_kwh"]) if agg_row else 0.0, 2)
    avg_consumption_kwh = round(
        _to_float(agg_row["avg_kwh"]) if agg_row and agg_row["avg_kwh"] is not None else 0.0, 4
    )

    latest_pred_row = fetch_one(
        """
        SELECT id, predicted_kwh, raw_model_prediction, is_peak_period, model_used, created_at
        FROM prediction_history
        WHERE is_deleted = 0
        ORDER BY id DESC
        LIMIT 1
        """
    )
    if latest_pred_row:
        latest_predicted_demand = {
            "source": "prediction_history",
            "prediction_id": int(latest_pred_row["id"]),
            "predicted_kwh": round(_to_float(latest_pred_row["predicted_kwh"]), 4),
            "is_peak_period": bool(latest_pred_row["is_peak_period"]),
            "model_used": str(latest_pred_row["model_used"]),
            "created_at": _to_iso(latest_pred_row["created_at"]),
        }
    elif overview and overview.get("kpis"):
        kpis = overview["kpis"]
        latest_predicted_demand = {
            "source": "overview_snapshot",
            "prediction_id": None,
            "predicted_kwh": round(_to_float(kpis.get("next_hour_forecast_kwh")), 4),
            "is_peak_period": False,
            "model_used": "LightGBM",
            "created_at": str(kpis.get("next_hour_timestamp") or ""),
        }
    else:
        latest_predicted_demand = None

    test_bench = (model_insights or {}).get("test_benchmark") or []
    calibrated = next(
        (r for r in test_bench if "calibrated" in str(r.get("model", "")).lower() or "hour calibration" in str(r.get("model", "")).lower()),
        None,
    )
    naive = next((r for r in test_bench if "last week" in str(r.get("model", "")).lower()), None)
    peak_wape = round(_to_float(calibrated["peak_wape"], 5.74), 2) if calibrated and calibrated.get("peak_wape") is not None else 5.74
    naive_wape = round(_to_float(naive["peak_wape"], 6.26), 2) if naive and naive.get("peak_wape") is not None else 6.26
    accuracy_pct = round(100.0 - peak_wape, 2)

    return {
        "total_houses": total_houses,
        "monitored_households": capacity.get("monitored_households", 0),
        "total_electricity_consumption_kwh": total_consumption_kwh,
        "average_consumption_kwh": avg_consumption_kwh,
        "community_peak_demand_kw": capacity.get("coincident_peak_kw", 0.0),
        "allocated_capacity_kw": capacity.get("allocated_capacity_kw", 0.0),
        "headroom_kw": capacity.get("headroom_kw", 0.0),
        "utilization_pct": capacity.get("utilization_pct", 0.0),
        "capacity_status": capacity.get("status", "OK"),
        "latest_predicted_demand": latest_predicted_demand,
        "forecast_accuracy": {
            "peak_wape": peak_wape,
            "naive_wape": naive_wape,
            "accuracy_pct": accuracy_pct,
        },
        "capacity": capacity,
        "portfolio_insights": portfolio_insights,
        "overview": overview,
    }

