/**
 * PeakSignal Portfolio & Capacity Management Page
 * Module: js/portfolio.js
 *
 * Manages named residential portfolios (create, update, activate, delete),
 * capacity limits (kW), and multi-filter 180-household selection.
 */

const portfolioState = {
  insights: null,
  portfolio: null,
  allPortfolios: [],
  availableHouseholds: [],
  capacity: null,
  selectedIds: new Set(),
  editingId: null,
  name: "Default Portfolio",
  capacityKw: 50.0,
  firstN: "60",
  search: "",
  acornFilter: "all",
  tariffFilter: "all",
  statusMsg: null,
  errorMsg: null,
};

async function loadPortfolioPage() {
  const root = document.getElementById("page-root");
  showLoading(root, "Loading household portfolio & capacity telemetry...");
  try {
    const [insights, portfolio, allPortfolios, available, capacity] = await Promise.all([
      getPortfolioInsights(),
      getPortfolio(),
      getAllPortfolios().catch(() => []),
      getAvailableHouseholds().catch(() => []),
      getCapacityAdequacy().catch(() => null),
    ]);
    portfolioState.insights = insights;
    portfolioState.portfolio = portfolio;
    portfolioState.allPortfolios = allPortfolios;
    portfolioState.availableHouseholds = available;
    portfolioState.capacity = capacity;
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
  const { insights, portfolio, capacity } = portfolioState;
  const monitored = portfolio && portfolio.configured ? portfolio.household_count : insights.total_available;
  const hhList = (portfolio && portfolio.household_ids) || [];

  root.innerHTML = `
    <div class="page-stack">
      <div style="padding-top:8px;">
        <p class="hero-kicker">RESIDENTIAL MANAGER</p>
        <h1 class="hero-title" style="margin-top:6px;">Household Portfolio &amp; Capacity Management</h1>
        <p class="hero-sub" style="margin-top:4px;">Configure monitored residential smart meters, analyze aggregate peak demand, and evaluate microgrid capacity limits.</p>
      </div>
      ${capacity ? buildCapacityBanner(capacity) : ""}
      <div class="grid-4">
        ${createKpiCardHtml({ title: "Monitored Households", value: String(monitored), unit: `/ ${insights.total_available}`, subtitle: `${insights.coverage_pct}% active coverage`, icon: "home", accentColor: "purple" })}
        ${createKpiCardHtml({ title: "Est. Aggregate Peak", value: Number(insights.est_aggregate_peak_kwh).toFixed(1), unit: "kWh", subtitle: "Expected 17:00-19:00 draw", icon: "zap", accentColor: "amber" })}
        ${createKpiCardHtml({ title: "Per-Household Peak Avg", value: Number(insights.per_hh_peak_avg_kwh).toFixed(3), unit: "kWh", subtitle: "Mean draw during peak", icon: "trend", accentColor: "blue" })}
        ${createKpiCardHtml({ title: "Per-Household Overall Avg", value: Number(insights.per_hh_daily_avg_kwh).toFixed(3), unit: "kWh", subtitle: "24h mean per household", icon: "chart", accentColor: "green" })}
      </div>
      ${buildConfigPanelHtml()}
      ${buildMonitoredGridHtml(hhList)}
    </div>
  `;

  bindPortfolioEvents();
  renderFilteredTableRows();
  applyRolePermissions();
}

function buildCapacityBanner(cap) {
  const barColor = cap.status === "Exceeded" ? "#DC2626" : cap.status === "Limited Headroom" ? "#D97706" : "#16A34A";
  const pct = Math.min(100, Math.max(0, cap.utilization_pct));
  return createCardHtml({
    kicker: "Microgrid Sizing & Safety Margin",
    title: "Residential Capacity Adequacy Analysis",
    subtitle: cap.status_description,
    icon: "activity",
    actionHtml: createStatusBadge(cap.status),
    bodyHtml: `
      <div class="grid-4" style="gap:12px;margin-bottom:14px;">
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;font-weight:600;">Allocated Capacity</span><p class="font-display tabular-nums" style="font-size:22px;font-weight:800;">${Number(cap.allocated_capacity_kw).toFixed(1)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;font-weight:600;">Coincident Peak</span><p class="font-display tabular-nums text-purple" style="font-size:22px;font-weight:800;">${Number(cap.coincident_peak_kw).toFixed(1)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;font-weight:600;">Remaining Headroom</span><p class="font-display tabular-nums ${cap.headroom_kw < 0 ? "text-red" : "text-green"}" style="font-size:22px;font-weight:800;">${cap.headroom_kw >= 0 ? "+" : ""}${Number(cap.headroom_kw).toFixed(1)} kW</p></div>
        <div class="soft-tile"><span class="text-muted" style="font-size:11px;font-weight:600;">Capacity Utilization</span><p class="font-display tabular-nums" style="font-size:22px;font-weight:800;">${Number(cap.utilization_pct).toFixed(1)}%</p></div>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${barColor};"></div></div>
    `,
  });
}

function buildConfigPanelHtml() {
  const opts = portfolioState.allPortfolios.map((p) => {
    const sel = p.id === portfolioState.editingId ? "selected" : "";
    return `<option value="${p.id}" ${sel}>${escapeHtml(p.portfolio_name)} (${p.household_count} homes, ${p.allocated_capacity_kw} kW)${p.is_active ? " [ACTIVE]" : ""}</option>`;
  }).join("");

  const msgHtml = portfolioState.errorMsg
    ? `<div class="alert-banner alert-err" style="margin-bottom:12px;">${getIconSvg("alert")}<span>${escapeHtml(portfolioState.errorMsg)}</span></div>`
    : portfolioState.statusMsg
    ? `<div class="alert-banner alert-ok" style="margin-bottom:12px;">${getIconSvg("shield")}<span>${escapeHtml(portfolioState.statusMsg)}</span></div>`
    : "";

  return createCardHtml({
    title: "Portfolio Configuration & Household Selection",
    subtitle: "Switch portfolios, configure allocated capacity (kW), or select specific smart meters",
    icon: "sliders",
    actionHtml: `<button type="button" id="new-portfolio-btn" class="btn btn-tint btn-sm" data-write-action>+ New Portfolio</button>`,
    bodyHtml: `
      ${msgHtml}
      <div class="soft-tile" style="margin-bottom:16px;">
        <label class="field-label" for="portfolio-switcher">Saved Portfolios (${portfolioState.allPortfolios.length})</label>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <select id="portfolio-switcher" class="select-control" style="flex:1;min-width:240px;">${opts}</select>
          <button type="button" id="activate-portfolio-btn" class="btn btn-secondary btn-sm" data-write-action>Set Active</button>
          <button type="button" id="delete-portfolio-btn" class="btn btn-danger btn-sm" data-write-action>Delete</button>
        </div>
      </div>
      <div class="grid-3" style="gap:12px;margin-bottom:16px;">
        <div><label class="field-label" for="port-name-input">Portfolio Name</label><input id="port-name-input" class="input-control" value="${escapeHtml(portfolioState.name)}" /></div>
        <div><label class="field-label" for="port-cap-input">Allocated Capacity (kW)</label><input id="port-cap-input" type="number" step="0.5" min="1" class="input-control font-mono" value="${portfolioState.capacityKw}" /></div>
        <div>
          <label class="field-label" for="first-n-input">Quick Select First N</label>
          <div style="display:flex;gap:6px;">
            <input id="first-n-input" type="number" min="1" max="180" class="input-control font-mono" value="${escapeHtml(portfolioState.firstN)}" />
            <button type="button" id="apply-first-n-btn" class="btn btn-secondary btn-sm">Apply</button>
          </div>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <input id="hh-search-input" class="input-control" style="flex:1;min-width:180px;" placeholder="Filter household ID (e.g. MAC0001)..." value="${escapeHtml(portfolioState.search)}" />
        <select id="hh-acorn-filter" class="select-control" style="width:160px;">
          <option value="all">All ACORN</option>
          <option value="Affluent" ${portfolioState.acornFilter === "Affluent" ? "selected" : ""}>Affluent</option>
          <option value="Comfortable" ${portfolioState.acornFilter === "Comfortable" ? "selected" : ""}>Comfortable</option>
        </select>
        <select id="hh-tariff-filter" class="select-control" style="width:160px;">
          <option value="all">All Tariffs</option>
          <option value="tou" ${portfolioState.tariffFilter === "tou" ? "selected" : ""}>Dynamic ToU</option>
          <option value="flat" ${portfolioState.tariffFilter === "flat" ? "selected" : ""}>Standard Flat</option>
        </select>
        <button type="button" id="select-visible-btn" class="btn btn-secondary btn-sm">Select Filtered</button>
        <button type="button" id="clear-selection-btn" class="btn btn-secondary btn-sm">Clear All</button>
      </div>
      <div class="table-wrap" style="max-height:280px;overflow-y:auto;border:1px solid var(--border-card);border-radius:14px;padding:0 12px;">
        <table class="data-table">
          <thead><tr><th style="width:36px;">Pick</th><th>Household ID</th><th>ACORN Group</th><th>Tariff Contract</th></tr></thead>
          <tbody id="hh-selector-tbody"></tbody>
        </table>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;">
        <span class="text-muted" style="font-size:12px;">Selected: <strong id="selected-count-label">${portfolioState.selectedIds.size}</strong> / ${portfolioState.availableHouseholds.length} households</span>
        <button type="button" id="save-portfolio-btn" class="btn btn-primary" data-write-action>${portfolioState.editingId ? "Save Portfolio Changes" : "Create & Activate Portfolio"}</button>
      </div>
    `,
  });
}

function buildMonitoredGridHtml(hhList) {
  const chips = hhList.map((id) => `<span class="chip">${escapeHtml(id)}</span>`).join("");
  return createCardHtml({
    title: `Active Monitored Household IDs (${hhList.length})`,
    subtitle: "Simultaneous measurements from these meters drive portfolio capacity adequacy",
    icon: "home",
    bodyHtml: `<div class="chip-list">${chips || '<span class="text-muted">No households selected.</span>'}</div>`,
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
  if (!tbody) return;
  const rows = getFilteredHouseholds();
  tbody.innerHTML = rows.map((h) => {
    const checked = portfolioState.selectedIds.has(h.household_id) ? "checked" : "";
    const tariff = h.is_tou === 1 ? "Dynamic ToU" : "Standard Flat";
    return `<tr>
      <td><input type="checkbox" data-hh-id="${escapeHtml(h.household_id)}" ${checked} /></td>
      <td class="font-mono" style="font-weight:600;">${escapeHtml(h.household_id)}</td>
      <td>${escapeHtml(h.acorn_group)}</td>
      <td>${tariff}</td>
    </tr>`;
  }).join("");
  if (countEl) countEl.textContent = String(portfolioState.selectedIds.size);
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

  document.getElementById("new-portfolio-btn").addEventListener("click", () => {
    portfolioState.editingId = null;
    portfolioState.name = "New Custom Portfolio";
    portfolioState.statusMsg = "Configuring a new portfolio. Pick households and click Create.";
    portfolioState.errorMsg = null;
    renderPortfolioPage();
  });

  document.getElementById("activate-portfolio-btn").addEventListener("click", handleActivatePortfolio);
  document.getElementById("delete-portfolio-btn").addEventListener("click", handleDeletePortfolio);
  document.getElementById("save-portfolio-btn").addEventListener("click", handleSavePortfolio);

  document.getElementById("apply-first-n-btn").addEventListener("click", () => {
    const n = Math.max(1, Math.min(portfolioState.availableHouseholds.length, Number(document.getElementById("first-n-input").value) || 1));
    portfolioState.firstN = String(n);
    portfolioState.selectedIds = new Set(portfolioState.availableHouseholds.slice(0, n).map((h) => h.household_id));
    renderFilteredTableRows();
  });

  document.getElementById("hh-search-input").addEventListener("input", (e) => { portfolioState.search = e.target.value; renderFilteredTableRows(); });
  document.getElementById("hh-acorn-filter").addEventListener("change", (e) => { portfolioState.acornFilter = e.target.value; renderFilteredTableRows(); });
  document.getElementById("hh-tariff-filter").addEventListener("change", (e) => { portfolioState.tariffFilter = e.target.value; renderFilteredTableRows(); });
  document.getElementById("select-visible-btn").addEventListener("click", () => { getFilteredHouseholds().forEach((h) => portfolioState.selectedIds.add(h.household_id)); renderFilteredTableRows(); });
  document.getElementById("clear-selection-btn").addEventListener("click", () => { portfolioState.selectedIds.clear(); renderFilteredTableRows(); });

  document.getElementById("hh-selector-tbody").addEventListener("change", (e) => {
    const cb = e.target.closest("input[data-hh-id]");
    if (!cb) return;
    const id = cb.getAttribute("data-hh-id");
    if (cb.checked) portfolioState.selectedIds.add(id); else portfolioState.selectedIds.delete(id);
    document.getElementById("selected-count-label").textContent = String(portfolioState.selectedIds.size);
  });
}

async function handleActivatePortfolio() {
  const id = Number(document.getElementById("portfolio-switcher").value);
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
  const name = document.getElementById("port-name-input").value.trim() || "Custom Portfolio";
  const cap = Number(document.getElementById("port-cap-input").value) || 50.0;
  const ids = Array.from(portfolioState.selectedIds);
  if (!ids.length) {
    portfolioState.errorMsg = "Select at least 1 household before saving.";
    renderPortfolioPage();
    return;
  }
  try {
    await savePortfolio(name, ids.length, portfolioState.editingId, ids, cap);
    portfolioState.statusMsg = portfolioState.editingId ? "Portfolio updated in MySQL." : "New portfolio created in MySQL.";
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
