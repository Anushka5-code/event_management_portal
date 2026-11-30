import { Request, Response, NextFunction } from 'express';
import { Forbidden } from '../errors.js';

/**
 * Requires the authenticated user to have the ADMIN global role.
 * Must be used after the `authenticate` middleware.
 */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user || !req.user.roles.includes('ADMIN')) {
    return next(new Forbidden('Admin access required'));
  }
  next();
}
