import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { getAnalyticsOverview } from '../controllers/analyticsController.js';

const router = Router();

const overviewSchema = {
  query: z.object({
    endpointId: z
      .string()
      .regex(/^[0-9a-fA-F]{24}$/, 'Invalid endpointId')
      .optional(),
  }),
};

router.use(requireAuth);
router.get('/overview', validate(overviewSchema), getAnalyticsOverview);

export default router;
