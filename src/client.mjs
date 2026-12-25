const USER_AGENT = 'TarifaOficio-Railway-Template/1.0.0 (+https://tarifa.listingrail.com/)';

export class TarifaClient {
  constructor({ baseUrl, cacheTtlSeconds = 300, timeoutMs = 10000, fetchImpl = fetch }) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.cacheTtlMs = Math.max(0, cacheTtlSeconds) * 1000;
    this.timeoutMs = timeoutMs;
    this.fetchImpl = fetchImpl;
    this.cache = new Map();
    this.stats = { hits: 0, misses: 0, upstreamCalls: 0, errors: 0 };
  }

  getCacheStats() {
    return {
      entries: this.cache.size,
      ttlSeconds: Math.round(this.cacheTtlMs / 1000),
      ...this.stats,
    };
  }

  async _fetchJson(path, { method = 'GET', body = null, cacheKey = null, headers = {} } = {}) {
    const now = Date.now();
    if (cacheKey && this.cacheTtlMs > 0) {
      const cached = this.cache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        this.stats.hits += 1;
        return { data: cached.data, cached: true };
      }
      this.stats.misses += 1;
    }

    this.stats.upstreamCalls += 1;
    const requestHeaders = {
      Accept: 'application/json',
      'User-Agent': USER_AGENT,
      ...headers,
    };
    const init = {
      method,
      headers: requestHeaders,
      signal: AbortSignal.timeout(this.timeoutMs),
    };
    if (body !== null) {
      requestHeaders['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, init);
    } catch (err) {
      this.stats.errors += 1;
      const error = new Error(`Upstream TarifaOficio request failed: ${err?.message || 'network error'}`);
      error.statusCode = 502;
      throw error;
    }

    const text = await response.text();
    let payload;
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      this.stats.errors += 1;
      const error = new Error(`Upstream returned non-JSON response (HTTP ${response.status}).`);
      error.statusCode = 502;
      throw error;
    }

    if (!response.ok) {
      this.stats.errors += 1;
      const error = new Error(payload?.message || `Upstream TarifaOficio API returned HTTP ${response.status}.`);
      error.statusCode = response.status >= 400 && response.status < 500 ? response.status : 502;
      error.upstreamBody = payload;
      throw error;
    }

    if (cacheKey && this.cacheTtlMs > 0) {
      this.cache.set(cacheKey, { data: payload, expiresAt: now + this.cacheTtlMs });
      if (this.cache.size > 1000) {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey) this.cache.delete(oldestKey);
      }
    }

    return { data: payload, cached: false };
  }

  getTrades(extraHeaders = {}) {
    return this._fetchJson('/api/v1/trades', { cacheKey: 'trades', headers: extraHeaders });
  }

  getStates(extraHeaders = {}) {
    return this._fetchJson('/api/v1/states', { cacheKey: 'states', headers: extraHeaders });
  }

  getPrice(params, extraHeaders = {}) {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        qs.set(key, String(value).trim());
      }
    }
    const query = qs.toString();
    return this._fetchJson(`/api/v1/price?${query}`, {
      cacheKey: `price:${query}`,
      headers: extraHeaders,
    });
  }

  compareStates(params, extraHeaders = {}) {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        qs.set(key, String(value).trim());
      }
    }
    const query = qs.toString();
    return this._fetchJson(`/api/v1/compare?${query}`, {
      cacheKey: `compare:${query}`,
      headers: extraHeaders,
    });
  }

  generateQuote(payload, extraHeaders = {}) {
    return this._fetchJson('/api/v1/quote', {
      method: 'POST',
      body: payload,
      headers: extraHeaders,
    });
  }
}
