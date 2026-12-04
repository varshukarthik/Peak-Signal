"""Standalone CLI to permanently purge soft-deleted PeakSignal records."""

import argparse
import json
import db


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Permanently purge soft-deleted PeakSignal records older than N days."
    )
    parser.add_argument(
        "--days",
        type=int,
        default=30,
        help="Purge rows soft-deleted more than this many days ago (default: 30).",
    )
    args = parser.parse_args()
    if args.days < 0:
        raise SystemExit("--days must be >= 0")

    counts = db.purge_soft_deleted(older_than_days=args.days)
    print(json.dumps({"older_than_days": args.days, "purged_counts": counts}, indent=2))


if __name__ == "__main__":
    main()
