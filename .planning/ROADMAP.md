# Roadmap: PeakSignal — Milestone v1.0 (UI/UX Polish & Frontend Cleanup)

## Overview

Onboarded brownfield project focused on fixing Impeccable design skill discovery, resolving frontend UX/data-consistency loopholes tracked in `LOOPHOLES.md`, and polishing the 9-page React + TypeScript dashboard.

## Phases

- [ ] **Phase 1: Impeccable Skill Setup & Design Context** — Restructure `frontend-design` into `SKILL.md`, migrate 17 `.agent/workflows/*.md` files to skills, and capture PeakSignal design context via `teach-impeccable`.
- [ ] **Phase 2: Frontend Bug & Consistency Fixes** — Resolve frontend loopholes from `LOOPHOLES.md` (confirmation prompts, search/actual-input bugs, slider validation, CSV UTF-8 BOM, editable simulator baseline, accurate labels, health-poll backoff).
- [ ] **Phase 3: UI/UX Audit, Visual Polish & Build Verification** — Run Impeccable audit/critique/polish passes across all 9 pages, refine typography/spacing/print views, and verify `oxlint` + `tsc -b && vite build`.

## Phase Details

### Phase 1: Impeccable Skill Setup & Design Context
**Goal**: Make Impeccable design skills and slash commands natively discoverable in Antigravity and establish PeakSignal's persistent design context.
**Depends on**: Nothing (first phase)
**Requirements**: [IMP-01, IMP-02, IMP-03]
**Success Criteria** (what must be TRUE):
  1. `frontend-design/SKILL.md` is placed in a discovered skills directory (`SKILL.md` inside its own folder) and legacy `.agent/workflows/*.md` files are migrated to `SKILL.md` folders with `.md.bak` backups.
  2. Any missing `reference/*.md` links in `frontend-design` are either populated or cleanly noted/resolved so no broken instructions remain.
  3. Design context for PeakSignal (users, energy telemetry aesthetic, accessibility, dark-mode constraints) is documented via `teach-impeccable`.
**Plans**: Run `/gsd-plan-phase 1`

### Phase 2: Frontend Bug & Consistency Fixes
**Goal**: Eliminate every medium/low frontend loophole in `LOOPHOLES.md` without breaking the FastAPI contract.
**Depends on**: Phase 1
**Requirements**: [FE-01, FE-02, FE-03, FE-04, FE-05, FE-06, FE-07]
**Success Criteria** (what must be TRUE):
  1. `PredictionHistoryPage` confirms before clearing all records, catches API errors on mutations, rejects empty actual inputs (no accidental `0.0000` save), and keeps `search` consistent across pagination/filters.
  2. `PeakLoadPage` prevents inverted sliders (`critical <= elevated`), `WhatIfSimulatorPage` supports editing both baseline and modified scenarios, and `downloadCsv` prepends UTF-8 BOM.
  3. All hardcoded counts/outdated paths (`AboutPage`, `ReportsPage`, `OverviewPage`) accurately reflect live API data and current project structure.
**Plans**: Run `/gsd-plan-phase 2`

### Phase 3: UI/UX Audit, Visual Polish & Build Verification
**Goal**: Elevate visual craft, responsiveness, and accessibility across all 9 dashboard pages using the active Impeccable skills.
**Depends on**: Phase 2
**Requirements**: [UX-01, UX-02, UX-03]
**Success Criteria** (what must be TRUE):
  1. Consistent visual hierarchy, spacing rhythm, accessible contrast, and responsive layouts verified across desktop and mobile viewports.
  2. `cd frontend && npm run lint` (`oxlint`) and `npm run build` (`tsc -b && vite build`) pass with zero errors.
  3. Interactive browser walkthrough confirms all 9 routes render cleanly and handle offline/error states gracefully.
**Plans**: Run `/gsd-plan-phase 3`

## Progress

| Phase | Plans Complete | Status | Completed |
| :--- | :--- | :--- | :--- |
| 1. Impeccable Skill Setup & Design Context | 0/? | Not started | - |
| 2. Frontend Bug & Consistency Fixes | 0/? | Not started | - |
| 3. UI/UX Audit, Visual Polish & Build Verification | 0/? | Not started | - |
