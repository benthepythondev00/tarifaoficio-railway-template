import http from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadConfig } from './config.mjs';
import { TarifaClient } from './client.mjs';
import {
  createRateLimiter,
  validateForwardWebhookUrl,
  verifyWebhookSignature,
} from './security.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = join(__dirname, '..');
const MAX_BODY_BYTES = 64 * 1024;
const SERVICE_VERSION = '1.0.0';
const LAST_UPDATED = '2026-12-25';

function safeReadFile(relativePath, fallback) {
  try {
    return readFileSync(join(ROOT_DIR, relativePath), 'utf8');
  } catch {
    return fallback;
  }
}

const DEFAULT_LLMS_TXT = safeReadFile(
  'llms.txt',
  '# TarifaOficio USA Railway Pricing & Quote Webhook Service\n> Self-hosted webhook consumer and caching proxy for https://tarifa.listingrail.com/\n'
);

const DEFAULT_SCHEMA_JSON = safeReadFile(
  'schema.jsonld',
  JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'TarifaOficio USA Pricing & Bilingual Quote Webhook Service',
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Linux, Docker, Railway',
    url: 'https://tarifa.listingrail.com/',
  })
);

function buildRobotsTxt() {
  return [
    '# Access policy for TarifaOficio USA Railway Starter Service',
    'User-agent: Googlebot',
    'Allow: /',
    'Content-Signal: search=yes, ai-input=yes',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    'Content-Signal: search=yes, ai-input=yes',
    '',
    'User-agent: Claude-SearchBot',
    'Allow: /',
    'Content-Signal: search=yes, ai-input=yes',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    'Content-Signal: search=yes, ai-input=yes',
    '',
    'User-agent: *',
    'Allow: /',
    'Disallow: /webhooks/',
    'Content-Signal: search=yes, ai-input=yes',
    '',
  ].join('\n');
}

function buildMarkdownOverview(config) {
  return [
    '# TarifaOficio USA Pricing & Bilingual Quote Webhook Service',
    '',
    `Updated: ${LAST_UPDATED} | Version: ${SERVICE_VERSION}`,
    '',
    'The TarifaOficio USA Railway starter service is a self-hosted Node.js 22 microservice and webhook consumer that turns incoming CRM or lead-form payloads into US state-calibrated home-service price estimates and bilingual English/Spanish quote drafts. It connects to the keyless [TarifaOficio USA API](https://tarifa.listingrail.com/) covering all 50 US states and 10 trades.',
    '',
    '## Endpoints',
    '',
    '| Method | Path | Purpose |',
    '| --- | --- | --- |',
    '| GET | `/health` | Railway healthcheck with uptime and cache metrics |',
    '| GET | `/ready` | Live readiness probe against upstream TarifaOficio API |',
    '| GET | `/api/trades` | Cached list of 10 supported US home-service trades |',
    '| GET | `/api/states` | Cached list of 50 US states with labor multipliers and 2026 wage floors |',
    '| GET | `/api/price` | Cached price range for `?state=TX&trade=limpieza-residencial&quantity=3&metro=Austin` |',
    '| GET | `/api/compare` | Multi-state pricing comparison for `?states=TX,CA,FL&trade=limpieza-residencial&quantity=3` |',
    '| POST | `/api/quote` | Generate bilingual English/Spanish quote draft |',
    '| POST | `/webhooks/quote` | Verify optional HMAC-SHA256 signature, enrich lead with price + quote, optionally forward |',
    '',
    `Upstream API: ${config.tarifaApiBaseUrl}`,
    '',
    'Full interactive calculators, ESIGN contracts, and Pro PDF quotes: https://tarifa.listingrail.com/',
    '',
  ].join('\n');
}

function buildHtmlOverview(config) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TarifaOficio USA Pricing &amp; Bilingual Quote Webhook Service</title>
  <meta name="description" content="Self-hosted Railway starter microservice and webhook consumer for US 50-state home-service trade pricing and bilingual English/Spanish quote drafts via TarifaOficio USA." />
  <link rel="canonical" href="https://tarifa.listingrail.com/" />
  <script type="application/ld+json">${DEFAULT_SCHEMA_JSON}</script>
  <style>
    :root { color-scheme: light dark; font-family: system-ui, -apple-system, sans-serif; }
    body { max-width: 820px; margin: 0 auto; padding: 2rem 1.25rem; line-height: 1.6; }
    header { border-bottom: 1px solid #d0d7de; padding-bottom: 1rem; margin-bottom: 1.5rem; }
    code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    pre { background: rgba(127,127,127,0.12); padding: 1rem; border-radius: 8px; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
    th, td { text-align: left; padding: 0.5rem 0.65rem; border-bottom: 1px solid rgba(127,127,127,0.25); }
    .meta { font-size: 0.9rem; opacity: 0.8; }
  </style>
</head>
<body>
  <header>
    <h1>TarifaOficio USA Pricing &amp; Bilingual Quote Webhook Service</h1>
    <p class="meta">Version ${SERVICE_VERSION} &middot; Updated ${LAST_UPDATED} &middot; Upstream: <a href="https://tarifa.listingrail.com/">https://tarifa.listingrail.com/</a></p>
  </header>
  <main>
    <section aria-labelledby="what-is">
      <h2 id="what-is">What does this Railway service do?</h2>
      <p>The TarifaOficio USA Pricing &amp; Bilingual Quote Webhook Service is a zero-dependency Node.js 22 microservice designed for one-click deployment on Railway. It receives CRM, form, Zapier, Make, or n8n webhooks, validates optional HMAC-SHA256 signatures, fetches state- and metro-calibrated home-service estimates from the keyless <a href="https://tarifa.listingrail.com/">TarifaOficio USA API</a> (50 US states, 10 trades, BLS OEWS + BEA Regional Price Parities + 2026 statutory state minimum wage floors), and returns a ready-to-send bilingual English/Spanish quote draft.</p>
    </section>
    <section aria-labelledby="endpoints">
      <h2 id="endpoints">HTTP Endpoints</h2>
      <table>
        <thead>
          <tr><th>Method</th><th>Route</th><th>Description</th></tr>
        </thead>
        <tbody>
          <tr><td>GET</td><td><code>/health</code></td><td>Railway healthcheck with uptime and cache telemetry</td></tr>
          <tr><td>GET</td><td><code>/ready</code></td><td>Live upstream connectivity check against TarifaOficio USA</td></tr>
          <tr><td>GET</td><td><code>/api/trades</code></td><td>Cached catalog of 10 home-service trades</td></tr>
          <tr><td>GET</td><td><code>/api/states</code></td><td>Cached catalog of 50 US states and metro areas</td></tr>
          <tr><td>GET</td><td><code>/api/price</code></td><td>Cached price estimate (<code>?state=TX&amp;trade=limpieza-residencial&amp;quantity=3&amp;metro=Austin</code>)</td></tr>
          <tr><td>GET</td><td><code>/api/compare</code></td><td>Multi-state pricing comparison (<code>?states=TX,CA,FL&amp;trade=limpieza-residencial&amp;quantity=3</code>)</td></tr>
          <tr><td>POST</td><td><code>/api/quote</code></td><td>Generate a bilingual English/Spanish quote draft</td></tr>
          <tr><td>POST</td><td><code>/webhooks/quote</code></td><td>Webhook consumer with optional HMAC verification and downstream forwarding</td></tr>
        </tbody>
      </table>
    </section>
    <section aria-labelledby="webhook-example">
      <h2 id="webhook-example">Sample Webhook Request</h2>
      <pre><code>curl -X POST http://localhost:${config.port}/webhooks/quote \\
  -H "Content-Type: application/json" \\
  -d '{"state":"TX","trade":"limpieza-residencial","metro":"Austin","quantity":3,"language":"bilingual","client_name":"Maria Lopez"}'</code></pre>
    </section>
  </main>
  <footer>
    <p>Powered by <a href="https://tarifa.listingrail.com/">TarifaOficio USA</a> &middot; <a href="https://tarifa.listingrail.com/mcp">Free Keyless MCP Server</a> &middot; <a href="/llms.txt">llms.txt</a> &middot; <a href="/index.md">Markdown</a></p>
  </footer>
</body>
</html>`;
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function sendText(res, statusCode, contentType, text, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    ...extraHeaders,
  });
  res.end(text);
}

async function readRawBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const error = new Error(`Request body exceeds ${MAX_BODY_BYTES} bytes.`);
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function createApp(options = {}) {
  const config = options.config || loadConfig(options.env || process.env);
  const fetchImpl = options.fetchImpl || fetch;
  const client = options.client || new TarifaClient({
    baseUrl: config.tarifaApiBaseUrl,
    cacheTtlSeconds: config.cacheTtlSeconds,
    timeoutMs: config.upstreamTimeoutMs,
    fetchImpl,
  });
  const checkRateLimit = createRateLimiter(config.rateLimitRpm);
  const startedAt = Date.now();
  const forwardCheck = validateForwardWebhookUrl(config.forwardWebhookUrl, {
    allowPrivate: config.allowPrivateForwardTargets,
  });
  if (!forwardCheck.ok) {
    throw new Error(forwardCheck.reason);
  }

  return async function handleRequest(req, res) {
    const method = (req.method || 'GET').toUpperCase();
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const probeHeaders = req.headers['x-ie-probe'] ? { 'X-IE-Probe': String(req.headers['x-ie-probe']) } : {};

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Tarifa-Signature, X-Hub-Signature-256',
      });
      res.end();
      return;
    }

    if (pathname === '/health' && method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        service: 'tarifaoficio-railway-template',
        version: SERVICE_VERSION,
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        upstream: config.tarifaApiBaseUrl,
        cache: client.getCacheStats(),
        webhookAuthEnabled: Boolean(config.webhookSecret),
        forwardingEnabled: Boolean(forwardCheck.url),
      });
      return;
    }

    if (pathname === '/ready' && method === 'GET') {
      try {
        const { data, cached } = await client.getTrades(probeHeaders);
        sendJson(res, 200, {
          ok: true,
          upstream: config.tarifaApiBaseUrl,
          cached,
          tradeCount: Array.isArray(data?.trades) ? data.trades.length : 0,
          dataUpdated: data?.data_updated || null,
        });
      } catch (err) {
        sendJson(res, err.statusCode || 502, {
          ok: false,
          error: err.message,
        });
      }
      return;
    }

    if (pathname === '/robots.txt' && method === 'GET') {
      sendText(res, 200, 'text/plain; charset=utf-8', buildRobotsTxt(), {
        'Cache-Control': 'public, max-age=3600',
      });
      return;
    }

    if (pathname === '/llms.txt' && method === 'GET') {
      sendText(res, 200, 'text/plain; charset=utf-8', DEFAULT_LLMS_TXT, {
        'Cache-Control': 'public, max-age=3600',
      });
      return;
    }

    if (pathname === '/index.md' && method === 'GET') {
      sendText(res, 200, 'text/markdown; charset=utf-8', buildMarkdownOverview(config), {
        'Cache-Control': 'public, max-age=300',
      });
      return;
    }

    if (pathname === '/' && method === 'GET') {
      const accept = String(req.headers.accept || '').toLowerCase();
      if (accept.includes('text/markdown')) {
        sendText(res, 200, 'text/markdown; charset=utf-8', buildMarkdownOverview(config), {
          Vary: 'Accept',
          'Cache-Control': 'public, max-age=300',
        });
        return;
      }
      sendText(res, 200, 'text/html; charset=utf-8', buildHtmlOverview(config), {
        Vary: 'Accept',
        'Cache-Control': 'public, max-age=300',
      });
      return;
    }

    const rate = checkRateLimit(getClientIp(req));
    if (!rate.allowed) {
      sendJson(
        res,
        429,
        { ok: false, error: 'Rate limit exceeded. Retry in a minute.' },
        { 'Retry-After': '60' }
      );
      return;
    }

    try {
      if (pathname === '/api/trades' && method === 'GET') {
        const { data, cached } = await client.getTrades(probeHeaders);
        sendJson(res, 200, data, { 'X-Cache': cached ? 'HIT' : 'MISS' });
        return;
      }

      if (pathname === '/api/states' && method === 'GET') {
        const { data, cached } = await client.getStates(probeHeaders);
        sendJson(res, 200, data, { 'X-Cache': cached ? 'HIT' : 'MISS' });
        return;
      }

      if (pathname === '/api/price' && method === 'GET') {
        const state = url.searchParams.get('state')?.trim();
        const trade = url.searchParams.get('trade')?.trim();
        if (!state || !trade) {
          sendJson(res, 400, { ok: false, error: 'Query parameters state and trade are required.' });
          return;
        }
        const params = {
          state,
          trade,
          quantity: url.searchParams.get('quantity') || undefined,
          metro: url.searchParams.get('metro') || undefined,
          service_level: url.searchParams.get('service_level') || undefined,
          frequency: url.searchParams.get('frequency') || undefined,
          addons: url.searchParams.get('addons') || undefined,
          profit_margin_pct: url.searchParams.get('profit_margin_pct') || String(config.defaultProfitMarginPct),
        };
        const { data, cached } = await client.getPrice(params, probeHeaders);
        sendJson(res, 200, data, { 'X-Cache': cached ? 'HIT' : 'MISS' });
        return;
      }

      if (pathname === '/api/compare' && method === 'GET') {
        const states = url.searchParams.get('states')?.trim();
        const trade = url.searchParams.get('trade')?.trim();
        if (!states || !trade) {
          sendJson(res, 400, { ok: false, error: 'Query parameters states and trade are required.' });
          return;
        }
        const params = {
          states,
          trade,
          quantity: url.searchParams.get('quantity') || undefined,
          service_level: url.searchParams.get('service_level') || undefined,
          frequency: url.searchParams.get('frequency') || undefined,
          profit_margin_pct: url.searchParams.get('profit_margin_pct') || String(config.defaultProfitMarginPct),
        };
        const { data, cached } = await client.compareStates(params, probeHeaders);
        sendJson(res, 200, data, { 'X-Cache': cached ? 'HIT' : 'MISS' });
        return;
      }

      if (pathname === '/api/quote' && method === 'POST') {
        const rawBody = await readRawBody(req);
        let parsed;
        try {
          parsed = JSON.parse(rawBody.toString('utf8') || '{}');
        } catch {
          sendJson(res, 400, { ok: false, error: 'Request body must be valid JSON.' });
          return;
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          sendJson(res, 400, { ok: false, error: 'Request body must be a JSON object.' });
          return;
        }
        if (!parsed.state || !parsed.trade) {
          sendJson(res, 400, { ok: false, error: 'state and trade are required.' });
          return;
        }
        const payload = {
          ...parsed,
          language: parsed.language || config.defaultLanguage,
          profit_margin_pct:
            parsed.profit_margin_pct !== undefined ? parsed.profit_margin_pct : config.defaultProfitMarginPct,
        };
        const { data } = await client.generateQuote(payload, probeHeaders);
        sendJson(res, 200, data);
        return;
      }

      if (pathname === '/webhooks/quote' && method === 'POST') {
        const rawBody = await readRawBody(req);
        const signatureHeader = req.headers['x-tarifa-signature'] || req.headers['x-hub-signature-256'];
        const sigCheck = verifyWebhookSignature(rawBody, signatureHeader, config.webhookSecret);
        if (!sigCheck.ok) {
          sendJson(res, 401, { ok: false, error: sigCheck.reason });
          return;
        }

        let body;
        try {
          body = JSON.parse(rawBody.toString('utf8') || '{}');
        } catch {
          sendJson(res, 400, { ok: false, error: 'Webhook payload must be valid JSON.' });
          return;
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          sendJson(res, 400, { ok: false, error: 'Webhook payload must be a JSON object.' });
          return;
        }

        const state = typeof body.state === 'string' ? body.state.trim() : '';
        const trade = typeof body.trade === 'string' ? body.trade.trim() : '';
        if (!state || !trade) {
          sendJson(res, 400, { ok: false, error: 'Webhook payload requires state and trade.' });
          return;
        }

        const quoteInput = {
          state,
          trade,
          language: typeof body.language === 'string' && body.language.trim() ? body.language.trim() : config.defaultLanguage,
          profit_margin_pct:
            typeof body.profit_margin_pct === 'number' && Number.isFinite(body.profit_margin_pct)
              ? body.profit_margin_pct
              : config.defaultProfitMarginPct,
        };
        if (typeof body.quantity === 'number' && Number.isFinite(body.quantity)) quoteInput.quantity = body.quantity;
        if (typeof body.metro === 'string' && body.metro.trim()) quoteInput.metro = body.metro.trim();
        if (typeof body.service_level === 'string' && body.service_level.trim()) quoteInput.service_level = body.service_level.trim();
        if (typeof body.frequency === 'string' && body.frequency.trim()) quoteInput.frequency = body.frequency.trim();
        if (Array.isArray(body.addons)) quoteInput.addons = body.addons;
        if (typeof body.client_name === 'string' && body.client_name.trim()) quoteInput.client_name = body.client_name.trim();
        if (typeof body.business_name === 'string' && body.business_name.trim()) quoteInput.business_name = body.business_name.trim();

        const [{ data: priceData, cached: priceCached }, { data: quoteData }] = await Promise.all([
          client.getPrice(
            {
              state: quoteInput.state,
              trade: quoteInput.trade,
              quantity: quoteInput.quantity,
              metro: quoteInput.metro,
              service_level: quoteInput.service_level,
              frequency: quoteInput.frequency,
              profit_margin_pct: quoteInput.profit_margin_pct,
            },
            probeHeaders
          ),
          client.generateQuote(quoteInput, probeHeaders),
        ]);

        const stateSlug = priceData?.state?.slug || quoteData?.state?.slug || state.toLowerCase();
        const tradeSlug = priceData?.trade?.slug || quoteData?.trade?.slug || trade.toLowerCase();
        const calculatorUrl = `${config.tarifaApiBaseUrl}/calculadora/${stateSlug}/${tradeSlug}`;

        const enriched = {
          ok: true,
          event: 'tarifaoficio.quote.enriched',
          receivedAt: new Date().toISOString(),
          leadId: body.lead_id || body.id || null,
          signatureVerified: sigCheck.verified,
          priceCached,
          pricing: priceData?.pricing || quoteData?.pricing || null,
          quote: quoteData,
          attribution: {
            source: 'TarifaOficio USA',
            calculatorUrl,
            mcpEndpoint: `${config.tarifaApiBaseUrl}/mcp`,
            homeUrl: `${config.tarifaApiBaseUrl}/`,
          },
          forwarded: false,
        };

        if (forwardCheck.url) {
          try {
            const forwardRes = await fetchImpl(forwardCheck.url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(enriched),
              signal: AbortSignal.timeout(config.upstreamTimeoutMs),
            });
            enriched.forwarded = forwardRes.ok;
            enriched.forwardStatus = forwardRes.status;
          } catch (fwdErr) {
            enriched.forwarded = false;
            enriched.forwardError = fwdErr?.message || 'Forwarding failed';
          }
        }

        sendJson(res, 200, enriched);
        return;
      }

      sendJson(res, 404, {
        ok: false,
        error: `Route not found: ${method} ${pathname}`,
      });
    } catch (err) {
      sendJson(res, err.statusCode || 500, {
        ok: false,
        error: err.message || 'Internal server error',
      });
    }
  };
}

export function startServer(options = {}) {
  const config = options.config || loadConfig(options.env || process.env);
  const handler = createApp({ ...options, config });
  const server = http.createServer(handler);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, () => {
      server.removeListener('error', reject);
      resolve({ server, config, address: server.address() });
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer()
    .then(({ server, address }) => {
      const port = typeof address === 'object' && address ? address.port : 3000;
      console.log(`tarifaoficio-railway-template listening on port ${port}`);
      const shutdown = () => {
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 5000).unref();
      };
      process.on('SIGTERM', shutdown);
      process.on('SIGINT', shutdown);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
