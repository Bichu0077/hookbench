export class AppError extends Error {
  /**
   * Operational application error with HTTP status, stable machine code, and optional details.
   */
  constructor(statusCode, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }

  static badRequest(message, details = null, code = 'BAD_REQUEST') {
    return new AppError(400, code, message, details);
  }

  static unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED') {
    return new AppError(401, code, message);
  }

  static forbidden(message = 'Access denied', code = 'FORBIDDEN') {
    return new AppError(403, code, message);
  }

  static notFound(message = 'Resource not found', code = 'NOT_FOUND') {
    return new AppError(404, code, message);
  }

  static conflict(message, code = 'CONFLICT') {
    return new AppError(409, code, message);
  }

  static payloadTooLarge(message = 'Payload exceeds maximum allowed size') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', message);
  }

  static locked(message = 'Endpoint is currently paused') {
    return new AppError(423, 'ENDPOINT_PAUSED', message);
  }
}
