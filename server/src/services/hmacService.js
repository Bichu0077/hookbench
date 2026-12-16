import crypto from 'node:crypto';

/**
 * Computes an HMAC-SHA256 hex digest over the exact raw payload bytes.
 */
export function computeSignature(rawBody, secret, { prefix = '' } = {}) {
  if (!secret || typeof secret !== 'string') {
    throw new Error('Signing secret must be a non-empty string');
  }
  const buffer = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(rawBody === undefined || rawBody === null ? '' : String(rawBody), 'utf8');

  const hex = crypto.createHmac('sha256', secret).update(buffer).digest('hex');
  return `${prefix}${hex}`;
}

/**
 * Verifies an incoming signature header against the exact raw payload buffer
 * using constant-time comparison (crypto.timingSafeEqual).
 * Supports both plain `<hex>` and `sha256=<hex>` formats.
 */
export function verifySignature({
  rawBody,
  signatureHeaderValue,
  secret,
  requireSignature = true,
}) {
  if (!requireSignature || !secret) {
    return {
      status: 'not_configured',
      valid: true,
      reason: 'Signature verification is disabled for this endpoint',
    };
  }

  if (typeof signatureHeaderValue !== 'string' || signatureHeaderValue.trim().length === 0) {
    return {
      status: 'missing',
      valid: false,
      reason: 'Signature header is missing',
    };
  }

  const cleaned = signatureHeaderValue.trim().replace(/^sha256=/i, '').toLowerCase();
  if (!/^[0-9a-f]+$/.test(cleaned)) {
    return {
      status: 'invalid',
      valid: false,
      reason: 'Signature header is not valid hexadecimal',
    };
  }

  const expectedHex = computeSignature(rawBody, secret);
  const expectedBuffer = Buffer.from(expectedHex, 'utf8');
  const providedBuffer = Buffer.from(cleaned, 'utf8');

  if (expectedBuffer.length !== providedBuffer.length) {
    return {
      status: 'invalid',
      valid: false,
      reason: 'Signature length mismatch',
    };
  }

  const isMatch = crypto.timingSafeEqual(expectedBuffer, providedBuffer);
  if (!isMatch) {
    return {
      status: 'invalid',
      valid: false,
      reason: 'HMAC-SHA256 digest mismatch',
    };
  }

  return {
    status: 'verified',
    valid: true,
    reason: 'HMAC-SHA256 signature verified',
  };
}
