import { describe, expect, it } from 'vitest';
import {
  diffSchemas,
  evaluateDrift,
  inferSchema,
} from '../src/services/schemaDriftService.js';

describe('schemaDriftService', () => {
  it('infers nested objects, arrays of objects, primitives, and null accurately', () => {
    const payload = {
      type: 'payment_intent.succeeded',
      livemode: false,
      data: {
        object: {
          amount: 4900,
          failure_reason: null,
          items: [
            { sku: 'pro_seat', qty: 2 },
            { sku: 'addon_sso', qty: 1 },
          ],
          tags: ['billing', 'annual'],
        },
      },
    };

    const schema = inferSchema(payload);

    expect(schema).toEqual({
      data: 'object',
      'data.object': 'object',
      'data.object.amount': 'number',
      'data.object.failure_reason': 'null',
      'data.object.items': 'array',
      'data.object.items[]': 'object',
      'data.object.items[].qty': 'number',
      'data.object.items[].sku': 'string',
      'data.object.tags': 'array',
      'data.object.tags[]': 'string',
      livemode: 'boolean',
      type: 'string',
    });
  });

  it('returns zero diffs for structurally identical payloads', () => {
    const baseline = inferSchema({
      event: 'payment.captured',
      payload: { payment: { entity: { amount: 1000, currency: 'INR' } } },
    });

    const candidate = {
      event: 'payment.captured',
      payload: { payment: { entity: { amount: 5500, currency: 'USD' } } },
    };

    const result = evaluateDrift(baseline, candidate);
    expect(result.driftStatus).toBe('clean');
    expect(result.driftDiffs).toEqual([]);
  });

  it('detects added, removed, and type_changed fields deterministically', () => {
    const baseline = inferSchema({
      id: 'evt_1',
      data: {
        amount: 2500,
        legacy_flag: true,
        meta: null,
      },
    });

    const candidate = inferSchema({
      id: 'evt_2',
      data: {
        amount: '2500',
        tax_region: 'US-CA',
        meta: null,
      },
    });

    const diffs = diffSchemas(baseline, candidate);

    expect(diffs).toEqual([
      {
        path: 'data.amount',
        changeType: 'type_changed',
        expectedType: 'number',
        actualType: 'string',
      },
      {
        path: 'data.legacy_flag',
        changeType: 'removed',
        expectedType: 'boolean',
        actualType: null,
      },
      {
        path: 'data.tax_region',
        changeType: 'added',
        expectedType: null,
        actualType: 'string',
      },
    ]);
  });

  it('initializes baseline when endpoint baselineSchema is empty', () => {
    const result = evaluateDrift(null, { type: 'invoice.paid', total: 4200 });
    expect(result.driftStatus).toBe('baseline');
    expect(result.shouldInitializeBaseline).toBe(true);
    expect(result.driftDiffs).toEqual([]);
    expect(result.inferredSchema).toEqual({
      total: 'number',
      type: 'string',
    });
  });
});
