import http from 'node:http';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { computeSignature } from '../src/services/hmacService.js';
import { resetFlakyCounter } from '../src/controllers/mockTargetController.js';

let mongod;
let app;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = createApp();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) {
    await mongod.stop();
  }
});

beforeEach(async () => {
  resetFlakyCounter();
  const collections = await mongoose.connection.db.collections();
  for (const collection of collections) {
    await collection.deleteMany({});
  }
});

async function registerAndLogin(email = 'staff@hookbench.dev') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      name: 'Staff Engineer',
      email,
      password: 'StrongPassword123!',
    })
    .expect(201);
  return res.body;
}

describe('Hookbench API Integration', () => {
  it('enforces authentication, registration, login, and one-click demo seeding', async () => {
    await request(app).get('/api/endpoints').expect(401);

    const reg = await registerAndLogin('alice@acme.dev');
    expect(reg.token).toBeTruthy();
    expect(reg.user.email).toBe('alice@acme.dev');

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@acme.dev', password: 'StrongPassword123!' })
      .expect(200);
    expect(loginRes.body.token).toBeTruthy();

    // Idempotent demo endpoint
    const demoRes1 = await request(app).post('/api/auth/demo').expect(200);
    expect(demoRes1.body.user.email).toBe('demo@hookbench.dev');
    const demoEndpoints = await request(app)
      .get('/api/endpoints')
      .set('Authorization', `Bearer ${demoRes1.body.token}`)
      .expect(200);
    expect(demoEndpoints.body.endpoints.length).toBe(3);

    const demoRes2 = await request(app).post('/api/auth/demo').expect(200);
    expect(demoRes2.body.user.id).toBe(demoRes1.body.user.id);
  });

  it('supports endpoint CRUD and returns structured Zod validation errors', async () => {
    const { token } = await registerAndLogin();

    const badCreate = await request(app)
      .post('/api/endpoints')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: '', targetUrl: 'ftp://invalid-protocol' })
      .expect(400);

    expect(badCreate.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(badCreate.body.error.details)).toBe(true);
    expect(badCreate.body.error.details.length).toBeGreaterThanOrEqual(1);

    const created = await request(app)
      .post('/api/endpoints')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Checkout Webhooks',
        providerPreset: 'stripe',
        targetUrl: '/api/mock-targets/healthy',
      })
      .expect(201);

    const endpoint = created.body.endpoint;
    expect(endpoint.slug).toBeTruthy();
    expect(endpoint.signingSecret).toBeTruthy();

    const updated = await request(app)
      .patch(`/api/endpoints/${endpoint.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Checkout Prod Webhooks', status: 'paused' })
      .expect(200);
    expect(updated.body.endpoint.name).toBe('Checkout Prod Webhooks');
    expect(updated.body.endpoint.status).toBe('paused');

    await request(app)
      .delete(`/api/endpoints/${endpoint.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('ingests webhooks, verifies HMAC-SHA256, detects schema drift, and enforces paused 423', async () => {
    const { token } = await registerAndLogin();

    const epRes = await request(app)
      .post('/api/endpoints')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Billing Events',
        providerPreset: 'stripe',
        targetUrl: '/api/mock-targets/healthy',
      })
      .expect(201);

    const endpoint = epRes.body.endpoint;

    // 1. Baseline event with valid signature
    const baselinePayload = JSON.stringify({
      type: 'payment_intent.succeeded',
      data: { object: { amount: 4900, currency: 'usd' } },
    });
    const sig1 = computeSignature(baselinePayload, endpoint.signingSecret, { prefix: 'sha256=' });

    const ingest1 = await request(app)
      .post(`/ingest/${endpoint.slug}`)
      .set('Content-Type', 'application/json')
      .set(endpoint.signatureHeader, sig1)
      .send(baselinePayload)
      .expect(202);

    expect(ingest1.body.signatureStatus).toBe('verified');
    expect(ingest1.body.driftStatus).toBe('baseline');

    // 2. Drifted event (amount number -> string + tax_region added) with valid signature
    const driftedPayload = JSON.stringify({
      type: 'payment_intent.succeeded',
      data: { object: { amount: '4900', currency: 'usd', tax_region: 'US-CA' } },
    });
    const sig2 = computeSignature(driftedPayload, endpoint.signingSecret, { prefix: 'sha256=' });

    const ingest2 = await request(app)
      .post(`/ingest/${endpoint.slug}`)
      .set('Content-Type', 'application/json')
      .set(endpoint.signatureHeader, sig2)
      .send(driftedPayload)
      .expect(202);

    expect(ingest2.body.signatureStatus).toBe('verified');
    expect(ingest2.body.driftStatus).toBe('drifted');
    expect(ingest2.body.driftCount).toBe(2);

    // 3. Invalid HMAC signature
    const ingest3 = await request(app)
      .post(`/ingest/${endpoint.slug}`)
      .set('Content-Type', 'application/json')
      .set(endpoint.signatureHeader, 'sha256=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef')
      .send(baselinePayload)
      .expect(202);

    expect(ingest3.body.signatureStatus).toBe('invalid');
    expect(ingest3.body.driftStatus).toBe('clean');

    // 4. Pause endpoint -> 423 Locked
    await request(app)
      .patch(`/api/endpoints/${endpoint.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'paused' })
      .expect(200);

    await request(app)
      .post(`/ingest/${endpoint.slug}`)
      .set('Content-Type', 'application/json')
      .set(endpoint.signatureHeader, sig1)
      .send(baselinePayload)
      .expect(423);
  });

  it('replays events against in-process and live HTTP mock targets, blocks SSRF, and serves analytics', async () => {
    const { token } = await registerAndLogin();

    const epRes = await request(app)
      .post('/api/endpoints')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Replay Test Endpoint',
        providerPreset: 'razorpay',
        targetUrl: '/api/mock-targets/healthy',
      })
      .expect(201);

    const endpoint = epRes.body.endpoint;

    const simRes = await request(app)
      .post(`/api/endpoints/${endpoint.id}/simulate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ preset: 'razorpay_payment_captured' })
      .expect(202);

    const eventId = simRes.body.summary.eventId;

    // In-process mock target replay with edited payload + re-sign
    const replay1 = await request(app)
      .post(`/api/events/${eventId}/replay`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        targetUrl: '/api/mock-targets/healthy',
        overridePayload: { event: 'payment.captured', patched: true },
        resign: true,
      })
      .expect(201);

    expect(replay1.body.attempt.responseStatus).toBe(200);
    expect(replay1.body.attempt.outcome).toBe('success');
    expect(replay1.body.attempt.isModifiedPayload).toBe(true);
    expect(replay1.body.attempt.latencyMs).toBeGreaterThanOrEqual(1);

    // Real TCP HTTP replay against ephemeral Express server (/api/mock-targets/flaky -> 500 then 200)
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const oddReplay = await request(app)
        .post(`/api/events/${eventId}/replay`)
        .set('Authorization', `Bearer ${token}`)
        .send({ targetUrl: `http://127.0.0.1:${port}/api/mock-targets/flaky` })
        .expect(201);
      expect(oddReplay.body.attempt.responseStatus).toBe(500);
      expect(oddReplay.body.attempt.outcome).toBe('http_error');

      const evenReplay = await request(app)
        .post(`/api/events/${eventId}/replay`)
        .set('Authorization', `Bearer ${token}`)
        .send({ targetUrl: `http://127.0.0.1:${port}/api/mock-targets/flaky` })
        .expect(201);
      expect(evenReplay.body.attempt.responseStatus).toBe(200);
      expect(evenReplay.body.attempt.outcome).toBe('success');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }

    // SSRF protection checks
    const ssrfMetadata = await request(app)
      .post(`/api/events/${eventId}/replay`)
      .set('Authorization', `Bearer ${token}`)
      .send({ targetUrl: 'http://169.254.169.254/latest/meta-data/' })
      .expect(403);
    expect(ssrfMetadata.body.error.code).toBe('SSRF_BLOCKED');

    const ssrfPrivate = await request(app)
      .post(`/api/events/${eventId}/replay`)
      .set('Authorization', `Bearer ${token}`)
      .send({ targetUrl: 'http://10.0.0.12/internal-hook' })
      .expect(403);
    expect(ssrfPrivate.body.error.code).toBe('SSRF_BLOCKED');

    // Analytics overview reflects ingested event + 3 delivery attempts
    const analytics = await request(app)
      .get('/api/analytics/overview')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(analytics.body.summary.totalEvents).toBe(1);
    expect(analytics.body.summary.verifiedRate).toBe(100);
    expect(analytics.body.summary.totalDeliveries).toBe(3);
    expect(analytics.body.summary.successfulDeliveries).toBe(2);
    expect(analytics.body.summary.latencyP95Ms).toBeGreaterThanOrEqual(
      analytics.body.summary.latencyP50Ms
    );
    expect(analytics.body.endpointBreakdown).toHaveLength(1);
  });

  it('supports baseline locking, event filtering/deletion, 413 payload caps, and live SSE streaming', async () => {
    const { token } = await registerAndLogin('stream@hookbench.dev');

    const epRes = await request(app)
      .post('/api/endpoints')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Stream & Baseline Endpoint',
        providerPreset: 'custom',
        requireSignature: false,
      })
      .expect(201);

    const endpoint = epRes.body.endpoint;

    // 1. Payload > 256 KB returns 413
    const oversizedBody = JSON.stringify({ pad: 'x'.repeat(270 * 1024) });
    await request(app)
      .post(`/ingest/${endpoint.slug}`)
      .set('Content-Type', 'application/json')
      .send(oversizedBody)
      .expect(413);

    // 2. Non-JSON text payload is captured safely with driftStatus: non_json
    const nonJsonRes = await request(app)
      .post(`/ingest/${endpoint.slug}`)
      .set('Content-Type', 'text/plain')
      .send('hello plain webhook')
      .expect(202);
    expect(nonJsonRes.body.driftStatus).toBe('non_json');
    expect(nonJsonRes.body.signatureStatus).toBe('not_configured');

    // 3. Initial JSON baseline + drifted second event
    const ev1Res = await request(app)
      .post(`/ingest/${endpoint.slug}`)
      .set('Content-Type', 'application/json')
      .send({ type: 'order.created', amount: 100 })
      .expect(202);
    expect(ev1Res.body.driftStatus).toBe('baseline');

    const ev2Res = await request(app)
      .post(`/ingest/${endpoint.slug}`)
      .set('Content-Type', 'application/json')
      .send({ type: 'order.created', amount: '100', region: 'EU' })
      .expect(202);
    expect(ev2Res.body.driftStatus).toBe('drifted');

    // 4. Filter by driftStatus and regex-special-character search q
    const filtered = await request(app)
      .get(`/api/endpoints/${endpoint.id}/events?driftStatus=drifted&q=EU`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(filtered.body.events).toHaveLength(1);
    expect(filtered.body.events[0].id).toBe(ev2Res.body.eventId);

    // Regex characters in q should not crash
    await request(app)
      .get(`/api/endpoints/${endpoint.id}/events?q=${encodeURIComponent('[unclosed(')}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    // 5. Lock drifted event as new baseline -> recomputes ev1 to drifted, ev2 to baseline
    const lockRes = await request(app)
      .post(`/api/endpoints/${endpoint.id}/baseline`)
      .set('Authorization', `Bearer ${token}`)
      .send({ eventId: ev2Res.body.eventId })
      .expect(200);
    expect(lockRes.body.endpoint.baselineEventId).toBe(ev2Res.body.eventId);

    const ev1Detail = await request(app)
      .get(`/api/events/${ev1Res.body.eventId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(ev1Detail.body.event.driftStatus).toBe('drifted');

    // 6. Live SSE stream delivers newly ingested event
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const controller = new AbortController();
      const sseResponse = await fetch(
        `http://127.0.0.1:${port}/api/endpoints/${endpoint.id}/stream?token=${encodeURIComponent(token)}`,
        { signal: controller.signal }
      );
      expect(sseResponse.status).toBe(200);
      expect(sseResponse.headers.get('content-type')).toContain('text/event-stream');

      const reader = sseResponse.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      // Read initial connected event
      while (!buffer.includes('event: connected')) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
      expect(buffer).toContain('event: connected');

      // Trigger ingestion while SSE client is subscribed
      await request(app)
        .post(`/ingest/${endpoint.slug}`)
        .set('Content-Type', 'application/json')
        .send({ type: 'order.created', amount: '250', region: 'APAC' })
        .expect(202);

      while (!buffer.includes('event: webhook_event')) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }

      expect(buffer).toContain('event: webhook_event');
      expect(buffer).toContain('APAC');
      controller.abort();
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }

    // 7. Delete single event
    await request(app)
      .delete(`/api/events/${ev1Res.body.eventId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(app)
      .get(`/api/events/${ev1Res.body.eventId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });
});
