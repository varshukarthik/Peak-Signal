# Requirements — Milestone v1.0: UI/UX Polish & Frontend Cleanup

**Defined:** 2026-11-30
**Core Value:** Clean, accurate, and visually polished energy intelligence dashboard with working Impeccable design tooling.

## v1.0 Requirements

### Impeccable Tooling & Design Foundation

- [ ] **IMP-01**: Restructure `.agent/skills/frontend-design.md` into standard `SKILL.md` skill directory format (`.agents/skills/frontend-design/SKILL.md` or `.agent/skills/frontend-design/SKILL.md`) so Antigravity discovers it automatically.
- [ ] **IMP-02**: Migrate the 17 legacy `.agent/workflows/*.md` files into modern `SKILL.md` skill folders and safely archive legacy files as `.md.bak`.
- [ ] **IMP-03**: Run `/teach-impeccable` to capture PeakSignal's brand, audience, dark-theme energy telemetry direction, and accessibility requirements as persistent design context.

### Frontend Bug & Consistency Fixes (from `LOOPHOLES.md`)

- [ ] **FE-01**: Add explicit confirmation dialog before destructive `Clear All` (and optionally delete) actions in `PredictionHistoryPage.tsx`.
- [ ] **FE-02**: Fix `PredictionHistoryPage.tsx` `useEffect` search dependency, prevent empty `actualInput` from saving `0.0000 kWh`, and add `try/catch` error feedback on save/delete/clear mutations.
- [ ] **FE-03**: Prevent inverted thresholds (`critical <= elevated`) in `PeakLoadPage.tsx` sliders so displayed values always match API query parameters.
- [ ] **FE-04**: Add UTF-8 BOM (`\uFEFF`) to `downloadCsv()` in `frontend/src/utils/export.ts` so Windows Excel renders symbols (`°C`, `–`) cleanly, and ensure `ReportsPage.tsx` reports dynamic row counts rather than hardcoded `"9 rows"` / `"180"`.
- [ ] **FE-05**: Allow customizing the baseline (`original`) scenario in `WhatIfSimulatorPage.tsx` and guard/guide invalid `is_tou` vs `price_band` combinations across `WhatIfSimulatorPage.tsx` and `LiveForecastPage.tsx`.
- [ ] **FE-06**: Clarify `OverviewPage.tsx` KPI labeling so Dec 2013 historical test window metrics are clearly distinguished from live telemetry, and fix outdated text (e.g., `data/processed/hourly_2013_final.csv` in `AboutPage.tsx`).
- [ ] **FE-07**: Add backoff / visibility awareness to `DashboardLayout.tsx` `/health` polling and synchronize or surface `classifyDemand` threshold context cleanly.

### UI/UX Polish & Verification

- [ ] **UX-01**: Audit all 9 dashboard pages (`OverviewPage`, `LiveForecastPage`, `DemandExplorerPage`, `PeakLoadPage`, `ModelInsightsPage`, `WhatIfSimulatorPage`, `PredictionHistoryPage`, `ReportsPage`, `AboutPage`) for layout rhythm, typography hierarchy, contrast, and responsive mobile behavior.
- [ ] **UX-02**: Polish chart tooltips, empty/loading/error states, and print (`@media print`) layout on `ReportsPage`.
- [ ] **UX-03**: Verify `npm run lint` (`oxlint`) and `npm run build` (`tsc -b && vite build`) pass cleanly with zero errors after all frontend changes.

## Future / Out of Scope for v1.0

- **BE-01..05**: Backend hardening items in `LOOPHOLES.md` (`seed_from_csv` lock, LIKE wildcard escaping, `/predict/batch` vectorization & rate limiting, CORS restriction, dynamic benchmark metrics) — deferred to a future Backend Hardening milestone unless explicitly pulled in.
- **FEAT-01**: Date Picker / 2013 historical lookup endpoint and lag-free cold-start model.

## Traceability

| Requirement | Phase | Status |
| :--- | :--- | :--- |
| IMP-01, IMP-02, IMP-03 | Phase 1 | Pending |
| FE-01, FE-02, FE-03, FE-04, FE-05, FE-06, FE-07 | Phase 2 | Pending |
| UX-01, UX-02, UX-03 | Phase 3 | Pending |
