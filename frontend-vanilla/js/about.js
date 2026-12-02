/**
 * PeakSignal Architecture & Methodology Page (Clarity Design System)
 * Module: js/about.js
 *
 * Renders the dataset & day-ahead Calibrated LightGBM pipeline summary,
 * feature leakage safeguards, Technical Glossary (sourced from GLOSSARY_TERMS),
 * and system architecture overview.
 * Zero hardcoded hex literals permitted in this file.
 */

function renderGlossaryGridHtml() {
  const entries = typeof GLOSSARY_TERMS !== "undefined" ? Object.entries(GLOSSARY_TERMS) : [];
  if (!entries.length) {
    return createEmptyStateHtml({
      title: "Glossary unavailable",
      message: "Shared domain glossary definitions could not be loaded.",
    });
  }
  return `
    <div class="grid-3" style="gap:12px;">
      ${entries
        .map(
          ([term, definition]) => `
        <div class="soft-tile" style="display:flex;flex-direction:column;gap:6px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <strong style="font-size:14px;color:var(--text);">${escapeHtml(term)}</strong>
            <span class="badge badge-neutral">Term</span>
          </div>
          <p style="font-size:13px;line-height:1.55;color:var(--text-2);">${escapeHtml(definition)}</p>
        </div>`
        )
        .join("")}
    </div>`;
}

function renderAboutPage() {
  const root = document.getElementById("page-root");

  root.innerHTML = `
    <div class="page-stack">
      <div class="hero-row">
        <div>
          <h1 class="hero-title">Architecture &amp; methodology</h1>
          <p class="hero-sub">Calibrated day-ahead load forecasting and residential portfolio capacity planning on the UKPN London Smart Meter Trial.</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <a href="model-insights.html" class="btn btn-secondary">Model benchmarks</a>
          <a href="forecast.html" class="btn btn-primary">Run forecast</a>
        </div>
      </div>

      ${createCardHtml({
        title: "Dataset &amp; forecasting pipeline summary",
        subtitle: "Strictly causal day-ahead LightGBM with October hourly residual bias calibration",
        icon: "activity",
        primary: true,
        bodyHtml: `
          <div class="grid-4" style="gap:12px;margin-bottom:16px;">
            <div class="soft-tile">
              <span class="text-muted" style="font-size:13px;">Trial households ${createGlossaryTip("MAC")}</span>
              <p class="font-display tabular-nums" style="font-size:22px;font-weight:800;margin-top:4px;color:var(--text);">180</p>
              <p class="text-muted" style="font-size:13px;margin-top:2px;">UKPN / UCI London trial</p>
            </div>
            <div class="soft-tile">
              <span class="text-muted" style="font-size:13px;">Hourly observations</span>
              <p class="font-display tabular-nums" style="font-size:22px;font-weight:800;margin-top:4px;color:var(--text);">1,576,800</p>
              <p class="text-muted" style="font-size:13px;margin-top:2px;">Full 2013 calendar year</p>
            </div>
            <div class="soft-tile">
              <span class="text-muted" style="font-size:13px;">Train &amp; calibration split</span>
              <p class="font-display" style="font-size:22px;font-weight:800;margin-top:4px;color:var(--text);">Jan–Oct 2013</p>
              <p class="text-muted" style="font-size:13px;margin-top:2px;">October residual ${createGlossaryTip("calibration", "calibration")}</p>
            </div>
            <div class="soft-tile">
              <span class="text-muted" style="font-size:13px;">Held-out test ${createGlossaryTip("held-out")}</span>
              <p class="font-display tabular-nums" style="font-size:22px;font-weight:800;margin-top:4px;color:var(--text);">Nov–Dec 2013</p>
              <p class="text-muted" style="font-size:13px;margin-top:2px;">5.74% peak ${createGlossaryTip("WAPE", "WAPE")}</p>
            </div>
          </div>
          <p style="font-size:14px;line-height:1.65;color:var(--text);">
            PeakSignal produces <strong>day-ahead</strong> residential electricity forecasts (kWh) using strictly causal smart-meter ${createGlossaryTip("lag", "lags")} (&ge; 24 hours: <code>lag_24</code>, <code>lag_48</code>, <code>lag_168</code>, and shifted <code>rolling_mean_24</code>), hourly weather variables, calendar signals, and tariff contract metadata. A LightGBM regressor trained on Jan–Oct 2013 is paired with an October seasonal hourly residual bias curve targeting the UK evening peak window (17:00–19:00).
          </p>`,
      })}

      <div class="grid-2">
        ${createCardHtml({
          title: "Portfolio objectives &amp; capacity framing",
          subtitle: "Household portfolio planning (Option C) for residential aggregators",
          icon: "trend",
          bodyHtml: `<ul class="page-stack" style="gap:10px;font-size:13px;line-height:1.6;color:var(--text);">
            <li><strong>Evening peak concentration:</strong> Residential demand rises between 17:00 and 19:00 UK clock time (~1.52x off-peak baseload), driving portfolio peak draw.</li>
            <li><strong>Coincident peak &amp; headroom:</strong> ${createGlossaryTip("coincident peak", "Coincident peak")} sums simultaneous household draws at each clock hour so ${createGlossaryTip("headroom", "headroom")} is evaluated cleanly against allocated kW (&lt;70% Good, 70–85% Watch, &gt;85% Poor).</li>
            <li><strong>Honest scenario separation:</strong> Weather and ${createGlossaryTip("ToU", "ToU")} counterfactuals run through LightGBM, whereas festival, capacity, and demand-reduction presets are labelled as manual planner adjustments (not ML).</li>
          </ul>`,
        })}
        ${createCardHtml({
          title: "Feature leakage prevention &amp; calibration",
          subtitle: "Strictly causal day-ahead engineering and chronological validation",
          icon: "shield",
          bodyHtml: `<ul class="page-stack" style="gap:10px;font-size:13px;line-height:1.6;color:var(--text);">
            <li><strong>24-hour minimum lag:</strong> No lag &lt; 24h is permitted, ensuring tomorrow's forecast never inspects same-day smart-meter readings.</li>
            <li><strong>Shifted rolling mean:</strong> <code>rolling_mean_24</code> summarizes the 24-hour window ending at <code>t - 24</code> across ${createGlossaryTip("ACORN", "ACORN")} segments.</li>
            <li><strong>Chronological pipeline:</strong> Jan–Sep base training &rarr; October validation &amp; hourly residual bias calibration &rarr; Jan–Oct refit &rarr; Nov–Dec held-out winter test (5.74% peak WAPE).</li>
          </ul>`,
        })}
      </div>

      ${createCardHtml({
        title: "Technical glossary",
        subtitle: "Plain-English definitions for every domain metric and modeling term used across PeakSignal",
        icon: "info",
        bodyHtml: renderGlossaryGridHtml(),
      })}

      ${createCardHtml({
        title: "System architecture",
        subtitle: "Zero-build multi-page frontend + FastAPI inference + normalized relational store",
        icon: "sliders",
        bodyHtml: `<div class="grid-3" style="gap:14px;">
          <div class="soft-tile">
            <p class="card-kicker">Frontend</p>
            <strong style="font-size:14px;color:var(--text);">HTML5 + CSS3 + Vanilla JS</strong>
            <p class="text-muted" style="font-size:13px;margin-top:4px;line-height:1.5;">10 static pages, Chart.js UMD charts, AbortController fetch lifecycle, and Planner/Analyst role controls.</p>
          </div>
          <div class="soft-tile">
            <p class="card-kicker">Backend API</p>
            <strong style="font-size:14px;color:var(--text);">FastAPI + scikit-learn + LightGBM</strong>
            <p class="text-muted" style="font-size:13px;margin-top:4px;line-height:1.5;">REST endpoints enforcing Pydantic input validation, role-based 403 write protection, and parameterized SQL.</p>
          </div>
          <div class="soft-tile">
            <p class="card-kicker">Database</p>
            <strong style="font-size:14px;color:var(--text);">Normalized 3NF Relational Schema</strong>
            <p class="text-muted" style="font-size:13px;margin-top:4px;line-height:1.5;">MySQL 8 / SQLite persistence with foreign keys, check constraints, and cascading deletes across portfolios and audit logs.</p>
          </div>
        </div>`,
      })}

      ${createProvenanceFooterHtml({
        dataset: "UKPN / UCI London Smart Meter Trial (180 households, 1,576,800 hourly readings)",
        windowText: "Train Jan-Oct 2013; held-out test Nov-Dec 2013",
        modelText: "Calibrated LightGBM (lags >= 24h)",
        calibrationText: "October hourly residual bias adjustment",
      })}
    </div>
  `;
  applyRolePermissions();
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), renderAboutPage);
  renderAboutPage();
});
