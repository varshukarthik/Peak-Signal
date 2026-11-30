# EXECUTION PLAN & AGENT WORKFLOW SPECIFICATION
**Project:** Peak-Signal — Electricity Demand Forecasting & Peak-Load Planning  
**Target Architecture:** Residential Energy & Microgrid Capacity Planner (Option C)  
**Document Purpose:** Step-by-step roadmap for developers and AI agents executing the Option C refactor, with mandatory **Impeccable Design System** integration.

---

## 1. High-Level Workflow Architecture

```mermaid
flowchart TD
    subgraph P1["Phase 1: Baseline & Mathematical Foundation (Backend)"]
        B1["Log Naive Lag-24 Baseline Metrics"]
        B2["Validate Chronological Split (Jan–Oct Train / Nov–Dec Test)"]
        B3["Update .planning/ Specs for Option C"]
    end

    subgraph P2["Phase 2: Capacity Scenario Engine (API & Analytics)"]
        A1["Upgrade /analytics/what-if to Capacity Planning Engine"]
        A2["Implement Asymmetric Loss Math (Penalty vs Idle Buffer)"]
        A3["Compute Breaches Prevented & Storage Sizing Recommendations"]
    end

    subgraph P3["Phase 3: Frontend Refactor via Impeccable (UI/UX)"]
        F0["Run 'npm install' to Resolve Dependencies & Types"]
        F1["Apply Impeccable Design Standards (.agent/skills/frontend-design.md)"]
        F2["Refactor LiveForecastPage: Capacity Headroom Gauge"]
        F3["Refactor PeakLoadPage: Baseline vs Model Audit Table"]
        F4["Refactor WhatIfSimulatorPage: Capacity Sizing Sandbox"]
    end

    subgraph P4["Phase 4: Academic Verification & Export"]
        V1["Fix LOOPHOLES.md Critical UI Glitches"]
        V2["Actual-vs-Predicted 1-Click Verification Export"]
        V3["Generate Final Academic Defense Report"]
    end

    P1 --> P2
    P2 --> P3
    P3 --> P4
```

---

## 2. Phase-by-Phase Execution Roadmap

### Phase 1: Baseline & Mathematical Foundation (Backend)
> **Goal:** Strictly fulfill PS #15's requirement to *"compare traditional regression methods with a simple historical baseline"* using chronological validation.

1. **Explicit Naive Lag-24 Baseline Calculation**:
   - In `train_model.py` and `backend_analytics.py`, compute predictions for the naive baseline:
     $$\hat{y}_t^{\text{baseline}} = y_{t-24}$$
   - Benchmark and log:
     - **Overall Metrics:** $R^2$, RMSE, MAE.
     - **Peak Window Metrics (17:00–19:00):** Peak WAPE, Peak Under-Prediction Count, Peak Absolute Error.
2. **Synchronize Planning State**:
   - Update `.planning/PROJECT.md` and `.planning/REQUIREMENTS.md` with Option C parameters.

---

### Phase 2: Capacity Planning Scenario Engine (Backend / API)
> **Goal:** Fulfill PS #15's requirement to *"investigate how forecast errors could affect an illustrative capacity-planning decision."*

1. **Upgrade `/analytics/what-if` in `main.py` and `backend_analytics.py`**:
   - **Endpoint Inputs:**
     - `contracted_limit_kwh`: Physical or contracted connection limit (default: $0.65\text{ kWh}$).
     - `penalty_cost_per_breach`: Surcharge/penalty rate for unserved or breached energy (default: $\$0.50/\text{kWh}$).
     - `buffer_holding_cost`: Amortized cost of idle capacity buffer (default: $\$0.05/\text{kWh}$).
     - `battery_capacity_kwh`: Optional simulated storage reserve (default: $0.0\text{ kWh}$).
   - **Calculations & Output Schema:**
     - **Baseline vs. LightGBM Breach Analysis:**
       - Total peak hours where demand exceeded capacity ($y_t > C$).
       - Unpredicted breaches under Baseline vs. Model ($y_t > C \text{ and } \hat{y}_t \le C$).
       - Total financial loss from unpredicted breaches ($P_{\text{breach}} \times \text{Unpredicted kWh}$).
       - Total financial cost of over-allocated buffers ($P_{\text{idle}} \times \text{Over-forecast kWh}$).
     - **Net Savings:** Dollar savings delivered by LightGBM's superior forecast accuracy.
     - **Recommended Sizing:** Recommended battery reserve buffer (in kWh) to eliminate 99% of peak breach risk.

---

### Phase 3: Frontend Alignment with Mandatory Impeccable Standards
> **Mandatory Rule for All Agents:** Any changes to the frontend UI must follow the **Impeccable Design System** specified in `.agent/skills/frontend-design.md` and `.agent/workflows/`.

#### 3.1 Prerequisite Setup
* Run `npm install` inside `frontend/` to download missing packages (`recharts`, `lucide-react`, etc.) and ensure zero TypeScript compilation errors.

#### 3.2 Impeccable Design Directives for Future Agents
When designing or updating pages, every agent must:
1. **Adhere to the Dark Palette & Semantic Colors:**
   - Dark background: `#0f0f10`, cards: `#141415` / `#19191b`, borders: `rgba(255,255,255,0.08)`.
   - Primary Accent: Amber (`#f59e0b` / `#fbbf24`) for warnings & highlights.
   - Positive/Safe: Emerald (`#4cc38a` / `#10b981`).
   - Danger/Breach: Crimson (`#ef4444`).
   - Secondary Text: `#85858b` / `#a1a1a6`.
2. **Typography & Data Density:**
   - Use monospace font (`font-mono`) for all kWh numerical readings, percentages, and timestamps.
   - Maintain clear card padding, subtle 1px borders, and uncluttered hierarchy.
3. **Component Refactors:**
   - **`LiveForecastPage.tsx`**: Add a visual "Capacity Headroom" gauge showing where the next-hour forecast lands relative to the $0.65\text{ kWh}$ threshold.
   - **`PeakLoadPage.tsx`**: Display a side-by-side benchmark card comparing **Naive Lag-24 Baseline** vs. **LightGBM** (Peak WAPE, Under-prediction rate).
   - **`WhatIfSimulatorPage.tsx`**: Rebrand into **"Capacity Planning Scenario Simulator"** with sliders for capacity threshold, penalty cost, and battery reserve sizing.

---

### Phase 4: Academic Verification, Loopholes & Export

1. **Patch Core UX Loopholes from `LOOPHOLES.md`**:
   - `PeakLoadPage.tsx`: Lock threshold sliders so `critical` cannot be set $\le$ `elevated`.
   - `PredictionHistoryPage.tsx`: Add confirmation prompt before clearing history.
   - `utils/export.ts`: Add `\uFEFF` UTF-8 BOM to CSV exports for Excel compatibility.
2. **Actual-vs-Predicted Academic Dashboard**:
   - Ensure the historical chart clearly plots three lines during the Nov–Dec test window:
     1. Actual Demand ($y_t$)
     2. LightGBM Calibrated Forecast ($\hat{y}_t$)
     3. Naive Baseline ($\hat{y}_t^{\text{baseline}}$)
   - Highlight 17:00–19:00 peak hours with shaded background bands.
3. **1-Click CSV/Summary Export**:
   - Allow evaluators to download the full test set evaluation table with columns: `timestamp`, `actual_kwh`, `predicted_kwh`, `baseline_kwh`, `residual_error`, `is_peak_period`, `capacity_breach_flag`.

---

## 3. Instructions for Future AI Agents & Collaborators

> [!IMPORTANT]
> **Directive on Impeccable Usage:**
> Whenever you modify or create components in `frontend/src/`:
> 1. Read `.agent/skills/frontend-design.md` to review the design tokens, component rules, and layout structures.
> 2. Consult the relevant `.agent/workflows/` (e.g., `audit.md`, `refactor.md`, `polish.md`) to verify visual hierarchy, responsive layout, and dark-theme contrast.
> 3. Never invent new arbitrary color schemes or misaligned tailwind utilities. Always match Peak-Signal's existing high-contrast industrial dark aesthetic.

> [!NOTE]
> **Directive on Baseline Comparisons:**
> Every analysis presented to the user or evaluator must explicitly contrast the model against the **Naive Lag-24 Baseline**. Never present model metrics in isolation.
