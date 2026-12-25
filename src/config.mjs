const VALID_LANGUAGES = new Set(['bilingual', 'es', 'en']);

function parseBoundedInt(raw, fallback, min, max) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const parsed = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function normalizeBaseUrl(raw) {
  const value = (raw || 'https://tarifa.listingrail.com').trim().replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`Invalid TARIFA_API_BASE_URL: ${value}`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`TARIFA_API_BASE_URL must use http or https: ${value}`);
  }
  return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
}

export function loadConfig(env = process.env) {
  const defaultLanguageRaw = (env.DEFAULT_LANGUAGE || 'bilingual').trim().toLowerCase();
  const defaultLanguage = VALID_LANGUAGES.has(defaultLanguageRaw) ? defaultLanguageRaw : 'bilingual';

  return {
    port: parseBoundedInt(env.PORT, 3000, 0, 65535),
    host: (env.HOST || '0.0.0.0').trim() || '0.0.0.0',
    tarifaApiBaseUrl: normalizeBaseUrl(env.TARIFA_API_BASE_URL),
    defaultLanguage,
    defaultProfitMarginPct: parseBoundedInt(env.DEFAULT_PROFIT_MARGIN_PCT, 20, 0, 60),
    cacheTtlSeconds: parseBoundedInt(env.CACHE_TTL_SECONDS, 300, 0, 86400),
    webhookSecret: (env.WEBHOOK_SECRET || '').trim(),
    forwardWebhookUrl: (env.FORWARD_WEBHOOK_URL || '').trim(),
    upstreamTimeoutMs: parseBoundedInt(env.UPSTREAM_TIMEOUT_MS, 10000, 1000, 30000),
    rateLimitRpm: parseBoundedInt(env.RATE_LIMIT_RPM, 120, 10, 6000),
    allowPrivateForwardTargets: env.ALLOW_PRIVATE_FORWARD_TARGETS === '1',
  };
}
