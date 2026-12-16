import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import ingestRoutes from './routes/ingestRoutes.js';
import authRoutes from './routes/authRoutes.js';
import endpointRoutes from './routes/endpointRoutes.js';
import eventRoutes from './routes/eventRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import mockTargetRoutes from './routes/mockTargetRoutes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = env.clientOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'hookbench-api',
      timestamp: new Date().toISOString(),
    });
  });

  // Public ingestion route MUST be mounted before express.json() to preserve exact raw bytes
  app.use('/ingest', ingestRoutes);

  // Standard JSON parsing for control-plane API and mock receiver targets
  app.use(express.json({ limit: '512kb' }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.nodeEnv === 'test',
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again shortly.',
      },
    },
  });

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/endpoints', endpointRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/mock-targets', mockTargetRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
