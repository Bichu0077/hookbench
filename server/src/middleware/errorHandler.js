import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export function notFoundHandler(req, _res, next) {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} not found`, 'ROUTE_NOT_FOUND'));
}

export function errorHandler(err, _req, res, _next) {
  let statusCode = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected server error occurred';
  let details = null;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err?.type === 'entity.too.large' || err?.status === 413) {
    statusCode = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request payload exceeds maximum allowed size';
  } else if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err?.status === 400)) {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON in request body';
  } else if (err?.name === 'ValidationError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Database validation failed';
    details = Object.values(err.errors || {}).map((item) => ({
      field: item.path,
      message: item.message,
    }));
  } else if (err?.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_ID';
    message = `Invalid identifier for field "${err.path}"`;
  } else if (err?.code === 11000) {
    statusCode = 409;
    code = 'CONFLICT';
    const keys = Object.keys(err.keyPattern || {});
    message = keys.length
      ? `A record with that ${keys.join(', ')} already exists`
      : 'Duplicate record conflict';
  }

  if (statusCode >= 500 && env.nodeEnv !== 'test') {
    console.error('[Hookbench Error]', err);
  }

  const payload = {
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  };

  if (env.nodeEnv === 'development' && statusCode >= 500 && err?.stack) {
    payload.error.stack = err.stack;
  }

  return res.status(statusCode).json(payload);
}
