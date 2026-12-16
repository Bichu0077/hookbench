import { describe, expect, it } from 'vitest';
import { computeSignature, verifySignature } from '../src/services/hmacService.js';

describe('hmacService', () => {
  const secret = 'test-signing-secret-0123456789abcdef';
  const payload = JSON.stringify({ event: 'payment.captured', amount: 149900 });
  const payloadBuffer = Buffer.from(payload, 'utf8');

  it('verifies a valid plain hex HMAC-SHA256 signature', () => {
    const sig = computeSignature(payloadBuffer, secret);
    const result = verifySignature({
      rawBody: payloadBuffer,
      signatureHeaderValue: sig,
      secret,
      requireSignature: true,
    });

    expect(result.status).toBe('verified');
    expect(result.valid).toBe(true);
  });

  it('verifies a valid sha256= prefixed signature (case-insensitive)', () => {
    const sig = computeSignature(payloadBuffer, secret, { prefix: 'sha256=' });
    const result = verifySignature({
      rawBody: payloadBuffer,
      signatureHeaderValue: sig.toUpperCase(),
      secret,
      requireSignature: true,
    });

    expect(result.status).toBe('verified');
    expect(result.valid).toBe(true);
  });

  it('rejects a tampered payload with invalid status', () => {
    const sig = computeSignature(payloadBuffer, secret, { prefix: 'sha256=' });
    const tampered = Buffer.from(
      JSON.stringify({ event: 'payment.captured', amount: 100 }),
      'utf8'
    );

    const result = verifySignature({
      rawBody: tampered,
      signatureHeaderValue: sig,
      secret,
      requireSignature: true,
    });

    expect(result.status).toBe('invalid');
    expect(result.valid).toBe(false);
  });

  it('handles mismatched signature lengths without throwing inside timingSafeEqual', () => {
    const shortSig = 'sha256=abcd1234';
    const longSig = `sha256=${'a'.repeat(128)}`;
    const nonHexSig = 'sha256=zzzz_not_hex_digest';

    for (const candidate of [shortSig, longSig, nonHexSig]) {
      expect(() =>
        verifySignature({
          rawBody: payloadBuffer,
          signatureHeaderValue: candidate,
          secret,
          requireSignature: true,
        })
      ).not.toThrow();

      const res = verifySignature({
        rawBody: payloadBuffer,
        signatureHeaderValue: candidate,
        secret,
        requireSignature: true,
      });
      expect(res.status).toBe('invalid');
      expect(res.valid).toBe(false);
    }
  });

  it('returns missing when header is empty and verification is required', () => {
    const result = verifySignature({
      rawBody: payloadBuffer,
      signatureHeaderValue: '',
      secret,
      requireSignature: true,
    });

    expect(result.status).toBe('missing');
    expect(result.valid).toBe(false);
  });

  it('returns not_configured when secret is missing or verification is disabled', () => {
    const noSecret = verifySignature({
      rawBody: payloadBuffer,
      signatureHeaderValue: 'sha256=deadbeef',
      secret: '',
      requireSignature: true,
    });
    expect(noSecret.status).toBe('not_configured');
    expect(noSecret.valid).toBe(true);

    const disabled = verifySignature({
      rawBody: payloadBuffer,
      signatureHeaderValue: '',
      secret,
      requireSignature: false,
    });
    expect(disabled.status).toBe('not_configured');
    expect(disabled.valid).toBe(true);
  });
});
