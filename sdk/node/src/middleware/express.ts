import type { UsageTracker } from '../index.js';
import type { ErrorContext } from '../types.js';

/**
 * Minimal Express-compatible type definitions.
 * We avoid importing express types to maintain zero dependencies.
 */
interface ExpressRequest {
  method: string;
  path: string;
  headers?: Record<string, string | string[] | undefined>;
}

interface ExpressResponse {
  statusCode: number;
}

type NextFunction = (err?: unknown) => void;

type ExpressErrorMiddleware = (
  err: Error,
  req: ExpressRequest,
  res: ExpressResponse,
  next: NextFunction,
) => void;

/**
 * Create an Express error-handling middleware that captures exceptions
 * with the Usage Tracker SDK.
 *
 * Usage:
 * ```ts
 * app.use(tracker.expressErrorHandler());
 * ```
 *
 * The middleware always calls `next(err)` so that downstream error
 * handlers (including Express's default handler) still execute.
 */
export function createExpressErrorHandler(tracker: UsageTracker): ExpressErrorMiddleware {
  return (err: Error, req: ExpressRequest, res: ExpressResponse, next: NextFunction): void => {
    const endpoint = `${req.method} ${req.path}`;
    const httpStatus = res.statusCode >= 400 ? res.statusCode : 500;

    const context: ErrorContext = {
      endpoint,
      httpStatus,
      severity: httpStatus >= 500 ? 'error' : 'warning',
    };

    // Extract request ID from common headers.
    const requestId = req.headers?.['x-request-id'];
    if (typeof requestId === 'string') {
      context.requestId = requestId;
    }

    try {
      tracker.captureException(err, context);
    } catch {
      // Never interfere with the request pipeline.
    }

    next(err);
  };
}
