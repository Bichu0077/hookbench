import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
      const normalized = val.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return undefined;
  });

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/hookbench'),
    JWT_SECRET: z.string().optional(),
    JWT_EXPIRES_IN: z.string().min(1).default('7d'),
    CLIENT_ORIGIN: z.string().min(1).default('http://localhost:5173'),
    ALLOW_LOCAL_REPLAY: booleanFromEnv,
    SELF_BASE_URL: z.string().url().default('http://127.0.0.1:4000'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && (!data.JWT_SECRET || data.JWT_SECRET.length < 16)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be set to at least 16 characters in production.',
      });
    }
  });

export function loadEnv(rawEnv = process.env) {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  const data = parsed.data;
  const fallbackSecret = 'hookbench-local-dev-secret-change-me-in-production';

  return {
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    mongodbUri: data.MONGODB_URI,
    jwtSecret: data.JWT_SECRET && data.JWT_SECRET.length > 0 ? data.JWT_SECRET : fallbackSecret,
    jwtExpiresIn: data.JWT_EXPIRES_IN,
    clientOrigin: data.CLIENT_ORIGIN,
    allowLocalReplay:
      data.ALLOW_LOCAL_REPLAY !== undefined
        ? data.ALLOW_LOCAL_REPLAY
        : data.NODE_ENV !== 'production',
    selfBaseUrl: data.SELF_BASE_URL.replace(/\/+$/, ''),
  };
}

export const env = loadEnv();
