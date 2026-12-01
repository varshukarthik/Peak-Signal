/**
 * PeakSignal Architecture & Methodology Page
 * Module: js/about.js
 *
 * Renders static engineering documentation describing the day-ahead LightGBM
 * pipeline, feature leakage prevention (lags >= 24h), and Vanilla + MySQL stack.
 */

function renderAboutPage() {
  const root = document.getElementById("page-root");
  root.innerHTML = `
    <div class="page-stack">
      ${createCardHtml({
        title: "PeakSignal — Residential Electricity Demand & Peak-Load Intelligence",
        subtitle: "Calibrated day-ahead load forecasting and capacity planning built on the UK Power Networks London Smart Meter Trial",
        icon: "activity",
        bodyHtml: `<p style="font-size:14px;line-height:1.7;color:var(--text-body);">
          PeakSignal produces <strong>day-ahead</strong> residential electricity forecasts (kWh) using strictly causal smart-meter lags (&ge; 24 hours: <code>lag_24</code>, <code>lag_48</code>, <code>lag_168</code>, and <code>rolling_mean_24</code>), hourly weather data, calendar signals, and tariff contract metadata. The pipeline combines a LightGBM regressor with an October seasonal hourly residual calibration curve targeting the UK evening peak window (17:00-19:00).
        </p>`,
      })}
      <div class="grid-2">
        ${createCardHtml({
          title: "Problem Statement & Grid Objectives",
          subtitle: "Why day-ahead feeder and household forecasting matters",
          icon: "trend",
          bodyHtml: `<ul class="page-stack" style="gap:10px;font-size:12px;color:var(--text-body);">
            <li><strong>Evening Peak Concentration:</strong> Residential load surges between 17:00 and 19:00 UK time (~1.52x off-peak baseload), driving transformer stress.</li>
            <li><strong>Dynamic Time-of-Use Elasticity:</strong> Accurate day-ahead predictions help aggregators dispatch ToU pricing and shave coincident feeder peaks.</li>
            <li><strong>Honest Scenario Planning:</strong> Weather/calendar counterfactuals run through LightGBM, while festival, capacity, and reduction presets are explicitly marked as manual planner adjustments (not ML).</li>
          </ul>`,
        })}
        ${createCardHtml({
          title: "Feature Leakage Prevention",
          subtitle: "Strictly causal day-ahead engineering",
          icon: "shield",
          bodyHtml: `<ul class="page-stack" style="gap:10px;font-size:12px;color:var(--text-body);">
            <li><strong>24-Hour Minimum Lag:</strong> No lag &lt; 24h is permitted so forecasts for tomorrow never peek at same-day readings.</li>
            <li><strong>Shifted Rolling Mean:</strong> <code>rolling_mean_24</code> is computed over the 24 hours ending at <code>t - 24</code>.</li>
            <li><strong>Chronological Split:</strong> Jan-Sep Train &rarr; October Validation &amp; Bias Calibration &rarr; Jan-Oct Refit &rarr; Nov-Dec Held-Out Test (Peak WAPE 5.74%).</li>
          </ul>`,
        })}
      </div>
      ${createCardHtml({
        title: "System Architecture (Converted Tech Stack)",
        subtitle: "Zero-build multi-page web app + FastAPI inference + Normalized MySQL 8",
        icon: "sliders",
        bodyHtml: `<div class="grid-3" style="gap:14px;">
          <div class="soft-tile"><p class="card-kicker">Frontend</p><strong>Plain HTML5 + CSS3 + Vanilla JS</strong><p class="text-muted" style="font-size:12px;margin-top:4px;">10 separate HTML pages, Chart.js UMD charts, fetch + AbortController, and Planner/Analyst role control.</p></div>
          <div class="soft-tile"><p class="card-kicker">Backend API</p><strong>FastAPI + scikit-learn + LightGBM</strong><p class="text-muted" style="font-size:12px;margin-top:4px;">REST endpoints enforcing Pydantic validation, role-based 403 checks, and parameterized SQL.</p></div>
          <div class="soft-tile"><p class="card-kicker">Database</p><strong>MySQL 8.0.16+ (mysql-connector)</strong><p class="text-muted" style="font-size:12px;margin-top:4px;">Normalized 3NF tables with FOREIGN KEYs, CHECK constraints, and ON DELETE CASCADE.</p></div>
        </div>`,
      })}
    </div>
  `;
  applyRolePermissions();
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), renderAboutPage);
  renderAboutPage();
});
