import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

function extractBearerToken(req, { allowQueryToken = false } = {}) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  if (allowQueryToken && typeof req.query?.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }

  return null;
}

function createAuthMiddleware({ allowQueryToken = false } = {}) {
  return async (req, _res, next) => {
    try {
      const token = extractBearerToken(req, { allowQueryToken });
      if (!token) {
        return next(AppError.unauthorized('Missing authentication token'));
      }

      let decoded;
      try {
        decoded = jwt.verify(token, env.jwtSecret);
      } catch {
        return next(AppError.unauthorized('Invalid or expired authentication token'));
      }

      const user = await User.findById(decoded.sub).select('_id name email isDemo').lean();
      if (!user) {
        return next(AppError.unauthorized('Authenticated user no longer exists'));
      }

      req.user = {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        isDemo: Boolean(user.isDemo),
      };

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export const requireAuth = createAuthMiddleware({ allowQueryToken: false });
export const requireSseAuth = createAuthMiddleware({ allowQueryToken: true });
