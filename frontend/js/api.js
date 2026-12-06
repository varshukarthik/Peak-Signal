/**
 * PeakSignal Frontend API Client
 * Module: js/api.js
 *
 * Centralizes ALL backend fetch() calls, AbortController timeouts,
 * role headers (X-User-Id / X-User-Role), and FastAPI error parsing.
 */

// Auto-select local backend on localhost, or production Render backend when deployed
const API_BASE_URL =
  window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost"
    ? "http://127.0.0.1:8000"
    : "https://peak-signal.onrender.com";

const PREDICTION_TIMEOUT_MS = 60000;
const DEFAULT_TIMEOUT_MS = 30000;

/**
 * Read active user identity & role from localStorage for API authorization headers.
 */
function getActiveActor() {
  const role = localStorage.getItem("peaksignal_role") || "planner";
  const userId = localStorage.getItem("peaksignal_user_id") || (role === "analyst" ? "2" : "1");
  return { userId, role };
}

/**
 * Extract a readable message from FastAPI HTTP or network/timeout errors.
 */
function extractApiError(err) {
  if (!err) return "An unexpected error occurred.";
  if (err.name === "AbortError") {
    return "Request timed out while waiting for the PeakSignal FastAPI server.";
  }
  if (err.status === 403) {
    return err.message || "Permission denied: analyst role is read-only. Switch to planner.";
  }
  return err.message || `Unable to reach PeakSignal API at ${API_BASE_URL}.`;
}

/**
 * Build a URL with query parameters, omitting null/undefined/empty values.
 */
function buildApiUrl(path, params) {
  const url = new URL(`${API_BASE_URL}${path}`);
  if (params) {
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== "") {
        url.searchParams.set(key, String(val));
      }
    });
  }
  return url.toString();
}

const _inFlightGets = new Map();
const _memoryGetCache = new Map();
const _API_CACHE_PREFIX = "ps_api_cache:";
const _API_CACHE_TTL_MS = 60000;

window.__PEAKSIGNAL_PERF__ = window.__PEAKSIGNAL_PERF__ || {
  requests: [],
  pageRenders: {},
};

function recordApiPerf(path, durationMs, source, serverMs = null) {
  try {
    window.__PEAKSIGNAL_PERF__.requests.push({
      path,
      durationMs: Math.round(durationMs * 10) / 10,
      source,
      serverMs: serverMs !== null ? Number(serverMs) : null,
      ts: Date.now(),
    });
    if (window.__PEAKSIGNAL_PERF__.requests.length > 100) {
      window.__PEAKSIGNAL_PERF__.requests.shift();
    }
  } catch (_) {}
}

function markPageRender(pageName) {
  try {
    const ms = Math.round(performance.now() * 10) / 10;
    window.__PEAKSIGNAL_PERF__.pageRenders[pageName] = ms;
  } catch (_) {}
}

function _clearApiGetCache() {
  _memoryGetCache.clear();
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(_API_CACHE_PREFIX)) sessionStorage.removeItem(k);
    }
  } catch (_) {}
}

function _readApiGetCache(cacheKey) {
  const mem = _memoryGetCache.get(cacheKey);
  if (mem && Date.now() < mem.expiresAt) return mem.data;
  if (mem) _memoryGetCache.delete(cacheKey);
  try {
    const raw = sessionStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() < parsed.expiresAt) {
      _memoryGetCache.set(cacheKey, parsed);
      return parsed.data;
    }
    sessionStorage.removeItem(cacheKey);
  } catch (_) {}
  return null;
}

function _writeApiGetCache(cacheKey, data) {
  const entry = { expiresAt: Date.now() + _API_CACHE_TTL_MS, data };
  _memoryGetCache.set(cacheKey, entry);
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify(entry));
  } catch (_) {}
}

/**
 * Execute a fetch() request with AbortController timeout, GET caching/dedup, and JSON error handling.
 */
async function apiRequest(path, options = {}) {
  const { method = "GET", params = null, body = null, timeoutMs = DEFAULT_TIMEOUT_MS, noCache = false } = options;
  const upperMethod = String(method).toUpperCase();
  const fullUrl = buildApiUrl(path, params);

  if (upperMethod !== "GET") {
    _clearApiGetCache();
  } else if (!noCache) {
    const cacheKey = `${_API_CACHE_PREFIX}${fullUrl}`;
    const cached = _readApiGetCache(cacheKey);
    if (cached !== null) {
      recordApiPerf(path, 0, "cache");
      return cached;
    }
    if (_inFlightGets.has(cacheKey)) return _inFlightGets.get(cacheKey);
  }

  const execFetch = async () => {
    const t0 = performance.now();
    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), timeoutMs);
    const actor = getActiveActor();

    const headers = {
      "Content-Type": "application/json",
      "X-User-Id": actor.userId,
      "X-User-Role": actor.role,
    };

    try {
      const response = await fetch(fullUrl, {
        method: upperMethod,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const text = await response.text();
      const data = text ? JSON.parse(text) : null;
      const serverMs = response.headers.get("X-Process-Time-Ms");
      recordApiPerf(path, performance.now() - t0, "network", serverMs);

      if (!response.ok) {
        let detail = `API error (${response.status}): ${response.statusText}`;
        if (data && typeof data.detail === "string") {
          detail = data.detail;
        } else if (data && Array.isArray(data.detail)) {
          detail = data.detail.map((d) => `${(d.loc || []).join(".")}: ${d.msg}`).join("; ");
        }
        const err = new Error(detail);
        err.status = response.status;
        throw err;
      }
      if (upperMethod === "GET" && !noCache) {
        _writeApiGetCache(`${_API_CACHE_PREFIX}${fullUrl}`, data);
      }
      return data;
    } finally {
      clearTimeout(timerId);
    }
  };

  if (upperMethod === "GET" && !noCache) {
    const cacheKey = `${_API_CACHE_PREFIX}${fullUrl}`;
    const promise = execFetch().finally(() => _inFlightGets.delete(cacheKey));
    _inFlightGets.set(cacheKey, promise);
    return promise;
  }
  return execFetch();
}

/* ---------------- Health & Model Info ---------------- */
async function getHealth() {
  return apiRequest("/api/status");
}

async function getModelInfo() {
  return apiRequest("/model-info");
}

/* ---------------- Predictions & Presets ---------------- */
async function predictDemand(payload, options = {}) {
  const { saveHistory = true, source = "live_forecast" } = options;
  return apiRequest("/predict", {
    method: "POST",
    params: { save_history: saveHistory, source },
    body: payload,
    timeoutMs: PREDICTION_TIMEOUT_MS,
  });
}

async function predictBatch(records) {
  return apiRequest("/predict/batch", {
    method: "POST",
    body: { records },
    timeoutMs: PREDICTION_TIMEOUT_MS,
  });
}

async function getSamplePresets() {
  const data = await apiRequest("/analytics/presets");
  return data.presets || [];
}

/* ---------------- Historical Analytics ---------------- */
async function getDashboardSummary(portfolioId = null) {
  return apiRequest("/api/dashboard/summary", {
    params: portfolioId ? { portfolio_id: portfolioId } : null,
  });
}

async function getOverviewAnalytics() {
  return apiRequest("/analytics/overview");
}

async function getExplorerAnalytics(params) {
  return apiRequest("/analytics/explorer", { params });
}

async function getPeakLoadAnalytics(params) {
  return apiRequest("/analytics/peak-load", { params });
}

async function getModelInsights() {
  return apiRequest("/analytics/model-insights");
}

/* ---------------- Prediction History CRUD ---------------- */
async function getPredictionHistory(params) {
  return apiRequest("/predictions/history", { params });
}

async function updatePredictionActual(id, actualKwh) {
  return apiRequest(`/predictions/history/${id}/actual`, {
    method: "PATCH",
    body: { actual_kwh: actualKwh },
  });
}

async function deletePredictionRecord(id) {
  return apiRequest(`/predictions/history/${id}`, { method: "DELETE" });
}

async function restorePredictionRecord(id) {
  return apiRequest(`/predictions/history/${id}/restore`, { method: "POST" });
}

async function clearPredictionHistory() {
  return apiRequest("/predictions/history", { method: "DELETE" });
}

async function restorePredictionBatch(batchId) {
  return apiRequest("/predictions/history/restore-batch", {
    method: "POST",
    body: { batch_id: batchId },
  });
}

/* ---------------- Portfolio & Capacity ---------------- */
async function getPortfolio() {
  return apiRequest("/api/portfolio");
}

async function getAllPortfolios() {
  return apiRequest("/api/portfolios");
}

async function createHousehold(payload) {
  return apiRequest("/api/portfolio/households", {
    method: "POST",
    body: payload,
  });
}

async function activatePortfolio(id) {
  return apiRequest(`/api/portfolios/${id}/activate`, { method: "POST" });
}

async function deletePortfolio(id) {
  return apiRequest(`/api/portfolios/${id}`, { method: "DELETE" });
}

async function restorePortfolio(id) {
  return apiRequest(`/api/portfolios/${id}/restore`, { method: "POST" });
}

async function restoreScenarioRun(id) {
  return apiRequest(`/api/scenarios/history/${id}/restore`, { method: "POST" });
}

async function getRecentlyDeleted(limit = 20) {
  return apiRequest(`/api/deleted?limit=${encodeURIComponent(limit)}`);
}

async function getAvailableHouseholds() {
  return apiRequest("/api/portfolio/available-households");
}

async function savePortfolio(name, householdCount, existingId, householdIds, allocatedCapacityKw) {
  const payload = {
    portfolio_name: name,
    household_count: householdCount !== undefined ? householdCount : (householdIds ? householdIds.length : 180),
    household_ids: householdIds || undefined,
    allocated_capacity_kw: allocatedCapacityKw !== undefined ? allocatedCapacityKw : 50.0,
  };
  if (existingId) {
    return apiRequest(`/api/portfolio/${existingId}`, { method: "PUT", body: payload });
  }
  return apiRequest("/api/portfolio", { method: "POST", body: payload });
}

async function getPortfolioInsights() {
  return apiRequest("/api/portfolio/insights");
}

async function getCapacityAdequacy(portfolioId) {
  return apiRequest("/api/portfolio/capacity", {
    params: portfolioId ? { portfolio_id: portfolioId } : null,
  });
}

async function getPeakContributors(portfolioId, limit = 15) {
  return apiRequest("/api/portfolio/peak-contributors", {
    params: { portfolio_id: portfolioId || undefined, limit },
  });
}

async function getHouseholdDemandProfile(householdId, portfolioId) {
  return apiRequest(`/api/portfolio/households/${encodeURIComponent(householdId)}/profile`, {
    params: portfolioId ? { portfolio_id: portfolioId } : null,
  });
}

async function getCapacityPlanningReport(portfolioId) {
  return apiRequest("/api/reports/capacity-plan", {
    params: portfolioId ? { portfolio_id: portfolioId } : null,
  });
}

/* ---------------- Scenarios ---------------- */
async function runScenario(req) {
  return apiRequest("/api/scenarios/run", {
    method: "POST",
    body: req,
    timeoutMs: PREDICTION_TIMEOUT_MS,
  });
}

async function getScenarioHistory(limit = 50, offset = 0) {
  return apiRequest("/api/scenarios/history", { params: { limit, offset } });
}

async function deleteScenarioRun(id) {
  return apiRequest(`/api/scenarios/history/${id}`, { method: "DELETE" });
}
