import { Router } from 'express';
import { z } from 'zod';
import { rawBodyMiddleware } from '../middleware/rawBody.js';
import { validate } from '../middleware/validate.js';
import { ingestWebhook } from '../controllers/ingestController.js';

const router = Router();

const slugParamsSchema = {
  params: z.object({
    slug: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid endpoint slug'),
  }),
};

router.post('/:slug', validate(slugParamsSchema), rawBodyMiddleware, ingestWebhook);
router.put('/:slug', validate(slugParamsSchema), rawBodyMiddleware, ingestWebhook);
router.patch('/:slug', validate(slugParamsSchema), rawBodyMiddleware, ingestWebhook);

export default router;
