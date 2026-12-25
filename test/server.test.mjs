import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer } from '../src/server.mjs';
import { computeWebhookSignature, validateForwardWebhookUrl } from '../src/security.mjs';

function makeMockUpstream() {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    let body = '';
    for await (const chunk of req) body += chunk;
    calls.push({ method: req.method, path: url.pathname, search: url.search, body });

    res.setHeader('Content-Type', 'application/json');
    if (url.pathname === '/api/v1/trades') {
      res.end(JSON.stringify({
        source: 'TarifaOficio USA',
        data_updated: '2026-11-28',
        trades: [{ slug: 'limpieza-residencial', name_es: 'Limpieza de Casas', name_en: 'Residential House Cleaning' }],
      }));
      return;
    }
    if (url.pathname === '/api/v1/states') {
      res.end(JSON.stringify({
        source: 'TarifaOficio USA',
        data_updated: '2026-11-28',
        states: [{ slug: 'texas', abbr: 'TX', name_es: 'Texas', name_en: 'Texas' }],
      }));
      return;
    }
    if (url.pathname === '/api/v1/price') {
      res.end(JSON.stringify({
        state: { slug: 'texas', abbr: 'TX', name_es: 'Texas', name_en: 'Texas' },
        trade: { slug: 'limpieza-residencial', name_es: 'Limpieza de Casas', name_en: 'Residential House Cleaning' },
        pricing: { recommended_low_usd: 250, recommended_mid_usd: 285, recommended_high_usd: 330 },
      }));
      return;
    }
    if (url.pathname === '/api/v1/compare') {
      res.end(JSON.stringify({
        trade: { slug: 'limpieza-residencial' },
        states: [
          { state_slug: 'texas', abbr: 'TX', recommended_mid_usd: 265 },
          { state_slug: 'california', abbr: 'CA', recommended_mid_usd: 360 },
        ],
      }));
      return;
    }
    if (url.pathname === '/api/v1/quote' && req.method === 'POST') {
      const parsed = JSON.parse(body || '{}');
      res.end(JSON.stringify({
        state: { slug: 'texas', abbr: 'TX' },
        trade: { slug: 'limpieza-residencial' },
        language: parsed.language || 'bilingual',
        pricing: { recommended_low_usd: 250, recommended_mid_usd: 285, recommended_high_usd: 330 },
        quote_text: 'Cotizacion / Quote for Maria Lopez: $285 USD',
      }));
      return;
    }
    if (url.pathname === '/downstream-hook' && req.method === 'POST') {
      res.end(JSON.stringify({ received: true }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ ok: false, error: 'not found' }));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}`, calls });
    });
  });
}

test('health, ready, HTML/Markdown negotiation, llms.txt, robots.txt, and 404 work', async () => {
  const upstream = await makeMockUpstream();
  const app = await startServer({
    env: {
      PORT: '0',
      HOST: '127.0.0.1',
      TARIFA_API_BASE_URL: upstream.baseUrl,
      CACHE_TTL_SECONDS: '60',
    },
  });
  const base = `http://127.0.0.1:${app.address.port}`;

  try {
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    const healthJson = await health.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.service, 'tarifaoficio-railway-template');

    const ready = await fetch(`${base}/ready`);
    assert.equal(ready.status, 200);
    const readyJson = await ready.json();
    assert.equal(readyJson.ok, true);
    assert.equal(readyJson.tradeCount, 1);

    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type') || '', /text\/html/);
    assert.equal(htmlRes.headers.get('vary'), 'Accept');
    const html = await htmlRes.text();
    assert.match(html, /application\/ld\+json/);
    assert.match(html, /https:\/\/tarifa\.listingrail\.com\//);

    const mdRes = await fetch(`${base}/`, { headers: { Accept: 'text/markdown' } });
    assert.equal(mdRes.status, 200);
    assert.match(mdRes.headers.get('content-type') || '', /text\/markdown/);
    assert.equal(mdRes.headers.get('vary'), 'Accept');

    const indexMd = await fetch(`${base}/index.md`);
    assert.equal(indexMd.status, 200);
    assert.match(await indexMd.text(), /TarifaOficio USA/);

    const llms = await fetch(`${base}/llms.txt`);
    assert.equal(llms.status, 200);
    assert.match(await llms.text(), /https:\/\/tarifa\.listingrail\.com\//);

    const robots = await fetch(`${base}/robots.txt`);
    assert.equal(robots.status, 200);
    const robotsText = await robots.text();
    assert.match(robotsText, /OAI-SearchBot/);
    assert.match(robotsText, /Content-Signal:/);

    const missing = await fetch(`${base}/does-not-exist`);
    assert.equal(missing.status, 404);
  } finally {
    await new Promise((r) => app.server.close(r));
    await new Promise((r) => upstream.server.close(r));
  }
});

test('price endpoint caches responses and compare endpoint returns multi-state data', async () => {
  const upstream = await makeMockUpstream();
  const app = await startServer({
    env: {
      PORT: '0',
      HOST: '127.0.0.1',
      TARIFA_API_BASE_URL: upstream.baseUrl,
      CACHE_TTL_SECONDS: '300',
    },
  });
  const base = `http://127.0.0.1:${app.address.port}`;

  try {
    const first = await fetch(`${base}/api/price?state=TX&trade=limpieza-residencial&quantity=3&metro=Austin`);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('x-cache'), 'MISS');
    const firstJson = await first.json();
    assert.equal(firstJson.pricing.recommended_mid_usd, 285);

    const second = await fetch(`${base}/api/price?state=TX&trade=limpieza-residencial&quantity=3&metro=Austin`);
    assert.equal(second.status, 200);
    assert.equal(second.headers.get('x-cache'), 'HIT');

    const priceCalls = upstream.calls.filter((c) => c.path === '/api/v1/price');
    assert.equal(priceCalls.length, 1);

    const compare = await fetch(`${base}/api/compare?states=TX,CA&trade=limpieza-residencial&quantity=3`);
    assert.equal(compare.status, 200);
    const compareJson = await compare.json();
    assert.equal(compareJson.states.length, 2);
  } finally {
    await new Promise((r) => app.server.close(r));
    await new Promise((r) => upstream.server.close(r));
  }
});

test('webhook verifies HMAC-SHA256 signature, enriches quote, and forwards downstream', async () => {
  const upstream = await makeMockUpstream();
  const secret = 'test-webhook-secret-123';
  const app = await startServer({
    env: {
      PORT: '0',
      HOST: '127.0.0.1',
      TARIFA_API_BASE_URL: upstream.baseUrl,
      WEBHOOK_SECRET: secret,
      FORWARD_WEBHOOK_URL: `${upstream.baseUrl}/downstream-hook`,
      ALLOW_PRIVATE_FORWARD_TARGETS: '1',
    },
  });
  const base = `http://127.0.0.1:${app.address.port}`;

  try {
    const payloadStr = JSON.stringify({
      lead_id: 'lead_42',
      state: 'TX',
      trade: 'limpieza-residencial',
      metro: 'Austin',
      quantity: 3,
      client_name: 'Maria Lopez',
    });

    const unsigned = await fetch(`${base}/webhooks/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payloadStr,
    });
    assert.equal(unsigned.status, 401);

    const sig = computeWebhookSignature(Buffer.from(payloadStr, 'utf8'), secret);
    const signed = await fetch(`${base}/webhooks/quote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tarifa-Signature': sig,
      },
      body: payloadStr,
    });
    assert.equal(signed.status, 200);
    const data = await signed.json();
    assert.equal(data.ok, true);
    assert.equal(data.signatureVerified, true);
    assert.equal(data.leadId, 'lead_42');
    assert.equal(data.pricing.recommended_mid_usd, 285);
    assert.equal(data.forwarded, true);
    assert.equal(data.forwardStatus, 200);
    assert.equal(data.attribution.calculatorUrl, `${upstream.baseUrl}/calculadora/texas/limpieza-residencial`);

    const forwardedCalls = upstream.calls.filter((c) => c.path === '/downstream-hook');
    assert.equal(forwardedCalls.length, 1);
  } finally {
    await new Promise((r) => app.server.close(r));
    await new Promise((r) => upstream.server.close(r));
  }
});

test('SSRF guard blocks loopback and private FORWARD_WEBHOOK_URL by default', () => {
  assert.equal(validateForwardWebhookUrl('http://127.0.0.1:8080/hook').ok, false);
  assert.equal(validateForwardWebhookUrl('https://169.254.169.254/latest/meta-data/').ok, false);
  assert.equal(validateForwardWebhookUrl('https://10.0.0.5/hook').ok, false);
  assert.equal(validateForwardWebhookUrl('https://localhost/hook').ok, false);
  assert.equal(validateForwardWebhookUrl('https://hooks.example.com/tarifa').ok, true);
});
