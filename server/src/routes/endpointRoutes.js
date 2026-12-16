import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireSseAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  listEndpoints,
  createEndpoint,
  updateEndpoint,
  deleteEndpoint,
  setBaseline,
  simulateEndpoint,
} from '../controllers/endpointController.js';
import {
  listEndpointEvents,
  streamEndpointEvents,
} from '../controllers/eventController.js';
import { SIMULATION_PRESETS } from '../services/simulatorService.js';

const router = Router();

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid MongoDB ObjectId');

const targetUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (!val) return true;
      if (val.startsWith('/api/mock-targets/')) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'Target URL must be empty, a built-in /api/mock-targets/* path, or an http(s) URL' }
  );

const idParam = {
  params: z.object({
    id: objectIdSchema,
  }),
};

const createEndpointSchema = {
  body: z.object({
    name: z.string().trim().min(1, 'Endpoint name is required').max(100),
    description: z.string().trim().max(300).optional(),
    providerPreset: z.enum(['stripe', 'github', 'razorpay', 'custom']).optional(),
    targetUrl: targetUrlSchema.optional(),
    signatureHeader: z.string().trim().min(1).max(64).optional(),
    requireSignature: z.boolean().optional(),
    signingSecret: z.string().trim().min(8).max(256).optional(),
  }),
};

const updateEndpointSchema = {
  ...idParam,
  body: z.object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(300).optional(),
    providerPreset: z.enum(['stripe', 'github', 'razorpay', 'custom']).optional(),
    targetUrl: targetUrlSchema.optional(),
    signatureHeader: z.string().trim().min(1).max(64).optional(),
    requireSignature: z.boolean().optional(),
    signingSecret: z.string().trim().min(8).max(256).optional(),
    regenerateSecret: z.boolean().optional(),
    status: z.enum(['active', 'paused']).optional(),
  }),
};

const setBaselineSchema = {
  ...idParam,
  body: z.object({
    eventId: objectIdSchema,
  }),
};

const simulateSchema = {
  ...idParam,
  body: z.object({
    preset: z.enum(SIMULATION_PRESETS),
    customPayload: z.any().optional(),
    customEventType: z.string().trim().max(120).optional(),
    invalidSignature: z.boolean().optional(),
  }),
};

const listEventsSchema = {
  ...idParam,
  query: z.object({
    signatureStatus: z.enum(['verified', 'invalid', 'missing', 'not_configured']).optional(),
    driftStatus: z.enum(['baseline', 'clean', 'drifted', 'non_json']).optional(),
    eventType: z.string().trim().max(120).optional(),
    q: z.string().max(200).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }),
};

// SSE stream uses query-token or bearer auth
router.get('/:id/stream', requireSseAuth, validate(idParam), streamEndpointEvents);

// Standard REST routes
router.use(requireAuth);
router.get('/', listEndpoints);
router.post('/', validate(createEndpointSchema), createEndpoint);
router.patch('/:id', validate(updateEndpointSchema), updateEndpoint);
router.delete('/:id', validate(idParam), deleteEndpoint);
router.post('/:id/baseline', validate(setBaselineSchema), setBaseline);
router.post('/:id/simulate', validate(simulateSchema), simulateEndpoint);
router.get('/:id/events', validate(listEventsSchema), listEndpointEvents);

export default router;
