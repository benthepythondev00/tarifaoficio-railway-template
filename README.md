# TarifaOficio USA Pricing & Bilingual Quote Webhook Service (Railway Template)

[![MIT License](https://img.shields.io/badge/license-MIT-245383)](LICENSE)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-26755d)
![Zero Dependencies](https://img.shields.io/badge/runtime%20deps-0-1f6feb)

**Updated:** 2026-12-25 | **Publisher:** [TarifaOficio USA](https://tarifa.listingrail.com/)

The TarifaOficio USA Railway template is a zero-dependency Node.js 22 microservice and webhook consumer that converts incoming CRM, lead-form, Zapier, Make, or n8n webhooks into state-calibrated US home-service price ranges and bilingual English/Spanish quote drafts. It connects directly to the keyless [TarifaOficio USA API](https://tarifa.listingrail.com/) covering all 50 US states and 10 residential trades.

## What problem does this Railway starter solve?

Home-service agencies, bilingual contractor CRMs, and automation builders need instant job pricing when a new lead submits a web form or SMS inquiry. Hardcoding flat national rates produces quotes that underprice high-wage metros like Austin, San Francisco, or New York and overprice lower-cost markets. This template deploys a lightweight HTTP service on Railway with built-in TTL caching, optional HMAC-SHA256 webhook signature verification, SSRF-checked downstream forwarding, and automatic links to the matching interactive calculator and Pro PDF workflow on [TarifaOficio USA](https://tarifa.listingrail.com/).

Pricing estimates come from TarifaOficio USA's methodology combining Bureau of Labor Statistics (BLS OEWS) wage benchmarks, Bureau of Economic Analysis (BEA) Regional Price Parities, and 2026 statutory state minimum wage floors across 50 US states and 10 trades (residential cleaning, painting, plumbing, electrical, HVAC, landscaping, roofing, flooring, handyman, and pressure washing).

## One-click deployment on Railway

This repository ships with both `railway.json` and a minimal `node:22-alpine` `Dockerfile` (non-root user, `/health` healthcheck, graceful `SIGTERM` shutdown, zero npm runtime dependencies).

1. Open [Railway Templates](https://railway.com/templates) or create a new project from `https://github.com/benthepythondev00/tarifaoficio-railway-template`.
2. Railway detects `railway.json` and builds the container in seconds.
3. Keep the default environment variables to run immediately without an API key, or optionally add `WEBHOOK_SECRET` and `FORWARD_WEBHOOK_URL` to authenticate incoming leads and push enriched quotes into Slack, Discord, HubSpot, Make, or n8n.
4. Confirm the service is healthy at `GET /health` and `GET /ready`.

## HTTP Endpoints

| Method | Path | Purpose | Caching |
| --- | --- | --- | --- |
| `GET` | `/health` | Railway healthcheck with uptime, cache hit/miss stats, and auth status | No store |
| `GET` | `/ready` | Live upstream probe against `https://tarifa.listingrail.com/api/v1/trades` | Uses cache |
| `GET` | `/api/trades` | List all 10 supported US home-service trades | TTL cached |
| `GET` | `/api/states` | List all 50 US states with labor multipliers, sales tax, and 2026 wage floors | TTL cached |
| `GET` | `/api/price` | Estimate low/mid/high USD pricing (`?state=TX&trade=limpieza-residencial&quantity=3&metro=Austin`) | TTL cached |
| `GET` | `/api/compare` | Compare one job across states (`?states=TX,CA,FL&trade=limpieza-residencial&quantity=3`) | TTL cached |
| `POST` | `/api/quote` | Generate a bilingual (`bilingual`), Spanish (`es`), or English (`en`) quote draft | No store |
| `POST` | `/webhooks/quote` | Verify optional HMAC-SHA256 signature, enrich lead with price + quote, and optionally forward | Price cached |
| `GET` | `/llms.txt` | Machine-readable endpoint and resource guide | 1 hour |
| `GET` | `/index.md` | Plain Markdown service overview (also served via `Accept: text/markdown` on `/`) | 5 minutes |

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | HTTP listen port (injected automatically by Railway) |
| `TARIFA_API_BASE_URL` | No | `https://tarifa.listingrail.com` | Upstream TarifaOficio USA API base URL |
| `DEFAULT_LANGUAGE` | No | `bilingual` | Default quote language (`bilingual`, `es`, or `en`) |
| `DEFAULT_PROFIT_MARGIN_PCT` | No | `20` | Default target profit margin percentage (`0` to `60`) |
| `CACHE_TTL_SECONDS` | No | `300` | In-memory cache TTL in seconds (`0` disables caching) |
| `WEBHOOK_SECRET` | No | *(empty)* | Shared secret for HMAC-SHA256 verification via `X-Tarifa-Signature` or `X-Hub-Signature-256` |
| `FORWARD_WEBHOOK_URL` | No | *(empty)* | HTTPS webhook destination to receive enriched quote JSON (private/loopback hosts blocked) |
| `UPSTREAM_TIMEOUT_MS` | No | `10000` | Upstream fetch timeout in milliseconds (`1000` to `30000`) |
| `RATE_LIMIT_RPM` | No | `120` | Per-IP fixed-window request limit per minute |

## Webhook Example

Send a lead payload from a web form, CRM, Make, or n8n to `POST /webhooks/quote`:

```bash
curl -X POST https://<your-railway-service>.up.railway.app/webhooks/quote \
  -H "Content-Type: application/json" \
  -d '{
    "lead_id": "lead_2026_001",
    "state": "TX",
    "trade": "limpieza-residencial",
    "metro": "Austin",
    "quantity": 3,
    "language": "bilingual",
    "client_name": "Maria Lopez",
    "business_name": "Brillo Hogar ATX"
  }'
```

The service responds with HTTP `200`, the recommended low/mid/high USD pricing breakdown, the bilingual quote text, and an `attribution.calculatorUrl` pointing directly to `https://tarifa.listingrail.com/calculadora/texas/limpieza-residencial` for interactive adjustments and printable Pro PDF quotes.

If `WEBHOOK_SECRET` is configured, sign the raw JSON body with HMAC-SHA256 and pass `X-Tarifa-Signature: sha256=<hex>` (or `X-Hub-Signature-256: sha256=<hex>`). Unsigned or mismatched requests receive HTTP `401`.

## Local Development & Verification

Requires Node.js 22 or newer. No `npm install` step is needed because the template uses only Node.js built-in modules.

```bash
# Run offline unit and integration tests
npm test

# Start the server locally on http://127.0.0.1:3000
npm start
```

Or build and run the container with Docker:

```bash
docker build -t tarifaoficio-railway-template .
docker run --rm -p 3000:3000 tarifaoficio-railway-template
```

## Frequently Asked Questions

### Do I need a TarifaOficio API key to deploy this template?
No. The public `/api/v1/*` endpoints on [TarifaOficio USA](https://tarifa.listingrail.com/) are keyless for trade pricing, multi-state comparisons, and bilingual quote drafts.

### How do I turn a quote draft into a branded PDF or ESIGN contract?
Every webhook response includes `attribution.calculatorUrl`, which opens the matching state and trade calculator on [TarifaOficio USA](https://tarifa.listingrail.com/) where contractors can export branded bilingual PDFs, ESIGN contracts, and Zelle/Venmo/Cash App invoices.

### Can AI agents connect directly without hosting this template?
Yes. AI assistants can also call the hosted keyless MCP server at `https://tarifa.listingrail.com/mcp`. Deploy this Railway template when you want a dedicated HTTP webhook consumer, HMAC signature checks, in-memory response caching, or automatic CRM/Slack forwarding.

## Attribution & License

Built and maintained by [TarifaOficio USA](https://tarifa.listingrail.com/). Template source code is licensed under the [MIT License](LICENSE).
