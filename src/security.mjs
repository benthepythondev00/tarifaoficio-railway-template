import { createHmac, timingSafeEqual } from 'node:crypto';
import net from 'node:net';

const PRIVATE_IPV4_PREFIXES = [
  '10.',
  '127.',
  '169.254.',
  '0.',
  '192.168.',
];

function isPrivateIpv4(ip) {
  if (PRIVATE_IPV4_PREFIXES.some((prefix) => ip.startsWith(prefix))) return true;
  if (ip.startsWith('172.')) {
    const second = Number.parseInt(ip.split('.')[1] || '', 10);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function isPrivateHostname(hostname) {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === '::1' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  ) {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) return isPrivateIpv4(lower);
  if (ipVersion === 6) {
    return lower === '::1' || lower.startsWith('::ffff:127.') || lower.startsWith('::ffff:10.');
  }
  return false;
}

export function validateForwardWebhookUrl(rawUrl, { allowPrivate = false } = {}) {
  if (!rawUrl) return { ok: true, url: null };
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'FORWARD_WEBHOOK_URL is not a valid URL.' };
  }
  if (!allowPrivate && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'FORWARD_WEBHOOK_URL must use https:// in production.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'FORWARD_WEBHOOK_URL must use http or https.' };
  }
  if (!allowPrivate && isPrivateHostname(parsed.hostname)) {
    return { ok: false, reason: 'FORWARD_WEBHOOK_URL cannot target loopback or private network hosts.' };
  }
  return { ok: true, url: parsed.toString() };
}

export function computeWebhookSignature(rawBodyBuffer, secret) {
  return 'sha256=' + createHmac('sha256', secret).update(rawBodyBuffer).digest('hex');
}

export function verifyWebhookSignature(rawBodyBuffer, headerValue, secret) {
  if (!secret) return { ok: true, verified: false };
  if (!headerValue || typeof headerValue !== 'string') {
    return { ok: false, verified: false, reason: 'Missing X-Tarifa-Signature or X-Hub-Signature-256 header.' };
  }
  const trimmed = headerValue.trim();
  const expected = computeWebhookSignature(rawBodyBuffer, secret);
  const candidate = trimmed.startsWith('sha256=') ? trimmed : `sha256=${trimmed}`;
  const expectedBuf = Buffer.from(expected, 'utf8');
  const candidateBuf = Buffer.from(candidate, 'utf8');
  if (expectedBuf.length !== candidateBuf.length) {
    return { ok: false, verified: false, reason: 'Invalid webhook signature.' };
  }
  const valid = timingSafeEqual(expectedBuf, candidateBuf);
  return valid
    ? { ok: true, verified: true }
    : { ok: false, verified: false, reason: 'Invalid webhook signature.' };
}

export function createRateLimiter(maxPerMinute) {
  const windowMs = 60_000;
  const buckets = new Map();

  return function check(key, now = Date.now()) {
    const entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      if (buckets.size > 5000) {
        for (const [k, v] of buckets) {
          if (now >= v.resetAt) buckets.delete(k);
        }
      }
      return { allowed: true, remaining: Math.max(0, maxPerMinute - 1), resetAt: now + windowMs };
    }
    entry.count += 1;
    const allowed = entry.count <= maxPerMinute;
    return {
      allowed,
      remaining: Math.max(0, maxPerMinute - entry.count),
      resetAt: entry.resetAt,
    };
  };
}
