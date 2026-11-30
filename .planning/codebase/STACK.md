# Technology Stack

**Analysis Date:** 2026-11-30

## Languages

- **Python** — ML training pipeline (`train_model.py`), FastAPI inference server (`main.py`), SQLite analytics cache (`backend_analytics.py`), exploratory notebook (`notebooks/PeakSignal_final_end_to_end.ipynb`).
- **TypeScript (`~7.0.2`)** — Strict bundler-mode frontend application (`frontend/src/`).
- **SQL (SQLite)** — Pre-aggregated historical analytics and prediction history persistence (`peaksignal.db`).
- **HTML / CSS** — Minimal shell (`frontend/index.html`) + Tailwind CSS v4 (`frontend/src/index.css`).

## Runtime & Build Tools

- **Backend ASGI Server:** FastAPI (`>=0.100.0`) + Uvicorn (`uvicorn[standard]>=0.23.0`) + Pydantic (`>=2.0.0`).
- **Frontend Bundler:** Vite `^8.3.6` with `@vitejs/plugin-react` `^6.1.2` and `@tailwindcss/vite` `^4.3.5`.
- **Linter / Typecheck:** `oxlint` `^1.90.0` (`npm run lint`) and `tsc -b` (`npm run build`).
- **Package Managers:** `pip` (`requirements.txt`) for Python; `npm` (`frontend/package-lock.json`) for frontend.

## Frameworks & Core Libraries

### Backend & ML (`requirements.txt`)
- `lightgbm>=4.0.0` — `LGBMRegressor` (`n_estimators=200`, `learning_rate=0.05`, `num_leaves=31`, `min_child_samples=50`, `random_state=42`)
- `scikit-learn>=1.3.0` — `Pipeline`, `ColumnTransformer`, `StandardScaler`, `OneHotEncoder`
- `pandas>=2.0.0`, `numpy>=1.24.0`, `scipy>=1.10.0` — Time-series lag engineering and evaluation metrics
- `joblib>=1.3.0` — Serialization of `best_model_pipeline.pkl`
- `tzdata` — Windows timezone database for `Europe/London` localization
- `matplotlib>=3.7.0`, `seaborn>=0.12.0` — Notebook plotting

### Frontend (`frontend/package.json`)
- `react` `^19.3.1`, `react-dom` `^19.3.1`
- `react-router-dom` `^7.18.7` — Client-side routing across 9 pages
- `recharts` `^3.11.1` — Line, Area, Bar, and Scatter visualizations
- `framer-motion` `^14.14.0` — Card entrance transitions
- `lucide-react` `^1.79.0` — UI iconography
- `axios` `^1.21.1` — REST client (`frontend/src/services/api.ts`)
- `tailwindcss` `^4.3.5` — Utility styling

## Configuration Files

- `frontend/tsconfig.json`, `frontend/tsconfig.app.json`, `frontend/tsconfig.node.json` — TypeScript strict compiler settings (`verbatimModuleSyntax`, `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`).
- `frontend/.oxlintrc.json` — React, TypeScript, and Oxc lint rules.
- `frontend/vite.config.ts` — Vite + React + Tailwind v4 plugin configuration.
- `frontend/.env`, `frontend/.env.example` — `VITE_API_BASE_URL` configuration.
