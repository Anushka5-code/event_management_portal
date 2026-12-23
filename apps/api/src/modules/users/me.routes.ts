import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { validate } from '../../common/middleware/validate';
import { UpdateProfileSchema } from '@college-portal/shared';
import { MeController } from './me.controller';
import { prisma } from '../../common/prisma';

export const meRouter = Router();

meRouter.get('/', authenticate, MeController.getMe);
meRouter.patch('/', authenticate, validate(UpdateProfileSchema), MeController.updateMe);
meRouter.get('/departments', authenticate, async (_req, res, next) => {
  try {
    res.json(await prisma.department.findMany({ orderBy: { name: 'asc' } }));
  } catch (err) {
    next(err);
  }
});