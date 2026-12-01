# Items Needing Decision / Unresolved `[FILL IN]` Items

Recorded per Rules & Section D during Phase 0. No backend, database, or model files were modified; UI falls back cleanly to neutral display where thresholds are `[FILL IN]`.

## 1. Unresolved Section D Placeholders

| Item | Spec Prompt State | Applied Fallback Behavior | Needed Decision |
| :--- | :--- | :--- | :--- |
| **Peak-period WAPE badge thresholds** | `good < [FILL IN]% ; watch [FILL IN]-[FILL IN]% ; poor > [FILL IN]%` | Render `5.74%` WAPE as a neutral primary number without a colored Good/Watch/Poor status pill until thresholds are chosen. | Confirm percentage thresholds for Good / Watch / Poor on Peak-Period WAPE. |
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
