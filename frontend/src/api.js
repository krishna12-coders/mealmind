const LIVE_BACKEND_API = 'https://mealmind-api-xmp7.onrender.com/api';

export function getApiBaseUrl() {
  const saved = typeof window !== 'undefined' ? localStorage.getItem('mealmind_api_base') : '';
  if (saved && saved.trim()) {
    const clean = saved.trim().replace(/\/+$/, '');
    return clean.endsWith('/api') ? clean : `${clean}/api`;
  }
  if (import.meta.env.VITE_API_BASE_URL) {
    const envUrl = String(import.meta.env.VITE_API_BASE_URL).trim().replace(/\/+$/, '');
    return envUrl.endsWith('/api') ? envUrl : `${envUrl}/api`;
  }
  const isNative = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());
  const isLocalBrowser =
    typeof window !== 'undefined' &&
    !isNative &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  return isLocalBrowser ? '/api' : LIVE_BACKEND_API;
}

export function setApiBaseUrl(url) {
  if (typeof window === 'undefined') return;
  if (!url || !url.trim()) {
    localStorage.removeItem('mealmind_api_base');
  } else {
    localStorage.setItem('mealmind_api_base', url.trim());
  }
}

async function request(path, options = {}) {
  const res = await fetch(`${getApiBaseUrl()}${path}`, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data;
}

function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export const api = {
  // Core dashboard & timelines
  getDashboard: (branchId) => request(`/dashboard${buildQuery({ branch_id: branchId })}`),
  getTimelines: () => request('/timelines'),
  updateTimelines: (timelines) =>
    request('/timelines', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timelines }),
    }),
  getPreviousDay: (targetDate, branchId) =>
    request(`/previous-day${buildQuery({ target_date: targetDate, branch_id: branchId })}`),
  getPublicApis: () => request('/public-apis'),
  resetSampleData: () => request('/data/reset-sample', { method: 'POST' }),
  get exportCsvUrl() {
    return `${getApiBaseUrl()}/data/export`;
  },
  getWeather: (targetDate, city) =>
    request(`/weather${buildQuery({ target_date: targetDate, city: city || 'Mumbai' })}`),

  // Forecasting & preparation
  generateForecast: (payload) =>
    request('/forecast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getHourlyForecast: ({ targetDate, branchId = 1, city, mealPeriod } = {}) =>
    request(
      `/forecast/hourly${buildQuery({
        target_date: targetDate,
        branch_id: branchId,
        city,
        meal_period: mealPeriod,
      })}`
    ),
  approvePreparation: (payload) =>
    request('/preparation/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getPrepDecisions: (payload) =>
    request('/prep-decisions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Sales & actuals
  recordActuals: (entries) =>
    request('/actuals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entries }),
    }),
  uploadCsv: (file, branchId = 1, mode = 'merge') => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('mode', mode);
    return request(`/sales/upload${buildQuery({ branch_id: branchId })}`, {
      method: 'POST',
      body: formData,
    });
  },
  getAutoBufferReport: (branchId = 1) =>
    request(`/auto-buffer/report${buildQuery({ branch_id: branchId })}`),
  runAutoBuffer: (branchId = 1) =>
    request(`/auto-buffer/run${buildQuery({ branch_id: branchId })}`, { method: 'POST' }),
  getShopHours: (branchId = 1) =>
    request(`/shop-hours${buildQuery({ branch_id: branchId })}`),
  saveShopHours: (payload) =>
    request('/shop-hours', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getPostCloseReport: (branchId = 1, force = false) =>
    request(`/post-close-report${buildQuery({ branch_id: branchId, force })}`),
  getRecentSales: (limit = 50, dateFilter = '', branchId) =>
    request(
      `/sales/recent${buildQuery({
        limit,
        date_filter: dateFilter || undefined,
        branch_id: branchId,
      })}`
    ),
  deleteSalesRecord: (date, timeline, itemName, branchId) =>
    request(
      `/sales/record${buildQuery({
        date,
        timeline,
        item_name: itemName,
        branch_id: branchId,
      })}`,
      { method: 'DELETE' }
    ),

  // Model training & evaluation
  trainModel: (branchId, stockoutAware = true) =>
    request(`/model/train${buildQuery({ branch_id: branchId, stockout_aware: stockoutAware })}`, {
      method: 'POST',
    }),
  getModelEvaluation: ({ branchId, stockoutAware = true, testRatio = 0.2 } = {}) =>
    request(
      `/model/evaluation${buildQuery({
        branch_id: branchId,
        stockout_aware: stockoutAware,
        test_ratio: testRatio,
      })}`
    ),

  // Seasonal & climate intelligence
  getSeasonalSuggestions: (targetDate, temperature = 28, precipitation = 0) =>
    request(
      `/seasonal-suggestions${buildQuery({
        target_date: targetDate,
        temperature,
        precipitation,
      })}`
    ),
  getSeasonalIntelligence: ({ targetDate, branchId } = {}) =>
    request(`/seasonal-intelligence${buildQuery({ target_date: targetDate, branch_id: branchId })}`),
  getWeatherSignals: ({
    targetDate,
    branchId,
    city,
    temperature,
    precipitation,
    cloudCover,
  } = {}) =>
    request(
      `/weather/signals${buildQuery({
        target_date: targetDate,
        branch_id: branchId,
        city,
        temperature,
        precipitation,
        cloud_cover: cloudCover,
      })}`
    ),

  // Inventory, recipes, wastage & stockouts
  getInventoryStock: (branchId) =>
    request(`/inventory/stock${buildQuery({ branch_id: branchId })}`),
  saveInventoryStock: (branchId, items) =>
    request('/inventory/stock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branch_id: branchId, items }),
    }),
  getRecipes: (branchId, itemName) =>
    request(`/inventory/recipes${buildQuery({ branch_id: branchId, item_name: itemName })}`),
  saveRecipes: (branchId, recipes) =>
    request('/inventory/recipes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branch_id: branchId, recipes }),
    }),
  getInventoryAlerts: ({ targetDate, branchId = 1, city } = {}) =>
    request(
      `/inventory/alerts${buildQuery({
        target_date: targetDate,
        branch_id: branchId,
        city,
      })}`
    ),
  getWastageAnalytics: ({ targetDate, branchId, city } = {}) =>
    request(
      `/analytics/wastage${buildQuery({
        target_date: targetDate,
        branch_id: branchId,
        city,
      })}`
    ),
  getStockoutAnalytics: ({ targetDate, branchId, city } = {}) =>
    request(
      `/analytics/stockouts${buildQuery({
        target_date: targetDate,
        branch_id: branchId,
        city,
      })}`
    ),

  // Combos, multi-branch, anomalies & menu optimizer
  getCombos: ({ branchId, minCorr = 0.25 } = {}) =>
    request(`/analytics/combos${buildQuery({ branch_id: branchId, min_corr: minCorr })}`),
  getMultiBranchAnalytics: () => request('/analytics/multi-branch'),
  getAnomalies: ({ branchId, zThreshold = 2.2, limit = 30 } = {}) =>
    request(
      `/analytics/anomalies${buildQuery({
        branch_id: branchId,
        z_threshold: zThreshold,
        limit,
      })}`
    ),
  getMenuOptimizer: (branchId) =>
    request(`/analytics/menu-optimizer${buildQuery({ branch_id: branchId })}`),

  // Branches, menu items & events
  getBranches: (activeOnly = false) =>
    request(`/branches${buildQuery({ active_only: activeOnly })}`),
  saveBranch: (payload) =>
    request('/branches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getMenuItems: (branchId, activeOnly = false) =>
    request(`/menu-items${buildQuery({ branch_id: branchId, active_only: activeOnly })}`),
  saveMenuItems: (branchId, items) =>
    request('/menu-items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branch_id: branchId, items }),
    }),
  getEvents: ({ branchId, startDate, endDate } = {}) =>
    request(
      `/events${buildQuery({
        branch_id: branchId,
        start_date: startDate,
        end_date: endDate,
      })}`
    ),
  saveEvents: (branchId, events) =>
    request('/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branch_id: branchId, events }),
    }),
  deleteEvent: (eventId) => request(`/events/${eventId}`, { method: 'DELETE' }),

  // Handover & grocery list
  getHandovers: (limit = 20) => request(`/handover?limit=${limit}`),
  createHandover: (payload) =>
    request('/handover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getGroceryList: (payload) =>
    request('/grocery-list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  saveGroceryList: (payload) =>
    request('/grocery-list/saved', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // MealMind AI Copilot
  askCopilot: ({ question, branchId = 1, targetDate, city, confirmAction = false }) =>
    request('/copilot/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        branch_id: branchId,
        target_date: targetDate || undefined,
        city: city || undefined,
        confirm_action: confirmAction,
      }),
    }),
};
