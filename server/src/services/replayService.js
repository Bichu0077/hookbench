import dns from 'node:dns/promises';
import net from 'node:net';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { DeliveryAttempt } from '../models/DeliveryAttempt.js';
import { computeSignature } from './hmacService.js';
import { executeMockTarget } from '../controllers/mockTargetController.js';

const REPLAY_TIMEOUT_MS = 5000;
const MAX_RESPONSE_BODY_BYTES = 16 * 1024;
const HOP_BY_HOP_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'accept-encoding',
]);

const BLOCKED_HOSTNAMES = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function inCidr(ipInt, baseStr, maskBits) {
  const baseInt = ipv4ToInt(baseStr);
  if (baseInt === null || ipInt === null) return false;
  const mask = maskBits === 0 ? 0 : (0xffffffff << (32 - maskBits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

function extractMappedIpv4(ip) {
  const lower = ip.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    const tail = lower.slice('::ffff:'.length);
    if (net.isIPv4(tail)) return tail;
    const hexParts = tail.split(':');
    if (hexParts.length === 2) {
      const hi = Number.parseInt(hexParts[0], 16);
      const lo = Number.parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      }
    }
  }
  return null;
}

function isLoopbackIp(ip) {
  const normalized = ip.toLowerCase();
  if (normalized === '::1') return true;
  const ipv4 = net.isIPv4(normalized) ? normalized : extractMappedIpv4(normalized);
  if (!ipv4) return false;
  return inCidr(ipv4ToInt(ipv4), '127.0.0.0', 8);
}

function isBlockedPrivateOrMetadataIp(ip) {
  const normalized = ip.toLowerCase();
  const mappedV4 = extractMappedIpv4(normalized);
  const v4 = net.isIPv4(normalized) ? normalized : mappedV4;

  if (v4) {
    const ipInt = ipv4ToInt(v4);
    if (ipInt === null) return true;
    return (
      inCidr(ipInt, '0.0.0.0', 8) ||
      inCidr(ipInt, '10.0.0.0', 8) ||
      inCidr(ipInt, '100.64.0.0', 10) ||
      inCidr(ipInt, '169.254.0.0', 16) ||
      inCidr(ipInt, '172.16.0.0', 12) ||
      inCidr(ipInt, '192.0.0.0', 24) ||
      inCidr(ipInt, '192.0.2.0', 24) ||
      inCidr(ipInt, '192.168.0.0', 16) ||
      inCidr(ipInt, '198.18.0.0', 15) ||
      inCidr(ipInt, '224.0.0.0', 4) ||
      inCidr(ipInt, '240.0.0.0', 4)
    );
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::') return true;
    // fe80::/10 link-local, fc00::/7 unique local, ff00::/8 multicast
    if (/^fe[89ab][0-9a-f]:/i.test(normalized)) return true;
    if (/^f[cd][0-9a-f]{2}:/i.test(normalized)) return true;
    if (/^ff[0-9a-f]{2}:/i.test(normalized)) return true;
  }

  return false;
}

function isLoopbackHostname(hostname) {
  return (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    isLoopbackIp(hostname)
  );
}

function truncateResponseBody(text) {
  if (!text) return '';
  const buf = Buffer.from(text, 'utf8');
  if (buf.length <= MAX_RESPONSE_BODY_BYTES) return text;
  return `${buf.subarray(0, MAX_RESPONSE_BODY_BYTES).toString('utf8')}\n...[truncated at 16 KB]`;
}

/**
 * Validates replay target URL against SSRF rules.
 * Blocks private, link-local, and cloud metadata IPs while explicitly permitting
 * built-in /api/mock-targets/* routes and (when ALLOW_LOCAL_REPLAY=true) localhost targets.
 */
export async function validateTargetUrl(
  rawTargetUrl,
  { allowLocalReplay = env.allowLocalReplay, selfBaseUrl = env.selfBaseUrl } = {}
) {
  if (!rawTargetUrl || typeof rawTargetUrl !== 'string') {
    throw AppError.badRequest('A targetUrl is required to replay an event', null, 'MISSING_TARGET_URL');
  }

  const trimmed = rawTargetUrl.trim();
  const mockPathMatch = trimmed.match(/^\/api\/mock-targets\/(healthy|slow|flaky|rate-limited)\/?$/);
  if (mockPathMatch) {
    return {
      mode: 'in_process_mock',
      mockKind: mockPathMatch[1],
      normalizedUrl: trimmed,
    };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw AppError.badRequest('Invalid targetUrl format', null, 'INVALID_TARGET_URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw AppError.badRequest(
      'Only http:// and https:// replay targets are supported',
      null,
      'INVALID_PROTOCOL'
    );
  }

  if (parsed.username || parsed.password) {
    throw AppError.forbidden(
      'Target URL must not contain embedded credentials',
      'SSRF_BLOCKED'
    );
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw AppError.badRequest('Target URL must include a hostname', null, 'INVALID_TARGET_URL');
  }

  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw AppError.forbidden(
      `Target hostname "${hostname}" is blocked by SSRF protection`,
      'SSRF_BLOCKED'
    );
  }

  let selfOrigin = '';
  try {
    selfOrigin = new URL(selfBaseUrl).origin;
  } catch {
    selfOrigin = '';
  }

  const isMockTargetRoute = /^\/api\/mock-targets\/(healthy|slow|flaky|rate-limited)\/?$/.test(
    parsed.pathname
  );
  const isOwnLoopbackOrSelf = isLoopbackHostname(hostname) || (selfOrigin && parsed.origin === selfOrigin);

  if (isMockTargetRoute && isOwnLoopbackOrSelf) {
    return {
      mode: 'http',
      normalizedUrl: parsed.toString(),
      isOwnMockRoute: true,
    };
  }

  if (isBlockedPrivateOrMetadataIp(hostname)) {
    throw AppError.forbidden(
      `Target IP "${hostname}" is blocked by SSRF protection`,
      'SSRF_BLOCKED'
    );
  }

  if (isLoopbackHostname(hostname)) {
    if (!allowLocalReplay) {
      throw AppError.forbidden(
        'Localhost replay targets are disabled when ALLOW_LOCAL_REPLAY=false',
        'SSRF_BLOCKED'
      );
    }
    return {
      mode: 'http',
      normalizedUrl: parsed.toString(),
    };
  }

  if (net.isIP(hostname) === 0) {
    try {
      const resolved = await dns.lookup(hostname, { all: true });
      for (const entry of resolved) {
        if (isBlockedPrivateOrMetadataIp(entry.address)) {
          throw AppError.forbidden(
            'Target hostname resolves to a private or link-local IP address',
            'SSRF_BLOCKED'
          );
        }
        if (isLoopbackIp(entry.address) && !allowLocalReplay) {
          throw AppError.forbidden(
            'Target hostname resolves to localhost, which is disabled',
            'SSRF_BLOCKED'
          );
        }
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      // Allow fetch to report network/DNS resolution failure as a DeliveryAttempt
    }
  }

  return {
    mode: 'http',
    normalizedUrl: parsed.toString(),
  };
}

function buildOutgoingHeaders({ event, endpoint, bodyString, resign }) {
  const outgoing = {};
  const originalHeaders = event.headers && typeof event.headers === 'object' ? event.headers : {};

  for (const [key, value] of Object.entries(originalHeaders)) {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower)) continue;
    if (typeof value === 'string') {
      outgoing[lower] = value;
    } else if (Array.isArray(value)) {
      outgoing[lower] = value.join(', ');
    }
  }

  if (!outgoing['content-type']) {
    outgoing['content-type'] = event.contentType || 'application/json';
  }
  outgoing['x-hookbench-replayed'] = 'true';
  outgoing['x-hookbench-original-event-id'] = String(event._id);

  if (resign && endpoint.signingSecret) {
    const sigHeader = (endpoint.signatureHeader || 'x-hookbench-signature').toLowerCase();
    outgoing[sigHeader] = computeSignature(bodyString, endpoint.signingSecret, { prefix: 'sha256=' });
  }

  return outgoing;
}

/**
 * Replays a captured webhook event to a validated HTTP target (or built-in mock target)
 * and persists a full DeliveryAttempt audit record.
 */
export async function replayWebhookEvent({
  event,
  endpoint,
  userId,
  targetUrl,
  overridePayload,
  resign = true,
}) {
  const effectiveTargetUrl = (targetUrl || endpoint.targetUrl || '').trim();
  const validation = await validateTargetUrl(effectiveTargetUrl);

  const isModifiedPayload = overridePayload !== undefined && overridePayload !== null;
  let requestBody;
  if (isModifiedPayload) {
    requestBody =
      typeof overridePayload === 'string'
        ? overridePayload
        : JSON.stringify(overridePayload, null, 2);
  } else {
    requestBody = event.rawBody || '';
  }

  const requestHeaders = buildOutgoingHeaders({
    event,
    endpoint,
    bodyString: requestBody,
    resign,
  });

  if (isModifiedPayload) {
    requestHeaders['content-type'] = 'application/json';
  }

  let responseStatus = null;
  let responseHeaders = {};
  let responseBody = '';
  let outcome = 'network_error';
  let errorMessage = null;

  const startedAt = performance.now();

  if (validation.mode === 'in_process_mock') {
    let preview = event.parsedBody;
    if (isModifiedPayload) {
      try {
        preview = typeof overridePayload === 'string' ? JSON.parse(overridePayload) : overridePayload;
      } catch {
        preview = null;
      }
    }
    const mockResult = await executeMockTarget(validation.mockKind, preview);
    responseStatus = mockResult.status;
    responseHeaders = mockResult.headers;
    responseBody = truncateResponseBody(JSON.stringify(mockResult.body, null, 2));
    outcome = responseStatus >= 200 && responseStatus < 300 ? 'success' : 'http_error';
  } else {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REPLAY_TIMEOUT_MS);

    try {
      const response = await fetch(validation.normalizedUrl, {
        method: event.method || 'POST',
        headers: requestHeaders,
        body: requestBody,
        redirect: 'manual',
        signal: controller.signal,
      });

      responseStatus = response.status;
      response.headers.forEach((value, key) => {
        responseHeaders[key.toLowerCase()] = value;
      });
      const text = await response.text();
      responseBody = truncateResponseBody(text);
      outcome = responseStatus >= 200 && responseStatus < 300 ? 'success' : 'http_error';
    } catch (err) {
      if (err?.name === 'AbortError') {
        outcome = 'timeout';
        errorMessage = `Target timed out after ${REPLAY_TIMEOUT_MS}ms`;
      } else {
        outcome = 'network_error';
        errorMessage = err?.message || 'Failed to reach target URL';
      }
    } finally {
      clearTimeout(timer);
    }
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

  const attempt = await DeliveryAttempt.create({
    eventId: event._id,
    endpointId: endpoint._id,
    userId,
    targetUrl: validation.normalizedUrl,
    requestHeaders,
    requestBody,
    isModifiedPayload,
    responseStatus,
    responseHeaders,
    responseBody,
    latencyMs,
    outcome,
    errorMessage,
    attemptedAt: new Date(),
  });

  return attempt;
}
