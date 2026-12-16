import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  getEventDetail,
  deleteEvent,
  replayEvent,
} from '../controllers/eventController.js';

const router = Router();

const eventIdParam = {
  params: z.object({
    eventId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid eventId'),
  }),
};

const replaySchema = {
  ...eventIdParam,
  body: z.object({
    targetUrl: z.string().trim().min(1).max(1024).optional(),
    overridePayload: z.any().optional(),
    resign: z.boolean().optional().default(true),
  }),
};

router.use(requireAuth);
router.get('/:eventId', validate(eventIdParam), getEventDetail);
router.delete('/:eventId', validate(eventIdParam), deleteEvent);
router.post('/:eventId/replay', validate(replaySchema), replayEvent);

export default router;
