let flakyInvocationCount = 0;

export function resetFlakyCounter() {
  flakyInvocationCount = 0;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes a deterministic built-in mock receiver target.
 * Shared between HTTP routes (/api/mock-targets/*) and in-process replay resolution.
 */
export async function executeMockTarget(kind, payloadPreview = null) {
  switch (kind) {
    case 'healthy': {
      await sleep(35);
      return {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'x-mock-target': 'healthy',
        },
        body: {
          received: true,
          target: 'healthy',
          verifiedAt: new Date().toISOString(),
          echoKeys:
            payloadPreview && typeof payloadPreview === 'object'
              ? Object.keys(payloadPreview).slice(0, 8)
              : [],
        },
      };
    }

    case 'slow': {
      const delayMs = 700 + Math.floor(Math.random() * 350);
      await sleep(delayMs);
      return {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'x-mock-target': 'slow',
          'x-simulated-delay-ms': String(delayMs),
        },
        body: {
          received: true,
          target: 'slow',
          simulatedDelayMs: delayMs,
          verifiedAt: new Date().toISOString(),
        },
      };
    }

    case 'flaky': {
      flakyInvocationCount += 1;
      await sleep(30);
      const isOddAttempt = flakyInvocationCount % 2 === 1;

      if (isOddAttempt) {
        return {
          status: 500,
          headers: {
            'content-type': 'application/json',
            'x-mock-target': 'flaky',
            'x-flaky-attempt': String(flakyInvocationCount),
          },
          body: {
            received: false,
            target: 'flaky',
            error: 'Simulated downstream database lock timeout',
            attempt: flakyInvocationCount,
            hint: 'Retry this delivery — even attempts recover with 200 OK.',
          },
        };
      }

      return {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'x-mock-target': 'flaky',
          'x-flaky-attempt': String(flakyInvocationCount),
        },
        body: {
          received: true,
          target: 'flaky',
          recovered: true,
          attempt: flakyInvocationCount,
          verifiedAt: new Date().toISOString(),
        },
      };
    }

    case 'rate-limited': {
      await sleep(20);
      return {
        status: 429,
        headers: {
          'content-type': 'application/json',
          'retry-after': '30',
          'x-mock-target': 'rate-limited',
        },
        body: {
          received: false,
          target: 'rate-limited',
          error: 'Downstream receiver rate limit exceeded',
          retryAfterSeconds: 30,
        },
      };
    }

    default:
      return null;
  }
}

function createMockTargetHandler(kind) {
  return async (req, res, next) => {
    try {
      const result = await executeMockTarget(kind, req.body);
      for (const [key, value] of Object.entries(result.headers)) {
        res.setHeader(key, value);
      }
      return res.status(result.status).json(result.body);
    } catch (err) {
      return next(err);
    }
  };
}

export const handleHealthyMock = createMockTargetHandler('healthy');
export const handleSlowMock = createMockTargetHandler('slow');
export const handleFlakyMock = createMockTargetHandler('flaky');
export const handleRateLimitedMock = createMockTargetHandler('rate-limited');
