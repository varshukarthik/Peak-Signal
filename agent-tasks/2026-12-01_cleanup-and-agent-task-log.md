# Task: Clean Up Leftover `frontend/` & Initialize Agent Task Directory

- **Date:** 2026-12-01 22:05 +05:30
- **Request:** Delete the leftover local `frontend/` directory (`dist/`, `node_modules/`, empty `public/` and `src/` left behind after commit `492b4b2` switched to `frontend-vanilla/`), and establish a persistent directory logging every task an agent performs in this project.
- **Status:** Completed
- **Files Changed:**
  - `frontend/` (untracked local directory) — **deleted** (`dist/`, `node_modules/`, empty `public/` & `src/`). Not tracked on `origin/main` since commit `492b4b2`.
  - `AGENTS.md` — **created**: workspace-wide rule requiring every future agent to log each completed task under `agent-tasks/` and update `agent-tasks/README.md`, plus core repo constraints.
  - `agent-tasks/README.md` — **created**: index table and logging standard for agent tasks.
  - `agent-tasks/2026-12-01_cleanup-and-agent-task-log.md` — **created**: initial task log entry.
- **Verification:**
  - Verified `Test-Path frontend` returned `False` after recursive deletion.
  - Verified `git status` shows clean removal of `frontend/`.
- **Notes / Follow-ups:**
  - `AGENTS.md` and `agent-tasks/` are local until committed/pushed.
  - Next pending items in `frontend-vanilla/`: verify all 10 pages end-to-end against `backend-mysql/` vs root `main.py`, and check whether `buildScenarioSelectorCard()` in `frontend-vanilla/js/simulator.js` should be moved above the counterfactual sliders.
