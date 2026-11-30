import { Request, Response, NextFunction } from 'express';
import { AppError, BadRequest } from '../errors.js';
import logger from '../logger.js';

/**
 * Global error-handling middleware.
 * Maps AppError subclasses to their HTTP status codes.
 * Logs unexpected errors at the `error` level and returns a generic 500.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof BadRequest && err.details) {
    res.status(400).json({
      error: err.message,
      code: err.code,
      details: err.details,
    });
    return;
  }

  if (err instanceof AppError) {
    const body: Record<string, unknown> = {
      error: err.message,
    };
    if (err.code) {
      body.code = err.code;
    }
    res.status(err.statusCode).json(body);
    return;
  }

  // Unexpected error — log full details, return generic message
  logger.error({ err }, 'Unhandled error');
  res.status(500).json({ error: 'Internal server error' });
}
