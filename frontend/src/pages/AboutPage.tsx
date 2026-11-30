import React from 'react';
import { Activity, Cpu, Database, Layers, ShieldCheck } from 'lucide-react';
import { Card } from '../components/Card';

export const AboutPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <Card
        icon={Activity}
        title="PeakSignal — Residential Electricity Demand &amp; Peak-Load Intelligence"
        subtitle="Calibrated short-term load forecasting and demand-response analytics built on the UK Power Networks London Smart Meter Trial"
      >
        <p className="max-w-4xl text-sm leading-relaxed text-[#3F3E4D]">
          PeakSignal forecasts residential electricity consumption (kWh) one hour ahead using
          strictly causal smart-meter lags, hourly meteorological observations, calendar signals,
          and tariff contract metadata. At any clock hour{' '}
          <code className="font-mono font-bold text-[#5E2AE5]">t</code>, the pipeline
          combines a gradient-boosted decision tree ensemble with an October seasonal hourly
          residual calibration curve to predict demand at{' '}
          <code className="font-mono font-bold text-[#5E2AE5]">t + 1</code>, specifically
          targeting the UK early-evening peak window (17:00–19:00).
        </p>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          icon={Layers}
          title="Problem Statement &amp; Grid Objectives"
          subtitle="Why short-term feeder and household forecasting matters"
        >
          <ul className="space-y-3 text-xs leading-relaxed text-[#3F3E4D]">
            <li>
              <strong className="font-bold text-[#11111C]">
                Evening Peak Concentration:
              </strong>{' '}
              Residential electricity load exhibits steep early-evening surges between 17:00 and
              19:00 UK clock time, averaging 1.52x off-peak baseload and driving local distribution
              transformer stress.
            </li>
            <li>
              <strong className="font-bold text-[#11111C]">
                Dynamic Time-of-Use Elasticity:
              </strong>{' '}
              Accurate 1-hour-ahead predictions enable distribution system operators and Dynamic
              Time-of-Use (ToU) tariff aggregators to dispatch price signals and quantify load
              shedding.
            </li>
            <li>
              <strong className="font-bold text-[#11111C]">
                Zero-Leakage Causal Discipline:
              </strong>{' '}
              Every autoregressive lag and rolling statistic is strictly shifted so no future
              consumption or look-ahead weather leaks into training or evaluation.
            </li>
          </ul>
        </Card>

        <Card
          icon={Database}
          title="Dataset Scale &amp; 14-Feature Schema"
          subtitle="Pre-aggregated from 1,576,800 hourly observations across 180 London households"
        >
          <div className="space-y-3 text-xs leading-relaxed text-[#3F3E4D]">
            <p>
              <strong className="font-bold text-[#11111C]">
                Cohort Scale:
              </strong>{' '}
              1,576,800 hourly records across 180 London smart meters over full calendar year 2013
              (trial mean <span className="font-mono font-bold text-[#5E2AE5]">0.4949 kWh</span>, single-meter max{' '}
              <span className="font-mono font-bold text-[#5E2AE5]">18.139 kWh</span>).
            </p>
            <p>
              <strong className="font-bold text-[#11111C]">
                Causal Input Vector (14 Features):
              </strong>{' '}
              Autoregressive lags (<code className="font-mono">lag_24</code>,{' '}
              <code className="font-mono">lag_48</code>, <code className="font-mono">lag_168</code>
              , <code className="font-mono">rolling_mean_24</code>), weather (
              <code className="font-mono">temp</code>,{' '}
              <code className="font-mono">apparent_temp</code>,{' '}
              <code className="font-mono">humidity</code>), temporal indicators (
              <code className="font-mono">hour</code>, <code className="font-mono">dayofweek</code>
              , <code className="font-mono">is_weekend</code>,{' '}
              <code className="font-mono">holiday</code>), and household contract metadata (
              <code className="font-mono">is_tou</code>,{' '}
              <code className="font-mono">price_band</code>,{' '}
              <code className="font-mono">acorn_group</code>).
            </p>
          </div>
        </Card>

        <Card
          icon={Cpu}
          title="Chronological Split &amp; Residual Calibration"
          subtitle="Reducing winter peak-hour WAPE from 7.00% to 5.74%"
        >
          <div className="space-y-3 text-xs leading-relaxed text-[#3F3E4D]">
            <p>
              <strong className="font-bold text-[#11111C]">
                Three-Stage Protocol:
              </strong>{' '}
              Train candidate models on Jan–Sep 2013 (1,146,535 rows) → Select winning architecture
              on October 2013 validation (133,759 rows) → Refit LightGBM on Jan–Oct (1,280,294
              rows) and apply the 24-hour October residual bias curve → Evaluate on held-out
              Nov–Dec 2013 winter test data (263,003 rows).
            </p>
            <p>
              <strong className="font-bold text-[#11111C]">
                Held-Out Winter Performance:
              </strong>{' '}
              House MAE <span className="font-mono font-bold">0.2427 kWh</span> · House RMSE{' '}
              <span className="font-mono font-bold">0.4571 kWh</span> · House R²{' '}
              <span className="font-mono font-bold">0.6024</span> · Group WAPE{' '}
              <span className="font-mono font-bold">7.08%</span> · Peak-Hour WAPE{' '}
              <span className="font-mono text-[#15803D] font-bold">
                5.74%
              </span>
              .
            </p>
          </div>
        </Card>

        <Card
          icon={ShieldCheck}
          title="Full-Stack Architecture &amp; Operational Scope"
          subtitle="SQLite-accelerated OLAP slices paired with real-time REST inference"
        >
          <div className="space-y-3 text-xs leading-relaxed text-[#3F3E4D]">
            <p>
              <strong className="font-bold text-[#11111C]">
                Storage &amp; Serving:
              </strong>{' '}
              Pre-aggregated SQLite cube (<code className="font-mono">peaksignal.db</code> · 35,036
              grouped slices) serves multi-dimensional date, tariff, and ACORN queries in
              milliseconds alongside persistent prediction history tracking.
            </p>
            <p>
              <strong className="font-bold text-[#11111C]">
                Domain Boundaries:
              </strong>{' '}
              Calibrated for residential household and feeder kWh demand forecasting; intended for
              load scheduling and demand-response evaluation rather than high-voltage transmission
              fault detection.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
};
