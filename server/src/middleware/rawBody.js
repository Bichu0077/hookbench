import { AppError } from '../utils/AppError.js';

export const MAX_WEBHOOK_BODY_BYTES = 256 * 1024;

/**
 * Captures the exact raw byte buffer before any JSON parsing occurs,
 * guaranteeing byte-exact HMAC-SHA256 verification and enforcing the 256 KB cap.
 */
export function rawBodyMiddleware(req, _res, next) {
  const declaredLength = Number(req.headers['content-length']);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_WEBHOOK_BODY_BYTES) {
    req.resume();
    return next(
      AppError.payloadTooLarge(
        `Webhook payload exceeds maximum size of ${MAX_WEBHOOK_BODY_BYTES / 1024} KB`
      )
    );
  }

  const chunks = [];
  let totalBytes = 0;
  let settled = false;

  const cleanup = () => {
    req.off('data', onData);
    req.off('end', onEnd);
    req.off('error', onError);
    req.off('aborted', onAborted);
  };

  const onData = (chunk) => {
    if (settled) return;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;

    if (totalBytes > MAX_WEBHOOK_BODY_BYTES) {
      settled = true;
      cleanup();
      req.pause();
      next(
        AppError.payloadTooLarge(
          `Webhook payload exceeds maximum size of ${MAX_WEBHOOK_BODY_BYTES / 1024} KB`
        )
      );
      return;
    }

    chunks.push(buf);
  };

  const onEnd = () => {
    if (settled) return;
    settled = true;
    cleanup();
    const rawBuffer = Buffer.concat(chunks);
    req.rawBody = rawBuffer;
    req.rawBodyString = rawBuffer.toString('utf8');
    next();
  };

  const onError = (err) => {
    if (settled) return;
    settled = true;
    cleanup();
    next(err);
  };

  const onAborted = () => {
    if (settled) return;
    settled = true;
    cleanup();
    next(new AppError(400, 'REQUEST_ABORTED', 'Incoming webhook request was aborted'));
  };

  req.on('data', onData);
  req.on('end', onEnd);
  req.on('error', onError);
  req.on('aborted', onAborted);
}
