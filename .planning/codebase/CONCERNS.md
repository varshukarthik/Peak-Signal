# Codebase Concerns & Known Loopholes

**Analysis Date:** 2026-11-30
**Full Log:** `LOOPHOLES.md` (18 pending items across Backend, ML, Security, Frontend, and Repo Hygiene)

## Priority Concerns for Milestone v1.0 (UI/UX & Frontend + Tooling)

1. **Impeccable Skill Discovery Broken (`.agent/`):**
   - `.agent/skills/frontend-design.md` is a flat file rather than `<skill>/SKILL.md`, so Antigravity does not auto-discover it.
   - 7 `reference/*.md` documents linked from `frontend-design.md` do not exist in `.agent/skills/`.
   - 17 `.agent/workflows/*.md` files use the deprecated legacy workflow structure.
   - `teach-impeccable` has not been run yet (and its template references `notify_user` / `task.md`).

2. **Frontend Bugs & Data Consistency (`frontend/src/`):**
   - `PredictionHistoryPage.tsx`: `Clear All` wipes SQLite without confirmation; `handleSaveActual` saves `0` if input is cleared (`Number("") === 0`); mutations lack `try/catch`; `search` omitted from `useEffect` deps.
   - `PeakLoadPage.tsx`: Slider ranges allow `critical <= elevated`, displaying inverted values while silently clamping in the API request.
   - `WhatIfSimulatorPage.tsx`: `original` baseline state is frozen (setter discarded); `is_tou` and `price_band` can be set to invalid combinations (also true on `LiveForecastPage.tsx`).
   - `utils/export.ts`: `downloadCsv()` omits UTF-8 BOM (`\uFEFF`), breaking non-ASCII chars (`°C`, `–`) in Windows Excel.
   - `AboutPage.tsx`, `OverviewPage.tsx`, `ReportsPage.tsx`: Hardcoded outdated path (`data/processed/hourly_2013_final.csv`), hardcoded `"180"` households, hardcoded `"9 rows"`, and live-sounding `"Hour-over-hour forecasted shift"` label over static Dec 2013 test data.
   - `DashboardLayout.tsx`: `/health` polls every 30s indefinitely without backoff or tab-visibility pausing.

## Deferred Backend / ML / Security Concerns (Tracked in `LOOPHOLES.md`)

- `backend_analytics.py`: Cold-start race condition in `seed_from_csv()`, unescaped SQLite `LIKE` wildcards, hardcoded `VALIDATION_LEADERBOARD` / `TEST_BENCHMARK`, UTC vs UK local hour drift in BST, 90-day Explorer downsampling without notice.
- `main.py`: Unbounded/non-vectorized `/predict/batch`, no rate limiting or auth on `DELETE /predictions/history`, CORS wildcard with `allow_credentials=True`.
- `.gitignore`: Root `.gitignore` still ignores `data/processed/hourly_2013_final.csv` instead of `hourly_2013_final.csv`; `frontend/.env` is not gitignored.
