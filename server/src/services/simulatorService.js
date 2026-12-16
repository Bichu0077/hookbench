import { nanoid } from 'nanoid';
import { computeSignature } from './hmacService.js';

export const SIMULATION_PRESETS = [
  'stripe_payment_succeeded',
  'stripe_payment_drifted',
  'razorpay_payment_captured',
  'github_push_bad_sig',
  'custom_payload',
];

function buildStripePayload({ drifted = false } = {}) {
  const paymentIntent = {
    id: `pi_${nanoid(14)}`,
    object: 'payment_intent',
    amount: drifted ? '4900' : 4900,
    currency: 'usd',
    status: 'succeeded',
    customer: `cus_${nanoid(10)}`,
    payment_method_types: ['card'],
    metadata: {
      order_id: `ord_${nanoid(8)}`,
      plan: 'pro_monthly',
    },
  };

  if (drifted) {
    paymentIntent.tax_region = 'US-CA';
  }

  return {
    id: `evt_${nanoid(16)}`,
    object: 'event',
    api_version: '2024-06-20',
    created: Math.floor(Date.now() / 1000),
    type: 'payment_intent.succeeded',
    data: {
      object: paymentIntent,
    },
  };
}

function buildRazorpayPayload() {
  return {
    entity: 'event',
    account_id: 'acc_HookbenchDemo01',
    event: 'payment.captured',
    contains: ['payment'],
    created_at: Math.floor(Date.now() / 1000),
    payload: {
      payment: {
        entity: {
          id: `pay_${nanoid(12)}`,
          entity: 'payment',
          amount: 149900,
          currency: 'INR',
          status: 'captured',
          order_id: `order_${nanoid(10)}`,
          method: 'upi',
          captured: true,
          email: 'billing@acme.example',
          contact: '+919876543210',
        },
      },
    },
  };
}

function buildGitHubPushPayload() {
  return {
    ref: 'refs/heads/main',
    before: '4b825dc642cb6eb9a060e54bf8d69288fbee4904',
    after: '9f8e7d6c5b4a3210fedcba9876543210abcdef12',
    repository: {
      id: 842109412,
      name: 'checkout-api',
      full_name: 'acme-corp/checkout-api',
      private: true,
    },
    pusher: {
      name: 'sre-bot',
      email: 'sre-bot@acme.example',
    },
    commits: [
      {
        id: '9f8e7d6c5b4a3210fedcba9876543210abcdef12',
        message: 'fix(webhooks): enforce idempotency key ttl',
        author: {
          name: 'Aarav Mehta',
          username: 'amehta',
        },
      },
    ],
  };
}

/**
 * Generates realistic signed or deliberately invalid webhook payload descriptors
 * for the endpoint simulator.
 */
export function buildSimulatedWebhook({
  preset,
  endpoint,
  customPayload,
  customEventType,
  invalidSignature = false,
}) {
  const sigHeader = (endpoint.signatureHeader || 'x-hookbench-signature').toLowerCase();
  let payload;
  let headers = {
    'content-type': 'application/json',
    'x-hookbench-simulated': 'true',
  };
  let shouldCorruptSig = Boolean(invalidSignature);

  switch (preset) {
    case 'stripe_payment_succeeded':
      payload = buildStripePayload({ drifted: false });
      headers['user-agent'] = 'Stripe/1.0 (+https://stripe.com/docs/webhooks)';
      break;
    case 'stripe_payment_drifted':
      payload = buildStripePayload({ drifted: true });
      headers['user-agent'] = 'Stripe/1.0 (+https://stripe.com/docs/webhooks)';
      break;
    case 'razorpay_payment_captured':
      payload = buildRazorpayPayload();
      headers['user-agent'] = 'Razorpay-Webhook/1.0';
      break;
    case 'github_push_bad_sig':
      payload = buildGitHubPushPayload();
      headers['user-agent'] = 'GitHub-Hookshot/72b4f12';
      headers['x-github-event'] = 'push';
      shouldCorruptSig = true;
      break;
    case 'custom_payload':
      payload =
        customPayload !== undefined
          ? customPayload
          : {
              type: customEventType || 'custom.test_event',
              timestamp: new Date().toISOString(),
              data: { ok: true },
            };
      if (customEventType && typeof payload === 'object' && payload !== null && !payload.type && !payload.event) {
        headers['x-hookbench-event'] = customEventType;
      }
      headers['user-agent'] = 'Hookbench-Simulator/1.0';
      break;
    default:
      throw new Error(`Unsupported simulation preset: ${preset}`);
  }

  const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
  const rawBuffer = Buffer.from(rawBody, 'utf8');

  if (endpoint.requireSignature && endpoint.signingSecret) {
    if (shouldCorruptSig) {
      headers[sigHeader] = 'sha256=0000000000000000000000000000000000000000000000000000000000deadbeef';
    } else {
      headers[sigHeader] = computeSignature(rawBuffer, endpoint.signingSecret, { prefix: 'sha256=' });
    }
  }

  return {
    method: 'POST',
    headers,
    rawBuffer,
    sourceIp: '127.0.0.1',
  };
}
