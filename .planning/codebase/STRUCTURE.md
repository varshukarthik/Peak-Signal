# Directory Structure

**Analysis Date:** 2026-11-30

```text
Peak-Signal/
├── main.py                              # FastAPI application & REST endpoints (394 lines)
├── backend_analytics.py                 # SQLite DB init, ETL seeder, analytics & history CRUD (735 lines)
├── train_model.py                       # LightGBM training, calibration & bundle export (213 lines)
├── best_model_pipeline.pkl              # Serialized sklearn Pipeline + hour_correction bundle
├── hourly_2013_final.csv                # 2013 London Smart Meter dataset (1,576,800 rows, ~114 MB)
├── peaksignal.db                        # SQLite WAL database (prediction_history, explorer_agg, analytics_cache)
├── requirements.txt                     # Python dependencies (ML + FastAPI + tzdata)
├── LOOPHOLES.md                         # Tracked audit of fixed & pending loopholes
├── README.md                            # Root setup and API documentation
├── notebooks/
│   └── PeakSignal_final_end_to_end.ipynb
├── .agent/                              # Legacy Impeccable setup (needs restructuring in Phase 1)
│   ├── skills/frontend-design.md
│   └── workflows/*.md                   # 17 workflow markdown files
├── .agents/skills/                      # 72 vendored GSD skill directories (gsd-*)
├── .planning/                           # GSD planning, codebase map, roadmap, and state
└── frontend/                            # React + Vite + TypeScript dashboard
    ├── index.html
    ├── package.json
    ├── vite.config.ts
    ├── .oxlintrc.json
    ├── .env / .env.example
    └── src/
        ├── App.tsx                      # React Router route table (9 routes + catch-all)
        ├── main.tsx                     # React entry point
        ├── index.css / App.css          # Tailwind v4 + base theme + print media rules
        ├── types/index.ts               # Shared TypeScript API contracts
        ├── services/api.ts              # Axios client + API helper functions + error extractor
        ├── utils/export.ts              # classifyDemand() & downloadCsv()
        ├── layouts/DashboardLayout.tsx  # Persistent shell, navigation, API health indicator
        ├── components/
        │   ├── Card.tsx
        │   ├── KpiCard.tsx
        │   ├── LoadingState.tsx         # LoadingState + ErrorState
        │   └── StatusBadge.tsx
        └── pages/
            ├── OverviewPage.tsx         # Route: /
            ├── LiveForecastPage.tsx     # Route: /forecast
            ├── DemandExplorerPage.tsx   # Route: /explorer
            ├── PeakLoadPage.tsx         # Route: /peak-load
            ├── ModelInsightsPage.tsx    # Route: /model-insights
            ├── WhatIfSimulatorPage.tsx  # Route: /simulator
            ├── PredictionHistoryPage.tsx# Route: /history
            ├── ReportsPage.tsx          # Route: /reports
            └── AboutPage.tsx            # Route: /about
```
