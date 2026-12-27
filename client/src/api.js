// Thin wrapper over the REST API. Every failure becomes an ApiError with the HTTP status,
// the server's message, and any Retry-After, so the UI can explain what happened.

const TOKEN_KEY = 'krikbuzz.token';

export const tokenStore = {
  get() {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token) {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      // Private mode can refuse storage. The session then lasts until the page closes.
    }
  },
  clear() {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Nothing to clear.
    }
  },
};

export class ApiError extends Error {
  constructor(message, status, retryAfter = null, payload = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfter = retryAfter;
    this.payload = payload;
  }
}

async function request(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0);
  }

  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }

  if (!res.ok) {
    const retryHeader = Number(res.headers.get('Retry-After'));
    const retryAfter = retryHeader || data.retryAfter || null;
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status, retryAfter, data);
  }
  return data;
}

export const api = {
  match: (id) => request(`/api/matches/${id}`),
  chat: (id) => request(`/api/matches/${id}/chat`),
  sendChat: (id, text) => request(`/api/matches/${id}/chat`, { method: 'POST', body: { text } }),
  currentPredictions: (id) => request(`/api/matches/${id}/predictions/current`),
  predict: (id, innings, over, bucket) =>
    request(`/api/matches/${id}/predictions`, { method: 'POST', body: { innings, over, bucket } }),
  leaderboard: (id) => request(`/api/matches/${id}/leaderboard`),
  ask: (id, question) => request(`/api/matches/${id}/ask`, { method: 'POST', body: { question } }),
  simulate: (id, action) => request(`/api/matches/${id}/simulate`, { method: 'POST', body: { action } }),
  signup: (body) => request('/api/auth/signup', { method: 'POST', body }),
  login: (body) => request('/api/auth/login', { method: 'POST', body }),
  me: () => request('/api/auth/me'),
};
