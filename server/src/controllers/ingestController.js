import { Endpoint } from '../models/Endpoint.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { verifySignature } from '../services/hmacService.js';
import { evaluateDrift } from '../services/schemaDriftService.js';
import { sseBroker } from '../services/sseBroker.js';
import { AppError } from '../utils/AppError.js';

function sanitizeHeaders(rawHeaders = {}) {
  const sanitized = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    const lower = key.toLowerCase();
    if (lower === 'authorization' || lower === 'cookie') continue;
    if (typeof value === 'string') {
      sanitized[lower] = value;
    } else if (Array.isArray(value)) {
      sanitized[lower] = value.join(', ');
    }
  }
  return sanitized;
}

function extractEventType(headers, parsedBody) {
  const ghEvent = headers['x-github-event'];
  if (typeof ghEvent === 'string' && ghEvent.trim()) {
    return ghEvent.trim();
  }

  const customEvent = headers['x-hookbench-event'];
  if (typeof customEvent === 'string' && customEvent.trim()) {
    return customEvent.trim();
  }

  if (parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)) {
    if (typeof parsedBody.type === 'string' && parsedBody.type.trim()) {
      return parsedBody.type.trim();
    }
    if (typeof parsedBody.event === 'string' && parsedBody.event.trim()) {
      return parsedBody.event.trim();
    }
  }

  return 'untyped';
}

function tryParseJsonBody(rawBodyString) {
  const trimmed = rawBodyString.trim();
  if (!trimmed) {
    return { parsedBody: null, isJson: false };
  }

  try {
    const parsed = JSON.parse(rawBodyString);
    if (parsed === undefined) {
      return { parsedBody: null, isJson: false };
    }
    return { parsedBody: parsed, isJson: true };
  } catch {
    return { parsedBody: null, isJson: false };
  }
}

/**
 * Shared ingestion pipeline executed by both public `POST /ingest/:slug`
 * and authenticated simulator `POST /api/endpoints/:id/simulate`.
 */
export async function processWebhookIngest({
  endpoint,
  method = 'POST',
  rawHeaders = {},
  rawBuffer,
  sourceIp = 'unknown',
}) {
  if (endpoint.status === 'paused') {
    throw AppError.locked('Endpoint is paused and not accepting webhook deliveries');
  }

  const normalizedMethod = ['POST', 'PUT', 'PATCH'].includes(method.toUpperCase())
    ? method.toUpperCase()
    : 'POST';

  const headers = sanitizeHeaders(rawHeaders);
  const buffer = Buffer.isBuffer(rawBuffer)
    ? rawBuffer
    : Buffer.from(rawBuffer || '', 'utf8');
  const rawBody = buffer.toString('utf8');
  const contentType = headers['content-type'] || 'application/octet-stream';

  const sigHeaderName = (endpoint.signatureHeader || 'x-hookbench-signature').toLowerCase();
  const signatureHeaderValue = headers[sigHeaderName];

  const sigResult = verifySignature({
    rawBody: buffer,
    signatureHeaderValue,
    secret: endpoint.signingSecret,
    requireSignature: endpoint.requireSignature,
  });

  const { parsedBody, isJson } = tryParseJsonBody(rawBody);
  const eventType = extractEventType(headers, parsedBody);

  const driftResult = isJson
    ? evaluateDrift(endpoint.baselineSchema, parsedBody)
    : { driftStatus: 'non_json', driftDiffs: [], inferredSchema: null, shouldInitializeBaseline: false };

  const eventDoc = await WebhookEvent.create({
    endpointId: endpoint._id,
    userId: endpoint.userId,
    method: normalizedMethod,
    eventType,
    headers,
    rawBody,
    parsedBody,
    contentType,
    payloadSizeBytes: buffer.length,
    sourceIp,
    signatureStatus: sigResult.status,
    driftStatus: driftResult.driftStatus,
    driftDiffs: driftResult.driftDiffs,
    receivedAt: new Date(),
  });

  if (driftResult.shouldInitializeBaseline && driftResult.inferredSchema) {
    endpoint.baselineSchema = driftResult.inferredSchema;
    endpoint.baselineEventId = eventDoc._id;
    endpoint.markModified('baselineSchema');
    await endpoint.save();
  }

  const serializedEvent = {
    ...eventDoc.toJSON(),
    latestDelivery: null,
  };

  sseBroker.publish(endpoint._id, 'webhook_event', serializedEvent);

  return {
    event: serializedEvent,
    endpoint,
    summary: {
      eventId: eventDoc._id.toString(),
      signatureStatus: eventDoc.signatureStatus,
      driftStatus: eventDoc.driftStatus,
      driftCount: eventDoc.driftDiffs.length,
    },
  };
}

export async function ingestWebhook(req, res, next) {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const endpoint = await Endpoint.findOne({ slug });

    if (!endpoint) {
      return next(AppError.notFound(`No webhook endpoint matches slug "${slug}"`, 'ENDPOINT_NOT_FOUND'));
    }

    const forwardedFor = req.headers['x-forwarded-for'];
    const clientIp =
      typeof forwardedFor === 'string' && forwardedFor.trim()
        ? forwardedFor.split(',')[0].trim()
        : req.ip || req.socket?.remoteAddress || 'unknown';

    const result = await processWebhookIngest({
      endpoint,
      method: req.method,
      rawHeaders: req.headers,
      rawBuffer: req.rawBody || Buffer.alloc(0),
      sourceIp: clientIp,
    });

    return res.status(202).json(result.summary);
  } catch (err) {
    return next(err);
  }
}
