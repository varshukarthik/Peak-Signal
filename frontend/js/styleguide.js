/**
 * PeakSignal Styleguide Renderer (Phase 1 Gate)
 * Module: js/styleguide.js
 *
 * Renders every token swatch, typography sample, status badge, KPI card,
 * segmented control, scenario card, form group, insight tile, empty state,
 * glossary tooltip, and Chart.js variant for contrast and visual verification.
 */

const sgCharts = {};

function renderStyleguide() {
  const root = document.getElementById("page-root");
  const tokenSwatches = [
    { name: "--bg", label: "Page background", varName: "var(--bg)", fg: "var(--text)" },
    { name: "--card", label: "Card surface", varName: "var(--card)", fg: "var(--text)" },
    { name: "--border", label: "Border & grid", varName: "var(--border)", fg: "var(--text)" },
    { name: "--tint", label: "Selected / hover tint", varName: "var(--tint)", fg: "var(--text)" },
    { name: "--text", label: "Primary text", varName: "var(--text)", fg: "var(--card)" },
    { name: "--text-2", label: "Secondary text", varName: "var(--text-2)", fg: "var(--card)" },
    { name: "--actual", label: "Actual & controls", varName: "var(--actual)", fg: "var(--card)" },
    { name: "--forecast", label: "Forecast (line/bar)", varName: "var(--forecast)", fg: "var(--card)" },
    { name: "--forecast-text", label: "Forecast (text)", varName: "var(--forecast-text)", fg: "var(--card)" },
    { name: "--compare", label: "Comparison series", varName: "var(--compare)", fg: "var(--card)" },
    { name: "--baseline", label: "Baseline (lines/bars)", varName: "var(--baseline)", fg: "var(--card)" },
    { name: "--baseline-text", label: "Baseline (text)", varName: "var(--baseline-text)", fg: "var(--card)" },
    { name: "--error-direction", label: "Error direction", varName: "var(--error-direction)", fg: "var(--card)" },
  ];

  const loadSwatches = [
    { label: "Off-peak (<0.30 kWh)", bg: "var(--load-offpeak)", fg: "var(--text)" },
    { label: "Low (0.30-0.45)", bg: "var(--load-low)", fg: "var(--text)" },
    { label: "Mid (0.45-0.60)", bg: "var(--load-mid)", fg: "var(--text)" },
    { label: "High (0.60-0.72)", bg: "var(--load-high)", fg: "var(--text)" },
    { label: "Peak (>=0.72)", bg: "var(--load-peak)", fg: "var(--card)" },
  ];

  const glossaryHtml = Object.keys(GLOSSARY_TERMS)
    .map((term) => `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border:1px solid var(--border);border-radius:var(--radius-pill);background:var(--bg);">${createGlossaryTip(term, term)}</span>`)
    .join("");

  root.innerHTML = `
    <div class="page-stack">
      <div class="hero-row">
        <div>
          <h1 class="hero-title">Clarity design system styleguide</h1>
          <p class="hero-sub">Phase 1 reference rendering every shared token, component, status variant, and Chart.js encoding.</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary">Secondary action</button>
          <button type="button" class="btn btn-primary">Primary action</button>
          <button type="button" class="btn btn-danger btn-sm">Danger action</button>
        </div>
      </div>

      ${createCardHtml({
        title: "Design tokens & load-intensity scale",
        subtitle: "All CSS colors are defined once in css/tokens.css; zero raw hex values elsewhere.",
        bodyHtml: `
          <div class="grid-4" style="gap:10px;margin-bottom:14px;">
            ${tokenSwatches.map((s) => `
              <div style="border:1px solid var(--border);border-radius:8px;overflow:hidden;background:var(--card);font-size:13px;">
                <div style="height:24px;background:${s.varName};border-bottom:1px solid var(--border-subtle);"></div>
                <div style="padding:8px 10px;color:var(--text);">
                  <strong class="mono-id">${s.name}</strong>
                  <div style="color:var(--text-2);">${escapeHtml(s.label)}</div>
                </div>
              </div>`).join("")}
          </div>
          <div class="load-legend">
            <strong>Load-intensity scale:</strong>
            ${loadSwatches.map((s) => `<span class="badge" style="background:${s.bg};color:${s.fg};border-color:var(--border);">${escapeHtml(s.label)}</span>`).join("")}
          </div>`,
      })}

      <div class="grid-4">
        ${createKpiCardHtml({
          title: "Neutral KPI card",
          value: "1.616",
          unit: "kWh",
          subtitle: "Day-ahead household forecast",
          deltaHtml: `<span>Neutral baseline delta</span>`,
        })}
        ${createKpiCardHtml({
          title: "Good status KPI",
          value: "52.0",
          unit: "%",
          subtitle: "Well below 70% threshold",
          statusBadgeHtml: createStatusBadge("Good", "Good"),
        })}
        ${createKpiCardHtml({
          title: "Watch status KPI",
          value: "78.4",
          unit: "%",
          subtitle: "Between 70% and 85%",
          statusBadgeHtml: createStatusBadge("Watch", "Watch"),
          glossaryKey: "headroom",
        })}
        ${createKpiCardHtml({
          title: "Poor status KPI",
          value: "88.0",
          unit: "%",
          subtitle: "Exceeds 85% utilisation limit",
          statusBadgeHtml: createStatusBadge("Poor", "Poor"),
          glossaryKey: "coincident peak",
        })}
      </div>

      <div class="grid-2">
        ${createCardHtml({
          title: "Segmented control, badges & glossary tooltips",
          subtitle: "Accessible keyboard focus, icon + word status pills, and all 9 glossary terms.",
          actionHtml: createSegmentedControlHtml({
            id: "sg-seg",
            label: "Sample horizon",
            activeValue: "72",
            items: [
              { value: "24", label: "24 Hours" },
              { value: "48", label: "48 Hours" },
              { value: "72", label: "72 Hours" },
              { href: "#custom", label: "Custom" },
            ],
          }),
          bodyHtml: `
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
              ${createStatusBadge("Normal", "Normal")}
              ${createStatusBadge("Elevated", "Elevated")}
              ${createStatusBadge("Critical", "Critical")}
              ${createStatusBadge("Sufficient", "Sufficient")}
              ${createStatusBadge("Limited Headroom", "Limited Headroom")}
              ${createStatusBadge("Exceeded", "Exceeded")}
              ${createStatusBadge("Forecast", "Forecast value")}
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">${glossaryHtml}</div>
            <div class="grid-2" style="gap:10px;">
              ${createScenarioCardHtml({ title: "Normal Conditions", desc: "Selected ML scenario variant", attrName: "data-sg", attrVal: "a", active: true })}
              ${createScenarioCardHtml({ title: "Festival Adjustment", desc: "Unselected planner adjustment", attrName: "data-sg", attrVal: "b", active: false })}
            </div>`,
        })}

        ${createCardHtml({
          title: "Form field groups, insight tiles & empty state",
          subtitle: "Standard sans-serif inputs (monospace reserved for MAC IDs and timestamps).",
          bodyHtml: `
            ${createFormGroupHtml({
              title: "Sample demand inputs",
              bodyHtml: `
                <div class="grid-2" style="gap:10px;">
                  ${createFormFieldHtml({
                    labelHtml: `Lag 24h (kWh) ${createGlossaryTip("lag")}`,
                    inputHtml: `<input class="input-control" type="number" value="0.620" />`,
                    helper: "Non-negative reading >= 0",
                  })}
                  ${createFormFieldHtml({
                    labelHtml: `Household ID ${createGlossaryTip("MAC")}`,
                    inputHtml: `<input class="input-control mono-id" type="text" value="MAC000010" readonly />`,
                    helper: "Monospace reserved for IDs",
                  })}
                </div>`,
            })}
            <div class="grid-2" style="gap:10px;margin-top:12px;">
              ${createInsightTileHtml({ label: "Peak hour", value: "19:00", detail: "Mean draw 0.769 kWh" })}
              ${createEmptyStateHtml({ title: "No sample runs yet", message: "Run a forecast or scenario to populate this table." })}
            </div>`,
        })}
      </div>

      <div class="grid-2">
        ${createChartCardHtml({
          title: "Dual-series + UK peak shading",
          subtitle: "Solid navy actual, long-dashed orange forecast, dotted teal comparison, shaded 17:00-19:00 UK peak.",
          canvasId: "sg-line-chart",
          chartBoxClass: "chart-box-md",
          primary: true,
          legendHtml: createChartLegendHtml([
            { kind: "actual", label: "Actual measured (solid)" },
            { kind: "forecast", label: "Model forecast (dashed)" },
            { kind: "compare", label: "Comparison observed (dotted)" },
            { kind: "box", label: "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
          ]),
          caption: "Synthetic styleguide demonstration: peak demand concentrates in 17:00-19:00 while forecast follows actual trend.",
        })}

        ${createChartCardHtml({
          title: "Load-intensity bars & error direction",
          subtitle: "Neutral zero-line with Over-forecast / Under-forecast labels (no green/red hue).",
          canvasId: "sg-error-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: createChartLegendHtml([
            { kind: "baseline", label: "Error direction (Actual - Forecast)" },
          ]),
          caption: "Errors above zero indicate under-forecasting; errors below zero indicate over-forecasting.",
        })}
      </div>

      ${createProvenanceFooterHtml()}
    </div>
  `;

  renderStyleguideCharts();
}

function renderStyleguideCharts() {
  const t = getClarityTokens();
  const labels = ["00:00", "03:00", "06:00", "09:00", "12:00", "15:00", "17:00", "18:00", "19:00", "21:00"];
  if (sgCharts.line) sgCharts.line.destroy();
  sgCharts.line = new Chart(document.getElementById("sg-line-chart").getContext("2d"), {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "Actual", shortLabel: "Actual", data: [0.35, 0.25, 0.34, 0.53, 0.51, 0.5, 0.66, 0.77, 0.78, 0.68], ...getDatasetStyle("actual"), fill: true },
        { label: "Forecast", shortLabel: "Forecast", data: [0.38, 0.28, 0.36, 0.49, 0.54, 0.52, 0.61, 0.71, 0.73, 0.64], ...getDatasetStyle("forecast") },
        { label: "Compare", shortLabel: "Compare", data: [0.32, 0.27, 0.3, 0.46, 0.57, 0.56, 0.64, 0.74, 0.75, 0.65], ...getDatasetStyle("compare") },
      ],
    },
    options: getBaseChartOptions({
      yTitle: "Load (kWh)",
      xMaxTicks: 8,
      showLegend: false,
      rightPad: 66,
      ukPeakBand: { enabled: true, label: "UK peak" },
      directLabels: { enabled: true, lineLabels: true },
    }),
  });

  if (sgCharts.err) sgCharts.err.destroy();
  sgCharts.err = new Chart(document.getElementById("sg-error-chart").getContext("2d"), {
    type: "bar",
    data: {
      labels: ["15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00"],
      datasets: [{
        label: "Residual (kWh)",
        data: [-0.02, 0.03, 0.05, 0.06, 0.05, -0.04, 0.04],
        backgroundColor: t.errorDirection,
        borderRadius: 4,
      }],
    },
    options: getBaseChartOptions({
      yTitle: "Residual (kWh)",
      beginAtZero: false,
      showLegend: false,
      errorDirection: { enabled: true, positiveLabel: "Under-forecast (+)", negativeLabel: "Over-forecast (-)" },
    }),
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), renderStyleguide);
  renderStyleguide();
});
