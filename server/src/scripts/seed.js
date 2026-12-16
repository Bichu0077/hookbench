import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../models/User.js';
import { Endpoint } from '../models/Endpoint.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { DeliveryAttempt } from '../models/DeliveryAttempt.js';
import { computeSignature } from '../services/hmacService.js';
import { evaluateDrift } from '../services/schemaDriftService.js';

function hoursAgo(hours) {
  return new Date(Date.now() - hours * 60 * 60 * 1000);
}

function minutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60 * 1000);
}

function createRazorpayPayload({ paymentId, amount, taxRegime = null, email = 'billing@acme.in' }) {
  const entity = {
    id: paymentId,
    entity: 'payment',
    amount,
    currency: 'INR',
    status: 'captured',
    order_id: `order_${paymentId.slice(-8)}`,
    method: 'upi',
    captured: true,
    email,
    contact: '+919876543210',
  };

  if (taxRegime !== null) {
    entity.tax_regime = taxRegime;
  }

  return {
    entity: 'event',
    account_id: 'acc_HookbenchDemo01',
    event: 'payment.captured',
    contains: ['payment'],
    created_at: Math.floor(Date.now() / 1000),
    payload: {
      payment: {
        entity,
      },
    },
  };
}

function createGitHubPushPayload({ commitMsg, sha, author }) {
  return {
    ref: 'refs/heads/main',
    before: '4b825dc642cb6eb9a060e54bf8d69288fbee4904',
    after: sha,
    repository: {
      id: 842109412,
      name: 'hookbench-billing',
      full_name: 'acme-corp/hookbench-billing',
      private: true,
    },
    pusher: {
      name: author,
      email: `${author}@acme.dev`,
    },
    commits: [
      {
        id: sha,
        message: commitMsg,
        author: {
          name: author,
          username: author,
        },
      },
    ],
  };
}

function createGitHubPullRequestPayload() {
  return {
    action: 'opened',
    number: 418,
    pull_request: {
      id: 199412088,
      title: 'feat: add idempotent webhook replay backoff',
      state: 'open',
      user: {
        login: 'priya-sre',
      },
      head: {
        ref: 'feat/replay-backoff',
      },
      base: {
        ref: 'main',
      },
    },
    repository: {
      id: 842109412,
      name: 'hookbench-billing',
      full_name: 'acme-corp/hookbench-billing',
      private: true,
    },
  };
}

function createStripePayload({ intentId, amount, orderId }) {
  return {
    id: `evt_${intentId.slice(-12)}`,
    object: 'event',
    api_version: '2024-06-20',
    created: Math.floor(Date.now() / 1000),
    type: 'payment_intent.succeeded',
    data: {
      object: {
        id: intentId,
        object: 'payment_intent',
        amount,
        currency: 'usd',
        status: 'succeeded',
        customer: 'cus_HookbenchPro09',
        payment_method_types: ['card'],
        metadata: {
          order_id: orderId,
          plan: 'team_annual',
        },
      },
    },
  };
}

async function seedEventRecord({
  endpoint,
  payload,
  eventType,
  extraHeaders = {},
  corruptSignature = false,
  receivedAt,
}) {
  const rawBody = JSON.stringify(payload, null, 2);
  const rawBuffer = Buffer.from(rawBody, 'utf8');
  const sigHeader = endpoint.signatureHeader || 'x-hookbench-signature';

  const sigValue = corruptSignature
    ? 'sha256=deadbeef00000000000000000000000000000000000000000000000000badc0de'
    : computeSignature(rawBuffer, endpoint.signingSecret, { prefix: 'sha256=' });

  const headers = {
    'content-type': 'application/json',
    [sigHeader]: sigValue,
    ...extraHeaders,
  };

  const driftResult = evaluateDrift(endpoint.baselineSchema, payload);

  const eventDoc = await WebhookEvent.create({
    endpointId: endpoint._id,
    userId: endpoint.userId,
    method: 'POST',
    eventType,
    headers,
    rawBody,
    parsedBody: payload,
    contentType: 'application/json',
    payloadSizeBytes: rawBuffer.length,
    sourceIp: '203.0.113.42',
    signatureStatus: corruptSignature ? 'invalid' : 'verified',
    driftStatus: driftResult.driftStatus,
    driftDiffs: driftResult.driftDiffs,
    receivedAt,
  });

  if (driftResult.shouldInitializeBaseline) {
    endpoint.baselineSchema = driftResult.inferredSchema;
    endpoint.baselineEventId = eventDoc._id;
    endpoint.markModified('baselineSchema');
    await endpoint.save();
  }

  return eventDoc;
}

/**
 * Idempotently ensures the demo user and rich sample workspace exist.
 * Called by both `npm run seed` and `POST /api/auth/demo`.
 */
export async function ensureDemoWorkspace({ force = false } = {}) {
  const demoEmail = 'demo@hookbench.dev';
  let demoUser = await User.findOne({ email: demoEmail });

  if (!demoUser) {
    const passwordHash = await bcrypt.hash('HookbenchDemo2026!', 10);
    demoUser = await User.create({
      name: 'Demo Engineer',
      email: demoEmail,
      passwordHash,
      isDemo: true,
    });
  }

  const existingEndpoints = await Endpoint.countDocuments({ userId: demoUser._id });
  if (existingEndpoints > 0 && !force) {
    return demoUser;
  }

  if (force) {
    await DeliveryAttempt.deleteMany({ userId: demoUser._id });
    await WebhookEvent.deleteMany({ userId: demoUser._id });
    await Endpoint.deleteMany({ userId: demoUser._id });
  }

  // Seed oldest-to-newest so createdAt: -1 shows Razorpay first in the left rail.
  // 1. Stripe Billing Sync (3 events with measured slow replay latencies)
  const stripeEndpoint = await Endpoint.create({
    userId: demoUser._id,
    name: 'Stripe Billing Sync',
    slug: 'stripe-billing-demo',
    description: 'Production subscription & invoice settlement receiver',
    providerPreset: 'stripe',
    signingSecret: crypto.randomBytes(24).toString('hex'),
    requireSignature: true,
    signatureHeader: 'x-hookbench-signature',
    targetUrl: '/api/mock-targets/slow',
    status: 'active',
  });

  const stripeFixtures = [
    { id: 'pi_3Q9xDemo001', amount: 19900, orderId: 'ord_9101', at: hoursAgo(8), latencyMs: 742 },
    { id: 'pi_3Q9xDemo002', amount: 49900, orderId: 'ord_9102', at: hoursAgo(5), latencyMs: 889 },
    { id: 'pi_3Q9xDemo003', amount: 29900, orderId: 'ord_9103', at: hoursAgo(2), latencyMs: 965 },
  ];

  for (const item of stripeFixtures) {
    const payload = createStripePayload({
      intentId: item.id,
      amount: item.amount,
      orderId: item.orderId,
    });
    const eventDoc = await seedEventRecord({
      endpoint: stripeEndpoint,
      payload,
      eventType: 'payment_intent.succeeded',
      extraHeaders: { 'user-agent': 'Stripe/1.0 (+https://stripe.com/docs/webhooks)' },
      receivedAt: item.at,
    });

    await DeliveryAttempt.create({
      eventId: eventDoc._id,
      endpointId: stripeEndpoint._id,
      userId: demoUser._id,
      targetUrl: '/api/mock-targets/slow',
      requestHeaders: {
        'content-type': 'application/json',
        'x-hookbench-replayed': 'true',
        'x-hookbench-original-event-id': eventDoc._id.toString(),
      },
      requestBody: eventDoc.rawBody,
      isModifiedPayload: false,
      responseStatus: 200,
      responseHeaders: { 'content-type': 'application/json', 'x-mock-target': 'slow' },
      responseBody: JSON.stringify({
        received: true,
        target: 'slow',
        simulatedDelayMs: item.latencyMs,
      }),
      latencyMs: item.latencyMs,
      outcome: 'success',
      attemptedAt: new Date(item.at.getTime() + 15000),
    });
  }

  // 2. GitHub Repository Hooks (4 events covering push & pull_request + failed 500 & 200 retry)
  const githubEndpoint = await Endpoint.create({
    userId: demoUser._id,
    name: 'GitHub Repository Hooks',
    slug: 'github-repo-demo',
    description: 'CI/CD deployment & PR status events from acme-corp/hookbench-billing',
    providerPreset: 'github',
    signingSecret: crypto.randomBytes(24).toString('hex'),
    requireSignature: true,
    signatureHeader: 'x-hub-signature-256',
    targetUrl: '/api/mock-targets/flaky',
    status: 'active',
  });

  const ghPush1 = await seedEventRecord({
    endpoint: githubEndpoint,
    payload: createGitHubPushPayload({
      commitMsg: 'chore: bump mongoose to 8.9.5',
      sha: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
      author: 'rohan-dev',
    }),
    eventType: 'push',
    extraHeaders: { 'x-github-event': 'push', 'user-agent': 'GitHub-Hookshot/72b4f12' },
    receivedAt: hoursAgo(6),
  });

  await seedEventRecord({
    endpoint: githubEndpoint,
    payload: createGitHubPushPayload({
      commitMsg: 'fix(hmac): enforce constant-time signature buffer check',
      sha: 'b2c3d4e5f60718293a4b5c6d7e8f901234567890',
      author: 'ananya-sec',
    }),
    eventType: 'push',
    extraHeaders: { 'x-github-event': 'push', 'user-agent': 'GitHub-Hookshot/72b4f12' },
    receivedAt: hoursAgo(4),
  });

  const ghPush3 = await seedEventRecord({
    endpoint: githubEndpoint,
    payload: createGitHubPushPayload({
      commitMsg: 'perf: add compound index on endpointId and receivedAt',
      sha: 'c3d4e5f60718293a4b5c6d7e8f90123456789012',
      author: 'vikram-db',
    }),
    eventType: 'push',
    extraHeaders: { 'x-github-event': 'push', 'user-agent': 'GitHub-Hookshot/72b4f12' },
    receivedAt: hoursAgo(2.5),
  });

  // Failed 500 replay attempt followed by successful 200 retry
  await DeliveryAttempt.create({
    eventId: ghPush3._id,
    endpointId: githubEndpoint._id,
    userId: demoUser._id,
    targetUrl: '/api/mock-targets/flaky',
    requestHeaders: {
      'content-type': 'application/json',
      'x-hookbench-replayed': 'true',
      'x-hookbench-original-event-id': ghPush3._id.toString(),
    },
    requestBody: ghPush3.rawBody,
    isModifiedPayload: false,
    responseStatus: 500,
    responseHeaders: { 'content-type': 'application/json', 'x-mock-target': 'flaky' },
    responseBody: JSON.stringify(
      {
        received: false,
        target: 'flaky',
        error: 'Simulated downstream database lock timeout',
        attempt: 1,
      },
      null,
      2
    ),
    latencyMs: 42,
    outcome: 'http_error',
    attemptedAt: hoursAgo(2.4),
  });

  await DeliveryAttempt.create({
    eventId: ghPush3._id,
    endpointId: githubEndpoint._id,
    userId: demoUser._id,
    targetUrl: '/api/mock-targets/flaky',
    requestHeaders: {
      'content-type': 'application/json',
      'x-hookbench-replayed': 'true',
      'x-hookbench-original-event-id': ghPush3._id.toString(),
    },
    requestBody: ghPush3.rawBody,
    isModifiedPayload: false,
    responseStatus: 200,
    responseHeaders: { 'content-type': 'application/json', 'x-mock-target': 'flaky' },
    responseBody: JSON.stringify(
      {
        received: true,
        target: 'flaky',
        recovered: true,
        attempt: 2,
      },
      null,
      2
    ),
    latencyMs: 36,
    outcome: 'success',
    attemptedAt: hoursAgo(2.35),
  });

  await seedEventRecord({
    endpoint: githubEndpoint,
    payload: createGitHubPullRequestPayload(),
    eventType: 'pull_request',
    extraHeaders: { 'x-github-event': 'pull_request', 'user-agent': 'GitHub-Hookshot/72b4f12' },
    receivedAt: minutesAgo(95),
  });

  await DeliveryAttempt.create({
    eventId: ghPush1._id,
    endpointId: githubEndpoint._id,
    userId: demoUser._id,
    targetUrl: '/api/mock-targets/healthy',
    requestHeaders: { 'content-type': 'application/json', 'x-hookbench-replayed': 'true' },
    requestBody: ghPush1.rawBody,
    isModifiedPayload: false,
    responseStatus: 200,
    responseHeaders: { 'content-type': 'application/json', 'x-mock-target': 'healthy' },
    responseBody: JSON.stringify({ received: true, target: 'healthy' }),
    latencyMs: 38,
    outcome: 'success',
    attemptedAt: hoursAgo(5.9),
  });

  // 3. Razorpay Checkout Webhooks (6 events: 1 baseline, 3 clean, 1 drifted, 1 invalid sig)
  const razorpayEndpoint = await Endpoint.create({
    userId: demoUser._id,
    name: 'Razorpay Checkout Webhooks',
    slug: 'razorpay-checkout-demo',
    description: 'Primary UPI & card checkout capture stream for India storefront',
    providerPreset: 'razorpay',
    signingSecret: crypto.randomBytes(24).toString('hex'),
    requireSignature: true,
    signatureHeader: 'x-hookbench-signature',
    targetUrl: '/api/mock-targets/healthy',
    status: 'active',
  });

  const rz1 = await seedEventRecord({
    endpoint: razorpayEndpoint,
    payload: createRazorpayPayload({ paymentId: 'pay_RzDemo00001', amount: 149900 }),
    eventType: 'payment.captured',
    extraHeaders: { 'user-agent': 'Razorpay-Webhook/1.0' },
    receivedAt: hoursAgo(7),
  });

  await seedEventRecord({
    endpoint: razorpayEndpoint,
    payload: createRazorpayPayload({
      paymentId: 'pay_RzDemo00002',
      amount: 249900,
      email: 'finance@northstar.in',
    }),
    eventType: 'payment.captured',
    extraHeaders: { 'user-agent': 'Razorpay-Webhook/1.0' },
    receivedAt: hoursAgo(4.5),
  });

  await seedEventRecord({
    endpoint: razorpayEndpoint,
    payload: createRazorpayPayload({
      paymentId: 'pay_RzDemo00003',
      amount: 99900,
      email: 'ops@kaveri.co',
    }),
    eventType: 'payment.captured',
    extraHeaders: { 'user-agent': 'Razorpay-Webhook/1.0' },
    receivedAt: hoursAgo(3),
  });

  const rz4 = await seedEventRecord({
    endpoint: razorpayEndpoint,
    payload: createRazorpayPayload({
      paymentId: 'pay_RzDemo00004',
      amount: 49900,
      email: 'orders@induslabs.in',
    }),
    eventType: 'payment.captured',
    extraHeaders: { 'user-agent': 'Razorpay-Webhook/1.0' },
    receivedAt: minutesAgo(65),
  });

  // Invalid HMAC signature event
  await seedEventRecord({
    endpoint: razorpayEndpoint,
    payload: createRazorpayPayload({
      paymentId: 'pay_RzDemo00005',
      amount: 79900,
      email: 'spoof-attempt@unknown.invalid',
    }),
    eventType: 'payment.captured',
    extraHeaders: { 'user-agent': 'curl/8.7.1' },
    corruptSignature: true,
    receivedAt: minutesAgo(32),
  });

  // Drifted event: amount mutated from number -> string and added tax_regime
  const rzDrifted = await seedEventRecord({
    endpoint: razorpayEndpoint,
    payload: createRazorpayPayload({
      paymentId: 'pay_RzDemo00006',
      amount: '149900',
      taxRegime: 'GST_IN',
      email: 'billing@veridian.in',
    }),
    eventType: 'payment.captured',
    extraHeaders: { 'user-agent': 'Razorpay-Webhook/1.0' },
    receivedAt: minutesAgo(12),
  });

  for (const [ev, latencyMs] of [
    [rz1, 34],
    [rz4, 39],
    [rzDrifted, 41],
  ]) {
    await DeliveryAttempt.create({
      eventId: ev._id,
      endpointId: razorpayEndpoint._id,
      userId: demoUser._id,
      targetUrl: '/api/mock-targets/healthy',
      requestHeaders: { 'content-type': 'application/json', 'x-hookbench-replayed': 'true' },
      requestBody: ev.rawBody,
      isModifiedPayload: false,
      responseStatus: 200,
      responseHeaders: { 'content-type': 'application/json', 'x-mock-target': 'healthy' },
      responseBody: JSON.stringify({ received: true, target: 'healthy' }),
      latencyMs,
      outcome: 'success',
      attemptedAt: new Date(ev.receivedAt.getTime() + 10000),
    });
  }

  return demoUser;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const force = process.argv.includes('--force');
  connectDB(env.mongodbUri)
    .then(() => ensureDemoWorkspace({ force }))
    .then((user) => {
      console.log(`Seeded Hookbench demo workspace for ${user.email}`);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectDB();
    });
}
