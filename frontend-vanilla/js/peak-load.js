/**
 * PeakSignal Peak Load Thresholds Page (Clarity UI)
 * Module: js/peak-load.js
 *
 * Calibrates Elevated/Critical kWh thresholds, plots 24h diurnal load-intensity
 * profile (with UK peak band & threshold limits) and 30-day evening stress chart
 * (Normal/Baseline, Elevated/Watch, Critical/Poor), and lists top coincident
 * peak contributors and high-demand alerts.
 *
 * Zero hardcoded hex literals; all colors read from CSS tokens via charts.js.
 */

const peakState = {
  elevated: 0.65,
  critical: 0.85,
  data: null,
  contributors: null,
  hourlyChart: null,
  dailyChart: null,
};

async function loadPeakLoadPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Calculating peak load thresholds & evening portfolio stress...");
  try {
    const [peakData, contribData] = await Promise.all([
      getPeakLoadAnalytics({
        elevated_threshold: peakState.elevated,
        critical_threshold: Math.max(peakState.critical, peakState.elevated + 0.05),
      }),
      getPeakContributors().catch(() => null),
    ]);
    peakState.data = peakData;
    peakState.contributors = contribData;
    renderPeakLoadPage();
  } catch (err) {
    showError(root, extractApiError(err), loadPeakLoadPage);
  }
}

function buildHourlyRiskCaption(hourly, s) {
  if (!hourly || !hourly.length) return "No hourly profile data available.";
  const elev = Number(s.elevated_threshold);
  const crit = Number(s.critical_threshold);
  const elevHours = hourly.filter((h) => h.status === "Elevated").length;
  const critHours = hourly.filter((h) => h.status === "Critical").length;
  let peakPt = hourly[0];
  hourly.forEach((h) => {
    if (Number(h.mean_kwh) > Number(peakPt.mean_kwh)) peakPt = h;
  });
  const headroomKwh = crit - Number(peakPt.mean_kwh);
  const marginText = headroomKwh >= 0
    ? `${headroomKwh.toFixed(3)} kWh headroom below Critical (${crit.toFixed(2)} kWh)`
    : `${Math.abs(headroomKwh).toFixed(3)} kWh above Critical (${crit.toFixed(2)} kWh)`;
  return `At ${elev.toFixed(2)} / ${crit.toFixed(2)} kWh limits, ${critHours} hours are Critical and ${elevHours} are Elevated; peak at ${peakPt.label} (${Number(peakPt.mean_kwh).toFixed(3)} kWh) leaves ${marginText}.`;
}

function buildDailyRiskCaption(days, s) {
  if (!days || !days.length) return "No recent 30-day evening peak records available.";
  const crit = Number(s.critical_threshold);
  const elev = Number(s.elevated_threshold);
  const critCount = days.filter((d) => d.status === "Critical").length;
  const elevCount = days.filter((d) => d.status === "Elevated").length;
  const normCount = days.length - critCount - elevCount;
  let maxDay = days[0];
  days.forEach((d) => {
    if (Number(d.peak_period_kwh) > Number(maxDay.peak_period_kwh)) maxDay = d;
  });
  return `Across ${days.length} recent days, ${critCount} reached Critical (>= ${crit.toFixed(2)} kWh), ${elevCount} were Elevated (>= ${elev.toFixed(2)} kWh), and ${normCount} stayed Normal; highest evening peak was ${Number(maxDay.peak_period_kwh).toFixed(3)} kWh on ${maxDay.date}.`;
}

function renderPeakLoadPage() {
  const root = document.getElementById("page-root");
  const d = peakState.data;
  const s = d.summary;
  const elev = Number(s.elevated_threshold);
  const crit = Number(s.critical_threshold);

  const peakEval = classifyDemand(Number(s.peak_hour_avg_kwh), elev, crit);
  const lowEval = classifyDemand(Number(s.lowest_hour_avg_kwh), elev, crit);
  const critDaysStatus = s.critical_days_count > 0 ? "Poor" : "Good";
  const critDaysLabel = s.critical_days_count > 0 ? "Exceeded" : "Normal";
  const meterHeadroom = crit - Number(s.peak_hour_avg_kwh);

  const hourlyVals = (d.hourly_profile || []).map((x) => Number(x.mean_kwh));
  const minH = hourlyVals.length ? Math.min(...hourlyVals) : 0;
  const maxH = hourlyVals.length ? Math.max(...hourlyVals) : 1;
  const spanH = maxH - minH;
  const t1 = (minH + spanH * 0.2).toFixed(2);
  const t2 = (minH + spanH * 0.4).toFixed(2);
  const t3 = (minH + spanH * 0.6).toFixed(2);
  const t4 = (minH + spanH * 0.8).toFixed(2);

  const hourlyLegend = createChartLegendHtml([
    { kind: "box", label: `<= ${t1}`, tokenVar: "var(--load-offpeak)" },
    { kind: "box", label: `${t1}-${t2}`, tokenVar: "var(--load-low)" },
    { kind: "box", label: `${t2}-${t3}`, tokenVar: "var(--load-mid)" },
    { kind: "box", label: `${t3}-${t4}`, tokenVar: "var(--load-high)" },
    { kind: "box", label: `> ${t4} kWh`, tokenVar: "var(--load-peak)" },
    { kind: "box", label: "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);

  const dailyLegend = createChartLegendHtml([
    { kind: "box", label: `Normal (< ${elev.toFixed(2)} kWh)`, tokenVar: "var(--baseline)" },
    { kind: "box", label: `Elevated (${elev.toFixed(2)}-${(crit - 0.01).toFixed(2)} kWh)`, tokenVar: "var(--watch)" },
    { kind: "box", label: `Critical (>= ${crit.toFixed(2)} kWh)`, tokenVar: "var(--poor)" },
  ]);

  root.innerHTML = `
    <div class="page-stack">
      ${buildThresholdControlsHtml(meterHeadroom)}
      <div class="grid-4">
        ${createKpiCardHtml({
          title: "Peak hour avg",
          value: Number(s.peak_hour_avg_kwh).toFixed(3),
          unit: "kWh",
          subtitle: `Peak at ${String(s.peak_hour).padStart(2, "0")}:00`,
          statusBadgeHtml: createStatusBadge(peakEval.status, peakEval.label),
        })}
        ${createKpiCardHtml({
          title: "Lowest baseload avg",
          value: Number(s.lowest_hour_avg_kwh).toFixed(3),
          unit: "kWh",
          subtitle: `Min at ${String(s.lowest_hour).padStart(2, "0")}:00`,
          statusBadgeHtml: createStatusBadge(lowEval.status, lowEval.label),
        })}
        ${createKpiCardHtml({
          title: "Critical stress days",
          value: String(s.critical_days_count),
          subtitle: `>= ${crit.toFixed(2)} kWh limit`,
          statusBadgeHtml: createStatusBadge(critDaysStatus, critDaysLabel),
        })}
        ${createKpiCardHtml({
          title: "Critical headroom",
          value: `${meterHeadroom >= 0 ? "+" : ""}${meterHeadroom.toFixed(3)}`,
          unit: "kWh",
          subtitle: `Max single meter: ${Number(s.single_meter_max_kwh).toFixed(2)} kWh (${s.elevated_days_count} elevated days)`,
          glossaryKey: "headroom",
        })}
      </div>
      <div class="grid-2">
        ${createChartCardHtml({
          title: "24-hour diurnal load & threshold profile",
          subtitle: `Load-intensity bars vs Elevated (${elev.toFixed(2)}) and Critical (${crit.toFixed(2)}) limits`,
          canvasId: "peak-hourly-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: hourlyLegend,
          caption: buildHourlyRiskCaption(d.hourly_profile, s),
          primary: true,
        })}
        ${createChartCardHtml({
          title: "Recent 30-day evening peak (17:00-19:00)",
          subtitle: "Daily winter peak-period kWh classified by threshold state",
          canvasId: "peak-daily-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: dailyLegend,
          caption: buildDailyRiskCaption(d.daily_peaks_recent, s),
        })}
      </div>
      ${buildContributorsCard()}
      ${buildAlertsTableCard()}
      ${createProvenanceFooterHtml({
        dataset: "UKPN / UCI London Smart Meter Trial (180 households, 1,576,800 hourly readings)",
        windowText: "Full 2013 trial thresholds & recent 30-day Dec 2013 evening peak window",
        modelText: `Threshold classifier (Elevated >= ${elev.toFixed(2)} kWh, Critical >= ${crit.toFixed(2)} kWh)`,
        calibrationText: "Observed hourly household & portfolio readings",
      })}
    </div>
  `;
  bindPeakEvents();
  renderPeakCharts();
  applyRolePermissions();
}

function buildThresholdControlsHtml(meterHeadroom) {
  return createCardHtml({
    title: "Peak load & configurable alert thresholds",
    subtitle: `Calibrate Elevated and Critical kWh/household limits to monitor ${createGlossaryTip("coincident peak", "coincident peak")} stress across the 24-hour cycle (current peak margin: ${meterHeadroom >= 0 ? "+" : ""}${meterHeadroom.toFixed(3)} kWh).`,
    icon: "sliders",
    actionHtml: `<button type="button" id="recalc-peak-btn" class="btn btn-primary btn-sm">Recalculate alerts</button>`,
    bodyHtml: `
      <div class="grid-2" style="gap:20px;">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;margin-bottom:6px;">
            <label for="elev-slider" style="font-weight:600;">Elevated load threshold (Watch)</label>
            <strong id="elev-val-label" class="tabular-nums text-amber">${peakState.elevated.toFixed(2)} kWh</strong>
          </div>
          <input id="elev-slider" type="range" min="0.35" max="1.00" step="0.05" value="${peakState.elevated}" />
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;margin-bottom:6px;">
            <label for="crit-slider" style="font-weight:600;">Critical stress threshold (Poor)</label>
            <strong id="crit-val-label" class="tabular-nums text-red">${peakState.critical.toFixed(2)} kWh</strong>
          </div>
          <input id="crit-slider" type="range" min="0.50" max="1.40" step="0.05" value="${peakState.critical}" />
        </div>
      </div>`,
  });
}

function buildContributorsCard() {
  const c = peakState.contributors;
  if (!c || !c.contributors || !c.contributors.length) return "";
  const rows = c.contributors
    .map(
      (row) => `
    <tr>
      <td class="tabular-nums">${row.rank}</td>
      <td class="mono-id" style="font-weight:700;">${escapeHtml(row.household_id)}</td>
      <td>${escapeHtml(row.acorn_group)}</td>
      <td>${escapeHtml(row.tariff)}</td>
      <td class="num">${Number(row.peak_draw_kw).toFixed(3)} kW</td>
      <td class="num">${Number(row.portfolio_peak_share_pct).toFixed(2)}%</td>
      <td class="num">${Number(row.peak_to_average_ratio).toFixed(2)}x</td>
    </tr>`
    )
    .join("");

  return createCardHtml({
    title: `Top coincident peak contributors (${escapeHtml(c.portfolio_name)})`,
    subtitle: `Ranked 17:00-19:00 peak contributors across ${c.total_households} monitored households (portfolio coincident peak: ${Number(c.portfolio_coincident_peak_kw || c.portfolio_peak_kw || 0).toFixed(2)} kW)`,
    icon: "users",
    bodyHtml: `<div class="table-wrap"><table class="data-table"><thead><tr><th>Rank</th><th>Household ID</th><th>ACORN</th><th>Tariff</th><th class="num">Peak draw</th><th class="num">Portfolio share</th><th class="num">Peak/avg</th></tr></thead><tbody>${rows}</tbody></table></div>`,
  });
}

function buildAlertsTableCard() {
  const alerts = peakState.data.high_demand_alerts || [];
  const rows = alerts
    .map(
      (a) => `
    <tr>
      <td class="mono-ts" style="font-weight:600;">${escapeHtml(a.date)}</td>
      <td class="num">${Number(a.peak_period_kwh).toFixed(4)} kWh</td>
      <td class="num">${Number(a.daily_mean_kwh).toFixed(4)} kWh</td>
      <td>${createStatusBadge(a.severity)}</td>
    </tr>`
    )
    .join("");

  return createCardHtml({
    title: "High-demand evening stress events",
    subtitle: "Top days exceeding Elevated or Critical 17:00-19:00 thresholds",
    icon: "alert",
    bodyHtml: `<div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th class="num">Peak period avg</th><th class="num">24h mean</th><th>Severity</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="text-muted">No events exceed threshold.</td></tr>'}</tbody></table></div>`,
  });
}

function bindPeakEvents() {
  document.getElementById("elev-slider").addEventListener("input", (e) => {
    peakState.elevated = Number(e.target.value);
    document.getElementById("elev-val-label").textContent = `${peakState.elevated.toFixed(2)} kWh`;
  });
  document.getElementById("crit-slider").addEventListener("input", (e) => {
    peakState.critical = Number(e.target.value);
    document.getElementById("crit-val-label").textContent = `${peakState.critical.toFixed(2)} kWh`;
  });
  document.getElementById("recalc-peak-btn").addEventListener("click", loadPeakLoadPage);
}

function statusThresholdColor(status, tokens) {
  if (status === "Critical") return tokens.poor;
  if (status === "Elevated") return tokens.watch;
  return tokens.baseline;
}

function renderPeakCharts() {
  const d = peakState.data;
  const s = d.summary;
  const t = getClarityTokens();
  const elev = Number(s.elevated_threshold);
  const crit = Number(s.critical_threshold);

  if (peakState.hourlyChart) peakState.hourlyChart.destroy();
  const hourlyEl = document.getElementById("peak-hourly-chart");
  if (hourlyEl && d.hourly_profile && d.hourly_profile.length) {
    const hVals = d.hourly_profile.map((x) => Number(x.mean_kwh));
    const minH = Math.min(...hVals);
    const maxH = Math.max(...hVals);
    const spanH = maxH - minH;
    const hColors = hVals.map((v) => getLoadIntensityStyle(spanH > 0 ? (v - minH) / spanH : 0).bg);
    let peakIdx = 0;
    let lowIdx = 0;
    hVals.forEach((v, i) => {
      if (v > hVals[peakIdx]) peakIdx = i;
      if (v < hVals[lowIdx]) lowIdx = i;
    });
    const hIndices = lowIdx === peakIdx ? [peakIdx] : [lowIdx, peakIdx];

    peakState.hourlyChart = new Chart(hourlyEl.getContext("2d"), {
      type: "bar",
      data: {
        labels: d.hourly_profile.map((x) => x.label),
        datasets: [
          {
            label: "Hourly mean (kWh)",
            data: hVals,
            backgroundColor: hColors,
            borderRadius: 4,
            order: 2,
          },
          {
            type: "line",
            label: `Elevated (${elev.toFixed(2)} kWh)`,
            data: hVals.map(() => elev),
            borderColor: t.watch,
            borderDash: [6, 4],
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            order: 1,
          },
          {
            type: "line",
            label: `Critical (${crit.toFixed(2)} kWh)`,
            data: hVals.map(() => crit),
            borderColor: t.poor,
            borderDash: [4, 4],
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            order: 1,
          },
        ],
      },
      options: getBaseChartOptions({
        yTitle: "Mean load (kWh)",
        xMaxTicks: 8,
        showLegend: false,
        topPad: 30,
        ukPeakBand: { enabled: true, label: "UK peak" },
        directLabels: {
          enabled: true,
          lineLabels: false,
          barValueIndices: hIndices,
          formatBarVal: (v) => Number(v).toFixed(2),
        },
        extraScales: {
          y: { suggestedMax: Math.ceil((Math.max(maxH, crit) + 0.18) * 10) / 10 },
        },
      }),
    });
  }

  if (peakState.dailyChart) peakState.dailyChart.destroy();
  const dailyEl = document.getElementById("peak-daily-chart");
  if (dailyEl && d.daily_peaks_recent && d.daily_peaks_recent.length) {
    const dVals = d.daily_peaks_recent.map((x) => Number(x.peak_period_kwh));
    const maxD = Math.max(...dVals);
    let maxIdx = 0;
    let minIdx = 0;
    dVals.forEach((v, i) => {
      if (v > dVals[maxIdx]) maxIdx = i;
      if (v < dVals[minIdx]) minIdx = i;
    });
    const dIndices = minIdx === maxIdx ? [maxIdx] : [minIdx, maxIdx];

    peakState.dailyChart = new Chart(dailyEl.getContext("2d"), {
      type: "bar",
      data: {
        labels: d.daily_peaks_recent.map((x) => x.date),
        datasets: [
          {
            label: "Evening peak (kWh)",
            data: dVals,
            backgroundColor: d.daily_peaks_recent.map((x) => statusThresholdColor(x.status, t)),
            borderRadius: 4,
            order: 2,
          },
          {
            type: "line",
            label: `Elevated (${elev.toFixed(2)} kWh)`,
            data: dVals.map(() => elev),
            borderColor: t.watch,
            borderDash: [6, 4],
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            order: 1,
          },
          {
            type: "line",
            label: `Critical (${crit.toFixed(2)} kWh)`,
            data: dVals.map(() => crit),
            borderColor: t.poor,
            borderDash: [4, 4],
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            order: 1,
          },
        ],
      },
      options: getBaseChartOptions({
        yTitle: "Evening peak (kWh)",
        xMaxTicks: 6,
        showLegend: false,
        topPad: 28,
        directLabels: {
          enabled: true,
          lineLabels: false,
          barValueIndices: dIndices,
          formatBarVal: (v) => Number(v).toFixed(2),
        },
        extraScales: {
          y: { suggestedMax: Math.ceil((Math.max(maxD, crit) + 0.18) * 10) / 10 },
        },
      }),
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadPeakLoadPage);
  loadPeakLoadPage();
});
