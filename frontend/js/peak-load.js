/**
 * PeakSignal Peak Load Thresholds Page (Addendum v3 — Simple & Detailed Dual View)
 * Module: js/peak-load.js
 *
 * Calibrates Warning/High-use (Simple) or Elevated/Critical (Detailed) per-home kWh
 * thresholds across the 180-home 2013 trial, plots 24h diurnal load-intensity profile
 * and 30-day evening stress chart with leading findings and "Show as table" toggles,
 * and lists top coincident peak contributors and high-demand alerts.
 *
 * Zero hardcoded hex literals; all colors read from CSS tokens via charts.js.
 */

const peakState = {
  elevated: 0.65,
  critical: 0.85,
  data: null,
  contributors: null,
  showTable: {
    hourly: false,
    daily: false,
  },
  hourlyChart: null,
  dailyChart: null,
};

function parsePeakHour(pt, fallbackIdx = 0) {
  if (pt && pt.hour !== undefined && pt.hour !== null && Number.isFinite(Number(pt.hour))) {
    return Number(pt.hour);
  }
  const m = String(pt?.label || "").match(/^(\d{1,2})/);
  return m ? Number(m[1]) : fallbackIdx;
}

async function loadPeakLoadPage() {
  const root = document.getElementById("page-root");
  showLoading(root, isSimpleMode() ? "Checking busiest hours and limits..." : "Calculating peak load thresholds & evening portfolio stress...");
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
    showError(root, err, loadPeakLoadPage);
  }
}

function buildHourlyRiskSummary(hourly, s) {
  if (!hourly || !hourly.length) {
    return {
      finding: "No hourly profile data available.",
      caption: "No hourly profile data available.",
    };
  }
  const elev = Number(s.elevated_threshold);
  const crit = Number(s.critical_threshold);
  const elevHours = hourly.filter((h) => h.status === "Elevated").length;
  const critHours = hourly.filter((h) => h.status === "Critical").length;
  let peakPt = hourly[0];
  let peakIdx = 0;
  hourly.forEach((h, idx) => {
    if (Number(h.mean_kwh) > Number(peakPt.mean_kwh)) {
      peakPt = h;
      peakIdx = idx;
    }
  });
  const peakHr = parsePeakHour(peakPt, peakIdx);
  const headroomKwh = crit - Number(peakPt.mean_kwh);

  if (isSimpleMode()) {
    const marginWord = headroomKwh >= 0
      ? `${headroomKwh.toFixed(2)} kWh below your high-use limit`
      : `${Math.abs(headroomKwh).toFixed(2)} kWh above your high-use limit`;
    return {
      finding: `Busiest hour is ${formatHourShortAmPm(peakHr)} at ${Number(peakPt.mean_kwh).toFixed(2)} kWh, ${marginWord}.`,
      caption: `At ${elev.toFixed(2)} and ${crit.toFixed(2)} kWh limits, ${critHours} hours hit high use and ${elevHours} hit warning.`,
    };
  }

  const marginText = headroomKwh >= 0
    ? `${headroomKwh.toFixed(3)} kWh headroom below Critical (${crit.toFixed(2)} kWh)`
    : `${Math.abs(headroomKwh).toFixed(3)} kWh above Critical (${crit.toFixed(2)} kWh)`;
  return {
    finding: `Hourly average peaks at ${peakPt.label} (${Number(peakPt.mean_kwh).toFixed(3)} kWh), leaving ${marginText}.`,
    caption: `At ${elev.toFixed(2)} / ${crit.toFixed(2)} kWh limits, ${critHours} hours are Critical and ${elevHours} are Elevated; peak at ${peakPt.label} (${Number(peakPt.mean_kwh).toFixed(3)} kWh) leaves ${marginText}.`,
  };
}

function buildDailyRiskSummary(days, s) {
  if (!days || !days.length) {
    return {
      finding: "No recent evening records found.",
      caption: "No recent 30-day evening peak records available.",
    };
  }
  const crit = Number(s.critical_threshold);
  const elev = Number(s.elevated_threshold);
  const critCount = days.filter((d) => d.status === "Critical").length;
  const elevCount = days.filter((d) => d.status === "Elevated").length;
  const normCount = days.length - critCount - elevCount;
  let maxDay = days[0];
  days.forEach((d) => {
    if (Number(d.peak_period_kwh) > Number(maxDay.peak_period_kwh)) maxDay = d;
  });

  if (isSimpleMode()) {
    return {
      finding: `${critCount} of ${days.length} evenings crossed the high-use limit (${crit.toFixed(2)} kWh).`,
      caption: `${elevCount} evenings hit warning (${elev.toFixed(2)} kWh) and ${normCount} stayed normal. Highest was ${Number(maxDay.peak_period_kwh).toFixed(2)} kWh on ${maxDay.date}.`,
    };
  }
  return {
    finding: `${critCount} of ${days.length} recent days reached Critical (>= ${crit.toFixed(2)} kWh); ${elevCount} were Elevated.`,
    caption: `Across ${days.length} recent days, ${critCount} reached Critical (>= ${crit.toFixed(2)} kWh), ${elevCount} were Elevated (>= ${elev.toFixed(2)} kWh), and ${normCount} stayed Normal; highest evening peak was ${Number(maxDay.peak_period_kwh).toFixed(3)} kWh on ${maxDay.date}.`,
  };
}

function buildPeakAccessibleTableHtml(caption, headers, rowsHtml) {
  const ths = headers
    .map((h) => `<th scope="col" class="${h.num ? "num" : ""}">${escapeHtml(h.label)}</th>`)
    .join("");
  return `
    <div class="table-wrap" style="max-height:300px;overflow-y:auto;">
      <table class="data-table">
        <caption>${escapeHtml(caption)}</caption>
        <thead><tr>${ths}</tr></thead>
        <tbody>${rowsHtml || `<tr><td colspan="${headers.length}" class="text-muted">No rows available.</td></tr>`}</tbody>
      </table>
    </div>`;
}

function formatThresholdStatusLabel(rawStatus) {
  if (!isSimpleMode()) return rawStatus;
  if (rawStatus === "Critical") return "High use";
  if (rawStatus === "Elevated") return "Warning";
  return "Normal";
}

function renderPeakLoadPage() {
  const root = document.getElementById("page-root");
  const d = peakState.data;
  const s = d.summary;
  const simple = isSimpleMode();
  const elev = Number(s.elevated_threshold);
  const crit = Number(s.critical_threshold);

  const peakEval = classifyDemand(Number(s.peak_hour_avg_kwh), elev, crit);
  const lowEval = classifyDemand(Number(s.lowest_hour_avg_kwh), elev, crit);
  const critDaysStatus = s.critical_days_count > 0 ? "Poor" : "Good";
  const critDaysLabel = simple
    ? (s.critical_days_count > 0 ? "High use" : "Normal")
    : (s.critical_days_count > 0 ? "Exceeded" : "Normal");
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
    { kind: "box", label: simple ? "Busy evening hours (5–7 pm)" : "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);

  const dailyLegend = createChartLegendHtml([
    { kind: "box", label: `${simple ? "Normal" : "Normal"} (< ${elev.toFixed(2)} kWh)`, tokenVar: "var(--baseline)" },
    { kind: "box", label: `${simple ? "Warning" : "Elevated"} (${elev.toFixed(2)}-${(crit - 0.01).toFixed(2)} kWh)`, tokenVar: "var(--watch)" },
    { kind: "box", label: `${simple ? "High use" : "Critical"} (>= ${crit.toFixed(2)} kWh)`, tokenVar: "var(--poor)" },
  ]);

  const hourlySum = buildHourlyRiskSummary(d.hourly_profile, s);
  const dailySum = buildDailyRiskSummary(d.daily_peaks_recent, s);

  const hourlyRowsHtml = (d.hourly_profile || [])
    .map((h, idx) => {
      const hr = parsePeakHour(h, idx);
      const badgeStatus = h.status === "Critical" ? "Poor" : h.status === "Elevated" ? "Watch" : "Good";
      return `<tr><td>${escapeHtml(simple ? formatHourShortAmPm(hr) : h.label)}</td><td class="num tabular-nums">${Number(h.mean_kwh).toFixed(3)} kWh</td><td>${createStatusBadge(badgeStatus, formatThresholdStatusLabel(h.status))}</td></tr>`;
    })
    .join("");

  const dailyRowsHtml = (d.daily_peaks_recent || [])
    .map((day) => {
      const badgeStatus = day.status === "Critical" ? "Poor" : day.status === "Elevated" ? "Watch" : "Good";
      return `<tr><td class="mono-ts">${escapeHtml(day.date)}</td><td class="num tabular-nums">${Number(day.peak_period_kwh).toFixed(3)} kWh</td><td>${createStatusBadge(badgeStatus, formatThresholdStatusLabel(day.status))}</td></tr>`;
    })
    .join("");

  const hourlyChartBody = peakState.showTable.hourly
    ? buildPeakAccessibleTableHtml(
        "180-home trial 24-hour per-home average versus limits (kWh)",
        [{ label: "Hour" }, { label: "Per-home avg (kWh)", num: true }, { label: "Status" }],
        hourlyRowsHtml
      )
    : `<div class="chart-box chart-box-md"><canvas id="peak-hourly-chart" role="img" aria-label="24-hour per-home usage versus warning and high-use limits" aria-describedby="peak-hourly-caption"></canvas></div>${hourlyLegend}`;

  const dailyChartBody = peakState.showTable.daily
    ? buildPeakAccessibleTableHtml(
        "Last 30 evenings per-home peak average (5–7 pm, kWh)",
        [{ label: "Date" }, { label: "Evening peak (kWh)", num: true }, { label: "Status" }],
        dailyRowsHtml
      )
    : `<div class="chart-box chart-box-md"><canvas id="peak-daily-chart" role="img" aria-label="Recent 30-day evening peak per home" aria-describedby="peak-daily-caption"></canvas></div>${dailyLegend}`;

  const extraTablesHtml = `
    <div class="page-stack" style="margin-top:12px;">
      ${buildContributorsCard()}
      ${buildAlertsTableCard()}
    </div>`;

  const extraSection = simple
    ? `<details class="help-card" id="peak-extra-details"><summary><span>More details: Top electricity-using homes &amp; high-use days</span><span style="font-size:14px;font-weight:600;">Open / Close</span></summary>${extraTablesHtml}</details>`
    : extraTablesHtml;

  root.innerHTML = `
    <div class="page-stack">
      ${buildPageHeaderHtml({ pageFile: "peak-load.html" })}
      ${buildThresholdControlsHtml(meterHeadroom)}
      <div class="grid-4">
        ${createKpiCardHtml({
          title: simple ? "Busiest hour average" : "Peak hour avg",
          value: Number(s.peak_hour_avg_kwh).toFixed(3),
          unit: "kWh",
          subtitle: simple ? `Busiest at ${formatHourShortAmPm(s.peak_hour)}` : `Peak at ${String(s.peak_hour).padStart(2, "0")}:00`,
          statusBadgeHtml: createStatusBadge(peakEval.status, simple ? peakEval.label : peakEval.detailedLabel),
        })}
        ${createKpiCardHtml({
          title: simple ? "Quietest hour average" : "Lowest baseload avg",
          value: Number(s.lowest_hour_avg_kwh).toFixed(3),
          unit: "kWh",
          subtitle: simple ? `Quietest at ${formatHourShortAmPm(s.lowest_hour)}` : `Min at ${String(s.lowest_hour).padStart(2, "0")}:00`,
          statusBadgeHtml: createStatusBadge(lowEval.status, simple ? lowEval.label : lowEval.detailedLabel),
        })}
        ${createKpiCardHtml({
          title: simple ? "High-use days" : "Critical stress days",
          value: String(s.critical_days_count),
          subtitle: simple ? `Days at or above ${crit.toFixed(2)} kWh` : `>= ${crit.toFixed(2)} kWh limit`,
          statusBadgeHtml: createStatusBadge(critDaysStatus, critDaysLabel),
        })}
        ${createKpiCardHtml({
          title: simple ? "Room below high-use limit" : "Critical headroom",
          value: `${meterHeadroom >= 0 ? "+" : ""}${meterHeadroom.toFixed(3)}`,
          unit: "kWh",
          subtitle: simple
            ? `Highest single home: ${Number(s.single_meter_max_kwh).toFixed(2)} kWh`
            : `Max single meter: ${Number(s.single_meter_max_kwh).toFixed(2)} kWh (${s.elevated_days_count} elevated days)`,
          glossaryKey: simple ? "" : "headroom",
        })}
      </div>
      <div class="grid-2">
        ${createCardHtml({
          title: tView("Hourly use vs your limits", "24-hour diurnal load & threshold profile"),
          subtitle: simple
            ? `180-home trial per-home average (2013) vs warning (${elev.toFixed(2)}) and high-use (${crit.toFixed(2)}) limits.`
            : `180-home trial per-home average (2013): load-intensity bars vs Elevated (${elev.toFixed(2)}) and Critical (${crit.toFixed(2)}) limits`,
          actionHtml: `<button type="button" class="btn btn-secondary btn-sm" data-peak-table-toggle="hourly" aria-pressed="${peakState.showTable.hourly}">${peakState.showTable.hourly ? "Show as chart" : "Show as table"}</button>`,
          primary: true,
          bodyHtml: `
            <p class="chart-finding" style="font-size:16px;font-weight:600;color:var(--text);margin-bottom:10px;">${escapeHtml(hourlySum.finding)}</p>
            ${hourlyChartBody}
            <p id="peak-hourly-caption" class="chart-caption">${escapeHtml(hourlySum.caption)}</p>
          `,
        })}
        ${createCardHtml({
          title: tView("Last 30 evenings (5–7 pm)", "Recent 30-day evening peak (17:00-19:00)"),
          subtitle: simple
            ? "180-home trial per-home average (2013) each evening."
            : "Daily winter peak-period kWh classified by threshold state",
          actionHtml: `<button type="button" class="btn btn-secondary btn-sm" data-peak-table-toggle="daily" aria-pressed="${peakState.showTable.daily}">${peakState.showTable.daily ? "Show as chart" : "Show as table"}</button>`,
          bodyHtml: `
            <p class="chart-finding" style="font-size:16px;font-weight:600;color:var(--text);margin-bottom:10px;">${escapeHtml(dailySum.finding)}</p>
            ${dailyChartBody}
            <p id="peak-daily-caption" class="chart-caption">${escapeHtml(dailySum.caption)}</p>
          `,
        })}
      </div>
      ${extraSection}
      ${buildPageHelpDetailsHtml("peak-load.html")}
      ${createProvenanceFooterHtml({
        dataset: "UKPN / UCI London Smart Meter Trial (180 households, 1,576,800 hourly readings)",
        windowText: "Full 2013 trial thresholds & recent 30-day Dec 2013 evening peak window",
        modelText: `Threshold classifier (${simple ? "Warning" : "Elevated"} >= ${elev.toFixed(2)} kWh, ${simple ? "High-use" : "Critical"} >= ${crit.toFixed(2)} kWh)`,
        calibrationText: "Observed hourly household & portfolio readings",
      })}
    </div>
  `;
  bindPeakEvents();
  renderPeakCharts();
  applyRolePermissions();
}

function buildThresholdControlsHtml(meterHeadroom) {
  const simple = isSimpleMode();
  const scopeBanner = simple
    ? `<div class="alert-banner alert-info" style="margin-bottom:14px;">${getIconSvg("info")}<div><strong>Scope: 180-home trial per-home average (2013).</strong> These per-home kilowatt-hours (kWh) limits differ from your 60-home 50 kilowatts (kW) group limit.</div></div>`
    : `<div class="alert-banner alert-info" style="margin-bottom:14px;">${getIconSvg("info")}<div><strong>Scope: 180-home trial per-home average (2013).</strong> Per-home kilowatt-hour (kWh) thresholds below are separate from your 60-home 50 kilowatt (kW) portfolio ${createGlossaryTip("coincident peak", "coincident peak")} limit.</div></div>`;

  const subtitle = simple
    ? "Slide the two limits below to see which hours and evenings look busy."
    : `Calibrate Elevated and Critical kWh/household limits to monitor ${createGlossaryTip("coincident peak", "coincident peak")} stress across the 24-hour cycle (current peak margin: ${meterHeadroom >= 0 ? "+" : ""}${meterHeadroom.toFixed(3)} kWh).`;

  return createCardHtml({
    title: tView("Test per-home warning and high-use limits", "Peak load & configurable alert thresholds"),
    subtitle,
    icon: "sliders",
    actionHtml: `<button type="button" id="recalc-peak-btn" class="btn btn-primary btn-sm">${tView("Update limits", "Recalculate alerts")}</button>`,
    bodyHtml: `
      ${scopeBanner}
      <div class="grid-2" style="gap:20px;">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:14px;margin-bottom:6px;">
            <label for="elev-slider" style="font-weight:600;">${tView("Warning limit (Busy)", "Elevated load threshold (Watch)")}</label>
            <strong id="elev-val-label" class="tabular-nums text-amber">${peakState.elevated.toFixed(2)} kWh</strong>
          </div>
          <input id="elev-slider" type="range" min="0.35" max="1.00" step="0.05" value="${peakState.elevated}" />
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:14px;margin-bottom:6px;">
            <label for="crit-slider" style="font-weight:600;">${tView("High-use limit (Very busy)", "Critical stress threshold (Poor)")}</label>
            <strong id="crit-val-label" class="tabular-nums text-red">${peakState.critical.toFixed(2)} kWh</strong>
          </div>
          <input id="crit-slider" type="range" min="0.50" max="1.40" step="0.05" value="${peakState.critical}" />
        </div>
      </div>`,
  });
}

function buildContributorsCard() {
  const c = peakState.contributors;
  const simple = isSimpleMode();
  if (c && c.configured === false) {
    return createCardHtml({
      title: simple ? "Homes using the most power (5–7 pm)" : "Top coincident peak contributors",
      subtitle: simple ? "No home group is active right now." : "No active portfolio configured.",
      icon: "users",
      bodyHtml: createEmptyStateHtml({
        title: simple ? "No home group selected" : "No portfolio configured",
        message: simple
          ? "Open My Homes to create or restore a group of homes."
          : "Create or restore a household portfolio in My Homes to inspect top coincident peak contributors.",
        actionHtml: `<a href="portfolio.html" class="btn btn-primary btn-sm">Open My Homes</a>`,
      }),
    });
  }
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

  const portPeak = Number(c.portfolio_coincident_peak_kw || c.portfolio_peak_kw || 0).toFixed(2);
  const capDisp = c.status ? formatCapacityDisplay(c) : null;
  return createCardHtml({
    title: simple
      ? `Homes using the most power (5–7 pm) · ${escapeHtml(c.portfolio_name)}`
      : `Top coincident peak contributors (${escapeHtml(c.portfolio_name)})`,
    actionHtml: capDisp ? createStatusBadge(capDisp.status, simple ? capDisp.simpleBadge : capDisp.detailedBadge) : "",
    subtitle: simple
      ? `${c.total_households} homes in your group. Combined 17:00-19:00 average: ${portPeak} kW.`
      : `Ranked 17:00-19:00 peak contributors across ${c.total_households} monitored households (17:00-19:00 average: ${portPeak} kW)`,
    icon: "users",
    bodyHtml: `
      <div class="table-wrap">
        <table class="data-table">
          <caption>Top electricity-using homes during evening peak hours (5–7 pm)</caption>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">${simple ? "Home ID" : "Household ID"}</th>
              <th scope="col">${simple ? "Type" : "ACORN"}</th>
              <th scope="col">${simple ? "Price plan" : "Tariff"}</th>
              <th scope="col" class="num">Peak power (kW)</th>
              <th scope="col" class="num">Group share</th>
              <th scope="col" class="num">Peak/avg</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`,
  });
}

function buildAlertsTableCard() {
  const alerts = peakState.data.high_demand_alerts || [];
  const simple = isSimpleMode();
  const rows = alerts
    .map(
      (a) => {
        const badgeLabel = formatThresholdStatusLabel(a.severity);
        return `
    <tr>
      <td class="mono-ts" style="font-weight:600;">${escapeHtml(a.date)}</td>
      <td class="num">${Number(a.peak_period_kwh).toFixed(4)} kWh</td>
      <td class="num">${Number(a.daily_mean_kwh).toFixed(4)} kWh</td>
      <td>${createStatusBadge(a.severity, badgeLabel)}</td>
    </tr>`;
      }
    )
    .join("");

  return createCardHtml({
    title: tView("High-use evening days (5–7 pm)", "High-demand evening stress events"),
    subtitle: tView(
      "Days where evening use per home crossed your warning or high-use limit.",
      "Top days exceeding Elevated or Critical 17:00-19:00 thresholds"
    ),
    icon: "alert",
    bodyHtml: `
      <div class="table-wrap">
        <table class="data-table">
          <caption>Days exceeding warning or high-use evening limits</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col" class="num">${simple ? "Evening avg (kWh)" : "Peak period avg"}</th>
              <th scope="col" class="num">24h mean</th>
              <th scope="col">${simple ? "Level" : "Severity"}</th>
            </tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="4" class="text-muted">No events exceed threshold.</td></tr>'}</tbody>
        </table>
      </div>`,
  });
}

function bindPeakEvents() {
  document.getElementById("elev-slider")?.addEventListener("input", (e) => {
    peakState.elevated = Number(e.target.value);
    const lbl = document.getElementById("elev-val-label");
    if (lbl) lbl.textContent = `${peakState.elevated.toFixed(2)} kWh`;
  });
  document.getElementById("crit-slider")?.addEventListener("input", (e) => {
    peakState.critical = Number(e.target.value);
    const lbl = document.getElementById("crit-val-label");
    if (lbl) lbl.textContent = `${peakState.critical.toFixed(2)} kWh`;
  });
  document.getElementById("recalc-peak-btn")?.addEventListener("click", loadPeakLoadPage);

  document.querySelectorAll("button[data-peak-table-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-peak-table-toggle");
      peakState.showTable[key] = !peakState.showTable[key];
      renderPeakLoadPage();
    });
  });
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
  const simple = isSimpleMode();
  const elev = Number(s.elevated_threshold);
  const crit = Number(s.critical_threshold);

  if (peakState.hourlyChart) {
    peakState.hourlyChart.destroy();
    peakState.hourlyChart = null;
  }
  const hourlyEl = document.getElementById("peak-hourly-chart");
  if (!peakState.showTable.hourly && hourlyEl && d.hourly_profile && d.hourly_profile.length) {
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
            label: simple ? "Per-home average (kWh)" : "Hourly mean (kWh)",
            data: hVals,
            backgroundColor: hColors,
            borderRadius: 4,
            order: 2,
          },
          {
            type: "line",
            label: `${simple ? "Warning" : "Elevated"} (${elev.toFixed(2)} kWh)`,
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
            label: `${simple ? "High use" : "Critical"} (${crit.toFixed(2)} kWh)`,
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
        yTitle: simple ? "Per-home average (kWh)" : "Mean load (kWh)",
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

  if (peakState.dailyChart) {
    peakState.dailyChart.destroy();
    peakState.dailyChart = null;
  }
  const dailyEl = document.getElementById("peak-daily-chart");
  if (!peakState.showTable.daily && dailyEl && d.daily_peaks_recent && d.daily_peaks_recent.length) {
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
            label: `${simple ? "Warning" : "Elevated"} (${elev.toFixed(2)} kWh)`,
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
            label: `${simple ? "High use" : "Critical"} (${crit.toFixed(2)} kWh)`,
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
