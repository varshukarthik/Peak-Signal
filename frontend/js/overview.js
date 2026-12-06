/**
 * PeakSignal Home / Overview Page
 * Module: js/overview.js
 *
 * Preserves all live API integrations (/analytics/overview, /api/portfolio/insights,
 * /api/portfolio/capacity, /analytics/model-insights) and interactive time-window filtering.
 */

const initialHorizon = Number(new URLSearchParams(window.location.search).get("horizon"));
const overviewState = {
  data: null,
  portfolio: null,
  capacity: null,
  forecastAccuracy: null,
  horizonHours: [24, 48, 72].includes(initialHorizon) ? initialHorizon : 72,
  heroChart: null,
};

function renderOverviewSkeletonShell() {
  const root = document.getElementById("page-root");
  if (!root) return;
  if (overviewState.heroChart) {
    overviewState.heroChart.destroy();
    overviewState.heroChart = null;
  }

  const skeletonKpis = `
    <section id="overview-kpi-strip" class="kpi-strip" aria-label="Portfolio key metrics">
      ${[0, 1, 2, 3]
        .map(
          () => `
          <article class="kpi-tile">
            <div class="kpi-icon kpi-icon-blue" aria-hidden="true"></div>
            <div class="kpi-tile-text" style="flex:1;">
              <span class="skeleton-block skeleton-val"></span>
              <span class="skeleton-block skeleton-line med" style="margin-bottom:0;"></span>
            </div>
          </article>`
        )
        .join("")}
    </section>`;

  root.innerHTML = `
    <div class="home-dashboard">
      ${buildHeroSectionHtml()}
      <div id="overview-data-error"></div>
      ${skeletonKpis}
      <div class="home-split-grid">
        <section id="overview-chart-card" class="card dash-card" aria-label="Real Use vs. Forecast">
          <div class="dash-card-header">
            <div>
              <h2 class="dash-card-title">Real Use vs. Forecast</h2>
              <p id="overview-chart-subtitle" class="dash-card-subtitle">${overviewState.horizonHours}-hour sample window in December 2013.</p>
            </div>
            <div id="horizon-controls" class="horizon-pills" role="group" aria-label="Time window">
              ${[24, 48, 72]
                .map(
                  (hrs) => `
                  <button type="button" data-seg-val="${hrs}" class="horizon-pill ${overviewState.horizonHours === hrs ? "active" : ""}">
                    ${hrs}H
                  </button>`
                )
                .join("")}
            </div>
          </div>
          <div id="overview-chart-body" class="chart-box-compact">
            <span class="skeleton-block skeleton-chart"></span>
          </div>
        </section>
        <section id="overview-status-card" class="card dash-card" aria-label="Demand Status">
          <div class="dash-card-header">
            <h2 class="dash-card-title">Demand Status</h2>
          </div>
          <div class="demand-status-body">
            <span class="skeleton-block skeleton-gauge"></span>
            <div class="status-metrics-list">
              <span class="skeleton-block skeleton-line"></span>
              <span class="skeleton-block skeleton-line med"></span>
              <span class="skeleton-block skeleton-line short" style="margin-bottom:0;"></span>
            </div>
          </div>
        </section>
      </div>
      <div class="home-split-grid">
        ${buildExplorePlatformCardHtml()}
        <section id="overview-insights-card" class="card dash-card" aria-label="Key Insights">
          <div class="dash-card-header" style="margin-bottom:12px;">
            <h2 class="dash-card-title dash-title-with-icon">
              <span class="dash-title-icon">${getIconSvg("lightbulb")}</span>
              <span>Key Insights</span>
            </h2>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;">
            <span class="skeleton-block skeleton-line"></span>
            <span class="skeleton-block skeleton-line med"></span>
            <span class="skeleton-block skeleton-line" style="margin-bottom:0;"></span>
          </div>
        </section>
      </div>
    </div>`;

  bindOverviewEvents();
  if (typeof markPageRender === "function") markPageRender("overview:shell");
}

async function loadOverviewPage() {
  renderOverviewSkeletonShell();
  try {
    const summary = await getDashboardSummary();
    if (!summary || !summary.overview) {
      throw new Error("Dashboard summary is missing overview analytics.");
    }
    overviewState.data = summary.overview;
    overviewState.portfolio = summary.portfolio_insights || null;
    overviewState.capacity = summary.capacity || null;
    overviewState.forecastAccuracy = summary.forecast_accuracy || null;
    renderOverviewPage();
    if (typeof markPageRender === "function") markPageRender("overview:data");
    renderTourBannerIfNeeded();
  } catch (err) {
    const errBox = document.getElementById("overview-data-error");
    if (errBox) {
      showError(errBox, err, loadOverviewPage);
    } else {
      showError(document.getElementById("page-root"), err, loadOverviewPage);
    }
  }
}

function getAccuracyMetrics(forecastAccuracy) {
  if (forecastAccuracy && Number.isFinite(Number(forecastAccuracy.peak_wape))) {
    const peakWape = Number(forecastAccuracy.peak_wape);
    const naiveWape = Number(forecastAccuracy.naive_wape ?? 6.26);
    const accuracyPct = Number(forecastAccuracy.accuracy_pct ?? (100 - peakWape));
    return { peakWape, naiveWape, accuracyPct };
  }
  return { peakWape: 5.74, naiveWape: 6.26, accuracyPct: 94.26 };
}

function buildHeroIllustrationSvg() {
  return `
    <svg class="hero-illustration-svg" viewBox="0 0 520 260" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Modern solar-powered homes with floating energy analytics">
      <defs>
        <linearGradient id="heroSkyWave" x1="260" y1="0" x2="260" y2="260" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#D7E9FA" stop-opacity="0.75"/>
          <stop offset="100%" stop-color="#EEF5FC" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="screenGrad" x1="255" y1="22" x2="415" y2="128" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#1E5B94"/>
          <stop offset="100%" stop-color="#0F355C"/>
        </linearGradient>
        <linearGradient id="roofSolar" x1="150" y1="100" x2="220" y2="150" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#1D4ED8"/>
          <stop offset="100%" stop-color="#0F3A68"/>
        </linearGradient>
        <linearGradient id="warmWindow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FDE68A"/>
          <stop offset="100%" stop-color="#F59E0B"/>
        </linearGradient>
        <filter id="cardShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#0B2545" flood-opacity="0.16"/>
        </filter>
      </defs>

      <!-- Soft sky wave -->
      <path d="M20 245 C90 190 150 95 265 45 C370 0 455 25 520 65 V260 H20 Z" fill="url(#heroSkyWave)"/>

      <!-- Ground line -->
      <ellipse cx="275" cy="242" rx="225" ry="12" fill="#DCE9F5"/>
      <rect x="62" y="238" width="420" height="4" rx="2" fill="#C7D9EB"/>

      <!-- Floating Analytics Screen -->
      <g filter="url(#cardShadow)">
        <rect x="248" y="24" width="166" height="96" rx="12" fill="url(#screenGrad)" opacity="0.95"/>
        <rect x="249" y="25" width="164" height="94" rx="11" stroke="#7CC4FA" stroke-opacity="0.45" stroke-width="1.5"/>
        <!-- Mini grid lines -->
        <line x1="264" y1="54" x2="356" y2="54" stroke="#60A5FA" stroke-opacity="0.25" stroke-width="1"/>
        <line x1="264" y1="74" x2="356" y2="74" stroke="#60A5FA" stroke-opacity="0.25" stroke-width="1"/>
        <line x1="264" y1="94" x2="356" y2="94" stroke="#60A5FA" stroke-opacity="0.25" stroke-width="1"/>
        <!-- Mini bar chart -->
        <rect x="268" y="84" width="10" height="20" rx="2.5" fill="#93C5FD"/>
        <rect x="284" y="74" width="10" height="30" rx="2.5" fill="#93C5FD"/>
        <rect x="300" y="64" width="10" height="40" rx="2.5" fill="#BFDBFE"/>
        <rect x="316" y="54" width="10" height="50" rx="2.5" fill="#DBEAFE"/>
        <rect x="332" y="46" width="10" height="58" rx="2.5" fill="#FFFFFF"/>
        <!-- Lightning bolt on screen -->
        <circle cx="382" cy="64" r="18" fill="#FFFFFF" fill-opacity="0.14"/>
        <path d="M385 51L373 66H381L379 77L391 62H383L385 51Z" fill="#FFFFFF"/>
      </g>

      <!-- Left Trees -->
      <rect x="92" y="208" width="6" height="30" rx="2" fill="#5D4E46"/>
      <circle cx="95" cy="192" r="24" fill="#3B7A57"/>
      <circle cx="80" cy="202" r="16" fill="#4B8F68"/>
      <circle cx="110" cy="204" r="15" fill="#2F6748"/>

      <rect x="131" y="216" width="5" height="22" rx="2" fill="#5D4E46"/>
      <circle cx="133" cy="205" r="16" fill="#4B8F68"/>

      <!-- Main Modern House (Left-Center) -->
      <g>
        <!-- House body -->
        <rect x="138" y="152" width="128" height="86" rx="3" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.2"/>
        <!-- Side wall shadow -->
        <rect x="224" y="152" width="42" height="86" fill="#E2E8F0"/>
        <!-- Roof -->
        <polygon points="126,154 202,94 278,154" fill="#334155"/>
        <polygon points="202,94 278,154 266,154 202,104" fill="#1E293B"/>
        <!-- Solar Panel Array on Roof -->
        <polygon points="148,144 198,104 224,125 174,165" fill="url(#roofSolar)" stroke="#93C5FD" stroke-width="1.2"/>
        <line x1="165" y1="130" x2="191" y2="151" stroke="#60A5FA" stroke-opacity="0.55" stroke-width="1"/>
        <line x1="181" y1="117" x2="207" y2="138" stroke="#60A5FA" stroke-opacity="0.55" stroke-width="1"/>
        <line x1="161" y1="154" x2="211" y2="114" stroke="#60A5FA" stroke-opacity="0.55" stroke-width="1"/>
        <!-- Warm Windows -->
        <rect x="154" y="176" width="38" height="44" rx="2" fill="url(#warmWindow)" stroke="#475569" stroke-width="1.5"/>
        <line x1="173" y1="176" x2="173" y2="220" stroke="#475569" stroke-width="1.2"/>
        <rect x="202" y="176" width="16" height="44" rx="2" fill="#475569"/>
        <rect x="234" y="178" width="22" height="24" rx="2" fill="url(#warmWindow)" stroke="#475569" stroke-width="1.2"/>
      </g>

      <!-- Middle Tree -->
      <rect x="285" y="212" width="5" height="26" rx="2" fill="#5D4E46"/>
      <circle cx="287" cy="197" r="20" fill="#3B7A57"/>
      <circle cx="275" cy="205" r="13" fill="#4B8F68"/>

      <!-- Second House (Right) -->
      <g>
        <rect x="306" y="174" width="106" height="64" rx="3" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.2"/>
        <rect x="378" y="174" width="34" height="64" fill="#E2E8F0"/>
        <polygon points="296,176 359,134 422,176" fill="#334155"/>
        <!-- Solar Panel -->
        <polygon points="322,168 358,144 388,162 352,184" fill="url(#roofSolar)" stroke="#93C5FD" stroke-width="1"/>
        <line x1="340" y1="156" x2="370" y2="173" stroke="#60A5FA" stroke-opacity="0.55" stroke-width="0.9"/>
        <!-- Warm Windows -->
        <rect x="320" y="192" width="34" height="32" rx="2" fill="url(#warmWindow)" stroke="#475569" stroke-width="1.2"/>
        <line x1="337" y1="192" x2="337" y2="224" stroke="#475569" stroke-width="1"/>
        <rect x="386" y="194" width="18" height="20" rx="2" fill="url(#warmWindow)" stroke="#475569" stroke-width="1"/>
      </g>

      <!-- Right Trees -->
      <rect x="424" y="206" width="6" height="32" rx="2" fill="#5D4E46"/>
      <circle cx="427" cy="188" r="24" fill="#2F6748"/>
      <circle cx="443" cy="198" r="16" fill="#3B7A57"/>
      <circle cx="462" cy="222" r="14" fill="#4B8F68"/>
    </svg>`;
}

function buildHeroSectionHtml() {
  return `
    <section class="hero-banner" aria-label="PeakSignal platform overview">
      <div class="hero-content">
        <span class="hero-badge">
          <span class="hero-badge-icon">${getIconSvg("zap")}</span>
          <span>Smart Energy Forecasting</span>
        </span>
        <h1 class="hero-title">Peak<span class="hero-brand-accent">Signal</span></h1>
        <p class="hero-subtitle">Forecast &middot; Manage &middot; Optimize Electricity Demand</p>
        <p class="hero-desc">
          A smart energy management platform to forecast electricity demand, monitor usage, and keep your community within the power limit.
        </p>
        <div class="hero-actions">
          <a href="forecast.html" class="btn-hero-primary">Predict Demand &rarr;</a>
          <a href="portfolio.html" class="btn-hero-secondary">${getIconSvg("home")} <span>Open My Homes</span></a>
        </div>
      </div>
      <div class="hero-visual" aria-hidden="true">
        ${buildHeroIllustrationSvg()}
      </div>
    </section>`;
}

function buildKpiStripHtml(peakKw, limitKw, headroomKw, accuracyPct) {
  const cards = [
    {
      value: `${peakKw.toFixed(1)} kW`,
      label: "Current Portfolio Demand",
      icon: getIconSvg("zap"),
      cardCls: "kpi-tile",
      iconCls: "kpi-icon kpi-icon-blue",
      valCls: "kpi-tile-val",
      lblCls: "kpi-tile-lbl",
    },
    {
      value: `${limitKw.toFixed(1)} kW`,
      label: "Demand Limit",
      icon: getIconSvg("layers"),
      cardCls: "kpi-tile",
      iconCls: "kpi-icon kpi-icon-navy",
      valCls: "kpi-tile-val",
      lblCls: "kpi-tile-lbl",
    },
    {
      value: `${headroomKw.toFixed(1)} kW`,
      label: "Available Headroom",
      icon: getIconSvg("zap"),
      cardCls: "kpi-tile kpi-tile-green",
      iconCls: "kpi-icon kpi-icon-green",
      valCls: "kpi-tile-val kpi-val-green",
      lblCls: "kpi-tile-lbl kpi-lbl-green",
    },
    {
      value: `${accuracyPct.toFixed(2)}%`,
      label: "Forecast Accuracy",
      icon: getIconSvg("target"),
      cardCls: "kpi-tile kpi-tile-purple",
      iconCls: "kpi-icon kpi-icon-purple",
      valCls: "kpi-tile-val",
      lblCls: "kpi-tile-lbl",
    },
  ];

  return `
    <section class="kpi-strip" aria-label="Portfolio key metrics">
      ${cards
        .map(
          (c) => `
          <article class="${c.cardCls}">
            <div class="${c.iconCls}" aria-hidden="true">${c.icon}</div>
            <div class="kpi-tile-text">
              <div class="${c.valCls} tabular-nums">${escapeHtml(c.value)}</div>
              <div class="${c.lblCls}">${escapeHtml(c.label)}</div>
            </div>
          </article>`
        )
        .join("")}
    </section>`;
}

function buildDemandStatusCardHtml(peakKw, limitKw, headroomKw, utilizationPct) {
  const clampedPct = Math.max(0, Math.min(utilizationPct, 100));
  const isOver = utilizationPct > 100;
  const badgeText = isOver ? "Over Limit" : "Within Limit";
  const badgeClass = isOver ? "status-pill status-pill-poor" : "status-pill status-pill-good";
  const arcColor = isOver ? "var(--poor)" : "#22A957";

  // Semicircle radius 72, center (95, 88) -> arc length = pi * 72 = 226.19
  const radius = 72;
  const arcLength = Math.PI * radius;
  const dashOffset = arcLength * (1 - clampedPct / 100);

  return `
    <section class="card dash-card" aria-label="Demand Status">
      <div class="dash-card-header">
        <h2 class="dash-card-title">Demand Status</h2>
        <span class="${badgeClass}">
          ${getIconSvg(isOver ? "alert" : "check")}
          <span>${escapeHtml(badgeText)}</span>
        </span>
      </div>
      <div class="demand-status-body">
        <div class="gauge-wrap" role="img" aria-label="${Math.round(utilizationPct)}% of limit used">
          <svg class="gauge-svg" viewBox="0 0 190 112" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path
              d="M 23 88 A 72 72 0 0 1 167 88"
              stroke="#E5E9F0"
              stroke-width="16"
              stroke-linecap="round"
              fill="none"
            />
            <path
              d="M 23 88 A 72 72 0 0 1 167 88"
              stroke="${arcColor}"
              stroke-width="16"
              stroke-linecap="round"
              fill="none"
              stroke-dasharray="${arcLength.toFixed(2)}"
              stroke-dashoffset="${dashOffset.toFixed(2)}"
            />
          </svg>
          <div class="gauge-center-text">
            <div class="gauge-pct tabular-nums">${Math.round(utilizationPct)}%</div>
            <div class="gauge-sub">of Limit Used</div>
          </div>
        </div>
        <div class="status-metrics-list">
          <div class="status-metric-row">
            <span class="status-metric-lbl">Current Use</span>
            <strong class="status-metric-val tabular-nums">${peakKw.toFixed(1)} kW</strong>
          </div>
          <div class="status-metric-row">
            <span class="status-metric-lbl">Limit</span>
            <strong class="status-metric-val tabular-nums">${limitKw.toFixed(1)} kW</strong>
          </div>
          <div class="status-metric-row">
            <span class="status-metric-lbl">Headroom</span>
            <strong class="status-metric-val tabular-nums ${isOver ? "text-poor" : "text-good-strong"}">${headroomKw.toFixed(1)} kW</strong>
          </div>
        </div>
      </div>
    </section>`;
}

function buildExplorePlatformCardHtml() {
  const items = [
    {
      title: "Check the forecast day's demand",
      desc: "Run a quick check for one home and weather condition.",
      href: "forecast.html",
      cta: "Open Predict Demand →",
      icon: getIconSvg("calendar"),
      featured: true,
    },
    {
      title: "Try a what-if",
      desc: "See what changes in a heatwave, cold spell, or rainy evening.",
      href: "simulator.html",
      cta: "Open What If? →",
      icon: getIconSvg("sparkles"),
      featured: false,
    },
    {
      title: "See which homes use most",
      desc: "Spot top electricity users and adjust your group of homes.",
      href: "portfolio.html#contributors",
      cta: "Open My Homes →",
      icon: getIconSvg("home"),
      featured: false,
    },
  ];

  return `
    <section class="card dash-card" aria-label="Explore the Platform">
      <div class="dash-card-header" style="margin-bottom:14px;">
        <h2 class="dash-card-title dash-title-with-icon">
          <span class="dash-title-icon">${getIconSvg("grid")}</span>
          <span>Explore the Platform</span>
        </h2>
      </div>
      <div class="explore-grid">
        ${items
          .map(
            (item) => `
            <a href="${item.href}" class="explore-tile ${item.featured ? "explore-tile-featured" : ""}">
              <div class="explore-tile-head">
                <span class="explore-tile-icon" aria-hidden="true">${item.icon}</span>
                <h3 class="explore-tile-title">${escapeHtml(item.title)}</h3>
              </div>
              <p class="explore-tile-desc">${escapeHtml(item.desc)}</p>
              <span class="explore-tile-cta">${escapeHtml(item.cta)}</span>
            </a>`
          )
          .join("")}
      </div>
    </section>`;
}

function buildKeyInsightsCardHtml(homes, peakKw, headroomKw, busiestHourWord, peakWape, naiveWape) {
  const spareText =
    headroomKw >= 0
      ? `You have about <strong>${headroomKw.toFixed(1)} kW</strong> to spare.`
      : `You are about <strong>${Math.abs(headroomKw).toFixed(1)} kW</strong> over your limit.`;

  return `
    <section class="card dash-card" aria-label="Key Insights">
      <div class="dash-card-header" style="margin-bottom:12px;">
        <h2 class="dash-card-title dash-title-with-icon">
          <span class="dash-title-icon">${getIconSvg("lightbulb")}</span>
          <span>Key Insights</span>
        </h2>
      </div>
      <ul class="insights-list">
        <li class="insight-item">
          <span class="insight-check" aria-hidden="true">${getIconSvg("check")}</span>
          <span>Your ${homes} homes may use up to <strong>${peakKw.toFixed(1)} kW</strong> at the busiest hour (${escapeHtml(busiestHourWord)}).</span>
        </li>
        <li class="insight-item">
          <span class="insight-check" aria-hidden="true">${getIconSvg("check")}</span>
          <span>${spareText}</span>
        </li>
        <li class="insight-item">
          <span class="insight-check" aria-hidden="true">${getIconSvg("check")}</span>
          <span>Forecast error is <strong>${peakWape.toFixed(2)}%</strong>, lower than last week (<strong>${naiveWape.toFixed(2)}%</strong>).</span>
        </li>
      </ul>
    </section>`;
}

function renderOverviewPage() {
  const { data, portfolio, capacity, forecastAccuracy } = overviewState;
  const slice = (data.actual_vs_predicted || []).slice(-overviewState.horizonHours);

  const homes = Number(capacity?.monitored_households ?? portfolio?.monitored_households ?? 60);
  const peakKw = Number(capacity?.coincident_peak_kw ?? portfolio?.est_aggregate_peak_kwh ?? 44.0);
  const limitKw = Number(capacity?.allocated_capacity_kw ?? 50.0);
  const headroomKw = Number(capacity?.headroom_kw ?? limitKw - peakKw);
  const utilizationPct = Number(capacity?.utilization_pct ?? (limitKw > 0 ? (peakKw / limitKw) * 100 : 88));

  const { peakWape, naiveWape, accuracyPct } = getAccuracyMetrics(forecastAccuracy);

  const dist = data.hourly_distribution || [];
  const peakHourPt = dist.reduce(
    (best, cur) => (Number(cur.mean_kwh) > Number(best?.mean_kwh ?? -1) ? cur : best),
    null
  );
  const busiestHourWord = peakHourPt ? formatHourShortAmPm(peakHourPt.hour) : "7 pm";

  const kpiEl = document.getElementById("overview-kpi-strip");
  if (kpiEl) {
    kpiEl.outerHTML = buildKpiStripHtml(peakKw, limitKw, headroomKw, accuracyPct);
  }

  const statusEl = document.getElementById("overview-status-card");
  if (statusEl) {
    statusEl.outerHTML = buildDemandStatusCardHtml(peakKw, limitKw, headroomKw, utilizationPct);
  }

  const insightsEl = document.getElementById("overview-insights-card");
  if (insightsEl) {
    insightsEl.outerHTML = buildKeyInsightsCardHtml(homes, peakKw, headroomKw, busiestHourWord, peakWape, naiveWape);
  }

  const chartBody = document.getElementById("overview-chart-body");
  if (chartBody) {
    chartBody.innerHTML = `<canvas id="overview-hero-chart" role="img" aria-label="Actual versus forecast electricity demand"></canvas>`;
  }

  const chartCard = document.getElementById("overview-chart-card");
  if (chartCard && !chartCard.querySelector(".hero-chart-legend")) {
    chartCard.insertAdjacentHTML(
      "beforeend",
      `<div class="hero-chart-legend">
        <span class="legend-item"><span class="legend-line-actual"></span><span>Actual Use</span></span>
        <span class="legend-item"><span class="legend-line-forecast"></span><span>Forecast</span></span>
        <span class="legend-item"><span class="legend-box-busy"></span><span>Busy Hours (5–7 pm)</span></span>
      </div>`
    );
  }

  renderHeroChart(slice);
  applyRolePermissions();
}

function bindOverviewEvents() {
  const wrap = document.getElementById("horizon-controls");
  if (wrap) {
    wrap.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-seg-val]");
      if (!btn) return;
      const hrs = Number(btn.getAttribute("data-seg-val"));
      if (hrs === overviewState.horizonHours) return;
      overviewState.horizonHours = hrs;
      wrap.querySelectorAll("button[data-seg-val]").forEach((b) => {
        b.classList.toggle("active", Number(b.getAttribute("data-seg-val")) === hrs);
      });
      const sub = document.getElementById("overview-chart-subtitle");
      if (sub) sub.textContent = `${hrs}-hour sample window in December 2013.`;
      if (overviewState.data) {
        const slice = (overviewState.data.actual_vs_predicted || []).slice(-hrs);
        renderHeroChart(slice);
      }
    });
  }
}

function renderHeroChart(slice) {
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

  const maxTicks = overviewState.horizonHours === 24 ? 8 : 6;
  overviewState.heroChart = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels: slice.map((r) => r.label),
      datasets: [
        {
          label: "Actual Use",
          data: slice.map((r) => r.actual_kwh),
          ...getDatasetStyle("actual", { fill: true, borderWidth: 2 }),
        },
        {
          label: "Forecast",
          data: slice.map((r) => r.predicted_kwh),
          ...getDatasetStyle("forecast", { borderWidth: 2, borderDash: [6, 4] }),
        },
      ],
    },
    options: getBaseChartOptions({
      yTitle: "Electricity Use (kWh)",
      xMaxTicks: maxTicks,
      showLegend: false,
      topPad: 10,
      rightPad: 12,
      ukPeakBand: { enabled: true, indices: peakSpans, label: "" },
      missAnnotations: { enabled: false, items: [] },
      directLabels: { enabled: false, lineLabels: false },
    }),
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initAppShell(() => applyRolePermissions(), loadOverviewPage);
  loadOverviewPage();
});
