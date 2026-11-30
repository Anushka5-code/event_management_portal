import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../jwt.js';
import { prisma } from '../prisma.js';
import { Unauthorized } from '../errors.js';

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new Unauthorized('Missing access token');
    }

    const token = authHeader.slice(7);
    const payload = verifyAccessToken(token);

    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.isActive) {
      throw new Unauthorized('User not found or inactive');
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}
