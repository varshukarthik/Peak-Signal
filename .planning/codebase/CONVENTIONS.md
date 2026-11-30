# Coding Conventions & Patterns

**Analysis Date:** 2026-11-30

## Frontend Conventions (`frontend/src/`)

- **TypeScript Strictness:** `verbatimModuleSyntax: true` requires explicit `import type { ... }` for types. `noUnusedLocals`, `noUnusedParameters`, and `erasableSyntaxOnly` are enabled in `tsconfig.app.json`.
- **Linting:** Oxlint enforces `react/rules-of-hooks` (`error`) and `react/only-export-components` (`warn`).
- **Component Style:** Functional React components (`React.FC<Props>`), named exports (`export const PageName: React.FC = ...`), prop destructuring with defaults.
- **Data Fetching Pattern:** Local `loading`, `error`, and `data` state per page inside `useEffect` triggered by `[refreshTick]` from `useOutletContext`, with `extractApiError(err)` formatting Axios failures into `<ErrorState />`.
- **Visual Theme Tokens (Hardcoded Hex Palette):**
  - Canvas background: `#0B1220`
  - Sidebar / secondary surface: `#101A2B`
  - Card container: `#142238` (`border-slate-800/80`, `rounded-xl`, `p-5`)
  - Primary text: `#F8FAFC`; Muted text: `#94A3B8`
  - Accents: Primary Blue `#3B82F6`, Cyan `#22D3EE`, Green `#22C55E`, Amber `#F59E0B`, Red `#EF4444`
  - Typography: `Inter` for UI prose, `JetBrains Mono` (`.font-mono`) for kWh values, timestamps, and metrics.

## Backend Conventions (`main.py`, `backend_analytics.py`, `train_model.py`)

- **Schemas:** Pydantic v2 `BaseModel` with `Field(..., ge=..., le=..., description=...)` constraints on `DemandPredictionInput`.
- **SQLite Access:** Short-lived per-operation `sqlite3.connect(DB_PATH)` connections with `sqlite3.Row` factory and `try/finally: conn.close()` cleanup; parameterized SQL queries (`?` placeholders).
- **Datetime Handling:** Raw dataset timestamps are UTC; UK local clock features (`hour`, `dayofweek`, `is_weekend`) are derived via `.dt.tz_localize('UTC').dt.tz_convert('Europe/London')`.
