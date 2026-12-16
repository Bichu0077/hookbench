import { Router } from 'express';
import { z } from 'zod';
import { register, login, demoLogin, getMe } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const registerSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: z.string().trim().email('Please provide a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  }),
};

const loginSchema = {
  body: z.object({
    email: z.string().trim().email('Please provide a valid email address'),
    password: z.string().min(1, 'Password is required'),
  }),
};

router.post('/register', validate(registerSchema), register);
router.post('/login', validate(loginSchema), login);
router.post('/demo', demoLogin);
router.get('/me', requireAuth, getMe);

export default router;
