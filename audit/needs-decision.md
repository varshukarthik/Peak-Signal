# Items Needing Decision / Unresolved `[FILL IN]` Items

Recorded per Rules & Section D during Phase 0. No backend, database, or model files were modified; UI falls back cleanly to neutral display where thresholds are `[FILL IN]`.

## 1. Unresolved Section D Placeholders

| Item | Spec Prompt State | Applied Fallback Behavior | Needed Decision |
| :--- | :--- | :--- | :--- |
| **Peak-period WAPE badge thresholds (PROPOSED)** | `good < [FILL IN]% ; watch [FILL IN]-[FILL IN]% ; poor > [FILL IN]%` | Render `5.74%` WAPE (alongside `Last Week (Naive)` baseline `6.26%` peak WAPE) as a neutral primary number without a colored Good/Watch/Poor status pill until thresholds are approved. | **Choose Option A or Option B (both PROPOSED):**<br>• **Option A (Fixed %):** `Good <= 6.0%`, `Watch 6.0–8.0%`, `Poor > 8.0%` (`WAPE_BADGE_THRESHOLDS` in `common.js`).<br>• **Option B (Baseline-relative vs. `Last Week (Naive)` 6.26%):** `Good` = beats naive by `>= 0.5 pp` (`<= 5.76%`), `Watch` = within `±0.5 pp` of naive (`5.76%–6.76%`), `Poor` = worse than naive (`> 6.76%`). *(Note: no separate lag-24 "Yesterday" benchmark row exists in `analytics_snapshots`; `Last Week (Naive)` is `lag_168` at `6.26%`.)* |
| **Forecast risk badge** | `[FILL IN, or reuse the existing app logic]` | Reused existing `classifyDemand(kwh, 0.65, 0.85)` thresholds (`Normal < 0.65 kWh`, `Elevated 0.65–0.85 kWh`, `Critical >= 0.85 kWh`), mapped to Clarity status tokens (`good` / `watch` / `poor`). | Confirm whether `0.65` / `0.85` kWh cutoffs remain the official lecturer thresholds. |

## 2. Observed Mismatches & Technical Questions (Do Not Alter Backend)

1. **Portfolio `kW` vs `kWh` Labels & Values (Section F):**
   - `/api/portfolio/capacity` reports `coincident_peak_kw` (`43.98 kW`) and `allocated_capacity_kw` (`50.0 kW`), while `/api/portfolio/insights` reports `est_aggregate_peak_kwh` (`43.58 kWh`). Because the interval is 1 hour, average kW in the hour equals kWh, though the two endpoints also differ slightly (`43.98` vs `43.58` because `insights` computes `per_hh_peak_avg * N` while `capacity` sums simultaneous readings). Per Section F, labels will clarify `"Coincident peak (kW)"` and `"Est. aggregate peak (kWh in the hour)"` with an explanatory tooltip, without modifying backend values.
2. **Capacity Utilisation Status (`88.0%` vs Backend Label):**
   - Currently `/api/portfolio/capacity` returns `utilization_pct: 88.0%` and backend `status: "Limited Headroom"`, whereas Section D specifies `good < 70% ; watch 70-85% ; poor > 85%`. Per Section D, UI status pill will reflect the computed utilization rule (`poor > 85%`) while preserving all raw numbers; confirm if backend threshold (`85%` vs `90%`) should later align.
3. **Notification Bell Behavior (`common.js`):**
   - `frontend-vanilla/js/common.js` wires the header bell to live `GET /analytics/peak-load` (`high_demand_alerts`, returning up to 4 dates). We will keep the functional alerts popover and display the real alert count badge instead of a decorative static dot.
4. **QA Toolchain Environment Note:**
   - `playwright` (Python/Node) and `axe-core` npm packages are not installed in this environment. Automated visual/DOM/contrast/interaction QA uses `chrome.exe --headless=new` + Chrome DevTools / Node computed-style & WCAG audit + Python `Pillow` (`PIL`) grayscale, deuteranopia, and protanopia filters.
5. **Active Local Backend Note:**
   - Port `8000` is currently running the root SQLite `main.py` (`database_connected` is absent in `/api/status`), whereas `common.js` currently reads `health.database_connected ? "Connected (MySQL 8)" : "Degraded"`. Keep backend untouched; handle `health.status === "healthy"` cleanly in `common.js` if `database_connected` is undefined, or note cleanly in telemetry popover.

---

## 3. Addendum v3 Decisions, Fallback Rules & Gaps (Non-Technical Manager Spec)

1. **Assumed Shared Status Rule Thresholds (`< 80%` / `80–100%` / `> 100%`) — *Assumed thresholds, please confirm*:**
   - Addendum v3 overrides the earlier `70% / 85%` capacity rule with a single shared threshold function `evaluateCapacityStatus(peak, limit)` used on Home, My Homes, What If?, and Reports:
     - **OK:** `utilisation < 80%`
     - **Getting close:** `80% <= utilisation <= 100%` (e.g., `88.0%` of `50 kW` = `Getting close`, `6.0 kW` spare)
     - **Over limit:** `utilisation > 100%`
2. **24-Hour Strip Forecast Data Gap (Section 5 Fallback + Demo-Data Honesty):**
   - `/analytics/overview` provides held-out December 2013 slices ending `2013-12-31 23:00` plus the 180-household 24-hour distribution (`hourly_distribution`), not real-time live "tomorrow" hours. Per Addendum v3 fallback & Demo-Data Honesty, Home displays the latest available 24-hour forecast slice (`2013-12-31`) labelled honestly as `"Showing the forecast for 2013-12-31"` alongside the persistent banner `"Demo data: December 2013 test period"`, classifying each hour into `Quiet / Normal / Busy / Very busy` using quartiles computed directly from that 24-hour slice.
   - Note also: portfolio peak (`43.98 kW` / `50.0 kW` limit) is supplied by `/api/portfolio/capacity` as an aggregate coincident peak across the 60 homes (no hourly time-of-day array for the 60-home subset exists on `/api/portfolio/capacity` — logged as a backend gap if true 60-home hourly portfolio kW arrays are desired later).
3. **Undo Limitation on Destructive Backend Deletes (Section 8):**
   - Inspecting `main.py` (`DELETE /api/portfolios/{id}`, `DELETE /predictions/history/{id}`, `DELETE /predictions/history`, `DELETE /api/scenarios/history/{run_id}`): all four endpoints execute immediate irreversible SQL deletes with no soft-delete/restore API. Per Section 8 (*"do not fake undo: use the confirmation dialog and log the limitation"*), destructive deletions use plain-English modal confirmation dialogs explaining that deletion cannot be undone.
   - By contrast, saving membership/name/limit edits (`PUT /api/portfolio/{id}`) IS reversible via the client caching the prior snapshot and re-calling `updatePortfolio`, so `My Homes` displays an authentic **>= 8-second Undo toast** on portfolio edits.
4. **Unit Consistency (`kW` vs `kWh`) in Simple View (Section 6):**
   - Backend API returns aggregate portfolio capacity/coincident peak in **kilowatts (`kW`)** while hourly meter readings, forecasts, scenarios, and peak-load thresholds return **kilowatt-hours (`kWh`)** (`1 kWh` in a 1-hour slot = `1 kW` average power). Rather than modifying API values, Simple view displays the existing numeric values with plain unit explanations on first use + `"What do kW and kWh mean?"` (speed vs. distance analogy), and logs this cross-endpoint unit mix here.
5. **Browser Reference Study Fallback (Section 10):**
   - `chrome_devtools` MCP (`DevToolsActivePort`) was unavailable on the desktop Chrome process; public reference UX pattern research was completed via web search and documented in `audit/reference-patterns.md`.
