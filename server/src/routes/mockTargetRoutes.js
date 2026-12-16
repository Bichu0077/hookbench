import { Router } from 'express';
import {
  handleHealthyMock,
  handleSlowMock,
  handleFlakyMock,
  handleRateLimitedMock,
} from '../controllers/mockTargetController.js';

const router = Router();

for (const method of ['post', 'put', 'patch']) {
  router[method]('/healthy', handleHealthyMock);
  router[method]('/slow', handleSlowMock);
  router[method]('/flaky', handleFlakyMock);
  router[method]('/rate-limited', handleRateLimitedMock);
}

export default router;
