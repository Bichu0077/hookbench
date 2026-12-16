import { AppError } from '../utils/AppError.js';

function formatZodIssues(issues, target) {
  return issues.map((issue) => ({
    location: target,
    field: issue.path.length > 0 ? issue.path.join('.') : target,
    message: issue.message,
  }));
}

/**
 * Validates request body, params, and/or query against Zod schemas.
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const errors = [];

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        errors.push(...formatZodIssues(result.error.issues, 'params'));
      } else {
        req.params = result.data;
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        errors.push(...formatZodIssues(result.error.issues, 'query'));
      } else {
        req.query = result.data;
      }
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        errors.push(...formatZodIssues(result.error.issues, 'body'));
      } else {
        req.body = result.data;
      }
    }

    if (errors.length > 0) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', errors)
      );
    }

    return next();
  };
}
