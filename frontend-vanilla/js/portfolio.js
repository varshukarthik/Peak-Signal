/**
 * PeakSignal Household Portfolio & Capacity Management Page (Clarity UI)
 * Module: js/portfolio.js
 *
 * Manages named residential portfolios (create, update, activate, delete),
 * allocated capacity limits (kW), multi-filter household selection, and
 * peak-hour contributor ranking. Zero hardcoded hex literals permitted.
 */

const portfolioState = {
  insights: null,
  portfolio: null,
  allPortfolios: [],
  availableHouseholds: [],
  capacity: null,
  contributors: null,
  contributorsChart: null,
  selectedIds: new Set(),
  editingId: null,
  name: "Default portfolio",
  capacityKw: 50.0,
  firstN: "60",
  search: "",
  acornFilter: "all",
  tariffFilter: "all",
  statusMsg: null,
  errorMsg: null,
};

function getUtilizationStatus(pct) {
  if (pct > 85) return { status: "Poor", barVar: "var(--poor)" };
  if (pct >= 70) return { status: "Watch", barVar: "var(--watch)" };
  return { status: "Good", barVar: "var(--good)" };
}

async function loadPortfolioPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Loading household portfolio and capacity telemetry...");
  try {
    const [insights, portfolio, allPortfolios, available, capacity, contributors] = await Promise.all([
      getPortfolioInsights(),
      getPortfolio(),
      getAllPortfolios().catch(() => []),
      getAvailableHouseholds().catch(() => []),
      getCapacityAdequacy().catch(() => null),
      getPeakContributors(null, 10).catch(() => null),
    ]);
    portfolioState.insights = insights;
    portfolioState.portfolio = portfolio;
    portfolioState.allPortfolios = allPortfolios;
    portfolioState.availableHouseholds = available;
    portfolioState.capacity = capacity;
    portfolioState.contributors = contributors;
    syncFormFromActivePortfolio(portfolio, available);
    renderPortfolioPage();
  } catch (err) {
    showError(root, extractApiError(err), loadPortfolioPage);
  }
}

function syncFormFromActivePortfolio(portfolio, available) {
  if (portfolio && portfolio.configured && portfolio.household_ids) {
    portfolioState.editingId = portfolio.id;
    portfolioState.name = portfolio.portfolio_name;
    portfolioState.capacityKw = Number(portfolio.allocated_capacity_kw || 50.0);
    portfolioState.selectedIds = new Set(portfolio.household_ids);
    portfolioState.firstN = String(portfolio.household_ids.length);
    localStorage.setItem("peaksignal_active_portfolio_id", String(portfolio.id));
  } else {
    portfolioState.editingId = null;
    const initIds = available.slice(0, Math.min(60, available.length)).map((h) => h.household_id);
    portfolioState.selectedIds = new Set(initIds);
    portfolioState.firstN = String(initIds.length);
  }
}

function renderPortfolioPage() {
  const root = document.getElementById("page-root");
  const { insights, portfolio, capacity, contributors } = portfolioState;
  const monitored = portfolio && portfolio.configured ? portfolio.household_count : insights.total_available;
  const hhList = (portfolio && portfolio.household_ids) || [];

  root.innerHTML = `
    <div class="page-stack">
      <div class="hero-row">
        <div>
          <h1 class="hero-title">Household portfolio &amp; capacity</h1>
          <p class="hero-sub">Configure monitored residential smart meters, review aggregate peak demand, and evaluate portfolio capacity limits.</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <a href="reports.html" class="btn btn-secondary">Capacity reports</a>
          <a href="simulator.html" class="btn btn-primary">Scenario simulator</a>
        </div>
      </div>
      ${capacity ? buildCapacityBanner(capacity) : ""}
      <div class="grid-4">
        ${createKpiCardHtml({
          title: "Monitored households",
          value: String(monitored),
          unit: `/ ${insights.total_available}`,
          subtitle: `${Number(insights.coverage_pct).toFixed(1)}% active coverage`,
        })}
        ${createKpiCardHtml({
          title: "Est. aggregate peak (kWh in hour)",
          value: Number(insights.est_aggregate_peak_kwh).toFixed(1),
          unit: "kWh",
          subtitle: "Expected 17:00-19:00 draw (1 kWh/h = 1 kW)",
        })}
        ${createKpiCardHtml({
          title: "Per-household peak avg",
          value: Number(insights.per_hh_peak_avg_kwh).toFixed(3),
          unit: "kWh",
          subtitle: "Mean 17:00-19:00 meter load",
        })}
        ${createKpiCardHtml({
          title: "Per-household overall avg",
          value: Number(insights.per_hh_daily_avg_kwh).toFixed(3),
          unit: "kWh",
          subtitle: "24-hour mean per household",
        })}
      </div>
      ${buildConfigPanelHtml()}
      ${buildPeakContributorsSectionHtml(contributors)}
      ${buildMonitoredGridHtml(hhList)}
      ${createProvenanceFooterHtml({
        dataset: `UKPN / UCI London Smart Meter Trial (${insights.total_available} households, 1,576,800 hourly readings)`,
        windowText: "Train Jan-Oct 2013; held-out test Nov-Dec 2013",
        modelText: "Residential portfolio capacity & coincident peak telemetry",
        calibrationText: "1-hour interval kWh = average kW draw",
      })}
    </div>
  `;

  bindPortfolioEvents();
  renderFilteredTableRows();
  renderPeakContributorsChart(contributors);
  applyRolePermissions();
}

function buildCapacityBanner(cap) {
  const allocKw = Number(cap.allocated_capacity_kw);
  const peakKw = Number(cap.coincident_peak_kw);
  const headroomKw = Number(cap.headroom_kw);
  const utilPct = Number(cap.utilization_pct);
  const utilEval = getUtilizationStatus(utilPct);
  const fillPct = Math.min(100, Math.max(0, utilPct));

  const watchLimitKw = allocKw * 0.7;
  const poorLimitKw = allocKw * 0.85;
  let thresholdSummary = "";
  if (utilPct > 85) {
    const excessOverWatch = peakKw - poorLimitKw;
    thresholdSummary = `Poor (>85%): coincident peak (${peakKw.toFixed(2)} kW) exceeds the 85% threshold (${poorLimitKw.toFixed(1)} kW) by ${excessOverWatch.toFixed(2)} kW, leaving ${headroomKw >= 0 ? "+" : ""}${headroomKw.toFixed(2)} kW headroom.`;
  } else if (utilPct >= 70) {
    const marginToPoor = poorLimitKw - peakKw;
    thresholdSummary = `Watch (70-85%): ${headroomKw >= 0 ? "+" : ""}${headroomKw.toFixed(2)} kW total headroom remains (${marginToPoor.toFixed(2)} kW below the 85% Poor threshold at ${poorLimitKw.toFixed(1)} kW).`;
  } else {
    const marginToWatch = watchLimitKw - peakKw;
    thresholdSummary = `Good (<70%): ${marginToWatch.toFixed(2)} kW below the 70% Watch threshold (${watchLimitKw.toFixed(1)} kW), with ${headroomKw >= 0 ? "+" : ""}${headroomKw.toFixed(2)} kW headroom remaining.`;
  }

  const alertsHtml = (cap.alerts || [])
    .map((a) => {
      const msg = typeof a === "string" ? a : a.message;
      const cls = utilPct > 100 ? "alert-err" : "alert-warn";
      return `<div class="alert-banner ${cls}" style="margin-top:12px;">${getIconSvg("alert")}<span>${escapeHtml(msg)}</span></div>`;
    })
    .join("");

  return createCardHtml({
    primary: true,
    title: `Capacity utilisation ${createGlossaryTip("headroom")}`,
    subtitle: `${escapeHtml(cap.portfolio_name)} &middot; Coincident peak ${createGlossaryTip("coincident peak")} vs allocated portfolio limit`,
    icon: "activity",
    actionHtml: createStatusBadge(utilEval.status, `${utilEval.status} (${utilPct.toFixed(1)}% used)`),
    bodyHtml: `
      <div class="grid-4" style="gap:12px;margin-bottom:14px;">
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;font-weight:600;">Allocated capacity</span>
          <p class="kpi-value tabular-nums" style="font-size:22px;margin-top:4px;">${allocKw.toFixed(1)} kW</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;font-weight:600;">Coincident peak</span>
          <p class="kpi-value tabular-nums" style="font-size:22px;margin-top:4px;">${peakKw.toFixed(2)} kW</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;font-weight:600;">Remaining headroom</span>
          <p class="kpi-value tabular-nums" style="font-size:22px;margin-top:4px;">${headroomKw >= 0 ? "+" : ""}${headroomKw.toFixed(2)} kW</p>
        </div>
        <div class="soft-tile">
          <span class="text-muted" style="font-size:13px;font-weight:600;">Capacity utilisation</span>
          <p class="kpi-value tabular-nums" style="font-size:22px;margin-top:4px;">${utilPct.toFixed(1)}%</p>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;font-size:13px;color:var(--text-2);margin-bottom:6px;">
        <span>Thresholds: &lt;70% Good (&lt;${watchLimitKw.toFixed(1)} kW) &middot; 70-85% Watch (${watchLimitKw.toFixed(1)}-${poorLimitKw.toFixed(1)} kW) &middot; &gt;85% Poor (&gt;${poorLimitKw.toFixed(1)} kW)</span>
        <strong class="tabular-nums" style="color:var(--text);">${utilPct.toFixed(1)}% of ${allocKw.toFixed(1)} kW</strong>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${fillPct}%;background:${utilEval.barVar};"></div></div>
      <p style="font-size:13px;color:var(--text);margin-top:10px;">${escapeHtml(thresholdSummary)}</p>
      ${alertsHtml}
    `,
  });
}

function buildConfigPanelHtml() {
  const opts = portfolioState.allPortfolios.length
    ? portfolioState.allPortfolios.map((p) => {
        const sel = p.id === portfolioState.editingId ? "selected" : "";
        return `<option value="${p.id}" ${sel}>${escapeHtml(p.portfolio_name)} (${p.household_count} homes, ${Number(p.allocated_capacity_kw).toFixed(1)} kW)${p.is_active ? " [Active]" : ""}</option>`;
      }).join("")
    : `<option value="">No saved portfolios</option>`;

  const msgHtml = portfolioState.errorMsg
    ? `<div class="alert-banner alert-err" style="margin-bottom:12px;">${getIconSvg("alert")}<span>${escapeHtml(portfolioState.errorMsg)}</span></div>`
    : portfolioState.statusMsg
    ? `<div class="alert-banner alert-ok" style="margin-bottom:12px;">${getIconSvg("shield")}<span>${escapeHtml(portfolioState.statusMsg)}</span></div>`
    : "";

  const maxHh = Math.max(1, portfolioState.availableHouseholds.length || 180);

  return createCardHtml({
    title: "Portfolio configuration & household selection",
    subtitle: "Switch saved portfolios, update allocated capacity (kW), or filter participating smart meters",
    icon: "sliders",
    actionHtml: `<button type="button" id="new-portfolio-btn" class="btn btn-tint btn-sm" data-write-action>+ New portfolio</button>`,
    bodyHtml: `
      ${msgHtml}
      <div class="soft-tile" style="margin-bottom:14px;">
        <label class="field-label" for="portfolio-switcher">Saved portfolios (${portfolioState.allPortfolios.length})</label>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <select id="portfolio-switcher" class="select-control" style="flex:1;min-width:240px;">${opts}</select>
          <button type="button" id="activate-portfolio-btn" class="btn btn-secondary btn-sm" data-write-action>Set active</button>
          <button type="button" id="delete-portfolio-btn" class="btn btn-danger btn-sm" data-write-action>Delete</button>
        </div>
      </div>
      <div class="grid-3" style="gap:12px;margin-bottom:14px;">
        ${createFormFieldHtml({
          labelHtml: `<span>Portfolio name</span>`,
          inputHtml: `<input id="port-name-input" class="input-control" value="${escapeHtml(portfolioState.name)}" />`,
        })}
        ${createFormFieldHtml({
          labelHtml: `<span>Allocated capacity (kW)</span>`,
          inputHtml: `<input id="port-cap-input" type="number" step="0.5" min="1" class="input-control tabular-nums" value="${portfolioState.capacityKw}" />`,
          helper: "Limit evaluated against coincident 17:00-19:00 peak",
        })}
        <div>
          <label class="field-label" for="first-n-input">Quick select first N</label>
          <div style="display:flex;gap:6px;">
            <input id="first-n-input" type="number" min="1" max="${maxHh}" class="input-control tabular-nums" value="${escapeHtml(portfolioState.firstN)}" />
            <button type="button" id="apply-first-n-btn" class="btn btn-secondary btn-sm">Apply</button>
          </div>
        </div>
      </div>
      <div class="grid-3" style="gap:12px;margin-bottom:12px;align-items:end;">
        <div>
          <label class="field-label" for="hh-search-input">Filter by MAC ID ${createGlossaryTip("MAC")}</label>
          <input id="hh-search-input" class="input-control" placeholder="Search household ID (e.g. MAC0001)..." value="${escapeHtml(portfolioState.search)}" />
        </div>
        <div>
          <label class="field-label" for="hh-acorn-filter">ACORN group ${createGlossaryTip("ACORN")}</label>
          <select id="hh-acorn-filter" class="select-control">
            <option value="all">All ACORN</option>
            <option value="Affluent" ${portfolioState.acornFilter === "Affluent" ? "selected" : ""}>Affluent</option>
            <option value="Comfortable" ${portfolioState.acornFilter === "Comfortable" ? "selected" : ""}>Comfortable</option>
          </select>
        </div>
        <div>
          <label class="field-label" for="hh-tariff-filter">Tariff contract ${createGlossaryTip("ToU")}</label>
          <select id="hh-tariff-filter" class="select-control">
            <option value="all">All tariffs</option>
            <option value="tou" ${portfolioState.tariffFilter === "tou" ? "selected" : ""}>Dynamic ToU</option>
            <option value="flat" ${portfolioState.tariffFilter === "flat" ? "selected" : ""}>Standard Flat</option>
          </select>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
        <span class="text-muted" style="font-size:13px;">Showing <strong id="filtered-count-label" class="tabular-nums">${getFilteredHouseholds().length}</strong> of <span class="tabular-nums">${portfolioState.availableHouseholds.length}</span> households</span>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" id="select-visible-btn" class="btn btn-secondary btn-sm">Select filtered</button>
          <button type="button" id="clear-selection-btn" class="btn btn-secondary btn-sm">Clear all</button>
        </div>
      </div>
      <div class="table-wrap" style="max-height:280px;overflow-y:auto;border:1px solid var(--border);border-radius:var(--radius-control);padding:0 12px;">
        <table class="data-table">
          <thead><tr><th style="width:44px;">Pick</th><th>Household ID (MAC)</th><th>ACORN group</th><th>Tariff contract</th></tr></thead>
          <tbody id="hh-selector-tbody"></tbody>
        </table>
      </div>
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-top:16px;">
        <span class="text-muted" style="font-size:13px;">Selected: <strong id="selected-count-label" class="tabular-nums" style="color:var(--text);">${portfolioState.selectedIds.size}</strong> / <span class="tabular-nums">${portfolioState.availableHouseholds.length}</span> households</span>
        <button type="button" id="save-portfolio-btn" class="btn btn-primary" data-write-action>${portfolioState.editingId ? "Save portfolio changes" : "Create & activate portfolio"}</button>
      </div>
    `,
  });
}

function buildPeakContributorsSectionHtml(contributorsData) {
  const list = contributorsData && Array.isArray(contributorsData.contributors) ? contributorsData.contributors : [];
  if (!list.length) {
    return createCardHtml({
      title: "Top peak-hour contributors",
      subtitle: "Households contributing most to the 17:00-19:00 portfolio coincident peak",
      icon: "trend",
      bodyHtml: createEmptyStateHtml({
        title: "No peak contributors available",
        message: "Select at least one household and save the portfolio to view peak-hour contributors.",
      }),
    });
  }

  const draws = list.map((c) => Number(c.peak_draw_kw));
  const minVal = Math.min(...draws);
  const maxVal = Math.max(...draws);
  const span = maxVal - minVal;
  const t1 = (minVal + span * 0.2).toFixed(2);
  const t2 = (minVal + span * 0.4).toFixed(2);
  const t3 = (minVal + span * 0.6).toFixed(2);
  const t4 = (minVal + span * 0.8).toFixed(2);

  const legendHtml = `
    <div class="load-legend">
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-offpeak);"></span><span>&le;${t1}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-low);"></span><span>${t1}-${t2}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-mid);"></span><span>${t2}-${t3}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-high);"></span><span>${t3}-${t4}</span></span>
      <span class="legend-item"><span class="swatch-box" style="background:var(--load-peak);"></span><span>&gt;${t4} kW</span></span>
    </div>`;

  const top = list[0];
  const top3Share = list.slice(0, 3).reduce((sum, c) => sum + Number(c.portfolio_peak_share_pct || 0), 0);
  const peakTotal = Number(contributorsData.portfolio_coincident_peak_kw || contributorsData.portfolio_peak_kw || 0);
  const caption = `Top contributor ${top.household_id} (${top.acorn_group}, ${top.tariff}) draws ${Number(top.peak_draw_kw).toFixed(2)} kW (${Number(top.portfolio_peak_share_pct).toFixed(1)}% of the ${peakTotal.toFixed(2)} kW portfolio peak); the top ${Math.min(3, list.length)} households account for ${top3Share.toFixed(1)}% of total peak load.`;

  const tableRowsHtml = list.map((c) => {
    const tariffShort = c.tariff === "Dynamic ToU" ? "ToU" : "Flat";
    return `
      <tr>
        <td class="tabular-nums" style="font-weight:700;">${c.rank}</td>
        <td class="mono-id" style="font-weight:600;">${escapeHtml(c.household_id)}</td>
        <td>${escapeHtml(c.acorn_group)} &middot; ${tariffShort}</td>
        <td class="num tabular-nums" style="font-weight:700;">${Number(c.peak_draw_kw).toFixed(2)}</td>
        <td class="num tabular-nums">${Number(c.overall_mean_kw).toFixed(2)}</td>
        <td class="num tabular-nums">${Number(c.max_observed_kw).toFixed(2)}</td>
        <td class="num tabular-nums">${Number(c.portfolio_peak_share_pct).toFixed(1)}%</td>
      </tr>`;
  }).join("");

  return `
    <div class="grid-12">
      <div class="col-span-5">
        ${createChartCardHtml({
          title: `Top ${list.length} peak contributors`,
          subtitle: "Mean 17:00-19:00 draw per household (kW)",
          canvasId: "portfolio-contributors-chart",
          chartBoxClass: "chart-box-md",
          legendHtml,
          caption,
        })}
      </div>
      <div class="col-span-7">
        ${createCardHtml({
          title: "Peak contributor breakdown",
          subtitle: `${escapeHtml(contributorsData.portfolio_name || "Active portfolio")} (${contributorsData.portfolio_household_count || list.length} households)`,
          icon: "trend",
          bodyHtml: `
            <div class="table-wrap" style="max-height:360px;overflow-y:auto;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Household ID</th>
                    <th>Segment</th>
                    <th class="num">Peak (kW)</th>
                    <th class="num">24h avg</th>
                    <th class="num">Max (kW)</th>
                    <th class="num">Share</th>
                  </tr>
                </thead>
                <tbody>${tableRowsHtml}</tbody>
              </table>
            </div>
          `,
        })}
      </div>
    </div>`;
}

function renderPeakContributorsChart(contributorsData) {
  const canvas = document.getElementById("portfolio-contributors-chart");
  const list = contributorsData && Array.isArray(contributorsData.contributors) ? contributorsData.contributors : [];
  if (!canvas || !list.length) return;
  if (portfolioState.contributorsChart) {
    portfolioState.contributorsChart.destroy();
    portfolioState.contributorsChart = null;
  }

  const vals = list.map((c) => Number(c.peak_draw_kw));
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const bgColors = vals.map((v) => {
    const ratio = maxVal > minVal ? (v - minVal) / (maxVal - minVal) : 1;
    return getLoadIntensityStyle(ratio).bg;
  });

  const barIndices = Array.from(new Set([0, 1, 2, vals.length - 1].filter((i) => i >= 0 && i < vals.length)));

  portfolioState.contributorsChart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: list.map((c) => c.household_id),
      datasets: [
        {
          label: "Peak-hour draw (kW)",
          data: vals,
          backgroundColor: bgColors,
          borderRadius: 4,
        },
      ],
    },
    options: getBaseChartOptions({
      yTitle: "Peak draw (kW)",
      xMaxTicks: 5,
      showLegend: false,
      topPad: 28,
      directLabels: {
        enabled: true,
        lineLabels: false,
        barValueIndices: barIndices,
        formatBarVal: (v) => Number(v).toFixed(2),
      },
      extraScales: {
        y: { suggestedMax: Math.ceil((maxVal + 0.45) * 10) / 10 },
      },
    }),
  });
}

function buildMonitoredGridHtml(hhList) {
  const chips = hhList.map((id) => `<span class="chip mono-id">${escapeHtml(id)}</span>`).join("");
  const bodyHtml = chips
    ? `<div class="chip-list">${chips}</div>`
    : createEmptyStateHtml({
        title: "No households monitored",
        message: "Select households in the configuration table above and save the portfolio to monitor coincident demand.",
      });

  return createCardHtml({
    title: `Active monitored household IDs (${hhList.length})`,
    subtitle: "Simultaneous measurements from these meters drive portfolio coincident peak and capacity headroom",
    icon: "home",
    bodyHtml,
  });
}

function getFilteredHouseholds() {
  const q = portfolioState.search.trim().toLowerCase();
  return portfolioState.availableHouseholds.filter((h) => {
    if (q && !h.household_id.toLowerCase().includes(q)) return false;
    if (portfolioState.acornFilter !== "all" && h.acorn_group !== portfolioState.acornFilter) return false;
    if (portfolioState.tariffFilter === "tou" && h.is_tou !== 1) return false;
    if (portfolioState.tariffFilter === "flat" && h.is_tou !== 0) return false;
    return true;
  });
}

function renderFilteredTableRows() {
  const tbody = document.getElementById("hh-selector-tbody");
  const countEl = document.getElementById("selected-count-label");
  const filteredEl = document.getElementById("filtered-count-label");
  if (!tbody) return;

  const rows = getFilteredHouseholds();
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="4" style="padding:14px 0;border-bottom:none;">${createEmptyStateHtml({
      title: "No matching households",
      message: "Try clearing the MAC ID search or resetting the ACORN and tariff filters.",
      actionHtml: `<button type="button" id="reset-hh-filters-btn" class="btn btn-secondary btn-sm">Reset filters</button>`,
    })}</td></tr>`;
    const resetBtn = document.getElementById("reset-hh-filters-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        portfolioState.search = "";
        portfolioState.acornFilter = "all";
        portfolioState.tariffFilter = "all";
        const sIn = document.getElementById("hh-search-input");
        const aSel = document.getElementById("hh-acorn-filter");
        const tSel = document.getElementById("hh-tariff-filter");
        if (sIn) sIn.value = "";
        if (aSel) aSel.value = "all";
        if (tSel) tSel.value = "all";
        renderFilteredTableRows();
      });
    }
  } else {
    tbody.innerHTML = rows.map((h) => {
      const checked = portfolioState.selectedIds.has(h.household_id) ? "checked" : "";
      const tariff = h.is_tou === 1 ? "Dynamic ToU" : "Standard Flat";
      return `<tr>
        <td><input type="checkbox" data-hh-id="${escapeHtml(h.household_id)}" ${checked} /></td>
        <td class="mono-id" style="font-weight:600;">${escapeHtml(h.household_id)}</td>
        <td>${escapeHtml(h.acorn_group)}</td>
        <td>${tariff}</td>
      </tr>`;
    }).join("");
  }

  if (countEl) countEl.textContent = String(portfolioState.selectedIds.size);
  if (filteredEl) filteredEl.textContent = String(rows.length);
}

function bindPortfolioEvents() {
  document.getElementById("portfolio-switcher").addEventListener("change", (e) => {
    const id = Number(e.target.value);
    const chosen = portfolioState.allPortfolios.find((p) => p.id === id);
    if (!chosen) return;
    portfolioState.editingId = chosen.id;
    portfolioState.name = chosen.portfolio_name;
    portfolioState.capacityKw = Number(chosen.allocated_capacity_kw);
    document.getElementById("port-name-input").value = portfolioState.name;
    document.getElementById("port-cap-input").value = portfolioState.capacityKw;
  });

  document.getElementById("port-name-input").addEventListener("input", (e) => {
    portfolioState.name = e.target.value;
  });

  document.getElementById("port-cap-input").addEventListener("input", (e) => {
    const val = Number(e.target.value);
    if (!Number.isNaN(val)) portfolioState.capacityKw = val;
  });

  document.getElementById("new-portfolio-btn").addEventListener("click", () => {
    portfolioState.editingId = null;
    portfolioState.name = "New custom portfolio";
    portfolioState.statusMsg = "Configuring a new portfolio. Pick households and click Create & activate portfolio.";
    portfolioState.errorMsg = null;
    renderPortfolioPage();
  });

  document.getElementById("activate-portfolio-btn").addEventListener("click", handleActivatePortfolio);
  document.getElementById("delete-portfolio-btn").addEventListener("click", handleDeletePortfolio);
  document.getElementById("save-portfolio-btn").addEventListener("click", handleSavePortfolio);

  document.getElementById("apply-first-n-btn").addEventListener("click", () => {
    const maxHh = Math.max(1, portfolioState.availableHouseholds.length);
    const n = Math.max(1, Math.min(maxHh, Number(document.getElementById("first-n-input").value) || 1));
    portfolioState.firstN = String(n);
    portfolioState.selectedIds = new Set(portfolioState.availableHouseholds.slice(0, n).map((h) => h.household_id));
    renderFilteredTableRows();
  });

  document.getElementById("hh-search-input").addEventListener("input", (e) => {
    portfolioState.search = e.target.value;
    renderFilteredTableRows();
  });
  document.getElementById("hh-acorn-filter").addEventListener("change", (e) => {
    portfolioState.acornFilter = e.target.value;
    renderFilteredTableRows();
  });
  document.getElementById("hh-tariff-filter").addEventListener("change", (e) => {
    portfolioState.tariffFilter = e.target.value;
    renderFilteredTableRows();
  });
  document.getElementById("select-visible-btn").addEventListener("click", () => {
    getFilteredHouseholds().forEach((h) => portfolioState.selectedIds.add(h.household_id));
    renderFilteredTableRows();
  });
  document.getElementById("clear-selection-btn").addEventListener("click", () => {
    portfolioState.selectedIds.clear();
    renderFilteredTableRows();
  });

  document.getElementById("hh-selector-tbody").addEventListener("change", (e) => {
    const cb = e.target.closest("input[data-hh-id]");
    if (!cb) return;
    const id = cb.getAttribute("data-hh-id");
    if (cb.checked) portfolioState.selectedIds.add(id);
    else portfolioState.selectedIds.delete(id);
    const countEl = document.getElementById("selected-count-label");
    if (countEl) countEl.textContent = String(portfolioState.selectedIds.size);
  });
}

async function handleActivatePortfolio() {
  const id = Number(document.getElementById("portfolio-switcher").value);
  if (!id) return;
  try {
    await activatePortfolio(id);
    portfolioState.statusMsg = "Active portfolio switched.";
    portfolioState.errorMsg = null;
    await loadPortfolioPage();
  } catch (err) {
    portfolioState.errorMsg = extractApiError(err);
    renderPortfolioPage();
  }
}

async function handleDeletePortfolio() {
  const id = Number(document.getElementById("portfolio-switcher").value);
  if (!id) return;
  if (!window.confirm("Delete this portfolio? Its household links will cascade-delete.")) return;
  try {
    await deletePortfolio(id);
    portfolioState.statusMsg = "Portfolio deleted.";
    portfolioState.errorMsg = null;
    await loadPortfolioPage();
  } catch (err) {
    portfolioState.errorMsg = extractApiError(err);
    renderPortfolioPage();
  }
}

async function handleSavePortfolio() {
  const name = document.getElementById("port-name-input").value.trim() || "Custom portfolio";
  const cap = Number(document.getElementById("port-cap-input").value) || 50.0;
  const ids = Array.from(portfolioState.selectedIds);
  if (!ids.length) {
    portfolioState.errorMsg = "Select at least 1 household before saving.";
    renderPortfolioPage();
    return;
  }
  try {
    await savePortfolio(name, ids.length, portfolioState.editingId, ids, cap);
    portfolioState.statusMsg = portfolioState.editingId ? "Portfolio updated in audit database." : "New portfolio created in audit database.";
    portfolioState.errorMsg = null;
    await loadPortfolioPage();
  } catch (err) {
    portfolioState.errorMsg = extractApiError(err);
    renderPortfolioPage();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadPortfolioPage);
  loadPortfolioPage();
});
