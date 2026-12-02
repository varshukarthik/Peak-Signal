/**
 * PeakSignal Historical Demand Explorer Page (Addendum v3 — Simple & Detailed Dual View)
 * Module: js/explorer.js
 *
 * Slices 2013 smart-meter aggregations by date, tariff, and ACORN segment,
 * renders 4 Chart.js visualizations with leading findings, computed captions,
 * and "Show as table" toggles, plus a 7x24 Clarity load-intensity heatmap
 * ("Darker = busier") and individual household diurnal comparison.
 *
 * Zero hardcoded hex literals; all colors read from CSS tokens via charts.js.
 */

const explorerState = {
  startDate: "2013-01-01",
  endDate: "2013-12-31",
  tariff: "all",
  acorn: "all",
  data: null,
  portfolioHouseholds: [],
  selectedHousehold: "",
  hhSearch: "",
  hhProfile: null,
  showTable: {
    hourly: false,
    wdwe: false,
    daily: false,
    monthly: false,
    heatmap: false,
    hh: false,
  },
  charts: {},
};

function parseExplorerHour(pt, fallbackIdx = 0) {
  if (pt && pt.hour !== undefined && pt.hour !== null && Number.isFinite(Number(pt.hour))) {
    return Number(pt.hour);
  }
  const m = String(pt?.label || "").match(/^(\d{1,2})/);
  return m ? Number(m[1]) : fallbackIdx;
}

async function initExplorerPage() {
  const root = document.getElementById("page-root");
  showLoading(root, isSimpleMode() ? "Loading past electricity patterns..." : "Querying historical smart-meter aggregations...");
  try {
    const [expData, port] = await Promise.all([
      getExplorerAnalytics({
        start_date: explorerState.startDate,
        end_date: explorerState.endDate,
        tariff: explorerState.tariff,
        acorn: explorerState.acorn,
      }),
      getPortfolio().catch(() => ({ household_ids: [] })),
    ]);
    explorerState.data = expData;
    explorerState.portfolioHouseholds = port.household_ids || [];
    if (!explorerState.selectedHousehold && explorerState.portfolioHouseholds.length) {
      explorerState.selectedHousehold = explorerState.portfolioHouseholds[0];
      explorerState.hhProfile = await getHouseholdDemandProfile(explorerState.selectedHousehold).catch(() => null);
    }
    renderExplorerPage();
  } catch (err) {
    showError(root, err, initExplorerPage);
  }
}

function buildHourlySummary(hourly) {
  if (!hourly || !hourly.length) {
    return {
      finding: "No hourly readings match these dates.",
      caption: "No hourly observations in the selected slice.",
    };
  }
  let peak = hourly[0];
  let peakIdx = 0;
  let low = hourly[0];
  let lowIdx = 0;
  hourly.forEach((pt, idx) => {
    if (Number(pt.mean_kwh) > Number(peak.mean_kwh)) {
      peak = pt;
      peakIdx = idx;
    }
    if (Number(pt.mean_kwh) < Number(low.mean_kwh)) {
      low = pt;
      lowIdx = idx;
    }
  });
  const peakHr = parseExplorerHour(peak, peakIdx);
  const lowHr = parseExplorerHour(low, lowIdx);
  const nextHr = (peakHr + 1) % 24;
  const ratio = Number(peak.mean_kwh) / Math.max(0.001, Number(low.mean_kwh));

  if (isSimpleMode()) {
    return {
      finding: `Your homes use the most electricity between ${formatHourShortAmPm(peakHr)} and ${formatHourShortAmPm(nextHr)}.`,
      caption: `Peak hour averages ${Number(peak.mean_kwh).toFixed(2)} kWh per home. Quietest hour is ${formatHourShortAmPm(lowHr)} at ${Number(low.mean_kwh).toFixed(2)} kWh.`,
    };
  }
  return {
    finding: `Hourly mean peaks at ${peak.label} (${Number(peak.mean_kwh).toFixed(3)} kWh/household).`,
    caption: `Demand peaks at ${peak.label} (${Number(peak.mean_kwh).toFixed(3)} kWh/household), ${ratio.toFixed(1)}x the overnight low at ${low.label} (${Number(low.mean_kwh).toFixed(3)} kWh).`,
  };
}

function buildWdWeSummary(wdwe) {
  if (!wdwe || !wdwe.length) {
    return {
      finding: "No workday or weekend data matches these dates.",
      caption: "No weekday/weekend comparison data in the selected slice.",
    };
  }
  let maxGapPt = wdwe[0];
  let maxGapIdx = 0;
  let maxAbsGap = -1;
  let wdSum = 0;
  let weSum = 0;
  wdwe.forEach((pt, idx) => {
    const wd = Number(pt.weekday_kwh);
    const we = Number(pt.weekend_kwh);
    wdSum += wd;
    weSum += we;
    const gap = Math.abs(we - wd);
    if (gap > maxAbsGap) {
      maxAbsGap = gap;
      maxGapPt = pt;
      maxGapIdx = idx;
    }
  });
  const wdMean = wdSum / wdwe.length;
  const weMean = weSum / wdwe.length;
  const gapDiff = Number(maxGapPt.weekend_kwh) - Number(maxGapPt.weekday_kwh);
  const gapDir = gapDiff >= 0 ? "higher" : "lower";
  const gapHr = parseExplorerHour(maxGapPt, maxGapIdx);

  if (isSimpleMode()) {
    return {
      finding: `Weekends average ${weMean.toFixed(2)} kWh per hour vs ${wdMean.toFixed(2)} kWh on workdays.`,
      caption: `Biggest difference is at ${formatHourShortAmPm(gapHr)}, when weekends are ${Math.abs(gapDiff).toFixed(2)} kWh ${gapDir}.`,
    };
  }
  return {
    finding: `Weekend demand averages ${weMean.toFixed(3)} kWh vs ${wdMean.toFixed(3)} kWh on weekdays.`,
    caption: `Weekend demand averages ${weMean.toFixed(3)} kWh vs ${wdMean.toFixed(3)} kWh on weekdays; widest spread occurs at ${maxGapPt.label} (${Math.abs(gapDiff).toFixed(3)} kWh ${gapDir} on weekends).`,
  };
}

function buildDailySummary(daily) {
  if (!daily || !daily.length) {
    return {
      finding: "No daily readings match these dates.",
      caption: "No daily trajectory records in the selected slice.",
    };
  }
  let maxPt = daily[0];
  let minPt = daily[0];
  daily.forEach((pt) => {
    if (Number(pt.mean_kwh) > Number(maxPt.mean_kwh)) maxPt = pt;
    if (Number(pt.mean_kwh) < Number(minPt.mean_kwh)) minPt = pt;
  });

  if (isSimpleMode()) {
    return {
      finding: `Daily use stays between ${Number(minPt.mean_kwh).toFixed(2)} and ${Number(maxPt.mean_kwh).toFixed(2)} kWh across ${daily.length} days.`,
      caption: `Quietest day was ${minPt.date} (${Number(minPt.mean_kwh).toFixed(2)} kWh). Busiest day was ${maxPt.date} (${Number(maxPt.mean_kwh).toFixed(2)} kWh).`,
    };
  }
  return {
    finding: `Daily mean spans ${Number(minPt.mean_kwh).toFixed(3)} to ${Number(maxPt.mean_kwh).toFixed(3)} kWh across ${daily.length} days.`,
    caption: `Daily mean ranges from ${Number(minPt.mean_kwh).toFixed(3)} kWh (${minPt.date}) to ${Number(maxPt.mean_kwh).toFixed(3)} kWh (${maxPt.date}) across ${daily.length} sampled days.`,
  };
}

function buildMonthlySummary(monthly) {
  if (!monthly || !monthly.length) {
    return {
      finding: "No monthly readings match these dates.",
      caption: "No monthly aggregations in the selected slice.",
    };
  }
  let maxPt = monthly[0];
  let minPt = monthly[0];
  monthly.forEach((pt) => {
    if (Number(pt.mean_kwh) > Number(maxPt.mean_kwh)) maxPt = pt;
    if (Number(pt.mean_kwh) < Number(minPt.mean_kwh)) minPt = pt;
  });
  const pct = ((Number(maxPt.mean_kwh) - Number(minPt.mean_kwh)) / Math.max(0.001, Number(minPt.mean_kwh))) * 100;

  if (isSimpleMode()) {
    return {
      finding: `${maxPt.month} had the highest monthly use at ${Number(maxPt.mean_kwh).toFixed(2)} kWh per home.`,
      caption: `That is ${pct.toFixed(0)}% higher than the quietest month, ${minPt.month} (${Number(minPt.mean_kwh).toFixed(2)} kWh).`,
    };
  }
  return {
    finding: `Monthly peak occurs in ${maxPt.month} (${Number(maxPt.mean_kwh).toFixed(3)} kWh), ${pct.toFixed(1)}% above ${minPt.month}.`,
    caption: `Highest monthly mean is ${maxPt.month} (${Number(maxPt.mean_kwh).toFixed(3)} kWh), ${pct.toFixed(1)}% above the lowest month ${minPt.month} (${Number(minPt.mean_kwh).toFixed(3)} kWh).`,
  };
}

function buildHeatmapSummary(cells) {
  if (!cells || !cells.length) {
    return {
      finding: "No weekly grid data matches these dates.",
      caption: "No day-of-week heatmap data in the selected slice.",
    };
  }
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  let maxCell = cells[0];
  let minCell = cells[0];
  cells.forEach((c) => {
    if (Number(c.mean_kwh) > Number(maxCell.mean_kwh)) maxCell = c;
    if (Number(c.mean_kwh) < Number(minCell.mean_kwh)) minCell = c;
  });
  const maxDay = maxCell.day || days[maxCell.dayofweek] || "Day";
  const minDay = minCell.day || days[minCell.dayofweek] || "Day";

  if (isSimpleMode()) {
    return {
      finding: `The busiest hour all week is ${maxDay} at ${formatHourShortAmPm(maxCell.hour)} (${Number(maxCell.mean_kwh).toFixed(2)} kWh).`,
      caption: `Quietest hour is ${minDay} at ${formatHourShortAmPm(minCell.hour)} (${Number(minCell.mean_kwh).toFixed(2)} kWh). Darker squares mean busier hours.`,
    };
  }
  return {
    finding: `Peak 7x24 slot is ${maxDay} ${String(maxCell.hour).padStart(2, "0")}:00 (${Number(maxCell.mean_kwh).toFixed(3)} kWh).`,
    caption: `Peak 7x24 slot is ${maxDay} ${String(maxCell.hour).padStart(2, "0")}:00 (${Number(maxCell.mean_kwh).toFixed(3)} kWh) vs minimum on ${minDay} ${String(minCell.hour).padStart(2, "0")}:00 (${Number(minCell.mean_kwh).toFixed(3)} kWh); bordered columns mark UK peak (17:00-19:00).`,
  };
}

function buildHouseholdSummary(hhId, hp) {
  if (!hp || !hp.found || !hp.hourly_profile || !hp.hourly_profile.length) {
    return {
      finding: "Pick a home to compare its daily pattern.",
      caption: "No hourly profile data available for this household.",
    };
  }
  const rows = hp.hourly_profile;
  let hhPeak = rows[0];
  let hhPeakIdx = 0;
  let maxDeltaPt = rows[0];
  let maxDeltaIdx = 0;
  let maxAbsDelta = -1;
  rows.forEach((pt, idx) => {
    if (Number(pt.household_kwh) > Number(hhPeak.household_kwh)) {
      hhPeak = pt;
      hhPeakIdx = idx;
    }
    const delta = Math.abs(Number(pt.household_kwh) - Number(pt.portfolio_avg_kwh));
    if (delta > maxAbsDelta) {
      maxAbsDelta = delta;
      maxDeltaPt = pt;
      maxDeltaIdx = idx;
    }
  });
  const diffAtPeak = Number(hhPeak.household_kwh) - Number(hhPeak.portfolio_avg_kwh);
  const relation = diffAtPeak >= 0 ? "above" : "below";

  if (isSimpleMode()) {
    return {
      finding: `Home ${hhId} peaks at ${formatHourShortAmPm(parseExplorerHour(hhPeak, hhPeakIdx))} (${Number(hhPeak.household_kwh).toFixed(2)} kWh), ${Math.abs(diffAtPeak).toFixed(2)} kWh ${relation} group average.`,
      caption: `Biggest difference from your group happens at ${formatHourShortAmPm(parseExplorerHour(maxDeltaPt, maxDeltaIdx))}.`,
    };
  }
  return {
    finding: `${hhId} peaks at ${hhPeak.label} (${Number(hhPeak.household_kwh).toFixed(3)} kWh), ${Math.abs(diffAtPeak).toFixed(3)} kWh ${relation} portfolio mean.`,
    caption: `${hhId} peaks at ${hhPeak.label} (${Number(hhPeak.household_kwh).toFixed(3)} kWh), ${Math.abs(diffAtPeak).toFixed(3)} kWh ${relation} the portfolio average; widest divergence occurs at ${maxDeltaPt.label}.`,
  };
}

function buildAccessibleTableHtml(caption, headers, rowsHtml) {
  const ths = headers
    .map((h) => `<th scope="col" class="${h.num ? "num" : ""}">${escapeHtml(h.label)}</th>`)
    .join("");
  return `
    <div class="table-wrap" style="max-height:300px;overflow-y:auto;">
      <table class="data-table">
        <caption>${escapeHtml(caption)}</caption>
        <thead><tr>${ths}</tr></thead>
        <tbody>${rowsHtml || `<tr><td colspan="${headers.length}" class="text-muted">No rows in this view.</td></tr>`}</tbody>
      </table>
    </div>`;
}

function buildExplorerChartCard({
  key,
  title,
  subtitle,
  finding,
  canvasId,
  chartBoxClass = "chart-box-md",
  legendHtml = "",
  caption = "",
  tableCaption = "",
  tableHeaders = [],
  tableRowsHtml = "",
  primary = false,
}) {
  const isTable = Boolean(explorerState.showTable[key]);
  const toggleBtn = `<button type="button" class="btn btn-secondary btn-sm" data-exp-table-toggle="${escapeHtml(key)}" aria-pressed="${isTable}">${isTable ? "Show as chart" : "Show as table"}</button>`;
  const bodyContent = isTable
    ? buildAccessibleTableHtml(tableCaption || title, tableHeaders, tableRowsHtml)
    : `<div class="chart-box ${chartBoxClass}"><canvas id="${escapeHtml(canvasId)}" role="img" aria-label="${escapeHtml(title)}" aria-describedby="${escapeHtml(canvasId)}-caption"></canvas></div>${legendHtml}`;

  return createCardHtml({
    title,
    subtitle,
    actionHtml: toggleBtn,
    primary,
    bodyHtml: `
      <p class="chart-finding" style="font-size:16px;font-weight:600;color:var(--text);margin-bottom:10px;">${escapeHtml(finding)}</p>
      ${bodyContent}
      <p id="${escapeHtml(canvasId)}-caption" class="chart-caption">${escapeHtml(caption)}</p>
    `,
  });
}

function renderExplorerPage() {
  const root = document.getElementById("page-root");
  const d = explorerState.data;
  const simple = isSimpleMode();

  const hourlySum = buildHourlySummary(d.hourly);
  const wdweSum = buildWdWeSummary(d.weekday_vs_weekend);
  const dailySum = buildDailySummary(d.daily);
  const monthlySum = buildMonthlySummary(d.monthly);

  const hourlyLegend = createChartLegendHtml([
    { kind: "actual", label: simple ? "Average use per home (kWh)" : "Mean hourly demand (kWh)" },
    { kind: "box", label: simple ? "Busy evening hours (5–7 pm)" : "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);
  const wdweLegend = createChartLegendHtml([
    { kind: "actual", label: simple ? "Workday (measured)" : "Weekday (observed)" },
    { kind: "compare", label: simple ? "Weekend (measured)" : "Weekend (observed)" },
    { kind: "box", label: simple ? "Busy evening hours (5–7 pm)" : "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);
  const dailyLegend = createChartLegendHtml([
    { kind: "actual", label: simple ? "Daily average per home (kWh)" : "Daily mean demand (kWh)" },
  ]);
  const monthlyLegend = createChartLegendHtml([
    { kind: "box", label: simple ? "Monthly average per home (kWh)" : "Monthly mean demand (kWh)", tokenVar: "var(--actual)" },
  ]);

  const hourlyRowsHtml = (d.hourly || [])
    .map((pt, idx) => {
      const hr = parseExplorerHour(pt, idx);
      const inPeak = hr >= 17 && hr <= 19;
      return `<tr><td>${escapeHtml(simple ? formatHourShortAmPm(hr) : pt.label)}</td><td class="num tabular-nums">${Number(pt.mean_kwh).toFixed(3)} kWh</td><td>${inPeak ? (simple ? "Peak evening (5–7 pm)" : "UK peak (17:00–19:00)") : "Standard"}</td></tr>`;
    })
    .join("");

  const wdweRowsHtml = (d.weekday_vs_weekend || [])
    .map((pt, idx) => {
      const hr = parseExplorerHour(pt, idx);
      const wd = Number(pt.weekday_kwh);
      const we = Number(pt.weekend_kwh);
      return `<tr><td>${escapeHtml(simple ? formatHourShortAmPm(hr) : pt.label)}</td><td class="num tabular-nums">${wd.toFixed(3)} kWh</td><td class="num tabular-nums">${we.toFixed(3)} kWh</td><td class="num tabular-nums">${(we - wd) >= 0 ? "+" : ""}${(we - wd).toFixed(3)} kWh</td></tr>`;
    })
    .join("");

  const dailyRowsHtml = (d.daily || [])
    .map((pt) => `<tr><td class="mono-ts">${escapeHtml(pt.date)}</td><td class="num tabular-nums">${Number(pt.mean_kwh).toFixed(3)} kWh</td></tr>`)
    .join("");

  const monthlyRowsHtml = (d.monthly || [])
    .map((pt) => `<tr><td>${escapeHtml(pt.month)}</td><td class="num tabular-nums">${Number(pt.mean_kwh).toFixed(3)} kWh</td></tr>`)
    .join("");

  const insightsListHtml = (d.insights || [])
    .map((i) => `<li style="padding:5px 0;font-size:16px;color:var(--text);">&bull; ${escapeHtml(i)}</li>`)
    .join("");

  const insightsCard = createCardHtml({
    title: tView("Key facts from these dates", "Slice insights"),
    subtitle: `Computed from ${Number(d.rows_matched || 0).toLocaleString()} filtered hourly meter observations`,
    icon: "sliders",
    bodyHtml: `<ul>${insightsListHtml || '<li class="text-muted" style="font-size:16px;">No slice insights available.</li>'}</ul>`,
  });

  const insightsBlock = simple
    ? `<details class="help-card" id="exp-insights-details"><summary><span>More details: Extra notes for these dates</span><span style="font-size:14px;font-weight:600;">Open / Close</span></summary><div style="margin-top:12px;">${insightsCard}</div></details>`
    : insightsCard;

  root.innerHTML = `
    <div class="page-stack">
      ${buildPageHeaderHtml({ pageFile: "explorer.html" })}
      ${buildFilterCardHtml(d)}
      <div class="grid-2">
        ${buildExplorerChartCard({
          key: "hourly",
          title: tView("Usage by hour of day", "24-hour diurnal load curve"),
          subtitle: tView("Average kilowatt-hours (kWh) per home each hour.", "Mean hourly demand (kWh per household)"),
          finding: hourlySum.finding,
          canvasId: "exp-hourly-chart",
          legendHtml: hourlyLegend,
          caption: hourlySum.caption,
          tableCaption: "Average electricity use per home by hour of day (kWh)",
          tableHeaders: [{ label: "Hour" }, { label: "Average use (kWh)", num: true }, { label: "Time window" }],
          tableRowsHtml: hourlyRowsHtml,
          primary: true,
        })}
        ${buildExplorerChartCard({
          key: "wdwe",
          title: tView("Workdays vs weekends", "Weekday vs. weekend profile"),
          subtitle: tView("Compare weekday and weekend hourly use.", "Morning ramp shift on non-working days"),
          finding: wdweSum.finding,
          canvasId: "exp-wdwe-chart",
          legendHtml: wdweLegend,
          caption: wdweSum.caption,
          tableCaption: "Workday versus weekend hourly electricity use per home (kWh)",
          tableHeaders: [
            { label: "Hour" },
            { label: simple ? "Workday (kWh)" : "Weekday (kWh)", num: true },
            { label: "Weekend (kWh)", num: true },
            { label: "Difference", num: true },
          ],
          tableRowsHtml: wdweRowsHtml,
        })}
        ${buildExplorerChartCard({
          key: "daily",
          title: tView("Day-by-day average", "Daily mean trajectory"),
          subtitle: tView("Daily average electricity per home across 2013.", "Seasonal demand trend across selected 2013 window"),
          finding: dailySum.finding,
          canvasId: "exp-daily-chart",
          legendHtml: dailyLegend,
          caption: dailySum.caption,
          tableCaption: "Daily average electricity use per home (kWh)",
          tableHeaders: [{ label: "Date" }, { label: "Daily average (kWh)", num: true }],
          tableRowsHtml: dailyRowsHtml,
        })}
        ${buildExplorerChartCard({
          key: "monthly",
          title: tView("Month-by-month average", "Monthly average consumption"),
          subtitle: tView("Average electricity per home each month.", "Mean kWh per household by month"),
          finding: monthlySum.finding,
          canvasId: "exp-monthly-chart",
          legendHtml: monthlyLegend,
          caption: monthlySum.caption,
          tableCaption: "Monthly average electricity use per home (kWh)",
          tableHeaders: [{ label: "Month" }, { label: "Monthly average (kWh)", num: true }],
          tableRowsHtml: monthlyRowsHtml,
        })}
      </div>
      ${buildHeatmapCardHtml(d.heatmap || [])}
      ${insightsBlock}
      ${buildHouseholdSectionHtml()}
      ${buildPageHelpDetailsHtml("explorer.html")}
      ${createProvenanceFooterHtml({
        dataset: "UKPN / UCI London Smart Meter Trial (180 households, 1,576,800 hourly readings)",
        windowText: `Active slice ${explorerState.startDate} to ${explorerState.endDate} (held-out test Nov-Dec 2013)`,
        modelText: "Observed historical aggregations (actual meter readings)",
        calibrationText: "No model adjustment applied on historical explorer",
      })}
    </div>
  `;

  bindExplorerEvents();
  renderAllExplorerCharts();
  applyRolePermissions();
}

function buildFilterCardHtml(d) {
  const simple = isSimpleMode();
  const matched = d && d.rows_matched !== undefined ? Number(d.rows_matched).toLocaleString() : "0";
  const subtitleHtml = simple
    ? "Pick dates, price plan, or household type. Numbers show kilowatt-hours (kWh) per home, not group kilowatts (kW)."
    : `Slice smart-meter readings by date window, Time-of-Use tariff, and demographic segment; Nov-Dec 2013 is the ${createGlossaryTip("held-out", "held-out")} test window.`;

  return createCardHtml({
    title: tView("Filter past electricity usage", "Historical demand explorer (2013 trial)"),
    subtitle: subtitleHtml,
    icon: "sliders",
    actionHtml: `
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <span class="badge badge-neutral tabular-nums">${matched} ${simple ? "readings" : "rows matched"}</span>
        <button type="button" id="exp-reset-btn" class="btn btn-secondary btn-sm">${tView("Reset", "Reset filters")}</button>
      </div>`,
    bodyHtml: `
      <div class="grid-4" style="gap:12px;align-items:end;">
        <div><label class="field-label" for="exp-start">Start date</label><input id="exp-start" type="date" class="input-control" value="${escapeHtml(explorerState.startDate)}" /></div>
        <div><label class="field-label" for="exp-end">End date</label><input id="exp-end" type="date" class="input-control" value="${escapeHtml(explorerState.endDate)}" /></div>
        <div>
          <label class="field-label" for="exp-tariff">${simple ? "Time-based electricity price" : `Tariff contract ${createGlossaryTip("ToU")}`}</label>
          <select id="exp-tariff" class="select-control">
            <option value="all" ${explorerState.tariff === "all" ? "selected" : ""}>${tView("All price plans", "All tariffs")}</option>
            <option value="tou" ${explorerState.tariff === "tou" ? "selected" : ""}>${tView("Time-based electricity price", "Dynamic ToU")}</option>
            <option value="flat" ${explorerState.tariff === "flat" ? "selected" : ""}>${tView("Flat electricity price", "Standard flat")}</option>
          </select>
        </div>
        <div>
          <label class="field-label" for="exp-acorn">${simple ? "Household type" : `ACORN segment ${createGlossaryTip("ACORN")}`}</label>
          <div style="display:flex;gap:8px;">
            <select id="exp-acorn" class="select-control">
              <option value="all" ${explorerState.acorn === "all" ? "selected" : ""}>${tView("All household types", "All segments")}</option>
              <option value="Affluent" ${explorerState.acorn === "Affluent" ? "selected" : ""}>Affluent</option>
              <option value="Comfortable" ${explorerState.acorn === "Comfortable" ? "selected" : ""}>Comfortable</option>
            </select>
            <button type="button" id="exp-apply-btn" class="btn btn-primary btn-sm">${tView("Update", "Apply")}</button>
          </div>
        </div>
      </div>`,
  });
}

function buildHeatmapCardHtml(cells) {
  const simple = isSimpleMode();
  const isTable = Boolean(explorerState.showTable.heatmap);
  const toggleBtn = `<button type="button" class="btn btn-secondary btn-sm" data-exp-table-toggle="heatmap" aria-pressed="${isTable}">${isTable ? "Show as chart" : "Show as table"}</button>`;
  const summary = buildHeatmapSummary(cells);

  if (!cells.length) {
    return createCardHtml({
      title: tView("Weekly hour-by-hour pattern", "7 x 24 day-of-week & hour heatmap (kWh)"),
      subtitle: tView("See which days and hours are busiest.", "5-step Clarity load-intensity ramp; bordered columns mark UK peak (17:00-19:00)"),
      icon: "chart",
      actionHtml: toggleBtn,
      bodyHtml: `<p class="text-muted" style="font-size:14px;">No heatmap data.</p>`,
    });
  }

  const vals = cells.map((c) => Number(c.mean_kwh));
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min;
  const t1 = (min + span * 0.2).toFixed(2);
  const t2 = (min + span * 0.4).toFixed(2);
  const t3 = (min + span * 0.6).toFixed(2);
  const t4 = (min + span * 0.8).toFixed(2);
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const map = new Map(cells.map((c) => [`${c.dayofweek}-${c.hour}`, Number(c.mean_kwh)]));

  let contentHtml = "";
  if (isTable) {
    const headers = [{ label: "Day" }];
    for (let h = 0; h < 24; h++) {
      headers.push({ label: simple ? formatHourShortAmPm(h) : `${String(h).padStart(2, "0")}:00`, num: true });
    }
    const rowsHtml = days
      .map((day, dIdx) => {
        let cellsTd = `<th scope="row">${day}</th>`;
        for (let h = 0; h < 24; h++) {
          const v = map.get(`${dIdx}-${h}`) || 0;
          cellsTd += `<td class="num tabular-nums">${v.toFixed(2)}</td>`;
        }
        return `<tr>${cellsTd}</tr>`;
      })
      .join("");
    contentHtml = buildAccessibleTableHtml("7-day by 24-hour average electricity use per home (kWh)", headers, rowsHtml);
  } else {
    let gridHtml = `<div class="table-wrap"><div class="heatmap-grid"><div></div>`;
    for (let h = 0; h < 24; h++) {
      const isPeakCol = h >= 17 && h <= 19;
      gridHtml += `<div style="text-align:center;font-weight:700;color:${isPeakCol ? "var(--text)" : "var(--text-2)"};">${String(h).padStart(2, "0")}</div>`;
    }
    days.forEach((day, dIdx) => {
      gridHtml += `<div style="font-weight:700;display:flex;align-items:center;color:var(--text);">${day}</div>`;
      for (let h = 0; h < 24; h++) {
        const v = map.get(`${dIdx}-${h}`) || 0;
        const ratio = span > 0 ? (v - min) / span : 0;
        const intensity = getLoadIntensityStyle(ratio);
        const peakCls = h >= 17 && h <= 19 ? " uk-peak-col" : "";
        gridHtml += `<div class="heatmap-cell tabular-nums${peakCls}" style="background:${intensity.bg};color:${intensity.fg};" title="${day} ${String(h).padStart(2, "0")}:00 — ${v.toFixed(3)} kWh">${v.toFixed(2)}</div>`;
      }
    });
    gridHtml += `</div></div>`;

    const legendHtml = createChartLegendHtml([
      { kind: "box", label: `Quiet (<= ${t1} kWh)`, tokenVar: "var(--load-offpeak)" },
      { kind: "box", label: `Low (${t1}-${t2} kWh)`, tokenVar: "var(--load-low)" },
      { kind: "box", label: `Medium (${t2}-${t3} kWh)`, tokenVar: "var(--load-mid)" },
      { kind: "box", label: `Busy (${t3}-${t4} kWh)`, tokenVar: "var(--load-high)" },
      { kind: "box", label: `Very busy (> ${t4} kWh)`, tokenVar: "var(--load-peak)" },
    ]);

    contentHtml = `
      <p style="font-size:16px;font-weight:700;color:var(--text);margin-bottom:8px;">
        Darker = busier · ${simple ? "Outlined columns (17–19) are peak evening hours (5–7 pm)." : "Bordered columns mark UK peak (17:00–19:00)."}
      </p>
      ${gridHtml}
      ${legendHtml}`;
  }

  return createCardHtml({
    title: tView("Weekly hour-by-hour pattern", "7 x 24 day-of-week & hour heatmap (kWh)"),
    subtitle: tView("Each square shows one hour from Monday to Sunday.", "5-step Clarity load-intensity ramp; bordered columns mark UK peak (17:00-19:00)"),
    icon: "chart",
    actionHtml: toggleBtn,
    bodyHtml: `
      <p class="chart-finding" style="font-size:16px;font-weight:600;color:var(--text);margin-bottom:10px;">${escapeHtml(summary.finding)}</p>
      ${contentHtml}
      <p class="chart-caption">${escapeHtml(summary.caption)}</p>
    `,
  });
}

function buildFilteredHouseholdOptionsHtml() {
  const q = explorerState.hhSearch.toLowerCase();
  const filtered = explorerState.portfolioHouseholds.filter((id) => !q || id.toLowerCase().includes(q));
  if (!filtered.length) return `<option value="">No matching household</option>`;
  return filtered
    .map((id) => `<option value="${escapeHtml(id)}" ${id === explorerState.selectedHousehold ? "selected" : ""}>${escapeHtml(id)}</option>`)
    .join("");
}

function buildHouseholdSectionHtml() {
  if (!explorerState.portfolioHouseholds.length) return "";
  const simple = isSimpleMode();
  const opts = buildFilteredHouseholdOptionsHtml();
  const p = explorerState.hhProfile;
  const isTable = Boolean(explorerState.showTable.hh);
  const toggleBtn = p && p.found
    ? `<button type="button" class="btn btn-secondary btn-sm" data-exp-table-toggle="hh" aria-pressed="${isTable}">${isTable ? "Show as chart" : "Show as table"}</button>`
    : "";

  const hhLegend = createChartLegendHtml([
    { kind: "actual", label: `${explorerState.selectedHousehold} (${simple ? "measured" : "observed"})` },
    { kind: "baseline", label: simple ? "Group average (baseline)" : "Portfolio average (baseline)" },
    { kind: "box", label: simple ? "Busy evening hours (5–7 pm)" : "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);

  let profHtml = `<p class="text-muted" style="margin-top:12px;font-size:16px;">Select a home to inspect its 24-hour pattern.</p>`;
  if (p && p.found) {
    const hhSum = buildHouseholdSummary(explorerState.selectedHousehold, p);
    const hhRowsHtml = (p.hourly_profile || [])
      .map((pt, idx) => {
        const hr = parseExplorerHour(pt, idx);
        const hVal = Number(pt.household_kwh);
        const gVal = Number(pt.portfolio_avg_kwh);
        return `<tr><td>${escapeHtml(simple ? formatHourShortAmPm(hr) : pt.label)}</td><td class="num tabular-nums">${hVal.toFixed(3)} kWh</td><td class="num tabular-nums">${gVal.toFixed(3)} kWh</td><td class="num tabular-nums">${(hVal - gVal) >= 0 ? "+" : ""}${(hVal - gVal).toFixed(3)} kWh</td></tr>`;
      })
      .join("");

    const visualBlock = isTable
      ? buildAccessibleTableHtml(
          `24-hour electricity use for ${explorerState.selectedHousehold} versus group average`,
          [{ label: "Hour" }, { label: `${explorerState.selectedHousehold} (kWh)`, num: true }, { label: "Group avg (kWh)", num: true }, { label: "Difference", num: true }],
          hhRowsHtml
        )
      : `<div class="chart-box chart-box-md"><canvas id="exp-hh-chart" role="img" aria-label="Single home 24-hour curve versus group average" aria-describedby="exp-hh-caption"></canvas></div>${hhLegend}`;

    profHtml = `
      <div class="grid-4" style="gap:10px;margin:14px 0;">
        <div class="soft-tile"><span class="text-muted" style="font-size:14px;">Daily average</span><p class="tabular-nums" style="font-weight:800;font-size:18px;margin-top:4px;">${Number(p.stats.daily_mean_kwh).toFixed(3)} kWh</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:14px;">Busiest hour avg</span><p class="tabular-nums text-actual" style="font-weight:800;font-size:18px;margin-top:4px;">${Number(p.stats.peak_kwh).toFixed(3)} kWh</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:14px;">Peak vs average</span><p class="tabular-nums" style="font-weight:800;font-size:18px;margin-top:4px;">${p.stats.peak_to_mean_ratio}x</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:14px;">${simple ? "Type & price plan" : "Segment / tariff"}</span><div style="font-weight:700;font-size:16px;margin-top:4px;">${escapeHtml(p.acorn_group)} &middot; ${escapeHtml(p.tariff)}</div></div>
      </div>
      <p class="chart-finding" style="font-size:16px;font-weight:600;color:var(--text);margin-bottom:10px;">${escapeHtml(hhSum.finding)}</p>
      ${visualBlock}
      <p id="exp-hh-caption" class="chart-caption">${escapeHtml(hhSum.caption)}</p>`;
  }

  return createCardHtml({
    title: tView("Compare one home to the group", "Individual household demand profile"),
    subtitle: tView("Pick a home to see its daily pattern next to your group average.", "Compare one monitored household's 24-hour curve against the active portfolio mean"),
    icon: "home",
    actionHtml: toggleBtn,
    bodyHtml: `
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:end;">
        <div style="width:190px;"><label class="field-label" for="exp-hh-search">${simple ? "Find meter ID" : `Search MAC ID ${createGlossaryTip("MAC")}`}</label><input id="exp-hh-search" class="input-control" placeholder="Search MAC..." value="${escapeHtml(explorerState.hhSearch)}" /></div>
        <div style="flex:1;min-width:200px;"><label class="field-label" for="exp-hh-select">${tView("Home", "Household")} (${explorerState.portfolioHouseholds.length} ${tView("in group", "in portfolio")})</label><select id="exp-hh-select" class="select-control mono-id">${opts}</select></div>
        <button type="button" id="exp-hh-load-btn" class="btn btn-secondary btn-sm">${tView("Show home", "Load profile")}</button>
      </div>
      ${profHtml}`,
  });
}

function bindExplorerEvents() {
  document.getElementById("exp-apply-btn")?.addEventListener("click", () => {
    explorerState.startDate = document.getElementById("exp-start").value;
    explorerState.endDate = document.getElementById("exp-end").value;
    explorerState.tariff = document.getElementById("exp-tariff").value;
    explorerState.acorn = document.getElementById("exp-acorn").value;
    initExplorerPage();
  });
  document.getElementById("exp-reset-btn")?.addEventListener("click", () => {
    explorerState.startDate = "2013-01-01";
    explorerState.endDate = "2013-12-31";
    explorerState.tariff = "all";
    explorerState.acorn = "all";
    initExplorerPage();
  });

  document.querySelectorAll("button[data-exp-table-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-exp-table-toggle");
      explorerState.showTable[key] = !explorerState.showTable[key];
      renderExplorerPage();
    });
  });

  const hhSearch = document.getElementById("exp-hh-search");
  const hhSelect = document.getElementById("exp-hh-select");
  const hhLoadBtn = document.getElementById("exp-hh-load-btn");
  if (hhSearch && hhSelect && hhLoadBtn) {
    hhSearch.addEventListener("input", (e) => {
      explorerState.hhSearch = e.target.value;
      hhSelect.innerHTML = buildFilteredHouseholdOptionsHtml();
      if (hhSelect.value) explorerState.selectedHousehold = hhSelect.value;
    });
    hhSelect.addEventListener("change", (e) => {
      explorerState.selectedHousehold = e.target.value;
    });
    hhLoadBtn.addEventListener("click", async () => {
      const targetId = hhSelect.value;
      if (!targetId) return;
      explorerState.selectedHousehold = targetId;
      explorerState.hhProfile = await getHouseholdDemandProfile(targetId).catch(() => null);
      renderExplorerPage();
    });
  }
}

function destroyChart(key) {
  if (explorerState.charts[key]) {
    explorerState.charts[key].destroy();
    delete explorerState.charts[key];
  }
}

function renderAllExplorerCharts() {
  const d = explorerState.data;
  if (!d) return;
  const t = getClarityTokens();
  const simple = isSimpleMode();

  if (!explorerState.showTable.hourly && d.hourly && d.hourly.length) {
    const maxHr = Math.max(...d.hourly.map((x) => Number(x.mean_kwh) || 0), 0.1);
    makeLineChart(
      "exp-hourly-chart",
      d.hourly.map((x) => x.label),
      [
        {
          label: simple ? "Average use (kWh)" : "Mean load (kWh)",
          shortLabel: simple ? "Average" : "Actual",
          data: d.hourly.map((x) => x.mean_kwh),
          ...getDatasetStyle("actual", { fill: true }),
        },
      ],
      {
        yTitle: simple ? "Average use (kWh)" : "Mean load (kWh)",
        xMaxTicks: 8,
        rightPad: 74,
        topPad: 28,
        ukPeakBand: { enabled: true, label: "UK peak" },
        directLabels: { enabled: true, lineLabels: true },
        extraScales: { y: { suggestedMax: Math.ceil((maxHr + 0.16) * 10) / 10 } },
      }
    );
  } else {
    destroyChart("exp-hourly-chart");
  }

  if (!explorerState.showTable.wdwe && d.weekday_vs_weekend && d.weekday_vs_weekend.length) {
    const maxWdWe = Math.max(...d.weekday_vs_weekend.flatMap((x) => [Number(x.weekday_kwh) || 0, Number(x.weekend_kwh) || 0]), 0.1);
    makeLineChart(
      "exp-wdwe-chart",
      d.weekday_vs_weekend.map((x) => x.label),
      [
        {
          label: simple ? "Workday (kWh)" : "Weekday (kWh)",
          shortLabel: simple ? "Workday" : "Weekday",
          data: d.weekday_vs_weekend.map((x) => x.weekday_kwh),
          ...getDatasetStyle("actual"),
        },
        {
          label: "Weekend (kWh)",
          shortLabel: "Weekend",
          data: d.weekday_vs_weekend.map((x) => x.weekend_kwh),
          ...getDatasetStyle("compare"),
        },
      ],
      {
        yTitle: simple ? "Average use (kWh)" : "Mean load (kWh)",
        xMaxTicks: 8,
        rightPad: 74,
        topPad: 28,
        ukPeakBand: { enabled: true, label: "UK peak" },
        directLabels: { enabled: true, lineLabels: true },
        extraScales: { y: { suggestedMax: Math.ceil((maxWdWe + 0.16) * 10) / 10 } },
      }
    );
  } else {
    destroyChart("exp-wdwe-chart");
  }

  if (!explorerState.showTable.daily && d.daily && d.daily.length) {
    makeLineChart(
      "exp-daily-chart",
      d.daily.map((x) => x.date),
      [
        {
          label: "Daily mean (kWh)",
          shortLabel: "Daily",
          data: d.daily.map((x) => x.mean_kwh),
          ...getDatasetStyle("actual"),
        },
      ],
      {
        yTitle: simple ? "Average use (kWh)" : "Mean load (kWh)",
        xMaxTicks: 6,
        rightPad: 74,
        directLabels: { enabled: true, lineLabels: true },
      }
    );
  } else {
    destroyChart("exp-daily-chart");
  }

  destroyChart("exp-monthly-chart");
  const mCan = document.getElementById("exp-monthly-chart");
  if (!explorerState.showTable.monthly && mCan && d.monthly && d.monthly.length) {
    const mVals = d.monthly.map((x) => Number(x.mean_kwh));
    let maxIdx = 0;
    let minIdx = 0;
    mVals.forEach((v, i) => {
      if (v > mVals[maxIdx]) maxIdx = i;
      if (v < mVals[minIdx]) minIdx = i;
    });
    const mIndices = maxIdx === minIdx ? [maxIdx] : [minIdx, maxIdx];
    const maxM = Math.max(...mVals);

    explorerState.charts["exp-monthly-chart"] = new Chart(mCan.getContext("2d"), {
      type: "bar",
      data: {
        labels: d.monthly.map((x) => x.month),
        datasets: [
          {
            label: "Monthly mean (kWh)",
            data: mVals,
            backgroundColor: t.actual,
            borderRadius: 4,
          },
        ],
      },
      options: getBaseChartOptions({
        yTitle: simple ? "Average use (kWh)" : "Mean load (kWh)",
        xMaxTicks: 6,
        showLegend: false,
        topPad: 28,
        directLabels: {
          enabled: true,
          lineLabels: false,
          barValueIndices: mIndices,
          formatBarVal: (v) => Number(v).toFixed(2),
        },
        extraScales: {
          y: { suggestedMax: Math.ceil((maxM + 0.16) * 10) / 10 },
        },
      }),
    });
  }

  if (!explorerState.showTable.hh && explorerState.hhProfile && explorerState.hhProfile.found) {
    const hp = explorerState.hhProfile.hourly_profile;
    makeLineChart(
      "exp-hh-chart",
      hp.map((x) => x.label),
      [
        {
          label: `${explorerState.selectedHousehold} (kWh)`,
          shortLabel: simple ? "This home" : "Household",
          data: hp.map((x) => x.household_kwh),
          ...getDatasetStyle("actual"),
        },
        {
          label: simple ? "Group average (kWh)" : "Portfolio average (kWh)",
          shortLabel: simple ? "Group avg" : "Portfolio",
          data: hp.map((x) => x.portfolio_avg_kwh),
          ...getDatasetStyle("baseline"),
        },
      ],
      {
        yTitle: simple ? "Electricity (kWh)" : "Demand (kWh)",
        xMaxTicks: 8,
        rightPad: 82,
        topPad: 26,
        ukPeakBand: { enabled: true, label: "UK peak" },
        directLabels: { enabled: true, lineLabels: true },
      }
    );
  } else {
    destroyChart("exp-hh-chart");
  }
}

function makeLineChart(canvasId, labels, datasets, optOverrides = {}) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  explorerState.charts[canvasId] = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: { labels, datasets },
    options: getBaseChartOptions({
      showLegend: false,
      ...optOverrides,
    }),
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), initExplorerPage);
  initExplorerPage();
});
