# PeakSignal

## What This Is

PeakSignal is a full-stack residential electricity demand forecasting and energy intelligence platform built on the 2013 London Smart Meter Trial dataset (180 households, 1,576,800 hourly observations). It serves calibrated LightGBM 1-hour-ahead demand predictions (`kWh`) via a FastAPI + SQLite backend (`main.py`, `backend_analytics.py`) and visualizes forecasts, historical patterns, peak-load thresholds, what-if scenarios, and prediction logs in a 9-page React + TypeScript dashboard (`frontend/`).

## Core Value

Provide accurate, calibrated short-term residential electricity demand forecasts and clear peak-load intelligence (`17:00–19:00` UK clock) through an intuitive, reliable web dashboard backed by reproducible ML pipelines.

## Current State (Brownfield Baseline)

- **ML & Backend:** `train_model.py`, `best_model_pipeline.pkl`, `main.py`, and `backend_analytics.py` are implemented and functional. Recent fixes resolved the root `hourly_2013_final.csv` path mismatch, added missing FastAPI/Uvicorn/Pydantic/`tzdata` entries to `requirements.txt`, and removed the unused `avg_4week` ghost feature from `train_model.py`.
- **Frontend:** 9-page React 19 + Vite 8 + TypeScript 7 + Tailwind CSS v4 + Recharts SPA (`frontend/src/`).
- **Tooling & Loopholes:** Known issues across backend, ML, security, and frontend are cataloged in `LOOPHOLES.md` (18 pending items). Impeccable design skills exist in `.agent/` in legacy/flat format (`frontend-design.md` + 17 `.agent/workflows/*.md` files) and need restructuring to work seamlessly with GSD and Antigravity.

## Milestone v1.0 Goal: UI/UX Polish & Frontend Cleanup

1. Fix the Impeccable skill/workflow setup so `frontend-design` and design workflows (`audit`, `critique`, `polish`, `teach-impeccable`, etc.) work cleanly as workspace skills.
2. Fix frontend UX bugs, state/validation gaps, and misleading/hardcoded labels documented in `LOOPHOLES.md`.
3. Polish visual hierarchy, accessibility, responsive behavior, and interactive feedback across the 9 dashboard pages.

## Constraints

- **API Contract Stability:** Preserve the 14-feature `DemandPredictionInput` schema in `main.py` and `best_model_pipeline.pkl` unless explicitly expanded in a future milestone.
- **Zero-Leakage Modeling:** Keep strict chronological splits (Jan–Sep train, Oct validation calibration, Nov–Dec test) intact.
- **Tech Stack:** React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Framer Motion, Lucide React on frontend; FastAPI + SQLite (`peaksignal.db`) on backend.
- **Local Skills:** GSD skills are vendored in `.agents/skills/` for collaborator portability alongside `.planning/`.

## Key Decisions

| Decision | Rationale | Outcome |
| :--- | :--- | :--- |
| Keep 14-feature LightGBM contract (remove unused `avg_4week`) | Preserves exact `R² = 0.6024` / `Peak WAPE = 5.74%` without breaking API/UI or adding 28-day cold start | ✓ Good |
| Vendor GSD skills in `.agents/skills/` + track `.planning/` | Enables any collaborator to run GSD workflows directly in this repo | — Active |
| Focus Milestone v1.0 on UI/UX polish, frontend fixes, and Impeccable setup | User-selected scope for initial GSD milestone | — Active |

---
*Last updated: 2026-11-30 after GSD onboarding*
