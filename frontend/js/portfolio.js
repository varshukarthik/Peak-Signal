/**
 * PeakSignal Household Portfolio & Capacity Management Page (Addendum v3 — Manager & Detailed Dual View)
 * Module: js/portfolio.js
 *
 * Manages named residential groups/portfolios (open, create, rename, update with real Undo,
 * delete with confirmation), allocated capacity limits (kW), multi-filter home selection,
 * and peak-hour contributor ranking. Zero hardcoded hex literals permitted.
 */

const portfolioState = {
  insights: null,
  portfolio: null,
  allPortfolios: [],
  availableHouseholds: [],
  capacity: null,
  contributors: null,
  contributorsChart: null,
  contributorsView: "chart",
  selectedIds: new Set(),
  editingId: null,
  name: "Default portfolio",
  capacityKw: 50.0,
  capacityInput: "50",
  firstN: "60",
  search: "",
  acornFilter: "all",
  tariffFilter: "all",
  statusMsg: null,
  errorMsg: null,
  deletedPortfolios: [],
  showAddHome: false,
  addHomeError: null,
};

async function loadPortfolioPage(opts = {}) {
  const root = document.getElementById("page-root");
  showLoading(root, tView("Loading your homes and group limit...", "Loading household portfolio and capacity telemetry..."));
  try {
    const [insights, portfolio, allPortfolios, available, capacity, contributors, deletedRes] = await Promise.all([
      getPortfolioInsights(),
      getPortfolio(),
      getAllPortfolios().catch(() => []),
      getAvailableHouseholds().catch(() => []),
      getCapacityAdequacy().catch(() => null),
      getPeakContributors(null, 10).catch(() => null),
      getRecentlyDeleted(10).catch(() => null),
    ]);
    portfolioState.insights = insights;
    portfolioState.portfolio = portfolio;
    portfolioState.allPortfolios = allPortfolios;
    portfolioState.availableHouseholds = available;
    portfolioState.capacity = capacity;
    portfolioState.contributors = contributors;
    portfolioState.deletedPortfolios = (deletedRes && deletedRes.portfolios) || [];
    syncFormFromActivePortfolio(portfolio, available);
    renderPortfolioPage();
    if (opts && opts.focusName) {
      focusBuilderNameInput();
    }
  } catch (err) {
    showError(root, formatFriendlyError(err), loadPortfolioPage);
  }
}

function syncFormFromActivePortfolio(portfolio, available) {
  if (portfolio && portfolio.configured && portfolio.household_ids) {
    portfolioState.editingId = portfolio.id;
    portfolioState.name = portfolio.portfolio_name;
    const capNum = Number(portfolio.allocated_capacity_kw || 50.0);
    portfolioState.capacityKw = capNum;
    portfolioState.capacityInput = Number.isInteger(capNum) ? String(capNum) : capNum.toFixed(1);
    portfolioState.selectedIds = new Set(portfolio.household_ids);
    portfolioState.firstN = String(portfolio.household_ids.length);
    localStorage.setItem("peaksignal_active_portfolio_id", String(portfolio.id));
  } else {
    portfolioState.editingId = null;
    const initIds = available.slice(0, Math.min(60, available.length)).map((h) => h.household_id);
    portfolioState.selectedIds = new Set(initIds);
    portfolioState.firstN = String(initIds.length);
    portfolioState.capacityKw = 50.0;
    portfolioState.capacityInput = "50";
  }
}

function focusBuilderNameInput() {
  const panel = document.getElementById("portfolio-builder-panel");
  const input = document.getElementById("port-name-input");
  if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
  if (input) {
    input.focus();
    input.select();
  }
}

function formatKwNumber(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "0";
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function renderPortfolioPage() {
  const root = document.getElementById("page-root");
  const { insights, portfolio, capacity, contributors } = portfolioState;
  const simple = isSimpleMode();
  const monitored = portfolio && portfolio.configured ? portfolio.household_count : 0;
  const hhList = (portfolio && portfolio.household_ids) || [];

  const headerActions = `
    <a href="reports.html" class="btn btn-secondary">${simple ? "Reports" : "Capacity reports"}</a>
    <a href="simulator.html" class="btn btn-secondary">${simple ? "What If?" : "Scenario simulator"}</a>
  `;

  const secondaryKpisHtml = buildSecondaryKpisHtml(insights, capacity, monitored);
  const monitoredGridHtml = buildMonitoredGridHtml(hhList);

  const heroSectionHtml = capacity
    ? `<div class="portfolio-hero-split">
         ${buildCapacityBanner(capacity)}
         ${secondaryKpisHtml}
       </div>`
    : secondaryKpisHtml;

  root.innerHTML = `
    <div class="page-stack">
      ${buildPageHeaderHtml({ pageFile: "portfolio.html", actionHtml: headerActions })}
      ${heroSectionHtml}
      ${monitoredGridHtml}
      ${buildSavedGroupsCardHtml()}
      ${buildRecentlyDeletedPortfoliosHtml()}
      ${buildBuilderPanelHtml()}
      ${buildPeakContributorsSectionHtml(contributors)}
      ${buildPageHelpDetailsHtml("portfolio.html")}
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
  if (portfolioState.contributorsView === "chart") {
    renderPeakContributorsChart(contributors);
  }
  applyRolePermissions();
}

function buildSecondaryKpisHtml(insights, capacity, monitored) {
  const simple = isSimpleMode();
  const capBreakdownHtml =
    capacity && simple
      ? `
        <div class="portfolio-params-grid">
          <div class="soft-tile">
            <span class="text-muted" style="font-size:13px;font-weight:600;">Group limit</span>
            <p class="kpi-value tabular-nums" style="font-size:20px;margin-top:4px;">${formatKwNumber(capacity.allocated_capacity_kw)} kW</p>
          </div>
          <div class="soft-tile">
            <span class="text-muted" style="font-size:13px;font-weight:600;">Highest total use</span>
            <p class="kpi-value tabular-nums" style="font-size:20px;margin-top:4px;">${Number(capacity.coincident_peak_kw).toFixed(2)} kW</p>
          </div>
          <div class="soft-tile">
            <span class="text-muted" style="font-size:13px;font-weight:600;">Spare capacity</span>
            <p class="kpi-value tabular-nums" style="font-size:20px;margin-top:4px;">${Number(capacity.headroom_kw) >= 0 ? "+" : ""}${Number(capacity.headroom_kw).toFixed(2)} kW</p>
          </div>
          <div class="soft-tile">
            <span class="text-muted" style="font-size:13px;font-weight:600;">Limit used</span>
            <p class="kpi-value tabular-nums" style="font-size:20px;margin-top:4px;">${Number(capacity.utilization_pct).toFixed(1)}%</p>
          </div>
        </div>`
      : "";

  return `
    <div class="portfolio-params-col">
      ${capBreakdownHtml}
      <div class="portfolio-params-grid">
        ${createKpiCardHtml({
          title: simple ? "Homes in group" : "Monitored households",
          value: String(monitored),
          unit: `/ ${insights.total_available}`,
          subtitle: simple ? `${Number(insights.coverage_pct).toFixed(1)}% of trial homes` : `${Number(insights.coverage_pct).toFixed(1)}% active coverage`,
        })}
        ${createKpiCardHtml({
          title: simple ? "Expected evening peak" : "Est. aggregate peak (kWh in hour)",
          value: Number(insights.est_aggregate_peak_kwh).toFixed(1),
          unit: simple ? "kWh" : "kWh",
          subtitle: simple ? "Total group use between 5 and 7 pm" : "Expected 17:00-19:00 draw (1 kWh/h = 1 kW)",
        })}
        ${createKpiCardHtml({
          title: simple ? "Evening average per home" : "Per-household peak avg",
          value: Number(insights.per_hh_peak_avg_kwh).toFixed(3),
          unit: "kWh",
          subtitle: simple ? "Typical 5-7 pm use per home" : "Mean 17:00-19:00 meter load",
        })}
        ${createKpiCardHtml({
          title: simple ? "24-hour average per home" : "Per-household overall avg",
          value: Number(insights.per_hh_daily_avg_kwh).toFixed(3),
          unit: "kWh",
          subtitle: simple ? "Full-day average per home" : "24-hour mean per household",
        })}
      </div>
    </div>
  `;
}

function buildOdometerGaugeHtml(pctStr, fillPct, peakKw, limitStr, statusInfo) {
  const cx = 110;
  const cy = 104;
  const r = 78;
  const arcLen = 2 * Math.PI * r * (240 / 360);
  const clamped = Math.min(100, Math.max(0, fillPct));
  const dashOffset = arcLen * (1 - clamped / 100);
  const needleDeg = -120 + (clamped / 100) * 240;

  const ticksHtml = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
    .map((t) => {
      const angleRad = ((150 + (t / 100) * 240) * Math.PI) / 180;
      const isMajor = t % 20 === 0;
      const innerR = isMajor ? 62 : 66;
      const outerR = 70;
      const x1 = (cx + innerR * Math.cos(angleRad)).toFixed(1);
      const y1 = (cy + innerR * Math.sin(angleRad)).toFixed(1);
      const x2 = (cx + outerR * Math.cos(angleRad)).toFixed(1);
      const y2 = (cy + outerR * Math.sin(angleRad)).toFixed(1);
      const stroke = t === 80 ? "var(--watch)" : t === 100 ? "var(--poor)" : "var(--border)";
      const sw = isMajor ? "2" : "1.2";
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" />`;
    })
    .join("");

  return `
    <div class="odometer-box" role="img" aria-label="Group limit odometer: ${pctStr}% used, ${peakKw.toFixed(1)} of ${limitStr} kW">
      <svg class="odometer-svg" viewBox="0 0 220 165">
        <path
          d="M 42.45 143 A 78 78 0 1 1 177.55 143"
          fill="none"
          stroke="var(--tint)"
          stroke-width="14"
          stroke-linecap="round"
        />
        <path
          class="odometer-fill-arc"
          d="M 42.45 143 A 78 78 0 1 1 177.55 143"
          fill="none"
          stroke="${statusInfo.barVar}"
          stroke-width="14"
          stroke-linecap="round"
          stroke-dasharray="${arcLen.toFixed(2)}"
          stroke-dashoffset="${dashOffset.toFixed(2)}"
        />
        ${ticksHtml}
        <g class="odometer-needle" style="transform:rotate(${needleDeg.toFixed(1)}deg);">
          <polygon points="106.5,42 113.5,42 110,27" fill="${statusInfo.barVar}" />
        </g>
        <text x="110" y="102" text-anchor="middle" class="odometer-pct-text tabular-nums">${pctStr}%</text>
        <text x="110" y="120" text-anchor="middle" class="odometer-sub-text">limit used</text>
        <text x="36" y="158" text-anchor="middle" font-size="11" font-weight="600" fill="var(--text-2)">0%</text>
        <text x="184" y="158" text-anchor="middle" font-size="11" font-weight="600" fill="var(--text-2)">100%</text>
      </svg>
      <div class="odometer-kw-pill tabular-nums">${peakKw.toFixed(1)} / ${limitStr} kW</div>
    </div>
  `;
}

function buildCapacityBanner(cap) {
  const simple = isSimpleMode();
  if (!cap || cap.configured === false) {
    const serverDeleted = (portfolioState.deletedPortfolios || [])[0];
    const pendingUndo = serverDeleted || readPendingUndo("portfolio");
    const restoreBtnHtml = pendingUndo && pendingUndo.id
      ? `<button type="button" id="restore-last-portfolio-btn" data-restore-id="${pendingUndo.id}" data-restore-name="${escapeHtml(pendingUndo.portfolio_name || "deleted group")}" class="btn btn-tint btn-sm">Restore "${escapeHtml(pendingUndo.portfolio_name || "deleted group")}"</button>`
      : "";
    return createCardHtml({
      primary: true,
      title: simple ? "No home group active" : "No active portfolio configured",
      subtitle: simple
        ? "Create or restore a group of homes to see your kilowatt limit and headroom."
        : "Create or restore a household portfolio below to calculate coincident peak and capacity headroom.",
      icon: "activity",
      bodyHtml: createEmptyStateHtml({
        title: simple ? "No group selected" : "No portfolio configured",
        message: simple
          ? "Pick homes in the builder below and save a group, or restore the group you just deleted."
          : "Select households in the portfolio builder below to create an active portfolio.",
        actionHtml: restoreBtnHtml,
      }),
    });
  }
  const allocKw = Number(cap.allocated_capacity_kw);
  const peakKw = Number(cap.coincident_peak_kw);
  const statusInfo = formatCapacityDisplay(cap);
  const fillPct = Math.min(100, Math.max(0, statusInfo.pct));
  const pctStr = statusInfo.pct.toFixed(1);
  const limitStr = formatKwNumber(allocKw);
  const spareAbs = Math.abs(statusInfo.spare).toFixed(1);

  const verdictSentence =
    statusInfo.spare >= 0
      ? `You are using ${pctStr}% of your ${limitStr} kilowatt (kW) limit. ${spareAbs} kilowatts (kW) is spare.`
      : `You are using ${pctStr}% of your ${limitStr} kilowatt (kW) limit. You are ${spareAbs} kilowatts (kW) over your ${limitStr} kilowatt (kW) limit.`;

  const alertsHtml = (cap.alerts || [])
    .map((a) => {
      const rawMsg = typeof a === "string" ? a : a.message;
      const msg = simple
        ? statusInfo.spare >= 0
          ? `Your group is at ${pctStr}% of your ${limitStr} kilowatt (kW) limit. ${spareAbs} kilowatts (kW) is spare.`
          : `Your group is ${spareAbs} kilowatts (kW) over your ${limitStr} kilowatt (kW) limit.`
        : rawMsg;
      const cls = statusInfo.pct > 100 ? "alert-err" : "alert-warn";
      return `<div class="alert-banner ${cls}" style="margin-top:12px;">${getIconSvg("alert")}<span>${escapeHtml(msg)}</span></div>`;
    })
    .join("");

  const detailedTilesHtml = !simple
    ? `
      <div style="display:flex;flex-wrap:wrap;gap:18px;font-size:15px;color:var(--text-2);margin:10px 0 12px 0;">
        <span><strong>Allocated capacity:</strong> <span class="tabular-nums" style="color:var(--text);">${allocKw.toFixed(1)} kW</span></span>
        <span><strong>17:00-19:00 average:</strong> <span class="tabular-nums" style="color:var(--text);">${peakKw.toFixed(2)} kW</span></span>
        <span><strong>Remaining headroom:</strong> <span class="tabular-nums" style="color:var(--text);">${statusInfo.spare >= 0 ? "+" : ""}${statusInfo.spare.toFixed(2)} kW</span></span>
        <span><strong>Capacity utilisation:</strong> <span class="tabular-nums" style="color:var(--text);">${pctStr}%</span></span>
      </div>`
    : "";

  const odometerHtml = buildOdometerGaugeHtml(pctStr, fillPct, peakKw, limitStr, statusInfo);

  return createCardHtml({
    primary: true,
    title: simple ? "Group limit check" : `Capacity utilisation ${createGlossaryTip("headroom")}`,
    subtitle: simple
      ? `${escapeHtml(cap.portfolio_name)} &middot; Highest total use vs. your group limit`
      : `${escapeHtml(cap.portfolio_name)} &middot; 17:00-19:00 average ${createGlossaryTip("coincident peak")} vs allocated portfolio limit`,
    icon: "activity",
    actionHtml: createStatusBadge(statusInfo.status, simple ? statusInfo.simpleBadge : statusInfo.detailedBadge),
    bodyHtml: `
      <div class="capacity-odometer-layout">
        ${odometerHtml}
        <div class="capacity-odometer-details">
          <p class="verdict-sentence" style="margin-bottom:${simple ? "10px" : "4px"};">${escapeHtml(verdictSentence)}</p>
          ${detailedTilesHtml}
          <div class="capacity-zone-legend">
            <span class="capacity-zone-item"><span class="capacity-zone-dot" style="background:var(--good);"></span>OK &lt;80%</span>
            <span class="capacity-zone-item"><span class="capacity-zone-dot" style="background:var(--watch);"></span>Getting close 80-100%</span>
            <span class="capacity-zone-item"><span class="capacity-zone-dot" style="background:var(--poor);"></span>Over limit &gt;100%</span>
          </div>
          ${alertsHtml}
        </div>
      </div>
    `,
  });
}

function buildRecentlyDeletedPortfoliosHtml() {
  const list = portfolioState.deletedPortfolios || [];
  if (!list.length) return "";
  const itemsHtml = list
    .map(
      (p) => `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);">
        <div>
          <strong>${escapeHtml(p.portfolio_name)}</strong>
          <span class="text-muted" style="font-size:13px;"> &middot; ${Number(p.household_count || 0)} homes &middot; ${Number(p.allocated_capacity_kw || 0).toFixed(1)} kW</span>
        </div>
        <button type="button" class="btn btn-tint btn-sm" data-restore-portfolio="${p.id}" data-restore-name="${escapeHtml(p.portfolio_name)}" data-write-action>Restore</button>
      </div>`
    )
    .join("");
  return `
    <details class="help-card" id="recently-deleted-portfolios" open>
      <summary><span>Recently deleted groups (${list.length})</span><span style="font-size:13px;font-weight:600;">Restore within 30 days</span></summary>
      <div style="margin-top:10px;">${itemsHtml}</div>
    </details>`;
}

function buildSavedGroupsCardHtml() {
  const simple = isSimpleMode();
  const list = portfolioState.allPortfolios || [];

  const opts = list.length
    ? list
        .map((p) => {
          const sel = p.id === portfolioState.editingId ? "selected" : "";
          return `<option value="${p.id}" ${sel}>${escapeHtml(p.portfolio_name)} (${p.household_count} homes, ${Number(p.allocated_capacity_kw).toFixed(1)} kW)${p.is_active ? " [Active]" : ""}</option>`;
        })
        .join("")
    : `<option value="">${simple ? "No saved groups" : "No saved portfolios"}</option>`;

  const listHtml = list.length
    ? `<div class="divider-list" style="border:1px solid var(--border);border-radius:var(--radius-control);background:var(--bg);padding:4px 14px;">
        ${list
          .map((p) => {
            const isActive = portfolioState.portfolio ? Number(p.id) === Number(portfolioState.portfolio.id) : Boolean(p.is_active);
            const activeBadge = isActive ? createStatusBadge("Good", "Active") : "";
            const limitUnit = simple ? "kilowatts (kW) limit" : "kW limit";
            return `
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;">
                <div style="min-width:200px;flex:1;">
                  <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
                    <strong style="font-size:16px;color:var(--text);">${escapeHtml(p.portfolio_name)}</strong>
                    ${activeBadge}
                  </div>
                  <div class="text-muted tabular-nums" style="font-size:15px;margin-top:2px;">${p.household_count} homes &middot; ${formatKwNumber(p.allocated_capacity_kw)} ${limitUnit}</div>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;">
                  <button type="button" class="btn ${isActive ? "btn-tint" : "btn-secondary"}" data-group-open="${p.id}" data-write-action>Open</button>
                  <button type="button" class="btn btn-secondary" data-group-rename="${p.id}" data-write-action>Rename</button>
                  <button type="button" class="btn btn-danger" data-group-delete="${p.id}" data-group-name="${escapeHtml(p.portfolio_name)}" data-write-action>Delete</button>
                </div>
              </div>`;
          })
          .join("")}
      </div>`
    : createEmptyStateHtml({
        title: simple ? "No saved groups yet" : "No saved portfolios yet",
        message: simple
          ? "Press New group of homes to make your first group."
          : "Click + New portfolio to configure and save a household group.",
      });

  const switcherTileHtml = `
    <div class="soft-tile" style="margin-top:12px;">
      <label class="field-label" for="portfolio-switcher">${simple ? "Quick group dropdown" : "Saved portfolios"} (${list.length})</label>
      <div style="display:flex;flex-wrap:wrap;gap:8px;">
        <select id="portfolio-switcher" class="select-control" style="flex:1;min-width:220px;">${opts}</select>
        <button type="button" id="activate-portfolio-btn" class="btn btn-secondary" data-write-action>${simple ? "Open" : "Set active"}</button>
        <button type="button" id="delete-portfolio-btn" class="btn btn-danger" data-write-action>Delete</button>
      </div>
    </div>`;

  return createCardHtml({
    title: simple ? "Saved groups of homes" : "Saved portfolios",
    subtitle: simple
      ? "Open, rename, or remove a saved group of homes."
      : "Open an active portfolio, rename a saved configuration, or delete unused portfolios.",
    icon: "home",
    actionHtml: `<button type="button" id="new-portfolio-btn" class="btn btn-tint" data-write-action>${simple ? "New group of homes" : "+ New portfolio"}</button>`,
    bodyHtml: `
      ${listHtml}
      ${switcherTileHtml}
    `,
  });
}

function buildBuilderPanelHtml() {
  const simple = isSimpleMode();
  const isNew = !portfolioState.editingId;
  const maxHh = Math.max(1, portfolioState.availableHouseholds.length || 180);

  const msgHtml = portfolioState.errorMsg
    ? `<div class="alert-banner alert-err" role="alert" style="margin-bottom:12px;">${getIconSvg("alert")}<span>${escapeHtml(portfolioState.errorMsg)}</span></div>`
    : portfolioState.statusMsg
    ? `<div class="alert-banner alert-ok" role="status" style="margin-bottom:12px;">${getIconSvg("shield")}<span>${escapeHtml(portfolioState.statusMsg)}</span></div>`
    : "";

  const modeBanner = isNew
    ? `<div class="alert-banner alert-info" style="margin-bottom:14px;justify-content:space-between;align-items:center;flex-wrap:wrap;">
         <span><strong>${simple ? "Making a new group of homes." : "Creating a new portfolio."}</strong> ${simple ? "Finish Steps 1 to 4 below." : "Complete Steps 1 to 4 and save."}</span>
         ${portfolioState.portfolio && portfolioState.portfolio.configured ? `<button type="button" id="cancel-new-portfolio-btn" class="btn btn-secondary btn-sm">${simple ? "Back to current group" : "Cancel new portfolio"}</button>` : ""}
       </div>`
    : "";

  const saveLabel = isNew
    ? simple
      ? "Create and open group"
      : "Create & activate portfolio"
    : "Save changes to group";

  return createCardHtml({
    title: isNew
      ? simple
        ? "New group of homes"
        : "New portfolio builder"
      : simple
      ? `Edit group: ${escapeHtml(portfolioState.name)}`
      : `Portfolio configuration & household selection`,
    subtitle: simple
      ? "Follow Steps 1 to 4 to name your group, pick homes, set a limit, and save."
      : "Step 1: Name -> Step 2: Choose homes -> Step 3: Set limit in kilowatts (kW) -> Step 4: Save.",
    icon: "sliders",
    extraClass: isNew ? "card-primary" : "",
    bodyHtml: `
      <div id="portfolio-builder-panel">
        ${msgHtml}
        ${modeBanner}

        <div style="display:flex;flex-direction:column;gap:14px;">
          ${createFormGroupHtml({
            title: simple ? "Step 1: Name" : "Step 1: Portfolio name",
            bodyHtml: createFormFieldHtml({
              labelHtml: `<span>${simple ? "Group name" : "Portfolio name"}</span>`,
              inputHtml: `<input id="port-name-input" class="input-control" value="${escapeHtml(portfolioState.name)}" />`,
              helper: simple ? "Pick a clear name you will know later." : "Identifier shown in reports and capacity checks.",
            }),
          })}

          ${createFormGroupHtml({
            title: simple ? "Step 2: Choose homes" : "Step 2: Choose homes (smart meters)",
            bodyHtml: `
              <div class="grid-3" style="gap:12px;margin-bottom:12px;align-items:end;">
                <div>
                  <label class="field-label" for="first-n-input">${simple ? "Quick pick first homes" : "Quick select first N"}</label>
                  <div style="display:flex;gap:8px;">
                    <input id="first-n-input" type="number" min="1" max="${maxHh}" class="input-control tabular-nums" value="${escapeHtml(portfolioState.firstN)}" />
                    <button type="button" id="apply-first-n-btn" class="btn btn-secondary">Apply</button>
                  </div>
                </div>
                <div>
                  <label class="field-label" for="hh-search-input">${simple ? "Find by Meter ID" : `Filter by MAC ID ${createGlossaryTip("MAC")}`}</label>
                  <input id="hh-search-input" class="input-control" placeholder="${simple ? "Type Meter ID (e.g. MAC0001)..." : "Search household ID (e.g. MAC0001)..."}" value="${escapeHtml(portfolioState.search)}" />
                </div>
                <div>
                  <label class="field-label" for="hh-acorn-filter">${simple ? "Household type" : `ACORN group ${createGlossaryTip("ACORN")}`}</label>
                  <select id="hh-acorn-filter" class="select-control">
                    <option value="all">${simple ? "All types" : "All ACORN"}</option>
                    <option value="Affluent" ${portfolioState.acornFilter === "Affluent" ? "selected" : ""}>Affluent</option>
                    <option value="Comfortable" ${portfolioState.acornFilter === "Comfortable" ? "selected" : ""}>Comfortable</option>
                  </select>
                </div>
              </div>
              <div class="grid-3" style="gap:12px;margin-bottom:12px;align-items:end;">
                <div>
                  <label class="field-label" for="hh-tariff-filter">${simple ? "Price plan" : `Tariff contract ${createGlossaryTip("ToU")}`}</label>
                  <select id="hh-tariff-filter" class="select-control">
                    <option value="all">${simple ? "All plans" : "All tariffs"}</option>
                    <option value="tou" ${portfolioState.tariffFilter === "tou" ? "selected" : ""}>${simple ? "Time-based price" : "Dynamic ToU"}</option>
                    <option value="flat" ${portfolioState.tariffFilter === "flat" ? "selected" : ""}>${simple ? "Fixed flat price" : "Standard Flat"}</option>
                  </select>
                </div>
                <div style="display:flex;align-items:center;min-height:44px;">
                  <span class="text-muted" style="font-size:14px;">Showing <strong id="filtered-count-label" class="tabular-nums">${getFilteredHouseholds().length}</strong> of <span class="tabular-nums">${portfolioState.availableHouseholds.length}</span> ${simple ? "homes" : "households"}</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;">
                  <button type="button" id="select-visible-btn" class="btn btn-secondary">${simple ? "Pick shown" : "Select filtered"}</button>
                  <button type="button" id="clear-selection-btn" class="btn btn-secondary">Clear all</button>
                </div>
              </div>
              <div class="table-wrap" style="max-height:280px;overflow-y:auto;border:1px solid var(--border);border-radius:var(--radius-control);background:var(--card);padding:0 12px;">
                <table class="data-table">
                  <caption class="sr-only">${simple ? "List of homes you can include in this group" : "Available smart-meter households for portfolio selection"}</caption>
                  <thead>
                    <tr>
                      <th scope="col" style="width:48px;">Pick</th>
                      <th scope="col">${simple ? "Meter ID" : "Household ID (MAC)"}</th>
                      <th scope="col">${simple ? "Household type" : "ACORN group"}</th>
                      <th scope="col">${simple ? "Price plan" : "Tariff contract"}</th>
                    </tr>
                  </thead>
                  <tbody id="hh-selector-tbody"></tbody>
                </table>
              </div>
            `,
          })}

          ${createFormGroupHtml({
            title: simple ? "Step 3: Set limit in kilowatts (kW)" : "Step 3: Set limit in kilowatts (kW)",
            bodyHtml: createFormFieldHtml({
              labelHtml: `<span>${simple ? "Group limit in kilowatts (kW)" : "Allocated capacity (kW)"}</span>`,
              inputHtml: `<input id="port-cap-input" type="number" step="0.5" min="1" class="input-control tabular-nums" value="${escapeHtml(portfolioState.capacityInput)}" />`,
              helper: simple
                ? "We check your group's evening peak against this limit."
                : "Limit evaluated against coincident 17:00-19:00 peak.",
            }),
          })}

          ${createFormGroupHtml({
            title: simple ? "Step 4: Save" : "Step 4: Save portfolio",
            bodyHtml: `
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
                <span class="text-muted" style="font-size:15px;">Selected: <strong id="selected-count-label" class="tabular-nums" style="color:var(--text);">${portfolioState.selectedIds.size}</strong> / <span class="tabular-nums">${portfolioState.availableHouseholds.length}</span> ${simple ? "homes" : "households"}</span>
                <button type="button" id="save-portfolio-btn" class="btn btn-primary" data-write-action>${escapeHtml(saveLabel)}</button>
              </div>
            `,
          })}
        </div>
      </div>
    `,
  });
}

function buildPeakContributorsSectionHtml(contributorsData) {
  const simple = isSimpleMode();
  const list = contributorsData && Array.isArray(contributorsData.contributors) ? contributorsData.contributors : [];
  if (!list.length) {
    return `<section id="contributors">
      ${createCardHtml({
        title: simple ? "Homes that use the most power" : "Top peak-hour contributors",
        subtitle: simple ? "Highest users during evening peak hours (5-7 pm)" : "Households contributing most to the 17:00-19:00 portfolio coincident peak",
        icon: "trend",
        bodyHtml: createEmptyStateHtml({
          title: simple ? "No top users to show yet" : "No peak contributors available",
          message: simple
            ? "Pick at least one home and save to see top users."
            : "Select at least one household and save the portfolio to view peak-hour contributors.",
        }),
      })}
    </section>`;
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

  const findingSentence = simple
    ? `Home ${top.household_id} uses the most electricity during evening peak hours (${Number(top.peak_draw_kw).toFixed(2)} kilowatts (kW)).`
    : `Home ${top.household_id} (${top.acorn_group}, ${top.tariff}) uses the most electricity during evening peak hours (${Number(top.peak_draw_kw).toFixed(2)} kW, ${Number(top.portfolio_peak_share_pct).toFixed(1)}% of the ${peakTotal.toFixed(2)} kW coincident peak); top ${Math.min(3, list.length)} account for ${top3Share.toFixed(1)}%.`;

  const isTable = portfolioState.contributorsView === "table";
  const toggleBtnHtml = `<button type="button" id="contributors-view-toggle" class="btn btn-secondary">${isTable ? "Show as chart" : "Show as table"}</button>`;

  const tableRowsHtml = list
    .map((c) => {
      const tariffLabel = simple
        ? c.tariff === "Dynamic ToU"
          ? "Time-based price"
          : "Fixed flat"
        : c.tariff === "Dynamic ToU"
        ? "ToU"
        : "Flat";
      return `
        <tr>
          <td class="tabular-nums" style="font-weight:700;">${c.rank}</td>
          <td class="mono-id" style="font-weight:600;">${escapeHtml(c.household_id)}</td>
          <td>${escapeHtml(c.acorn_group)} &middot; ${escapeHtml(tariffLabel)}</td>
          <td class="num tabular-nums" style="font-weight:700;">${Number(c.peak_draw_kw).toFixed(2)}</td>
          <td class="num tabular-nums">${Number(c.overall_mean_kw).toFixed(2)}</td>
          <td class="num tabular-nums">${Number(c.max_observed_kw).toFixed(2)}</td>
          <td class="num tabular-nums">${Number(c.portfolio_peak_share_pct).toFixed(1)}%</td>
        </tr>`;
    })
    .join("");

  const contentHtml = isTable
    ? `
      <div class="table-wrap" style="max-height:360px;overflow-y:auto;">
        <table class="data-table">
          <caption>${simple ? `Top ${list.length} homes during evening peak hours (5-7 pm)` : `Ranked top ${list.length} peak-hour contributors for ${escapeHtml(contributorsData.portfolio_name || "active portfolio")}`}</caption>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">${simple ? "Meter ID" : "Household ID"}</th>
              <th scope="col">${simple ? "Type &amp; plan" : "Segment"}</th>
              <th scope="col" class="num">${simple ? "Evening peak (kW)" : "Peak (kW)"}</th>
              <th scope="col" class="num">${simple ? "Daily avg (kW)" : "24h avg"}</th>
              <th scope="col" class="num">${simple ? "Max (kW)" : "Max (kW)"}</th>
              <th scope="col" class="num">${simple ? "Share" : "Share"}</th>
            </tr>
          </thead>
          <tbody>${tableRowsHtml}</tbody>
        </table>
      </div>`
    : `
      <div class="chart-box chart-box-md">
        <canvas id="portfolio-contributors-chart" role="img" aria-label="Top evening peak electricity users by home" aria-describedby="contributors-finding-caption"></canvas>
      </div>
      ${legendHtml}`;

  return `
    <section id="contributors">
      ${createCardHtml({
        title: simple ? `Top ${list.length} evening power users` : `Top ${list.length} peak-hour contributors`,
        subtitle: simple
          ? "Average power used between 5 and 7 pm"
          : `${escapeHtml(contributorsData.portfolio_name || "Active portfolio")} (${contributorsData.portfolio_household_count || list.length} households) &middot; Mean 17:00-19:00 draw (kW)`,
        icon: "trend",
        actionHtml: toggleBtnHtml,
        bodyHtml: `
          <p id="contributors-finding-caption" class="chart-caption" style="margin-top:0;margin-bottom:14px;">${escapeHtml(findingSentence)}</p>
          ${contentHtml}
        `,
      })}
    </section>`;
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
          label: isSimpleMode() ? "Evening peak use (kW)" : "Peak-hour draw (kW)",
          data: vals,
          backgroundColor: bgColors,
          borderRadius: 4,
        },
      ],
    },
    options: getBaseChartOptions({
      yTitle: isSimpleMode() ? "Evening power (kW)" : "Peak draw (kW)",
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

function getHouseholdDetailsMap() {
  const map = new Map();
  (portfolioState.availableHouseholds || []).forEach((h) => {
    map.set(h.household_id, { ...h });
  });
  const contribList = portfolioState.contributors && Array.isArray(portfolioState.contributors.contributors)
    ? portfolioState.contributors.contributors
    : [];
  contribList.forEach((c) => {
    const existing = map.get(c.household_id) || { household_id: c.household_id };
    map.set(c.household_id, {
      ...existing,
      acorn_group: existing.acorn_group || c.acorn_group,
      is_tou: existing.is_tou !== undefined ? existing.is_tou : c.tariff === "Dynamic ToU" ? 1 : 0,
      peak_hour_mean_kwh: c.peak_draw_kw ?? existing.peak_hour_mean_kwh,
      overall_mean_kwh: c.overall_mean_kwh ?? existing.overall_mean_kwh,
      max_kwh: c.max_observed_kw ?? existing.max_kwh,
      rank: c.rank,
      portfolio_peak_share_pct: c.portfolio_peak_share_pct,
    });
  });
  return map;
}

function suggestNextHouseholdId() {
  const existing = new Set((portfolioState.availableHouseholds || []).map((h) => String(h.household_id).toUpperCase()));
  let num = 9001;
  while (existing.has(`MAC00${num}`)) num += 1;
  return `MAC00${num}`;
}

function buildAddHomePanelHtml() {
  if (!portfolioState.showAddHome) return "";
  const simple = isSimpleMode();
  const errHtml = portfolioState.addHomeError
    ? `<div class="alert-banner alert-err" role="alert" style="margin-bottom:10px;">${getIconSvg("alert")}<span>${escapeHtml(portfolioState.addHomeError)}</span></div>`
    : "";

  return `
    <div id="add-home-panel" class="form-group" style="margin-bottom:14px;">
      <div class="form-group-title">${simple ? "Add a new home to your community" : "Register new household smart meter"}</div>
      ${errHtml}
      <div class="grid-3" style="gap:10px;margin-bottom:10px;">
        <div>
          <label class="field-label" for="new-home-id-input">${simple ? "Meter ID" : "Household ID (MAC)"}</label>
          <input id="new-home-id-input" class="input-control mono-id" value="${escapeHtml(suggestNextHouseholdId())}" placeholder="e.g. MAC009001" />
        </div>
        <div>
          <label class="field-label" for="new-home-acorn-select">${simple ? "Household type" : "ACORN group"}</label>
          <select id="new-home-acorn-select" class="select-control">
            <option value="Comfortable" selected>Comfortable</option>
            <option value="Affluent">Affluent</option>
            <option value="Adversity">Adversity</option>
          </select>
        </div>
        <div>
          <label class="field-label" for="new-home-tariff-select">${simple ? "Price plan" : "Tariff contract"}</label>
          <select id="new-home-tariff-select" class="select-control">
            <option value="0" selected>${simple ? "Fixed flat price" : "Standard Flat"}</option>
            <option value="1">${simple ? "Time-based price" : "Dynamic ToU"}</option>
          </select>
        </div>
      </div>
      <div class="grid-3" style="gap:10px;margin-bottom:12px;">
        <div>
          <label class="field-label" for="new-home-peak-input">${simple ? "Evening peak (5-7 pm kW)" : "Peak mean 17-19h (kW)"}</label>
          <input id="new-home-peak-input" type="number" step="0.05" min="0" class="input-control tabular-nums" value="0.75" />
        </div>
        <div>
          <label class="field-label" for="new-home-avg-input">${simple ? "24-hour avg (kW)" : "24h mean (kW)"}</label>
          <input id="new-home-avg-input" type="number" step="0.05" min="0" class="input-control tabular-nums" value="0.45" />
        </div>
        <div>
          <label class="field-label" for="new-home-max-input">${simple ? "Highest reading (kW)" : "Max observed (kW)"}</label>
          <input id="new-home-max-input" type="number" step="0.1" min="0" class="input-control tabular-nums" value="2.50" />
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
        <label style="display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:600;color:var(--text);cursor:pointer;">
          <input id="new-home-add-active-cb" type="checkbox" checked style="width:18px;height:18px;" />
          <span>${simple ? "Also add to current active group" : "Add immediately to active portfolio"}</span>
        </label>
        <div style="display:flex;gap:8px;">
          <button type="button" id="cancel-add-home-btn" class="btn btn-secondary">Cancel</button>
          <button type="button" id="submit-add-home-btn" class="btn btn-primary" data-write-action>${simple ? "Add home to community" : "Register household"}</button>
        </div>
      </div>
    </div>
  `;
}

function buildMonitoredGridHtml(hhList) {
  const simple = isSimpleMode();
  const detailsMap = getHouseholdDetailsMap();
  const pills = hhList
    .map((id) => {
      const info = detailsMap.get(id);
      const isTou = info && info.is_tou === 1;
      const tagText = isTou ? "ToU" : "Flat";
      return `
        <button type="button" class="meter-pill" data-meter-id="${escapeHtml(id)}" aria-label="Meter ${escapeHtml(id)} details">
          <span class="meter-pill-left">
            <span class="meter-pill-dot ${isTou ? "is-tou" : ""}"></span>
            <span class="meter-pill-id">${escapeHtml(id)}</span>
          </span>
          <span class="meter-pill-tag ${isTou ? "is-tou" : ""}">${tagText}</span>
        </button>`;
    })
    .join("");

  const gridHtml = pills
    ? `<div id="monitored-meter-grid" class="meter-grid">${pills}</div>`
    : createEmptyStateHtml({
        title: simple ? "No homes in group yet" : "No households monitored",
        message: simple
          ? "Pick homes above and save to monitor them here."
          : "Select households in the configuration table above and save the portfolio to monitor coincident demand.",
      });

  const actionHtml = `<button type="button" id="toggle-add-home-btn" class="btn btn-tint" data-write-action>${portfolioState.showAddHome ? "Close form" : "+ Add new home"}</button>`;

  return createCardHtml({
    title: simple ? `Active Meter IDs (${hhList.length})` : `Active monitored household IDs (${hhList.length})`,
    subtitle: simple
      ? "These homes add up to make your group's evening peak. Hover any Meter ID for details."
      : "Simultaneous measurements from these meters drive portfolio coincident peak and capacity headroom. Hover any ID for telemetry.",
    icon: "home",
    actionHtml,
    bodyHtml: `${buildAddHomePanelHtml()}${gridHtml}`,
  });
}

function ensureMeterHoverCard() {
  let card = document.getElementById("meter-hover-card");
  if (!card) {
    card = document.createElement("div");
    card.id = "meter-hover-card";
    card.className = "meter-hover-card";
    card.setAttribute("role", "tooltip");
    document.body.appendChild(card);
  }
  return card;
}

function showMeterHoverCard(id, anchorEl) {
  if (!id || !anchorEl) return;
  const card = ensureMeterHoverCard();
  const simple = isSimpleMode();
  const info = getHouseholdDetailsMap().get(id) || { household_id: id, acorn_group: "Unknown", is_tou: 0 };
  const isTou = info.is_tou === 1;
  const tariffLabel = simple
    ? isTou
      ? "Time-based price"
      : "Fixed flat price"
    : isTou
    ? "Dynamic ToU"
    : "Standard Flat";
  const peakStr = info.peak_hour_mean_kwh != null ? `${Number(info.peak_hour_mean_kwh).toFixed(3)} kW` : "N/A";
  const avgStr = info.overall_mean_kwh != null ? `${Number(info.overall_mean_kwh).toFixed(3)} kW` : "N/A";
  const maxStr = info.max_kwh != null ? `${Number(info.max_kwh).toFixed(2)} kW` : "N/A";
  const rankRow = info.rank
    ? `<span class="meter-hover-label">${simple ? "Peak rank" : "Contributor rank"}</span><span class="meter-hover-val tabular-nums">#${info.rank} (${Number(info.portfolio_peak_share_pct || 0).toFixed(1)}%)</span>`
    : "";

  card.innerHTML = `
    <div class="meter-hover-head">
      <span class="meter-hover-id">${escapeHtml(id)}</span>
      <span class="meter-hover-badge">${escapeHtml(info.acorn_group || "Unknown")}</span>
    </div>
    <div class="meter-hover-rows">
      <span class="meter-hover-label">${simple ? "Price plan" : "Tariff"}</span>
      <span class="meter-hover-val">${escapeHtml(tariffLabel)}</span>
      <span class="meter-hover-label">${simple ? "Evening peak (5-7 pm)" : "Peak mean (17-19h)"}</span>
      <span class="meter-hover-val tabular-nums">${peakStr}</span>
      <span class="meter-hover-label">${simple ? "24-hour avg" : "24h mean"}</span>
      <span class="meter-hover-val tabular-nums">${avgStr}</span>
      <span class="meter-hover-label">${simple ? "Highest reading" : "Max observed"}</span>
      <span class="meter-hover-val tabular-nums">${maxStr}</span>
      ${rankRow}
    </div>
  `;

  card.classList.add("is-visible");
  const rect = anchorEl.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  const pad = 10;
  let left = rect.left + rect.width / 2 - cardRect.width / 2;
  left = Math.max(pad, Math.min(window.innerWidth - cardRect.width - pad, left));
  let top = rect.top - cardRect.height - 8;
  if (top < pad) {
    top = rect.bottom + 8;
  }
  card.style.left = `${Math.round(left)}px`;
  card.style.top = `${Math.round(top)}px`;
}

function hideMeterHoverCard() {
  const card = document.getElementById("meter-hover-card");
  if (card) card.classList.remove("is-visible");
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

  const simple = isSimpleMode();
  const rows = getFilteredHouseholds();
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="4" style="padding:14px 0;border-bottom:none;">${createEmptyStateHtml({
      title: simple ? "No matching homes" : "No matching households",
      message: simple
        ? "Clear the Meter ID box or reset the filters."
        : "Try clearing the MAC ID search or resetting the ACORN and tariff filters.",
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
    tbody.innerHTML = rows
      .map((h) => {
        const checked = portfolioState.selectedIds.has(h.household_id) ? "checked" : "";
        const tariff = simple
          ? h.is_tou === 1
            ? "Time-based price"
            : "Fixed flat price"
          : h.is_tou === 1
          ? "Dynamic ToU"
          : "Standard Flat";
        return `<tr>
          <td><input type="checkbox" data-hh-id="${escapeHtml(h.household_id)}" aria-label="Select ${escapeHtml(h.household_id)}" style="width:20px;height:20px;cursor:pointer;" ${checked} /></td>
          <td class="mono-id" data-meter-id="${escapeHtml(h.household_id)}" style="font-weight:600;cursor:help;">${escapeHtml(h.household_id)}</td>
          <td>${escapeHtml(h.acorn_group)}</td>
          <td>${tariff}</td>
        </tr>`;
      })
      .join("");
  }

  if (countEl) countEl.textContent = String(portfolioState.selectedIds.size);
  if (filteredEl) filteredEl.textContent = String(rows.length);
}

function bindPortfolioEvents() {
  const switcher = document.getElementById("portfolio-switcher");
  if (switcher) {
    switcher.addEventListener("change", (e) => {
      const id = Number(e.target.value);
      const chosen = portfolioState.allPortfolios.find((p) => p.id === id);
      if (!chosen) return;
      portfolioState.editingId = chosen.id;
      portfolioState.name = chosen.portfolio_name;
      const capNum = Number(chosen.allocated_capacity_kw || 50);
      portfolioState.capacityKw = capNum;
      portfolioState.capacityInput = formatKwNumber(capNum);
      const nameIn = document.getElementById("port-name-input");
      const capIn = document.getElementById("port-cap-input");
      if (nameIn) nameIn.value = portfolioState.name;
      if (capIn) capIn.value = portfolioState.capacityInput;
    });
  }

  document.getElementById("port-name-input").addEventListener("input", (e) => {
    portfolioState.name = e.target.value;
  });

  document.getElementById("port-cap-input").addEventListener("input", (e) => {
    portfolioState.capacityInput = e.target.value;
    const val = Number(e.target.value);
    if (!Number.isNaN(val)) portfolioState.capacityKw = val;
  });

  document.getElementById("new-portfolio-btn").addEventListener("click", () => {
    portfolioState.editingId = null;
    portfolioState.name = isSimpleMode() ? "New group of homes" : "New custom portfolio";
    portfolioState.statusMsg = isSimpleMode()
      ? "Making a new group. Follow Steps 1 to 4 below and save."
      : "Configuring a new portfolio. Pick households and click Create & activate portfolio.";
    portfolioState.errorMsg = null;
    renderPortfolioPage();
    focusBuilderNameInput();
  });

  const cancelNewBtn = document.getElementById("cancel-new-portfolio-btn");
  if (cancelNewBtn) {
    cancelNewBtn.addEventListener("click", () => {
      portfolioState.statusMsg = null;
      portfolioState.errorMsg = null;
      syncFormFromActivePortfolio(portfolioState.portfolio, portfolioState.availableHouseholds);
      renderPortfolioPage();
    });
  }

  document.getElementById("activate-portfolio-btn").addEventListener("click", handleActivatePortfolio);
  document.getElementById("delete-portfolio-btn").addEventListener("click", handleDeletePortfolio);
  document.getElementById("save-portfolio-btn").addEventListener("click", handleSavePortfolio);

  const restoreLastBtn = document.getElementById("restore-last-portfolio-btn");
  if (restoreLastBtn) {
    restoreLastBtn.addEventListener("click", async () => {
      const id = Number(restoreLastBtn.getAttribute("data-restore-id") || 0);
      const name = restoreLastBtn.getAttribute("data-restore-name") || "portfolio";
      if (!id) return;
      try {
        await restorePortfolio(id);
        clearPendingUndo("portfolio");
        portfolioState.statusMsg = `Restored group "${name}".`;
        await loadPortfolioPage();
        showActionConfirmation({ message: `Restored group "${name}".` });
      } catch (err) {
        portfolioState.errorMsg = formatFriendlyError(err);
        renderPortfolioPage();
      }
    });
  }

  document.querySelectorAll("button[data-restore-portfolio]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-restore-portfolio"));
      const name = btn.getAttribute("data-restore-name") || `#${id}`;
      try {
        await restorePortfolio(id);
        clearPendingUndo("portfolio");
        portfolioState.statusMsg = `Restored group "${name}".`;
        await loadPortfolioPage();
        showActionConfirmation({ message: `Restored group "${name}".` });
      } catch (err) {
        portfolioState.errorMsg = formatFriendlyError(err);
        renderPortfolioPage();
      }
    });
  });

  document.querySelectorAll("button[data-group-open]").forEach((btn) => {
    btn.addEventListener("click", () => handleOpenGroupById(Number(btn.getAttribute("data-group-open"))));
  });

  document.querySelectorAll("button[data-group-rename]").forEach((btn) => {
    btn.addEventListener("click", () => handleRenameGroupById(Number(btn.getAttribute("data-group-rename"))));
  });

  document.querySelectorAll("button[data-group-delete]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-group-delete"));
      const name = btn.getAttribute("data-group-name") || "this group";
      handleDeleteGroupById(id, name);
    });
  });

  const contribToggle = document.getElementById("contributors-view-toggle");
  if (contribToggle) {
    contribToggle.addEventListener("click", () => {
      portfolioState.contributorsView = portfolioState.contributorsView === "table" ? "chart" : "table";
      renderPortfolioPage();
    });
  }

  document.getElementById("apply-first-n-btn").addEventListener("click", () => {
    const maxHh = Math.max(1, portfolioState.availableHouseholds.length);
    const rawVal = Number(document.getElementById("first-n-input").value);
    if (!Number.isFinite(rawVal) || rawVal < 1) {
      portfolioState.errorMsg = `Please enter a whole number from 1 to ${maxHh} to select homes.`;
      renderPortfolioPage();
      return;
    }
    const n = Math.max(1, Math.min(maxHh, Math.floor(rawVal)));
    portfolioState.firstN = String(n);
    portfolioState.errorMsg = null;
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

  const attachMeterHover = (container) => {
    if (!container) return;
    container.addEventListener("mouseover", (e) => {
      const target = e.target.closest("[data-meter-id]");
      if (!target) return;
      showMeterHoverCard(target.getAttribute("data-meter-id"), target);
    });
    container.addEventListener("mouseout", (e) => {
      const target = e.target.closest("[data-meter-id]");
      if (!target) return;
      const related = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest("[data-meter-id]") : null;
      if (related !== target) hideMeterHoverCard();
    });
    container.addEventListener("focusin", (e) => {
      const target = e.target.closest("[data-meter-id]");
      if (target) showMeterHoverCard(target.getAttribute("data-meter-id"), target);
    });
    container.addEventListener("focusout", () => hideMeterHoverCard());
    container.addEventListener("scroll", () => hideMeterHoverCard(), { passive: true });
  };

  attachMeterHover(document.getElementById("monitored-meter-grid"));
  attachMeterHover(document.getElementById("hh-selector-tbody"));

  const toggleAddHomeBtn = document.getElementById("toggle-add-home-btn");
  if (toggleAddHomeBtn) {
    toggleAddHomeBtn.addEventListener("click", () => {
      portfolioState.showAddHome = !portfolioState.showAddHome;
      portfolioState.addHomeError = null;
      renderPortfolioPage();
      if (portfolioState.showAddHome) {
        document.getElementById("new-home-id-input")?.focus();
      }
    });
  }

  const cancelAddHomeBtn = document.getElementById("cancel-add-home-btn");
  if (cancelAddHomeBtn) {
    cancelAddHomeBtn.addEventListener("click", () => {
      portfolioState.showAddHome = false;
      portfolioState.addHomeError = null;
      renderPortfolioPage();
    });
  }

  const submitAddHomeBtn = document.getElementById("submit-add-home-btn");
  if (submitAddHomeBtn) {
    submitAddHomeBtn.addEventListener("click", handleAddNewHome);
  }
}

async function handleAddNewHome() {
  const idRaw = (document.getElementById("new-home-id-input")?.value || "").trim().toUpperCase();
  const acorn = document.getElementById("new-home-acorn-select")?.value || "Comfortable";
  const isTou = Number(document.getElementById("new-home-tariff-select")?.value || 0);
  const peakKw = Number(document.getElementById("new-home-peak-input")?.value);
  const avgKw = Number(document.getElementById("new-home-avg-input")?.value);
  const maxKw = Number(document.getElementById("new-home-max-input")?.value);
  const addToActive = Boolean(document.getElementById("new-home-add-active-cb")?.checked);

  if (!idRaw || idRaw.length < 3) {
    portfolioState.addHomeError = "Please enter a Meter ID (at least 3 characters, e.g. MAC009001).";
    renderPortfolioPage();
    return;
  }
  if (!Number.isFinite(peakKw) || peakKw < 0 || !Number.isFinite(avgKw) || avgKw < 0 || !Number.isFinite(maxKw) || maxKw < 0) {
    portfolioState.addHomeError = "Please enter valid non-negative kilowatt (kW) numbers.";
    renderPortfolioPage();
    return;
  }

  try {
    await createHousehold({
      household_id: idRaw,
      acorn_group: acorn,
      is_tou: isTou,
      overall_mean_kwh: avgKw,
      peak_hour_mean_kwh: peakKw,
      max_kwh: Math.max(maxKw, peakKw, avgKw),
      add_to_active_portfolio: addToActive,
    });
    portfolioState.showAddHome = false;
    portfolioState.addHomeError = null;
    await loadPortfolioPage();
    showActionConfirmation({
      message: addToActive
        ? `Added "${idRaw}" to the community and your active group.`
        : `Added "${idRaw}" to the community.`,
    });
  } catch (err) {
    portfolioState.addHomeError = formatFriendlyError(err);
    renderPortfolioPage();
  }
}

async function handleOpenGroupById(id) {
  if (!id) return;
  const chosen = portfolioState.allPortfolios.find((p) => p.id === id);
  const groupName = chosen ? chosen.portfolio_name : "group";
  try {
    await activatePortfolio(id);
    portfolioState.statusMsg = `Opened "${groupName}".`;
    portfolioState.errorMsg = null;
    await loadPortfolioPage();
    showActionConfirmation({ message: `Opened "${groupName}".` });
  } catch (err) {
    portfolioState.errorMsg = formatFriendlyError(err);
    renderPortfolioPage();
  }
}

async function handleRenameGroupById(id) {
  if (!id) return;
  const chosen = portfolioState.allPortfolios.find((p) => p.id === id);
  if (!chosen) return;
  if (portfolioState.portfolio && portfolioState.portfolio.id === id) {
    portfolioState.editingId = chosen.id;
    portfolioState.name = chosen.portfolio_name;
    const capNum = Number(chosen.allocated_capacity_kw || 50);
    portfolioState.capacityKw = capNum;
    portfolioState.capacityInput = formatKwNumber(capNum);
    portfolioState.errorMsg = null;
    portfolioState.statusMsg = `Type a new name in Step 1, then press Save changes to group.`;
    renderPortfolioPage();
    focusBuilderNameInput();
    return;
  }
  try {
    await activatePortfolio(id);
    portfolioState.statusMsg = `Type a new name in Step 1, then press Save changes to group.`;
    portfolioState.errorMsg = null;
    await loadPortfolioPage({ focusName: true });
  } catch (err) {
    portfolioState.errorMsg = formatFriendlyError(err);
    renderPortfolioPage();
  }
}

async function handleActivatePortfolio() {
  const switcher = document.getElementById("portfolio-switcher");
  const id = Number(switcher ? switcher.value : 0);
  await handleOpenGroupById(id);
}

async function handleDeleteGroupById(id, groupName) {
  if (!id) return;
  const ok = await confirmPlainAction({
    title: "Delete group of homes?",
    message: `Delete group "${groupName}"? You can restore it with Undo if needed.`,
    confirmLabel: "Yes, delete group",
    cancelLabel: "Cancel",
    destructive: true,
  });
  if (!ok) return;

  try {
    await deletePortfolio(id);
    savePendingUndo("portfolio", { id, portfolio_name: groupName });
    portfolioState.statusMsg = `Deleted group "${groupName}".`;
    portfolioState.errorMsg = null;
    await loadPortfolioPage();
    showUndoToast({
      message: `Deleted group "${groupName}".`,
      durationMs: 12000,
      onUndo: async () => {
        await restorePortfolio(id);
        clearPendingUndo("portfolio");
        portfolioState.statusMsg = `Restored group "${groupName}".`;
        await loadPortfolioPage();
        showActionConfirmation({ message: `Restored group "${groupName}".` });
      },
    });
  } catch (err) {
    portfolioState.errorMsg = formatFriendlyError(err);
    renderPortfolioPage();
  }
}

async function handleDeletePortfolio() {
  const switcher = document.getElementById("portfolio-switcher");
  const id = Number(switcher ? switcher.value : 0);
  if (!id) return;
  const chosen = portfolioState.allPortfolios.find((p) => p.id === id);
  const groupName = chosen ? chosen.portfolio_name : "this group";
  await handleDeleteGroupById(id, groupName);
}

async function updatePortfolio(id, snapshot) {
  const hhIds = Array.isArray(snapshot.household_ids) ? snapshot.household_ids : [];
  return savePortfolio(
    snapshot.portfolio_name,
    hhIds.length,
    id,
    hhIds,
    Number(snapshot.allocated_capacity_kw || 50.0)
  );
}

async function handleSavePortfolio() {
  const nameRaw = document.getElementById("port-name-input").value.trim();
  const capRaw = document.getElementById("port-cap-input").value.trim();
  const cap = Number(capRaw);
  const ids = Array.from(portfolioState.selectedIds);

  if (!nameRaw) {
    portfolioState.errorMsg = "Please enter a name for this group (for example, My 60 Homes).";
    portfolioState.statusMsg = null;
    renderPortfolioPage();
    focusBuilderNameInput();
    return;
  }
  if (!capRaw || !Number.isFinite(cap) || cap <= 0) {
    portfolioState.errorMsg = "Please enter a kilowatt limit greater than zero (for example 50).";
    portfolioState.statusMsg = null;
    renderPortfolioPage();
    document.getElementById("port-cap-input")?.focus();
    return;
  }
  if (!ids.length) {
    portfolioState.errorMsg = "Please pick at least one home before saving.";
    portfolioState.statusMsg = null;
    renderPortfolioPage();
    return;
  }

  const targetId = portfolioState.editingId;
  const canUndo = Boolean(
    targetId &&
      portfolioState.portfolio &&
      portfolioState.portfolio.id === targetId &&
      Array.isArray(portfolioState.portfolio.household_ids) &&
      portfolioState.portfolio.household_ids.length > 0
  );
  const priorSnapshot = canUndo
    ? {
        portfolio_name: portfolioState.portfolio.portfolio_name,
        allocated_capacity_kw: Number(portfolioState.portfolio.allocated_capacity_kw || 50.0),
        household_ids: [...portfolioState.portfolio.household_ids],
      }
    : null;

  try {
    await savePortfolio(nameRaw, ids.length, targetId, ids, cap);
    portfolioState.statusMsg = targetId
      ? `Saved changes to "${nameRaw}".`
      : `Created and opened "${nameRaw}".`;
    portfolioState.errorMsg = null;
    await loadPortfolioPage();

    if (targetId && priorSnapshot) {
      showUndoToast({
        message: `Saved changes to "${nameRaw}".`,
        durationMs: 9500,
        onUndo: async () => {
          await updatePortfolio(targetId, priorSnapshot);
          await loadPortfolioPage();
          showActionConfirmation({ message: `Restored "${priorSnapshot.portfolio_name}".` });
        },
      });
    } else {
      showActionConfirmation({
        message: targetId ? `Saved changes to "${nameRaw}".` : `Created and opened "${nameRaw}".`,
        nextLabel: "See Home summary",
        nextHref: "index.html",
      });
    }
  } catch (err) {
    portfolioState.errorMsg = formatFriendlyError(err);
    renderPortfolioPage();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadPortfolioPage);
  loadPortfolioPage();
});
