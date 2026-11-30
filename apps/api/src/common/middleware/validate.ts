import { Request, Response, NextFunction } from 'express';
import { ZodSchema } from 'zod';
import { BadRequest } from '../errors.js';

/**
 * Validates req.body against the given Zod schema.
 * On success, replaces req.body with the parsed (typed) data.
 * On failure, calls next() with a BadRequest error carrying Zod details.
 */
export function validate(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(BadRequest.fromZod(result.error));
    }
    req.body = result.data;
    next();
  };
}
