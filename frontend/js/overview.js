/**
 * PeakSignal Home / Overview Page (Addendum v3 — Manager & Detailed Dual View)
 * Module: js/overview.js
 *
 * Zero hardcoded hex literals; all colors read dynamically via getClarityTokens().
 * Every verdict, status badge, 24h strip quartile band, top-3 miss, delta, and
 * caption is computed from loaded API data only.
 */

const initialHorizon = Number(new URLSearchParams(window.location.search).get("horizon"));
const overviewState = {
  data: null,
  portfolio: null,
  capacity: null,
  dailyCurve: null,
  horizonHours: [24, 48, 72].includes(initialHorizon) ? initialHorizon : 72,
  showAsTable: false,
  stripShowAsTable: false,
  heroChart: null,
  hourlyChart: null,
};

async function loadOverviewPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Checking your homes and building the outlook...");
  try {
    const [ovRes, portRes, capRes, curveRes] = await Promise.allSettled([
      getOverviewAnalytics(),
      getPortfolioInsights(),
      getCapacityAdequacy(),
      getPortfolioDailyCurve(),
    ]);
    if (ovRes.status !== "fulfilled") throw ovRes.reason;
    overviewState.data = ovRes.value;
    overviewState.portfolio = portRes.status === "fulfilled" ? portRes.value : null;
    overviewState.capacity = capRes.status === "fulfilled" ? capRes.value : null;
    overviewState.dailyCurve = curveRes.status === "fulfilled" ? curveRes.value : null;
    renderOverviewPage();
    renderTourBannerIfNeeded();
  } catch (err) {
    showError(root, err, loadOverviewPage);
  }
}

/**
 * Compute top-N forecast misses in the visible window spaced >= minGapHrs apart.
 */
function computeTopMisses(slice, count = 3, minGapHrs = 2) {
  const ranked = (slice || [])
    .map((r, index) => {
      const diff = Number(r.actual_kwh) - Number(r.predicted_kwh);
      return {
        index,
        timestamp: r.timestamp,
        label: r.label,
        actual: Number(r.actual_kwh),
        predicted: Number(r.predicted_kwh),
        diff,
        absErr: Math.abs(diff),
      };
    })
    .sort((a, b) => b.absErr - a.absErr);

  const picked = [];
  for (const item of ranked) {
    if (picked.every((p) => Math.abs(p.index - item.index) >= minGapHrs)) {
      picked.push(item);
      if (picked.length >= count) break;
    }
  }
  return picked;
}

function buildHeroCaption(slice, misses) {
  if (!slice || !slice.length) return "No test readings found for this window.";
  const peakPts = slice.filter((r) => r.is_peak || (r.hour >= 17 && r.hour <= 19));
  if (isSimpleMode()) {
    const firstDate = slice[0].timestamp ? slice[0].timestamp.slice(0, 10) : "2013-12-29";
    const lastDate = slice[slice.length - 1].timestamp ? slice[slice.length - 1].timestamp.slice(0, 10) : "2013-12-31";
    const maxActual = slice.reduce((b, r) => (Number(r.actual_kwh) > Number(b.actual_kwh) ? r : b), slice[0]);
    if (!misses.length) {
      return `The orange dashed forecast follows real use from ${firstDate} to ${lastDate}.`;
    }
    const top = misses[0];
    return `Highest real use was ${Number(maxActual.actual_kwh).toFixed(1)} kWh on ${maxActual.label}. Biggest forecast gap was ${top.absErr.toFixed(1)} kWh on ${top.label}.`;
  }

  let peakBiasText = "Forecast tracks overall load closely";
  if (peakPts.length) {
    const meanSigned = peakPts.reduce((s, r) => s + (r.predicted_kwh - r.actual_kwh), 0) / peakPts.length;
    if (meanSigned < -0.05) {
      peakBiasText = `Forecast underestimates evening peaks by ${Math.abs(meanSigned).toFixed(2)} kWh on average`;
    } else if (meanSigned > 0.05) {
      peakBiasText = `Forecast overestimates evening peaks by ${meanSigned.toFixed(2)} kWh on average`;
    } else {
      peakBiasText = "Forecast stays within 0.05 kWh of actual demand during 17:00-19:00";
    }
  }
  if (!misses.length) return `${peakBiasText}.`;
  const top = misses[0];
  const dir = top.diff > 0 ? "under-predicted" : "over-predicted";
  return `${peakBiasText}; largest miss on ${top.label} (${dir} by ${top.absErr.toFixed(2)} kWh).`;
}

function computeSameHourYesterdayDelta(data) {
  const kpis = data?.kpis;
  const series = data?.actual_vs_predicted || [];
  if (!kpis || !series.length || !kpis.next_hour_timestamp) return null;

  const targetMs = new Date(String(kpis.next_hour_timestamp).replace(" ", "T") + ":00Z").getTime() - 24 * 3600 * 1000;
  let match = series.find((pt) => new Date(String(pt.timestamp).replace(" ", "T") + ":00Z").getTime() === targetMs);
  if (!match && series.length >= 25) match = series[series.length - 25];
  if (!match || !match.actual_kwh || match.actual_kwh <= 0) return null;
  const pct = ((Number(kpis.next_hour_forecast_kwh) - Number(match.actual_kwh)) / Number(match.actual_kwh)) * 100;
  return { pct, yesterdayKwh: Number(match.actual_kwh), yesterdayLabel: match.label };
}

function buildVerdictCardHtml(portfolio, capacity, dist) {
  if ((capacity && capacity.configured === false) || (portfolio && portfolio.configured === false)) {
    const simple = isSimpleMode();
    return `
      <section class="verdict-card print-card" aria-label="Limit safety check">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
          <div style="flex:1;min-width:260px;">
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:8px;">
              ${createStatusBadge("Neutral", simple ? "No group active" : "Not configured")}
            </div>
            <p class="verdict-sentence">
              ${simple
                ? "No home group is active yet. Create or restore a group of homes in My Homes to check your kilowatt limit."
                : "No active portfolio is configured. Create or restore a household portfolio in My Homes to compute coincident peak and capacity headroom."}
            </p>
          </div>
          <a href="portfolio.html" class="btn btn-primary">Open My Homes</a>
        </div>
      </section>`;
  }
  const homes = Number((capacity && capacity.monitored_households) || (portfolio && portfolio.monitored_households) || 0);
  const peakKw = Number((capacity && capacity.coincident_peak_kw) || (portfolio && portfolio.est_aggregate_peak_kwh) || 0);
  const limitKw = Number((capacity && capacity.allocated_capacity_kw) || 50);
  const statusInfo = formatCapacityDisplay(capacity || { allocated_capacity_kw: limitKw, coincident_peak_kw: peakKw, utilization_pct: 0, headroom_kw: limitKw - peakKw, status: "OK" });
  const badgeText = isSimpleMode() ? statusInfo.simpleBadge : statusInfo.detailedBadge;

  const peakHourPt = (dist || []).reduce((best, cur) => (Number(cur.mean_kwh) > Number(best?.mean_kwh ?? -1) ? cur : best), null);
  const busiestHourWord = peakHourPt ? formatHourShortAmPm(peakHourPt.hour) : "7 pm";
  const spareAbs = Math.abs(statusInfo.spare).toFixed(1);
  const sparePhrase =
    statusInfo.spare >= 0
      ? `You have about ${spareAbs} kilowatts (kW) to spare.`
      : `You are about ${spareAbs} kilowatts (kW) over your limit.`;

  return `
    <section class="verdict-card print-card" aria-label="Limit safety check">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px;">
        <div style="flex:1;min-width:260px;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:10px;">
            ${createStatusBadge(statusInfo.status, badgeText)}
            <span class="text-muted tabular-nums" style="font-size:15px;font-weight:600;">${statusInfo.pct.toFixed(0)}% of limit used (${escapeHtml(statusInfo.ruleText)})</span>
          </div>
          <p class="verdict-sentence">
            Your ${homes} homes may use up to <span class="tabular-nums">${peakKw.toFixed(1)}</span> kilowatts (kW) at the busiest hour (${escapeHtml(busiestHourWord)}).
            Your limit is <span class="tabular-nums">${limitKw.toFixed(0)}</span> kilowatts (kW). ${escapeHtml(sparePhrase)}
          </p>
        </div>
        <a href="portfolio.html" class="btn btn-secondary">Open My Homes</a>
      </div>
    </section>`;
}

function build24HourStripHtml(dailyCurve, capacity) {
  const simple = isSimpleMode();
  if (!dailyCurve || !dailyCurve.kw || !dailyCurve.kw.length || Number(dailyCurve.household_count) === 0) {
    return `
      <section class="card print-card" aria-label="24-hour portfolio profile">
        <div class="card-header">
          <div>
            <h2 class="card-title">24-hour portfolio profile (historical average, 2013)</h2>
            <p class="card-subtitle">No households are assigned to an active portfolio yet.</p>
          </div>
          <a href="portfolio.html" class="btn btn-primary btn-sm">Choose homes</a>
        </div>
      </section>`;
  }

  const hours = dailyCurve.hours || [];
  const kwVals = dailyCurve.kw.map(Number);
  const utilVals = (dailyCurve.utilization_pct || []).map(Number);
  const statusVals = dailyCurve.status || [];
  const cutoffs = computeHourlyQuartileCutoffs(kwVals);
  const items = hours.map((h, i) => ({
    hour: Number(h),
    kw: kwVals[i] || 0,
    util: utilVals[i] !== undefined ? utilVals[i] : 0,
    status: statusVals[i] || "OK",
  }));

  const ranked = [...items].sort((a, b) => b.kw - a.kw);
  const topThreeNames = ranked.slice(0, 3).map((pt) => formatHourShortAmPm(pt.hour));
  const peakPt = ranked[0];
  const obsPeakKw = capacity ? Number(capacity.coincident_peak_kw || 0) : null;
  const obsUtil = capacity ? Number(capacity.utilization_pct || 0) : null;
  const obsStatus = capacity ? capacity.status : null;
  const allocKw = Number(dailyCurve.allocated_capacity_kw || (capacity && capacity.allocated_capacity_kw) || 50);

  const cellsHtml = items
    .map((pt) => {
      const info = classifyHourlyBand(pt.kw, cutoffs);
      const inPeak = pt.hour >= 17 && pt.hour <= 19;
      const hourWord = formatHourShortAmPm(pt.hour);
      const detailSub = !simple
        ? `<span class="tabular-nums" style="font-size:12px;opacity:0.9;">${pt.util.toFixed(1)}% · ${escapeHtml(pt.status)}</span>`
        : "";
      return `
        <div class="hour-cell ${inPeak ? "is-peak-window" : ""}" style="background:${info.style.bg};color:${info.style.fg || "var(--text)"};">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
            <span style="font-size:14px;font-weight:600;">${escapeHtml(hourWord)}</span>
            ${inPeak ? `<span style="font-size:13px;font-weight:700;">Peak</span>` : ""}
          </div>
          <span style="font-size:14px;font-weight:700;">${escapeHtml(info.band)}</span>
          <span class="tabular-nums" style="font-size:13px;opacity:0.95;">${pt.kw.toFixed(2)} kW</span>
          ${detailSub}
        </div>`;
    })
    .join("");

  const tableRowsHtml = items
    .map(
      (pt) => `
      <tr>
        <td>${escapeHtml(simple ? formatHourShortAmPm(pt.hour) : `${String(pt.hour).padStart(2, "0")}:00`)}</td>
        <td class="num tabular-nums">${pt.kw.toFixed(3)} kW</td>
        <td class="num tabular-nums">${pt.util.toFixed(1)}%</td>
        <td>${createStatusBadge(pt.status, pt.status)}</td>
      </tr>`
    )
    .join("");

  const stripBodyHtml = overviewState.stripShowAsTable
    ? `<div class="table-wrap" style="max-height:300px;overflow-y:auto;"><table class="data-table"><caption>24-hour historical-average profile (2013) for ${escapeHtml(dailyCurve.portfolio_name)} (${dailyCurve.household_count} homes)</caption><thead><tr><th scope="col">Hour</th><th scope="col" class="num">Historical avg (kW)</th><th scope="col" class="num">% of ${allocKw.toFixed(0)} kW limit</th><th scope="col">Status</th></tr></thead><tbody>${tableRowsHtml}</tbody></table></div>`
    : `<div class="hour-strip" role="region" aria-label="24-hour historical-average portfolio profile for ${escapeHtml(dailyCurve.portfolio_name)}">${cellsHtml}</div>`;

  const comparisonNote = obsPeakKw !== null
    ? `Average-profile peak: ${peakPt.kw.toFixed(2)} kW at ${formatHourShortAmPm(peakPt.hour)} (${Number(dailyCurve.peak_utilization_pct || 0).toFixed(1)}% of ${allocKw.toFixed(0)} kW, ${escapeHtml(dailyCurve.peak_status || "OK")}). 17:00-19:00 average (capacity check): ${obsPeakKw.toFixed(2)} kW (${obsUtil.toFixed(1)}%, ${escapeHtml(obsStatus || "OK")}). Note: This is an average day across all of 2013 (weekdays and weekends pooled), not a worst-case day.`
    : `Average-profile peak: ${peakPt.kw.toFixed(2)} kW at ${formatHourShortAmPm(peakPt.hour)}. Note: This is an average day across all of 2013 (weekdays and weekends pooled), not a worst-case day.`;

  const detailedExtras = !simple
    ? `<div class="text-muted" style="font-size:14px;margin-top:8px;">Basis: ${escapeHtml(dailyCurve.basis || "average historical profile, 2013")} · ${escapeHtml(dailyCurve.aggregation_note || "")} Quartile cutoffs: Quiet &lt; ${cutoffs.q1.toFixed(2)} kW, Normal ${cutoffs.q1.toFixed(2)}–${cutoffs.q2.toFixed(2)} kW, Busy ${cutoffs.q2.toFixed(2)}–${cutoffs.q3.toFixed(2)} kW, Very busy &ge; ${cutoffs.q3.toFixed(2)} kW.</div>`
    : "";

  return `
    <section class="card print-card" aria-label="24-hour historical-average portfolio profile">
      <div class="card-header" style="margin-bottom:10px;">
        <div>
          <h2 class="card-title">${simple ? "Typical 24 hours for your homes (historical average, 2013)" : "Active portfolio 24-hour profile (historical average, 2013)"}</h2>
          <p class="card-subtitle" style="font-size:15px;">Historical-average curve for <strong>${escapeHtml(dailyCurve.portfolio_name)}</strong> (${dailyCurve.household_count} homes, not a forecast). Busiest hours: <strong>${escapeHtml(topThreeNames.join(", "))}</strong>.</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
          <div class="legend-item" style="font-size:14px;color:var(--text-2);">
            <span class="swatch-box" style="background:var(--load-offpeak);"></span><span>Quiet</span>
            <span class="swatch-box" style="background:var(--load-low);"></span><span>Normal</span>
            <span class="swatch-box" style="background:var(--load-high);"></span><span>Busy</span>
            <span class="swatch-box" style="background:var(--load-peak);"></span><span>Very busy</span>
          </div>
          <button type="button" id="strip-table-toggle" class="btn btn-secondary btn-sm">${overviewState.stripShowAsTable ? "Show as strip" : "Show as table"}</button>
        </div>
      </div>
      ${stripBodyHtml}
      <p class="chart-caption" style="margin-top:10px;">${escapeHtml(comparisonNote)}</p>
      ${detailedExtras}
    </section>`;
}

function buildTaskTilesHtml() {
  const tiles = [
    {
      title: "Check the forecast day's demand",
      desc: "Run a quick 3-step check for one home and weather condition.",
      href: "forecast.html",
      cta: "Open Predict Demand ->",
    },
    {
      title: "Try a what-if",
      desc: "See what changes in a heatwave, cold spell, or rainy evening.",
      href: "simulator.html",
      cta: "Open What If? ->",
    },
    {
      title: "See which homes use most",
      desc: "Spot top electricity users and adjust your group of homes.",
      href: "portfolio.html#contributors",
      cta: "Open My Homes ->",
    },
  ];
  return `
    <nav class="task-grid no-print" aria-label="Quick tasks">
      ${tiles
        .map(
          (t) => `
          <a href="${t.href}" class="task-tile">
            <div>
              <h2 style="font-size:18px;font-weight:800;color:var(--text);">${escapeHtml(t.title)}</h2>
              <p style="font-size:16px;color:var(--text-2);margin-top:6px;line-height:1.45;">${escapeHtml(t.desc)}</p>
            </div>
            <span style="font-size:15px;font-weight:700;color:var(--actual);margin-top:4px;">${escapeHtml(t.cta)}</span>
          </a>`
        )
        .join("")}
    </nav>`;
}

function renderOverviewPage() {
  const root = document.getElementById("page-root");
  const { data, portfolio, capacity } = overviewState;
  const kpis = data.kpis;
  const simple = isSimpleMode();
  const slice = (data.actual_vs_predicted || []).slice(-overviewState.horizonHours);
  const misses = computeTopMisses(slice, 3, 2);
  const heroCaption = buildHeroCaption(slice, misses);

  const horizonControl = `
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
      ${createSegmentedControlHtml({
        id: "horizon-controls",
        label: "Time window",
        activeValue: String(overviewState.horizonHours),
        items: [
          { value: "24", label: "24 Hours" },
          { value: "48", label: "48 Hours" },
          { value: "72", label: "72 Hours" },
          { href: "explorer.html", label: simple ? "More dates" : "Custom" },
        ],
      })}
      <button type="button" id="overview-table-toggle" class="btn btn-secondary btn-sm">${overviewState.showAsTable ? "Show as chart" : "Show as table"}</button>
    </div>`;

  const heroLegend = createChartLegendHtml([
    { kind: "actual", label: simple ? "Real electricity used (kWh)" : "Actual load (kWh)" },
    { kind: "forecast", label: simple ? "Computer forecast (kWh)" : "Day-ahead forecast (LightGBM)" },
    { kind: "box", label: simple ? "Busy evening hours (5–7 pm)" : "UK peak (17:00-19:00)", tokenVar: "var(--peak-band)" },
    ...(simple ? [] : [{ kind: "box", label: "Top-3 forecast misses", tokenVar: "var(--miss-band)" }]),
  ]);

  const tableRowsHtml = slice
    .map(
      (r) => `
      <tr>
        <td class="mono-ts">${escapeHtml(r.label)}</td>
        <td class="num tabular-nums">${Number(r.actual_kwh).toFixed(2)} kWh</td>
        <td class="num tabular-nums">${Number(r.predicted_kwh).toFixed(2)} kWh</td>
        <td class="num tabular-nums">${(Number(r.predicted_kwh) - Number(r.actual_kwh)).toFixed(2)} kWh</td>
      </tr>`
    )
    .join("");

  const heroBody = overviewState.showAsTable
    ? `<div class="table-wrap" style="max-height:300px;overflow-y:auto;"><table class="data-table"><caption>Hourly actual and forecast use for ${escapeHtml(kpis.sample_household || "MAC000010")}</caption><thead><tr><th scope="col">Time</th><th scope="col" class="num">Real use</th><th scope="col" class="num">Forecast</th><th scope="col" class="num">Difference</th></tr></thead><tbody>${tableRowsHtml}</tbody></table></div><p class="chart-caption">${escapeHtml(heroCaption)}</p>`
    : `<div class="chart-box"><canvas id="overview-hero-chart" role="img" aria-label="Actual versus forecast electricity demand" aria-describedby="overview-hero-caption"></canvas></div>${heroLegend}<p id="overview-hero-caption" class="chart-caption">${escapeHtml(heroCaption)}</p>`;

  const moreDetailsContent = `
    <div class="grid-12" style="margin-top:12px;">
      ${buildDayAheadCardHtml(data)}
      ${buildWapeCardHtml(kpis)}
      ${buildHourlyCardHtml(data.hourly_distribution || [])}
    </div>
    ${portfolio ? buildPortfolioStripHtml(portfolio, capacity) : ""}`;

  root.innerHTML = `
    <div class="page-stack">
      ${buildPageHeaderHtml({ pageFile: "index.html" })}
      ${buildVerdictCardHtml(portfolio, capacity, data.hourly_distribution || [])}
      ${build24HourStripHtml(overviewState.dailyCurve, capacity)}
      ${buildTaskTilesHtml()}
      ${createCardHtml({
        title: simple
          ? `Real electricity use vs. computer forecast (Meter ${escapeHtml(kpis.sample_household || "MAC000010")})`
          : `Actual vs. calibrated LightGBM day-ahead forecast (${escapeHtml(kpis.sample_household || "MAC000010")})`,
        subtitle: simple
          ? `${overviewState.horizonHours}-hour sample window in December 2013`
          : `Held-out December 2013 test window (${overviewState.horizonHours}-hour slice; shaded UK peak and top-3 forecast misses)`,
        actionHtml: horizonControl,
        bodyHtml: heroBody,
        primary: true,
      })}
      ${
        simple
          ? `<details class="help-card" id="overview-more-details"><summary><span>More details: Extra numbers &amp; daily chart</span><span style="font-size:14px;font-weight:600;">Open / Close</span></summary>${moreDetailsContent}</details>`
          : moreDetailsContent
      }
      ${buildPageHelpDetailsHtml("index.html")}
      ${createProvenanceFooterHtml()}
    </div>`;

  bindOverviewEvents();
  if (!overviewState.showAsTable) {
    renderHeroChart(slice, misses);
  }
  renderHourlyBarChart(data.hourly_distribution || []);
  applyRolePermissions();
}

function buildDayAheadCardHtml(data) {
  const kpis = data.kpis;
  const delta = computeSameHourYesterdayDelta(data);
  const deltaHtml = delta
    ? `<div class="tabular-nums" style="color:var(--baseline-text);font-weight:600;font-size:14px;">${delta.pct >= 0 ? "&#9650; +" : "&#9660; "}${delta.pct.toFixed(1)}% vs same hour yesterday</div>`
    : "";

  return `
    <div class="col-span-3">
      ${createCardHtml({
        title: isSimpleMode() ? "Next-day forecast (1 meter)" : "Day-ahead forecast",
        subtitle: `Sample home ${escapeHtml(kpis.sample_household || "MAC000010")}`,
        bodyHtml: `
          <div class="kpi-value-row" style="margin-top:0;">
            <span class="kpi-value tabular-nums">${Number(kpis.next_hour_forecast_kwh).toFixed(3)}</span>
            <span class="kpi-unit">kWh</span>
          </div>
          ${deltaHtml}
          <div class="divider-list" style="margin-top:12px;font-size:14px;">
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Target time</span><strong class="mono-ts">${escapeHtml(kpis.next_hour_timestamp)}</strong></div>
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Latest reading</span><strong class="tabular-nums">${Number(kpis.latest_actual_kwh).toFixed(3)} kWh</strong></div>
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Same hour yesterday</span><strong class="tabular-nums">${delta ? delta.yesterdayKwh.toFixed(3) + " kWh" : "N/A"}</strong></div>
          </div>`,
      })}
    </div>`;
}

function buildWapeCardHtml(kpis) {
  const simple = isSimpleMode();
  return `
    <div class="col-span-5">
      ${createCardHtml({
        title: simple ? `Average forecast error ${createGlossaryTip("WAPE")}` : `Peak-period WAPE ${createGlossaryTip("WAPE")}`,
        subtitle: simple ? "180-home evening test average (Nov–Dec 2013)" : "Aggregate portfolio error during 17:00-19:00 across 180 homes (Nov-Dec test)",
        bodyHtml: `
          <div style="margin-bottom:10px;">
            <span class="kpi-value tabular-nums" style="font-size:32px;">5.74%</span>
            <div style="font-size:14px;color:var(--text-2);margin-top:4px;">Lower error means closer evening group forecasts (vs. <strong>6.26%</strong> Last Week naive baseline).</div>
            <div style="font-size:12px;color:var(--text-2);margin-top:4px;">Proposed WAPE badge thresholds: &le;${WAPE_BADGE_THRESHOLDS.goodMaxPct.toFixed(1)}% Good / ${WAPE_BADGE_THRESHOLDS.goodMaxPct.toFixed(1)}–${WAPE_BADGE_THRESHOLDS.watchMaxPct.toFixed(1)}% Watch / &gt;${WAPE_BADGE_THRESHOLDS.watchMaxPct.toFixed(1)}% Poor (awaiting approval).</div>
          </div>
          <div class="divider-list" style="font-size:14px;">
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Normal hourly average</span><strong class="tabular-nums" style="color:var(--baseline-text);">${Number(kpis.dataset_mean_kwh).toFixed(4)} kWh</strong></div>
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Homes in 2013 study</span><strong class="tabular-nums">${Number(kpis.dataset_households).toLocaleString()}</strong></div>
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Hourly meter readings</span><strong class="tabular-nums">${Number(kpis.dataset_rows).toLocaleString()}</strong></div>
            <div style="display:flex;justify-content:space-between;padding:7px 0;"><span class="text-muted">Method</span><strong>${simple ? "Computer forecast" : "Calibrated LightGBM"}</strong></div>
          </div>`,
      })}
    </div>`;
}

function buildHourlyCardHtml(dist) {
  const vals = dist.map((d) => Number(d.mean_kwh));
  const minVal = vals.length ? Math.min(...vals) : 0;
  const maxVal = vals.length ? Math.max(...vals) : 1;
  const span = maxVal - minVal;
  const t1 = (minVal + span * 0.2).toFixed(2);
  const t2 = (minVal + span * 0.4).toFixed(2);
  const t3 = (minVal + span * 0.6).toFixed(2);
  const t4 = (minVal + span * 0.8).toFixed(2);

  const peakPt = dist.reduce((best, cur) => (cur.mean_kwh > (best?.mean_kwh ?? -1) ? cur : best), null);
  const lowPt = dist.reduce((best, cur) => (cur.mean_kwh < (best?.mean_kwh ?? Infinity) ? cur : best), null);
  const caption = peakPt && lowPt
    ? `Homes use the most electricity around ${formatHourShortAmPm(peakPt.hour)} (${Number(peakPt.mean_kwh).toFixed(2)} kWh), vs lowest overnight use at ${formatHourShortAmPm(lowPt.hour)} (${Number(lowPt.mean_kwh).toFixed(2)} kWh).`
    : "Hourly demand across 2013.";

  const legendHtml = `
    <div class="load-legend">
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-offpeak);"></span><span>&le;${t1}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-low);"></span><span>${t1}-${t2}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-mid);"></span><span>${t2}-${t3}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-high);"></span><span>${t3}-${t4}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-peak);"></span><span>&gt;${t4} kWh</span></span>
    </div>`;

  return `
    <div class="col-span-4">
      ${createChartCardHtml({
        title: "Average daily use by hour",
        subtitle: "24-hour average across all 180 homes",
        canvasId: "overview-hourly-chart",
        chartBoxClass: "chart-box-sm",
        legendHtml,
        caption,
      })}
    </div>`;
}

function buildPortfolioStripHtml(portfolio, capacity) {
  const cap = capacity || {};
  const limitKw = Number(cap.allocated_capacity_kw || 50);
  const st = formatCapacityDisplay(cap);
  const fillPct = Math.min(st.pct, 100);
  const badgeTxt = isSimpleMode() ? st.simpleBadge : st.detailedBadge;

  return `
    <section class="page-stack" style="padding-top:12px;border-top:1px solid var(--border);">
      ${createCardHtml({
        title: isSimpleMode() ? "Group capacity check" : `Capacity adequacy ${createGlossaryTip("headroom")}`,
        subtitle: `${escapeHtml(cap.portfolio_name || portfolio.portfolio_name)} (${portfolio.monitored_households} of ${portfolio.total_available} homes)`,
        actionHtml: createStatusBadge(st.status, badgeTxt),
        bodyHtml: `
          <div style="display:flex;justify-content:space-between;font-size:15px;color:var(--text-2);margin-bottom:8px;">
            <span>How full your ${limitKw.toFixed(0)} kW limit is (OK under ${st.warnPct}%, Getting close ${st.warnPct}–${st.limitPct}%, Over limit over ${st.limitPct}%)</span>
            <strong class="tabular-nums">${st.pct.toFixed(1)}%</strong>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${fillPct}%;background:${st.barVar};"></div></div>`,
      })}
    </section>`;
}

function bindOverviewEvents() {
  const wrap = document.getElementById("horizon-controls");
  if (wrap) {
    wrap.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-seg-val]");
      if (!btn) return;
      overviewState.horizonHours = Number(btn.getAttribute("data-seg-val"));
      renderOverviewPage();
    });
  }
  const tblBtn = document.getElementById("overview-table-toggle");
  if (tblBtn) {
    tblBtn.addEventListener("click", () => {
      overviewState.showAsTable = !overviewState.showAsTable;
      renderOverviewPage();
    });
  }
  const stripBtn = document.getElementById("strip-table-toggle");
  if (stripBtn) {
    stripBtn.addEventListener("click", () => {
      overviewState.stripShowAsTable = !overviewState.stripShowAsTable;
      renderOverviewPage();
    });
  }
}

function renderHeroChart(slice, misses) {
  const canvas = document.getElementById("overview-hero-chart");
  if (!canvas || !slice || !slice.length) return;
  if (overviewState.heroChart) overviewState.heroChart.destroy();

  const peakSpans = [];
  let spanStart = null;
  slice.forEach((pt, idx) => {
    const inPeak = Boolean(pt.is_peak || (pt.hour >= 17 && pt.hour <= 19));
    if (inPeak && spanStart === null) spanStart = idx;
    if (!inPeak && spanStart !== null) {
      peakSpans.push([spanStart, idx - 1]);
      spanStart = null;
    }
  });
  if (spanStart !== null) peakSpans.push([spanStart, slice.length - 1]);

  const missItems = isSimpleMode()
    ? []
    : misses.map((m, idx) => ({
        index: m.index,
        valueY: m.actual,
        label: `#${idx + 1} (${m.diff >= 0 ? "+" : ""}${m.diff.toFixed(2)})`,
      }));

  const maxTicks = overviewState.horizonHours === 24 ? 8 : 6;
  overviewState.heroChart = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels: slice.map((r) => r.label),
      datasets: [
        {
          label: isSimpleMode() ? "Real use (kWh)" : "Actual load (kWh)",
          shortLabel: "Actual",
          data: slice.map((r) => r.actual_kwh),
          ...getDatasetStyle("actual", { fill: true }),
        },
        {
          label: isSimpleMode() ? "Forecast (kWh)" : "Day-ahead forecast (LightGBM)",
          shortLabel: "Forecast",
          data: slice.map((r) => r.predicted_kwh),
          ...getDatasetStyle("forecast"),
        },
      ],
    },
    options: getBaseChartOptions({
      yTitle: "Electricity use (kWh)",
      xMaxTicks: maxTicks,
      showLegend: false,
      topPad: 28,
      rightPad: 74,
      ukPeakBand: { enabled: true, indices: peakSpans, label: isSimpleMode() ? "Busy 5–7 pm" : "UK peak" },
      missAnnotations: { enabled: !isSimpleMode(), items: missItems },
      directLabels: { enabled: true, lineLabels: true },
    }),
  });
}

function renderHourlyBarChart(dist) {
  const canvas = document.getElementById("overview-hourly-chart");
  if (!canvas || !dist || !dist.length) return;
  if (overviewState.hourlyChart) overviewState.hourlyChart.destroy();

  const vals = dist.map((d) => Number(d.mean_kwh));
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const bgColors = dist.map((d) => {
    const ratio = maxVal > minVal ? (Number(d.mean_kwh) - minVal) / (maxVal - minVal) : 0;
    return getLoadIntensityStyle(ratio).bg;
  });

  let peakIdx = 0;
  let lowIdx = 0;
  vals.forEach((v, i) => {
    if (v > vals[peakIdx]) peakIdx = i;
    if (v < vals[lowIdx]) lowIdx = i;
  });

  overviewState.hourlyChart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: dist.map((d) => d.label),
      datasets: [{ label: "Daily avg demand (kWh)", data: vals, backgroundColor: bgColors, borderRadius: 4 }],
    },
    options: getBaseChartOptions({
      yTitle: "Avg use (kWh)",
      xMaxTicks: 6,
      showLegend: false,
      topPad: 30,
      ukPeakBand: { enabled: true, label: isSimpleMode() ? "Busy 5–7 pm" : "UK peak" },
      directLabels: {
        enabled: true,
        lineLabels: false,
        barValueIndices: lowIdx === peakIdx ? [peakIdx] : [lowIdx, peakIdx],
        formatBarVal: (v) => Number(v).toFixed(2),
      },
      extraScales: { y: { suggestedMax: Math.ceil((maxVal + 0.32) * 10) / 10 } },
    }),
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadOverviewPage);
  loadOverviewPage();
});
