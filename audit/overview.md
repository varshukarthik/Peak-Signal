# Phase 2 Audit Report: Overview (`index.html` + `js/overview.js`)

- **Branch:** `clarity-ui-restyling`
- **Date:** 2026-12-01
- **Files Modified (Phase 2):**
  - `frontend-vanilla/js/overview.js` — Clarity Pilot implementation (0 raw hexes)
  - `frontend-vanilla/js/charts.js` — Fixed plugin option keys (`clarityPeakBand`, `clarityMissAnnotation`), top-region flip & box collision avoidance for miss callouts, and bar label stagger
  - `frontend-vanilla/css/style.css` — Compact `.kpi-card` vertical flow, `<=1180px` responsive topbar spacing so all 6 tabs fit at `1024px` without `.topnav` scrollbar, and bumped `.bell-count` / `.glossary-btn` font sizes to `13px`
- **Evidence Artifacts:**
  - `audit/screenshots/phase2/overview_1440x900.png`
  - `audit/screenshots/phase2/overview_1280x720.png`
  - `audit/screenshots/phase2/overview_1024x720.png`
  - `audit/screenshots/phase2/overview_full_1440x1500.png`
  - `audit/screenshots/phase2/overview_24h_1440x900.png`
  - `audit/screenshots/phase2/overview_48h_1440x900.png`
  - `audit/screenshots/phase2/overview_grayscale.png`
  - `audit/screenshots/phase2/overview_deuteranopia.png`
  - `audit/screenshots/phase2/overview_protanopia.png`

---

## 1. Visual QA (`1440x900`, `1280x720`, `1024x720`, `1440x1500`)

| Check | Result | Observed Evidence |
|---|---|---|
| Above-the-fold composition (`1280x720`) | **PASS** | Page header + hero chart ("Actual vs. calibrated LightGBM day-ahead forecast (MAC000010)"), segmented controls, UK peak band, top-3 miss pills, legend, and computed caption sit cleanly above the fold; second KPI row begins right below. |
| Zero horizontal overflow & nav fit (`1024x720`) | **PASS** | Verified via CDP script (`verify_dom_metrics.mjs`) and visual screenshot: `docScrollW <= innerW` (`1009 <= 1024`), `.topnav.scrollWidth <= .topnav.clientWidth` (`440 <= 440`), and `Reports` tab is fully visible without scrollbar at `1024px`, `1280px`, and `1440px`. |
| Chart clarity & anti-overlap | **PASS** | `UK peak` (`17:00-19:00`) shaded band + direct end labels (`Forecast` / `Actual`) + top-3 forecast misses (`>=2h` gap) render cleanly in 72h, 48h, and 24h views; upper-band miss pills flip below dots (`#2 (+2.63)`, `#3 (+2.29)`, `#1 (+1.90)`, `#3 (+1.42)`) avoiding collisions with `UK peak` text; `Demand by hour` labels only overnight low (`0.24`) and evening peak (`0.77`) with sufficient `suggestedMax` headroom. |
| Portfolio capacity strip & Capacity adequacy | **PASS** | Verified in `overview_full_1440x1500.png`: shows `60 / 180` households, `43.6 kWh` aggregate peak, `33.3 %` coverage, `0.726 kWh` per-household peak avg, `Poor (88.0% used)` status badge (icon + word, `>85%` rule), progress fill, and `Provenance:` footer. |

## 2. Accessibility & Contrast Check

- **Toolchain Note:** `playwright` and `@axe-core/playwright` / `axe-core` are not installed in the workspace environment; checks below were executed via **live Chromium (`chrome.exe --headless=new`) CDP evaluation (`verify_dom_metrics.mjs`)** across all three viewports (`1440x900`, `1280x720`, `1024x720`).
- **Computed Contrast (`WCAG >= 4.5:1`):** `lowContrastCount: 0` across all visible UI text elements on `1440x900`, `1280x720`, and `1024x720`.
- **Minimum UI Font Size (`>= 13px`):** `smallFontCount: 0` across all visible non-SVG DOM text elements at `1440x900`, `1280x720`, and `1024x720` after raising `.bell-count` and `.glossary-btn` from `12px` to `13px`.
- **Keyboard / ARIA Controls Verified:** `Colour key` (`#colour-key-btn`), `Alerts` (`#alerts-btn`), and `Role switcher` (`#role-switcher`) expose `aria-expanded` / `aria-label` attributes cleanly. Full keyboard Tab/Escape focus-trap walkthrough via Playwright remains open to manual browser test.

## 3. Colour-Blindness & Grayscale Audit

- Inspected `overview_grayscale.png`, `overview_deuteranopia.png`, and `overview_protanopia.png`:
  - **Actual vs. Forecast:** Immediately separable in grayscale, deuteranopia, and protanopia because `Actual load` uses a solid `#0B3A5C` curve (`2.5px`) while `Day-ahead forecast` uses long dashes + wide gaps (`#D9480F`, `3px`), paired with direct end-labels (`Actual` / `Forecast`) and boxed rank tags (`#1`, `#2`, `#3`).
  - **Demand by Hour (`04:00` to `19:00`):** Monotonically darkens in luminance along the off-peak to peak ramp (`0.24` cool pale -> `0.77` deep rust), reinforced by the numeric legend (`<=0.35`, `0.35-0.45`, `0.45-0.56`, `0.56-0.66`, `>0.66 kWh`).
  - **Status Signals:** `Capacity adequacy` pairs warning icon + text word `"Poor (88.0% used)"` alongside percentage fill; never relies on red hue alone.

## 4. Data Integrity & Backend Unchanged Check

- `git diff --name-only main -- . ":(exclude)frontend-vanilla/*" ":(exclude)audit/*"` returned zero changed backend, model, SQLite, or data files.
- Live GET responses from `http://127.0.0.1:8000` compared against `audit/before-api-snapshot.json`:
  - `/analytics/overview`: **Exact match (`True`)**
  - `/api/portfolio/insights`: **Exact match (`True`)**
  - `/api/portfolio/capacity`: **Exact match (`True`)**
  - Displayed live values verified in DOM: next-hour forecast `1.616 kWh`, same-hour yesterday `1.336 kWh` (`+21.0%`), Peak-period WAPE `5.74%` (neutral dark, no invented threshold), Trial mean baseline `0.4949 kWh`, `180` households, `1,576,800` rows, `60 / 180` portfolio households, `88.0%` capacity utilisation.

## 5. Interactive Verification (`verify_dom_metrics.mjs` & `audit_phase2.py`)

| Interaction | Expected Behaviour | Result |
|---|---|---|
| Switch `72h -> 48h -> 24h` (`#horizon-controls`) | Chart slice updates AND computed `.chart-caption` + top-3 misses recompute | **PASS** (`cap48Changed: true`, `cap24Changed: true`) |
| `72h` caption | Computed live | `"Forecast stays within 0.05 kWh of actual demand during 17:00-19:00; largest miss on Dec 29 18:00 (over-predicted by 2.73 kWh)."` |
| `48h` caption | Computed live | `"Forecast underestimates evening peaks by 1.11 kWh on average; largest miss on Dec 30 17:00 (under-predicted by 2.29 kWh)."` |
| `24h` caption | Computed live | `"Forecast underestimates evening peaks by 0.43 kWh on average; largest miss on Dec 31 15:00 (under-predicted by 1.90 kWh)."` |
| `Colour key` button | Opens `#colour-key-popover` (`hidden` removed) | **PASS** (`keyOpen: true`) |
| `Alerts` bell button (`10`) | Opens `#alerts-popover` (`hidden` removed) | **PASS** (`alertsOpen: true`) |
| Role switch to `Analyst (Read-Only)` | Reveals `#analyst-readonly-banner` | **PASS** (`analystBannerVisible: true`) |

## 6. Lecturer Test (Screenshot-Only Clarity Check)

Reviewing `overview_1440x900.png` and `overview_full_1440x1500.png` with zero prior context:
1. **What is measured?** Actual hourly household electricity demand (`kWh`) for smart-meter `MAC000010` plus 180-household daily hourly averages and the 60-household monitored portfolio coincident peak (`kW`).
2. **What is predicted?** Day-ahead demand predicted by a Calibrated LightGBM model (orange dashed series, `1.616 kWh` next hour at `2013-12-31 23:00`, `+21.0% vs same hour yesterday`).
3. **What is good vs. bad?** Peak-period WAPE stays intentionally neutral (`5.74%`, awaiting lecturer threshold definition), whereas portfolio capacity utilisation is explicitly flagged `Poor (88.0% used)` against the displayed `<70% good / 70-85% watch / >85% poor` thresholds. Top-3 forecast misses and `UK peak (17:00-19:00)` are clearly called out.
4. **Key result?** Forecast error averages `5.74%` WAPE during peak hours, average trial load peaks at `19:00` (`0.769 kWh`, `3.2x` the `04:00` low), and the active 60-household portfolio leaves `6.02 kW` headroom (`88.0%` used).

## 7. Style & Token Audit

- Raw hex check across `style.css`, `charts.js`, `common.js`, `overview.js`, `index.html`: **`[]` (0 hardcoded hexes outside `tokens.css`)**.
- Zero purple/violet/indigo hues, zero decorative blobs or wave SVG, `"Planner · can edit"` role label applied, single primary card (`Actual vs. calibrated LightGBM day-ahead forecast`), one-line `Provenance:` footer present.

**Gate 2 Verdict:** **0 Blockers, 0 Majors.** Ready for user review before Phase 3 parallel subagent rollout.
