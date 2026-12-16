export const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export const TOKEN_STORAGE_KEY = 'hookbench_token';

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function getPublicIngestOrigin() {
  if (API_BASE_URL) return API_BASE_URL;
  if (typeof window !== 'undefined') {
    if (window.location.port === '5173') {
      return `${window.location.protocol}//${window.location.hostname}:4000`;
    }
    return window.location.origin;
  }
  return 'http://localhost:4000';
}

export async function apiRequest(
  path,
  { method = 'GET', body, token = getStoredToken(), timeoutMs = 15000 } = {}
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await response.json().catch(() => null)
      : await response.text().catch(() => null);

    if (!response.ok) {
      const errObj = data?.error || {};
      throw new ApiError(
        response.status,
        errObj.code || 'HTTP_ERROR',
        errObj.message || `Request failed with status ${response.status}`,
        errObj.details || null
      );
    }

    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err?.name === 'AbortError') {
      throw new ApiError(408, 'REQUEST_TIMEOUT', 'Request timed out. Please try again.');
    }
    throw new ApiError(0, 'NETWORK_ERROR', err?.message || 'Unable to reach Hookbench API');
  } finally {
    clearTimeout(timer);
  }
}

export const authApi = {
  register: (payload) => apiRequest('/api/auth/register', { method: 'POST', body: payload, token: null }),
  login: (payload) => apiRequest('/api/auth/login', { method: 'POST', body: payload, token: null }),
  demo: () => apiRequest('/api/auth/demo', { method: 'POST', token: null }),
  me: (token) => apiRequest('/api/auth/me', { token }),
};

export const endpointsApi = {
  list: () => apiRequest('/api/endpoints'),
  create: (payload) => apiRequest('/api/endpoints', { method: 'POST', body: payload }),
  update: (id, payload) => apiRequest(`/api/endpoints/${id}`, { method: 'PATCH', body: payload }),
  remove: (id) => apiRequest(`/api/endpoints/${id}`, { method: 'DELETE' }),
  setBaseline: (id, eventId) =>
    apiRequest(`/api/endpoints/${id}/baseline`, { method: 'POST', body: { eventId } }),
  simulate: (id, payload) =>
    apiRequest(`/api/endpoints/${id}/simulate`, { method: 'POST', body: payload }),
  listEvents: (id, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        query.set(key, String(value));
      }
    });
    const qs = query.toString();
    return apiRequest(`/api/endpoints/${id}/events${qs ? `?${qs}` : ''}`);
  },
};

export const eventsApi = {
  getDetail: (eventId) => apiRequest(`/api/events/${eventId}`),
  remove: (eventId) => apiRequest(`/api/events/${eventId}`, { method: 'DELETE' }),
  replay: (eventId, payload) =>
    apiRequest(`/api/events/${eventId}/replay`, { method: 'POST', body: payload, timeoutMs: 12000 }),
};

export const analyticsApi = {
  overview: (endpointId = '') => {
    const qs = endpointId ? `?endpointId=${encodeURIComponent(endpointId)}` : '';
    return apiRequest(`/api/analytics/overview${qs}`);
  },
};
