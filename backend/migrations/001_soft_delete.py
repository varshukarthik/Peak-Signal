"""
Idempotent Migration 001: Soft-Delete Columns & Indexes
Uses information_schema checks because MySQL 8 does not support
ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import db  # noqa: E402


def _column_exists(table_name: str, column_name: str) -> bool:
    row = db.fetch_one(
        """
        SELECT COUNT(*) AS cnt
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s AND COLUMN_NAME = %s
        """,
        (table_name, column_name),
    )
    return bool(row and int(row["cnt"]) > 0)


def _index_exists(table_name: str, index_name: str) -> bool:
    row = db.fetch_one(
        """
        SELECT COUNT(*) AS cnt
        FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s AND INDEX_NAME = %s
        """,
        (table_name, index_name),
    )
    return bool(row and int(row["cnt"]) > 0)


def run_migration() -> None:
    column_specs = [
        ("prediction_history", "is_deleted", "TINYINT(1) NOT NULL DEFAULT 0"),
        ("prediction_history", "deleted_at", "DATETIME NULL"),
        ("prediction_history", "delete_batch_id", "VARCHAR(64) NULL"),
        ("portfolios", "is_deleted", "TINYINT(1) NOT NULL DEFAULT 0"),
        ("portfolios", "deleted_at", "DATETIME NULL"),
        ("scenario_runs", "is_deleted", "TINYINT(1) NOT NULL DEFAULT 0"),
        ("scenario_runs", "deleted_at", "DATETIME NULL"),
    ]
    for table, col, ddl in column_specs:
        if not _column_exists(table, col):
            db.execute_write(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}")
            print(f"[migration 001] Added {table}.{col}")
        else:
            print(f"[migration 001] Column {table}.{col} already exists (skipped)")

    index_specs = [
        ("prediction_history", "idx_pred_deleted", "(is_deleted, deleted_at)"),
        ("prediction_history", "idx_pred_batch", "(delete_batch_id)"),
        ("portfolios", "idx_port_deleted", "(is_deleted, deleted_at)"),
        ("scenario_runs", "idx_scen_deleted", "(is_deleted, deleted_at)"),
    ]
    for table, idx, cols in index_specs:
        if not _index_exists(table, idx):
            db.execute_write(f"CREATE INDEX {idx} ON {table}{cols}")
            print(f"[migration 001] Created index {idx} on {table}")
        else:
            print(f"[migration 001] Index {idx} on {table} already exists (skipped)")


if __name__ == "__main__":
    run_migration()
