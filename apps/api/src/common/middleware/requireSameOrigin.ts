import { Request, Response, NextFunction } from 'express';
import { env } from '../../config/env.js';
import { Forbidden } from '../errors.js';

/**
 * Ensures the request Origin matches the configured FRONTEND_URL.
 * Used on /auth/refresh and /auth/logout to prevent CSRF.
 * A missing Origin header is also rejected.
 */
export function requireSameOrigin(req: Request, _res: Response, next: NextFunction): void {
  const frontendOrigin = new URL(env.FRONTEND_URL).origin;
  const requestOrigin = req.headers.origin;

  if (!requestOrigin || requestOrigin !== frontendOrigin) {
    return next(new Forbidden('Origin not allowed'));
  }

  next();
}
