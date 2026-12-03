/**
 * PeakSignal How It Works / Architecture & Methodology Page (Addendum v3)
 * Module: js/about.js
 *
 * Features plain-language kW vs kWh explanation, Simple <-> Technical dictionary
 * mapping every domain term, Demo data (December 2013 test period) notice,
 * and full technical leakage-prevention & calibration architecture in Detailed view.
 * Zero hardcoded hex literals permitted in this file.
 */

const PLAIN_DICTIONARY_ROWS = [
  {
    simple: "Spare capacity",
    technical: "Headroom",
    meaning: "Kilowatts (kW) left before your group of homes hits its power limit (limit minus highest total use).",
  },
  {
    simple: "Average forecast error",
    technical: "WAPE",
    meaning: "Percentage showing how close the forecast was to real use across all hours (lower is better).",
  },
  {
    simple: "Usage at this hour yesterday",
    technical: "Lag 24h",
    meaning: "Electricity used by the home at the same hour 24 hours ago—ensuring tomorrow's forecast never peeks ahead.",
  },
  {
    simple: "Time-based electricity price",
    technical: "ToU",
    meaning: "Price plan where electricity costs more during busy evening hours (5–7 pm) and less overnight.",
  },
  {
    simple: "Household type",
    technical: "ACORN",
    meaning: "UK neighbourhood group from the 2013 London trial (for example Affluent or Comfortable homes).",
  },
  {
    simple: "Meter ID",
    technical: "MAC ID",
    meaning: "Anonymous code identifying one smart meter in the 2013 trial (for example MAC000010).",
  },
  {
    simple: "Test period the forecast hadn't seen",
    technical: "Held-out test window",
    meaning: "November–December 2013 winter data held back so forecast accuracy is tested fairly on unseen days.",
  },
  {
    simple: "My group of homes",
    technical: "Portfolio",
    meaning: "The set of monitored residential smart meters whose power draw you track against a kilowatt limit.",
  },
  {
    simple: "Highest total use across all homes",
    technical: "Coincident peak",
    meaning: "Peak sum when all homes in your group pull power at the exact same clock hour.",
  },
  {
    simple: "October evening-hour adjustment",
    technical: "Residual calibration",
    meaning: "Small per-hour adjustment learned on October 2013 data so winter evening peaks are not under-predicted.",
  },
];

function renderDictionaryTableHtml() {
  const simple = isSimpleMode();
  return `
    <div class="table-wrap">
      <table class="data-table">
        <caption>Plain-English dictionary mapping Simple view words to Detailed technical terms</caption>
        <thead>
          <tr>
            <th scope="col">Plain word (Simple view)</th>
            <th scope="col">Technical word (Detailed view)</th>
            <th scope="col">What it means</th>
          </tr>
        </thead>
        <tbody>
          ${PLAIN_DICTIONARY_ROWS.map(
            (row) => `
            <tr>
              <td><strong>${escapeHtml(row.simple)}</strong></td>
              <td>${simple ? escapeHtml(row.technical) : `<code>${escapeHtml(row.technical)}</code>`}</td>
              <td style="color:var(--text-2);">${escapeHtml(row.meaning)}</td>
            </tr>`
          ).join("")}
        </tbody>
      </table>
    </div>`;
}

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
            <strong style="font-size:16px;color:var(--text);">${escapeHtml(term)}</strong>
            <span class="badge badge-neutral">Term</span>
          </div>
          <p style="font-size:16px;line-height:1.55;color:var(--text-2);">${escapeHtml(definition)}</p>
        </div>`
        )
        .join("")}
    </div>`;
}

function renderTechnicalDetailsHtml() {
  return `
    ${createCardHtml({
      title: "Dataset &amp; forecasting pipeline summary",
      subtitle: "Strictly causal day-ahead LightGBM with October hourly residual bias calibration",
      icon: "activity",
      bodyHtml: `
        <div class="grid-4" style="gap:12px;margin-bottom:16px;">
          <div class="soft-tile">
            <span class="text-muted" style="font-size:13px;">Trial households ${createGlossaryTip("MAC")}</span>
            <p class="font-display tabular-nums" style="font-size:22px;font-weight:800;margin-top:4px;color:var(--text);">180</p>
            <div class="text-muted" style="font-size:13px;margin-top:2px;">UKPN / UCI London trial</div>
          </div>
          <div class="soft-tile">
            <span class="text-muted" style="font-size:13px;">Hourly observations</span>
            <p class="font-display tabular-nums" style="font-size:22px;font-weight:800;margin-top:4px;color:var(--text);">1,576,800</p>
            <div class="text-muted" style="font-size:13px;margin-top:2px;">Full 2013 calendar year</div>
          </div>
          <div class="soft-tile">
            <span class="text-muted" style="font-size:13px;">Train &amp; calibration split</span>
            <p class="font-display" style="font-size:22px;font-weight:800;margin-top:4px;color:var(--text);">Jan–Oct 2013</p>
            <div class="text-muted" style="font-size:13px;margin-top:2px;">October residual ${createGlossaryTip("calibration", "calibration")}</div>
          </div>
          <div class="soft-tile">
            <span class="text-muted" style="font-size:13px;">Held-out test ${createGlossaryTip("held-out")}</span>
            <p class="font-display tabular-nums" style="font-size:22px;font-weight:800;margin-top:4px;color:var(--text);">Nov–Dec 2013</p>
            <div class="text-muted" style="font-size:13px;margin-top:2px;">5.74% peak ${createGlossaryTip("WAPE", "WAPE")} (vs. 6.26% naive)</div>
          </div>
        </div>
        <p style="font-size:16px;line-height:1.65;color:var(--text);">
          PeakSignal produces <strong>day-ahead</strong> residential electricity forecasts (kWh) using strictly causal smart-meter ${createGlossaryTip("lag", "lags")} (&ge; 24 hours: <code>lag_24</code>, <code>lag_48</code>, <code>lag_168</code>, and shifted <code>rolling_mean_24</code>), hourly weather variables, calendar signals, and tariff contract metadata. A LightGBM regressor trained on Jan–Oct 2013 is paired with an October seasonal hourly residual bias curve targeting the UK evening peak window (17:00–19:00).
        </p>`,
    })}

    <div class="grid-2" style="margin-top:16px;">
      ${createCardHtml({
        title: "Portfolio objectives &amp; capacity framing",
        subtitle: "Household portfolio planning (Option C) for residential aggregators",
        icon: "trend",
        bodyHtml: `<ul class="page-stack" style="gap:10px;font-size:16px;line-height:1.6;color:var(--text);">
          <li><strong>Evening peak concentration:</strong> Residential demand rises between 17:00 and 19:00 UK clock time (~1.52x off-peak baseload), driving portfolio peak draw.</li>
          <li><strong>Coincident peak &amp; headroom:</strong> ${createGlossaryTip("coincident peak", "Coincident peak")} sums simultaneous household draws at each clock hour so ${createGlossaryTip("headroom", "headroom")} is evaluated consistently against allocated kW (&lt;80% OK, 80–100% Getting close, &gt;100% Over limit).</li>
          <li><strong>Honest scenario separation:</strong> Weather and ${createGlossaryTip("ToU", "ToU")} counterfactuals run through LightGBM, whereas festival, capacity, and demand-reduction presets are labelled as manual planner adjustments (not ML).</li>
        </ul>`,
      })}
      ${createCardHtml({
        title: "Feature leakage prevention &amp; calibration",
        subtitle: "Strictly causal day-ahead engineering and chronological validation",
        icon: "shield",
        bodyHtml: `<ul class="page-stack" style="gap:10px;font-size:16px;line-height:1.6;color:var(--text);">
          <li><strong>24-hour minimum lag:</strong> No lag &lt; 24h is permitted, ensuring tomorrow's forecast never inspects same-day smart-meter readings.</li>
          <li><strong>Shifted rolling mean:</strong> <code>rolling_mean_24</code> summarizes the 24-hour window ending at <code>t - 24</code> across ${createGlossaryTip("ACORN", "ACORN")} segments.</li>
          <li><strong>Chronological pipeline:</strong> Jan–Sep base training &rarr; October validation &amp; hourly residual bias calibration &rarr; Jan–Oct refit &rarr; Nov–Dec held-out winter test (5.74% peak WAPE).</li>
        </ul>`,
      })}
    </div>

    <div style="margin-top:16px;">
      ${createCardHtml({
        title: "Technical glossary",
        subtitle: "Plain-English definitions for every domain metric and modeling term used across PeakSignal",
        icon: "info",
        bodyHtml: renderGlossaryGridHtml(),
      })}
    </div>

    <div style="margin-top:16px;">
      ${createCardHtml({
        title: "System architecture",
        subtitle: "Zero-build multi-page frontend + FastAPI inference + normalized relational store",
        icon: "sliders",
        bodyHtml: `<div class="grid-3" style="gap:14px;">
          <div class="soft-tile">
            <div class="card-kicker">Frontend</div>
            <strong style="font-size:14px;color:var(--text);">HTML5 + CSS3 + Vanilla JS</strong>
            <div class="text-muted" style="font-size:14px;margin-top:4px;line-height:1.5;">10 static pages, Chart.js UMD charts, AbortController fetch lifecycle, and Manager/Analyst role controls.</div>
          </div>
          <div class="soft-tile">
            <div class="card-kicker">Backend API</div>
            <strong style="font-size:14px;color:var(--text);">FastAPI + scikit-learn + LightGBM</strong>
            <div class="text-muted" style="font-size:14px;margin-top:4px;line-height:1.5;">REST endpoints enforcing Pydantic input validation, role-based 403 write protection, and parameterized SQL.</div>
          </div>
          <div class="soft-tile">
            <div class="card-kicker">Database</div>
            <strong style="font-size:14px;color:var(--text);">MySQL 8 (3NF Normalized Schema)</strong>
            <div class="text-muted" style="font-size:14px;margin-top:4px;line-height:1.5;">MySQL 8 persistence with foreign keys, unified 80/100 capacity thresholds, 24h portfolio daily curve, and 30-day soft-delete/restore.</div>
          </div>
        </div>`,
      })}
    </div>`;
}

function renderAboutPage() {
  const root = document.getElementById("page-root");
  const simple = isSimpleMode();

  const headerActions = `
    <a href="model-insights.html" class="btn btn-secondary">${simple ? "Forecast accuracy" : "Model benchmarks"}</a>
    <a href="forecast.html" class="btn btn-primary">${simple ? "Run a forecast" : "Run forecast"}</a>`;

  const demoAndKwCard = createCardHtml({
    title: simple ? "The basics: Power limits, units &amp; 2013 demo data" : "Units, demo dataset &amp; safety checks",
    subtitle: simple
      ? "Plain guide to kilowatts (kW), kilowatt-hours (kWh), and where the numbers come from"
      : "UKPN / UCI London Smart Meter Trial (2013) &middot; Causal day-ahead forecast framework",
    icon: "info",
    primary: true,
    bodyHtml: `
      <div class="alert-banner alert-info">
        ${getIconSvg("calendar")}
        <span><strong>Demo data: December 2013 test period.</strong> All readings come from 180 real London homes across 2013 (1,576,800 hourly smart-meter readings). November–December 2013 was held back so the forecast is tested honestly on unseen winter days.</span>
      </div>
      ${buildKwVsKwhCardHtml()}
      <div class="soft-tile" style="margin-top:10px;">
        <strong style="font-size:16px;color:var(--text);">How limit status badges work on every screen</strong>
        <p style="font-size:16px;color:var(--text-2);margin-top:6px;line-height:1.5;">
          <strong>OK:</strong> below 80% of your kilowatt limit.
          <strong>Getting close:</strong> 80% to 100% of your limit.
          <strong>Over limit:</strong> above 100% of your limit.
        </p>
      </div>`,
  });

  const dictionaryCard = createCardHtml({
    title: "Plain-language dictionary (Simple &harr; Technical)",
    subtitle: "Switch between Simple and Detailed at the top right anytime—every technical word maps to a plain phrase",
    icon: "file",
    bodyHtml: renderDictionaryTableHtml(),
  });

  const technicalContent = renderTechnicalDetailsHtml();

  root.innerHTML = `
    <div class="page-stack">
      ${buildPageHeaderHtml({ pageFile: "about.html", actionHtml: headerActions })}

      ${demoAndKwCard}
      ${dictionaryCard}

      ${
        simple
          ? `<details class="help-card" id="about-technical-details">
              <summary>
                <span>More details: Forecasting method, leakage safety checks &amp; system architecture</span>
                <span style="font-size:14px;font-weight:600;">Open / Close</span>
              </summary>
              <div style="padding-top:14px;">${technicalContent}</div>
            </details>`
          : technicalContent
      }

      ${buildPageHelpDetailsHtml("about.html")}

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
