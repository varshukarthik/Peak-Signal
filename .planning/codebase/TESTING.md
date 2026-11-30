# Testing & Verification Status

**Analysis Date:** 2026-11-30

## Current Automated Coverage

- **Backend Unit / Integration Tests:** None present (`pytest` or `unittest` suite does not exist in the repository).
- **Frontend Unit / Component / E2E Tests:** None present (no Vitest, Jest, or Playwright setup in `frontend/package.json`).

## Available Verification Checks

### Frontend
- **Lint:** `cd frontend && npm run lint` (runs `oxlint`)
- **Typecheck + Production Build:** `cd frontend && npm run build` (runs `tsc -b && vite build`)

### Backend & ML
- **Syntax check:** `python -m py_compile main.py backend_analytics.py train_model.py`
- **Model Training & Smoke Inference:** `python train_model.py` (fits pipeline and runs a 1-row verification inference check at the end)
- **API Liveness:** `uvicorn main:app --port 8000` followed by `GET /health`

## Gaps Identified

- No automated regression tests for FastAPI endpoints (`/predict`, `/predict/batch`, `/analytics/*`, `/predictions/history`).
- No automated frontend tests for form validation, threshold edge cases, CSV export formatting, or API error states.
- Validation gap targeted in Phase 3: verify `npm run lint` and `npm run build` plus interactive browser verification of all 9 pages.
