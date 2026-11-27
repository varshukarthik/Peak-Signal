import React from 'react';
import { Cpu, Database, Layers, ShieldAlert } from 'lucide-react';
import { Card } from '../components/Card';

export const AboutPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <Card
        title="PeakSignal — Electricity Demand Forecasting & Energy Intelligence Platform"
        subtitle="Final-Year Academic & Production ML Engineering Showcase"
      >
        <p className="text-sm leading-relaxed text-[#94A3B8]">
          PeakSignal is an end-to-end machine learning forecasting and energy intelligence platform
          built on the UK Power Networks London Smart Meter Trial dataset. At any hour{' '}
          <span className="font-mono text-[#F8FAFC]">t</span>, the system uses strictly causal
          historical meter lags, weather observations, calendar indicators, and tariff metadata
          available at <span className="font-mono text-[#F8FAFC]">t</span> to forecast residential
          electricity demand (kWh) at <span className="font-mono text-[#F8FAFC]">t + 1</span>, with
          specialized calibration for the UK evening peak window (17:00–19:00).
        </p>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Problem Statement & Objectives" subtitle="Why short-term residential forecasting matters">
          <ul className="list-disc space-y-2 pl-4 text-xs leading-relaxed text-[#94A3B8]">
            <li>
              Residential electricity demand exhibits sharp evening peaks (17:00–19:00 UK clock)
              and strong sensitivity to ambient temperature and day-of-week routines.
            </li>
            <li>
              Accurate 1-hour-ahead forecasts help grid operators, aggregators, and Dynamic
              Time-of-Use (ToU) stakeholders anticipate feeder load and evaluate demand-response
              interventions.
            </li>
            <li>
              Strict zero-leakage chronological evaluation ensures no future information leaks into
              lagged or rolling features.
            </li>
          </ul>
        </Card>

        <Card title="Dataset & Feature Engineering" subtitle="data/processed/hourly_2013_final.csv">
          <ul className="space-y-2 text-xs leading-relaxed text-[#94A3B8]">
            <li className="flex items-start gap-2">
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#22D3EE]" />
              <span>
                <strong className="text-[#F8FAFC]">Scale:</strong> 1,576,800 hourly records across
                180 London households over full calendar year 2013 (mean 0.4949 kWh, max 18.139 kWh).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[#3B82F6]" />
              <span>
                <strong className="text-[#F8FAFC]">14 Model Inputs:</strong>{' '}
                <code className="text-[#22D3EE]">lag_24</code>,{' '}
                <code className="text-[#22D3EE]">lag_48</code>,{' '}
                <code className="text-[#22D3EE]">lag_168</code>,{' '}
                <code className="text-[#22D3EE]">rolling_mean_24</code>,{' '}
                <code className="text-[#22D3EE]">temp</code>,{' '}
                <code className="text-[#22D3EE]">apparent_temp</code>,{' '}
                <code className="text-[#22D3EE]">humidity</code>,{' '}
                <code className="text-[#22D3EE]">hour</code>,{' '}
                <code className="text-[#22D3EE]">dayofweek</code>,{' '}
                <code className="text-[#22D3EE]">is_weekend</code>,{' '}
                <code className="text-[#22D3EE]">holiday</code>,{' '}
                <code className="text-[#22D3EE]">is_tou</code>,{' '}
                <code className="text-[#22D3EE]">price_band</code>, and{' '}
                <code className="text-[#22D3EE]">acorn_group</code>.
              </span>
            </li>
          </ul>
        </Card>

        <Card title="Modeling & Evaluation Protocol" subtitle="Chronological Split & Residual Calibration">
          <ul className="space-y-2 text-xs leading-relaxed text-[#94A3B8]">
            <li className="flex items-start gap-2">
              <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
              <span>
                <strong className="text-[#F8FAFC]">Protocol:</strong> Train on Jan–Sep 2013
                (1,146,535 rows) → Select best architecture on October 2013 (133,759 rows) →
                Refit LightGBM on Jan–Oct (1,280,294 rows) + apply October hourly residual
                calibration → Evaluate on held-out Nov–Dec 2013 (263,003 rows).
              </span>
            </li>
            <li>
              <strong className="text-[#F8FAFC]">Final Test Performance:</strong> House MAE{' '}
              <span className="font-mono text-[#22D3EE]">0.2427 kWh</span>, House R²{' '}
              <span className="font-mono text-[#22D3EE]">0.6024</span>, Group WAPE{' '}
              <span className="font-mono text-[#22D3EE]">7.08%</span>, Peak-Hour WAPE{' '}
              <span className="font-mono text-[#22D3EE]">5.74%</span>.
            </li>
          </ul>
        </Card>

        <Card title="System Architecture, Limitations & Future Work" subtitle="Full-Stack Engineering">
          <ul className="space-y-2 text-xs leading-relaxed text-[#94A3B8]">
            <li>
              <strong className="text-[#F8FAFC]">Architecture:</strong> React + TypeScript + Vite +
              Tailwind CSS + Recharts frontend communicating via REST with FastAPI (`main.py`),
              `best_model_pipeline.pkl` (scikit-learn + LightGBM), and SQLite (`peaksignal.db`).
            </li>
            <li className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              <span>
                <strong className="text-[#F8FAFC]">Limitations:</strong> Trained on 2013 London
                residential meters; forecasts household/feeder kWh demand only and does not predict
                grid blackouts, equipment failures, or regional transmission constraints.
              </span>
            </li>
            <li>
              <strong className="text-[#F8FAFC]">Future Enhancements:</strong> Live smart-meter
              MQTT streaming, quantile uncertainty intervals (P10/P50/P90), and automated drift
              retraining triggers.
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
};
