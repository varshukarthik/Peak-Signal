/**
 * PeakSignal Historical Demand Explorer Page (Clarity UI)
 * Module: js/explorer.js
 *
 * Slices 2013 smart-meter aggregations by date, tariff, and ACORN segment,
 * renders 4 Chart.js visualizations with computed captions, a 7x24 Clarity
 * load-intensity heatmap with numeric legend, and individual household diurnal
 * comparison against the active portfolio.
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
  charts: {},
};

async function initExplorerPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Querying historical smart-meter aggregations...");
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
    showError(root, extractApiError(err), initExplorerPage);
  }
}

function buildHourlyCaption(hourly) {
  if (!hourly || !hourly.length) return "No hourly observations in the selected slice.";
  let peak = hourly[0];
  let low = hourly[0];
  hourly.forEach((pt) => {
    if (Number(pt.mean_kwh) > Number(peak.mean_kwh)) peak = pt;
    if (Number(pt.mean_kwh) < Number(low.mean_kwh)) low = pt;
  });
  const ratio = Number(peak.mean_kwh) / Math.max(0.001, Number(low.mean_kwh));
  return `Demand peaks at ${peak.label} (${Number(peak.mean_kwh).toFixed(3)} kWh/household), ${ratio.toFixed(1)}x the overnight low at ${low.label} (${Number(low.mean_kwh).toFixed(3)} kWh).`;
}

function buildWdWeCaption(wdwe) {
  if (!wdwe || !wdwe.length) return "No weekday/weekend comparison data in the selected slice.";
  let wdPeak = wdwe[0];
  let wePeak = wdwe[0];
  let maxGapPt = wdwe[0];
  let maxAbsGap = -1;
  let wdSum = 0;
  let weSum = 0;
  wdwe.forEach((pt) => {
    const wd = Number(pt.weekday_kwh);
    const we = Number(pt.weekend_kwh);
    wdSum += wd;
    weSum += we;
    if (wd > Number(wdPeak.weekday_kwh)) wdPeak = pt;
    if (we > Number(wePeak.weekend_kwh)) wePeak = pt;
    const gap = Math.abs(we - wd);
    if (gap > maxAbsGap) {
      maxAbsGap = gap;
      maxGapPt = pt;
    }
  });
  const wdMean = wdSum / wdwe.length;
  const weMean = weSum / wdwe.length;
  const gapDiff = Number(maxGapPt.weekend_kwh) - Number(maxGapPt.weekday_kwh);
  const gapDir = gapDiff >= 0 ? "higher" : "lower";
  return `Weekend demand averages ${weMean.toFixed(3)} kWh vs ${wdMean.toFixed(3)} kWh on weekdays; widest spread occurs at ${maxGapPt.label} (${Math.abs(gapDiff).toFixed(3)} kWh ${gapDir} on weekends).`;
}

function buildDailyCaption(daily) {
  if (!daily || !daily.length) return "No daily trajectory records in the selected slice.";
  let maxPt = daily[0];
  let minPt = daily[0];
  daily.forEach((pt) => {
    if (Number(pt.mean_kwh) > Number(maxPt.mean_kwh)) maxPt = pt;
    if (Number(pt.mean_kwh) < Number(minPt.mean_kwh)) minPt = pt;
  });
  return `Daily mean ranges from ${Number(minPt.mean_kwh).toFixed(3)} kWh (${minPt.date}) to ${Number(maxPt.mean_kwh).toFixed(3)} kWh (${maxPt.date}) across ${daily.length} sampled days.`;
}

function buildMonthlyCaption(monthly) {
  if (!monthly || !monthly.length) return "No monthly aggregations in the selected slice.";
  let maxPt = monthly[0];
  let minPt = monthly[0];
  monthly.forEach((pt) => {
    if (Number(pt.mean_kwh) > Number(maxPt.mean_kwh)) maxPt = pt;
    if (Number(pt.mean_kwh) < Number(minPt.mean_kwh)) minPt = pt;
  });
  const pct = ((Number(maxPt.mean_kwh) - Number(minPt.mean_kwh)) / Math.max(0.001, Number(minPt.mean_kwh))) * 100;
  return `Highest monthly mean is ${maxPt.month} (${Number(maxPt.mean_kwh).toFixed(3)} kWh), ${pct.toFixed(1)}% above the lowest month ${minPt.month} (${Number(minPt.mean_kwh).toFixed(3)} kWh).`;
}

function buildHeatmapCaption(cells) {
  if (!cells || !cells.length) return "No day-of-week heatmap data in the selected slice.";
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  let maxCell = cells[0];
  let minCell = cells[0];
  cells.forEach((c) => {
    if (Number(c.mean_kwh) > Number(maxCell.mean_kwh)) maxCell = c;
    if (Number(c.mean_kwh) < Number(minCell.mean_kwh)) minCell = c;
  });
  const maxDay = maxCell.day || days[maxCell.dayofweek] || "Day";
  const minDay = minCell.day || days[minCell.dayofweek] || "Day";
  return `Peak 7x24 slot is ${maxDay} ${String(maxCell.hour).padStart(2, "0")}:00 (${Number(maxCell.mean_kwh).toFixed(3)} kWh) vs minimum on ${minDay} ${String(minCell.hour).padStart(2, "0")}:00 (${Number(minCell.mean_kwh).toFixed(3)} kWh); bordered columns mark UK peak (17:00-19:00).`;
}

function buildHouseholdCaption(hhId, hp) {
  if (!hp || !hp.length) return "No hourly profile data available for this household.";
  let hhPeak = hp[0];
  let maxDeltaPt = hp[0];
  let maxAbsDelta = -1;
  hp.forEach((pt) => {
    if (Number(pt.household_kwh) > Number(hhPeak.household_kwh)) hhPeak = pt;
    const delta = Math.abs(Number(pt.household_kwh) - Number(pt.portfolio_avg_kwh));
    if (delta > maxAbsDelta) {
      maxAbsDelta = delta;
      maxDeltaPt = pt;
    }
  });
  const diffAtPeak = Number(hhPeak.household_kwh) - Number(hhPeak.portfolio_avg_kwh);
  const relation = diffAtPeak >= 0 ? "above" : "below";
  return `${hhId} peaks at ${hhPeak.label} (${Number(hhPeak.household_kwh).toFixed(3)} kWh), ${Math.abs(diffAtPeak).toFixed(3)} kWh ${relation} the portfolio average; widest divergence occurs at ${maxDeltaPt.label}.`;
}

function renderExplorerPage() {
  const root = document.getElementById("page-root");
  const d = explorerState.data;
  const insightsHtml = (d.insights || [])
    .map((i) => `<li style="padding:5px 0;font-size:13px;color:var(--text);">&bull; ${escapeHtml(i)}</li>`)
    .join("");

  const hourlyLegend = createChartLegendHtml([
    { kind: "actual", label: "Mean hourly demand (kWh)" },
    { kind: "box", label: "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);
  const wdweLegend = createChartLegendHtml([
    { kind: "actual", label: "Weekday (observed)" },
    { kind: "compare", label: "Weekend (observed)" },
    { kind: "box", label: "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);
  const dailyLegend = createChartLegendHtml([
    { kind: "actual", label: "Daily mean demand (kWh)" },
  ]);
  const monthlyLegend = createChartLegendHtml([
    { kind: "box", label: "Monthly mean demand (kWh)", tokenVar: "var(--actual)" },
  ]);

  root.innerHTML = `
    <div class="page-stack">
      ${buildFilterCardHtml(d)}
      <div class="grid-2">
        ${createChartCardHtml({
          title: "24-hour diurnal load curve",
          subtitle: "Mean hourly demand (kWh per household)",
          canvasId: "exp-hourly-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: hourlyLegend,
          caption: buildHourlyCaption(d.hourly),
          primary: true,
        })}
        ${createChartCardHtml({
          title: "Weekday vs. weekend profile",
          subtitle: "Morning ramp shift on non-working days",
          canvasId: "exp-wdwe-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: wdweLegend,
          caption: buildWdWeCaption(d.weekday_vs_weekend),
        })}
        ${createChartCardHtml({
          title: "Daily mean trajectory",
          subtitle: "Seasonal demand trend across selected 2013 window",
          canvasId: "exp-daily-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: dailyLegend,
          caption: buildDailyCaption(d.daily),
        })}
        ${createChartCardHtml({
          title: "Monthly average consumption",
          subtitle: "Mean kWh per household by month",
          canvasId: "exp-monthly-chart",
          chartBoxClass: "chart-box-md",
          legendHtml: monthlyLegend,
          caption: buildMonthlyCaption(d.monthly),
        })}
      </div>
      ${createCardHtml({
        title: "7 x 24 day-of-week & hour heatmap (kWh)",
        subtitle: "5-step Clarity load-intensity ramp; bordered columns mark UK peak (17:00-19:00)",
        icon: "chart",
        bodyHtml: buildHeatmapHtml(d.heatmap || []),
      })}
      ${createCardHtml({
        title: "Slice insights",
        subtitle: `Computed from ${Number(d.rows_matched || 0).toLocaleString()} filtered hourly meter observations`,
        icon: "sliders",
        bodyHtml: `<ul>${insightsHtml || '<li class="text-muted" style="font-size:13px;">No slice insights available.</li>'}</ul>`,
      })}
      ${buildHouseholdSectionHtml()}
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
  const matched = d && d.rows_matched !== undefined ? Number(d.rows_matched).toLocaleString() : "0";
  return createCardHtml({
    title: "Historical demand explorer (2013 trial)",
    subtitle: `Slice smart-meter readings by date window, Time-of-Use tariff, and demographic segment; Nov-Dec 2013 is the ${createGlossaryTip("held-out", "held-out")} test window.`,
    icon: "sliders",
    actionHtml: `
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <span class="badge badge-neutral tabular-nums">${matched} rows matched</span>
        <button type="button" id="exp-reset-btn" class="btn btn-secondary btn-sm">Reset filters</button>
      </div>`,
    bodyHtml: `
      <div class="grid-4" style="gap:12px;align-items:end;">
        <div><label class="field-label" for="exp-start">Start date</label><input id="exp-start" type="date" class="input-control" value="${escapeHtml(explorerState.startDate)}" /></div>
        <div><label class="field-label" for="exp-end">End date</label><input id="exp-end" type="date" class="input-control" value="${escapeHtml(explorerState.endDate)}" /></div>
        <div>
          <label class="field-label" for="exp-tariff">Tariff contract ${createGlossaryTip("ToU")}</label>
          <select id="exp-tariff" class="select-control">
            <option value="all" ${explorerState.tariff === "all" ? "selected" : ""}>All tariffs</option>
            <option value="tou" ${explorerState.tariff === "tou" ? "selected" : ""}>Dynamic ToU</option>
            <option value="flat" ${explorerState.tariff === "flat" ? "selected" : ""}>Standard flat</option>
          </select>
        </div>
        <div>
          <label class="field-label" for="exp-acorn">ACORN segment ${createGlossaryTip("ACORN")}</label>
          <div style="display:flex;gap:8px;">
            <select id="exp-acorn" class="select-control">
              <option value="all" ${explorerState.acorn === "all" ? "selected" : ""}>All segments</option>
              <option value="Affluent" ${explorerState.acorn === "Affluent" ? "selected" : ""}>Affluent</option>
              <option value="Comfortable" ${explorerState.acorn === "Comfortable" ? "selected" : ""}>Comfortable</option>
            </select>
            <button type="button" id="exp-apply-btn" class="btn btn-primary btn-sm">Apply</button>
          </div>
        </div>
      </div>`,
  });
}

function buildHeatmapHtml(cells) {
  if (!cells.length) return `<p class="text-muted" style="font-size:13px;">No heatmap data.</p>`;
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

  let html = `<div class="table-wrap"><div class="heatmap-grid"><div></div>`;
  for (let h = 0; h < 24; h++) {
    const isPeakCol = h >= 17 && h <= 19;
    html += `<div style="text-align:center;font-weight:700;color:${isPeakCol ? "var(--text)" : "var(--text-2)"};">${String(h).padStart(2, "0")}</div>`;
  }
  days.forEach((day, dIdx) => {
    html += `<div style="font-weight:700;display:flex;align-items:center;color:var(--text);">${day}</div>`;
    for (let h = 0; h < 24; h++) {
      const v = map.get(`${dIdx}-${h}`) || 0;
      const ratio = span > 0 ? (v - min) / span : 0;
      const intensity = getLoadIntensityStyle(ratio);
      const peakCls = h >= 17 && h <= 19 ? " uk-peak-col" : "";
      html += `<div class="heatmap-cell tabular-nums${peakCls}" style="background:${intensity.bg};color:${intensity.fg};" title="${day} ${String(h).padStart(2, "0")}:00 — ${v.toFixed(3)} kWh">${v.toFixed(2)}</div>`;
    }
  });
  html += `</div></div>`;

  const legendHtml = createChartLegendHtml([
    { kind: "box", label: `<= ${t1} kWh`, tokenVar: "var(--load-offpeak)" },
    { kind: "box", label: `${t1}-${t2} kWh`, tokenVar: "var(--load-low)" },
    { kind: "box", label: `${t2}-${t3} kWh`, tokenVar: "var(--load-mid)" },
    { kind: "box", label: `${t3}-${t4} kWh`, tokenVar: "var(--load-high)" },
    { kind: "box", label: `> ${t4} kWh`, tokenVar: "var(--load-peak)" },
  ]);

  return `${html}${legendHtml}<p class="chart-caption">${escapeHtml(buildHeatmapCaption(cells))}</p>`;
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
  const opts = buildFilteredHouseholdOptionsHtml();
  const p = explorerState.hhProfile;
  const hhLegend = createChartLegendHtml([
    { kind: "actual", label: `${explorerState.selectedHousehold} (observed)` },
    { kind: "baseline", label: "Portfolio average (baseline)" },
    { kind: "box", label: "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
  ]);

  const profHtml = p && p.found
    ? `<div class="grid-4" style="gap:10px;margin:14px 0;">
         <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Daily mean</span><p class="tabular-nums" style="font-weight:800;font-size:18px;margin-top:4px;">${Number(p.stats.daily_mean_kwh).toFixed(3)} kWh</p></div>
         <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Peak hour mean</span><p class="tabular-nums text-actual" style="font-weight:800;font-size:18px;margin-top:4px;">${Number(p.stats.peak_kwh).toFixed(3)} kWh</p></div>
         <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Peak-to-mean ratio</span><p class="tabular-nums" style="font-weight:800;font-size:18px;margin-top:4px;">${p.stats.peak_to_mean_ratio}x</p></div>
         <div class="soft-tile"><span class="text-muted" style="font-size:13px;">Segment / tariff</span><p style="font-weight:700;font-size:14px;margin-top:4px;">${escapeHtml(p.acorn_group)} &middot; ${escapeHtml(p.tariff)}</p></div>
       </div>
       <div class="chart-box chart-box-md"><canvas id="exp-hh-chart"></canvas></div>
       ${hhLegend}
       <p class="chart-caption">${escapeHtml(buildHouseholdCaption(explorerState.selectedHousehold, p.hourly_profile))}</p>`
    : `<p class="text-muted" style="margin-top:12px;font-size:13px;">Select a household to inspect its 24-hour profile.</p>`;

  return createCardHtml({
    title: "Individual household demand profile",
    subtitle: "Compare one monitored household's 24-hour curve against the active portfolio mean",
    icon: "home",
    bodyHtml: `
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:end;">
        <div style="width:190px;"><label class="field-label" for="exp-hh-search">Search MAC ID</label><input id="exp-hh-search" class="input-control" placeholder="Search MAC..." value="${escapeHtml(explorerState.hhSearch)}" /></div>
        <div style="flex:1;min-width:200px;"><label class="field-label" for="exp-hh-select">Household (${explorerState.portfolioHouseholds.length} in portfolio)</label><select id="exp-hh-select" class="select-control mono-id">${opts}</select></div>
        <button type="button" id="exp-hh-load-btn" class="btn btn-primary btn-sm">Load profile</button>
      </div>
      ${profHtml}`,
  });
}

function bindExplorerEvents() {
  document.getElementById("exp-apply-btn").addEventListener("click", () => {
    explorerState.startDate = document.getElementById("exp-start").value;
    explorerState.endDate = document.getElementById("exp-end").value;
    explorerState.tariff = document.getElementById("exp-tariff").value;
    explorerState.acorn = document.getElementById("exp-acorn").value;
    initExplorerPage();
  });
  document.getElementById("exp-reset-btn").addEventListener("click", () => {
    explorerState.startDate = "2013-01-01";
    explorerState.endDate = "2013-12-31";
    explorerState.tariff = "all";
    explorerState.acorn = "all";
    initExplorerPage();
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

  const maxHr = Math.max(...d.hourly.map((x) => Number(x.mean_kwh) || 0), 0.1);
  makeLineChart(
    "exp-hourly-chart",
    d.hourly.map((x) => x.label),
    [
      {
        label: "Mean load (kWh)",
        shortLabel: "Actual",
        data: d.hourly.map((x) => x.mean_kwh),
        ...getDatasetStyle("actual", { fill: true }),
      },
    ],
    {
      yTitle: "Mean load (kWh)",
      xMaxTicks: 8,
      rightPad: 74,
      topPad: 28,
      ukPeakBand: { enabled: true, label: "UK peak" },
      directLabels: { enabled: true, lineLabels: true },
      extraScales: { y: { suggestedMax: Math.ceil((maxHr + 0.16) * 10) / 10 } },
    }
  );

  const maxWdWe = Math.max(...d.weekday_vs_weekend.flatMap((x) => [Number(x.weekday_kwh) || 0, Number(x.weekend_kwh) || 0]), 0.1);
  makeLineChart(
    "exp-wdwe-chart",
    d.weekday_vs_weekend.map((x) => x.label),
    [
      {
        label: "Weekday (kWh)",
        shortLabel: "Weekday",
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
      yTitle: "Mean load (kWh)",
      xMaxTicks: 8,
      rightPad: 74,
      topPad: 28,
      ukPeakBand: { enabled: true, label: "UK peak" },
      directLabels: { enabled: true, lineLabels: true },
      extraScales: { y: { suggestedMax: Math.ceil((maxWdWe + 0.16) * 10) / 10 } },
    }
  );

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
      yTitle: "Mean load (kWh)",
      xMaxTicks: 6,
      rightPad: 74,
      directLabels: { enabled: true, lineLabels: true },
    }
  );

  destroyChart("exp-monthly-chart");
  const mCan = document.getElementById("exp-monthly-chart");
  if (mCan && d.monthly && d.monthly.length) {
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
        yTitle: "Mean load (kWh)",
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

  if (explorerState.hhProfile && explorerState.hhProfile.found) {
    const hp = explorerState.hhProfile.hourly_profile;
    makeLineChart(
      "exp-hh-chart",
      hp.map((x) => x.label),
      [
        {
          label: `${explorerState.selectedHousehold} (kWh)`,
          shortLabel: "Household",
          data: hp.map((x) => x.household_kwh),
          ...getDatasetStyle("actual"),
        },
        {
          label: "Portfolio average (kWh)",
          shortLabel: "Portfolio",
          data: hp.map((x) => x.portfolio_avg_kwh),
          ...getDatasetStyle("baseline"),
        },
      ],
      {
        yTitle: "Demand (kWh)",
        xMaxTicks: 8,
        rightPad: 76,
        topPad: 26,
        ukPeakBand: { enabled: true, label: "UK peak" },
        directLabels: { enabled: true, lineLabels: true },
      }
    );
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
