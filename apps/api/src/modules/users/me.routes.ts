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
// Calculated from attendance each time, never stored.
meRouter.get('/points', authenticate, async (req, res, next) => {
  try {
    const rows = await prisma.attendance.findMany({
      where: {
        userId: req.user!.id,
        event: { deletedAt: null, status: { in: ['COMPLETED', 'CERTIFICATES_ISSUED'] } },
      },
      select: { event: { select: { points: true } } },
    });
    res.json({ points: rows.reduce((sum, r) => sum + r.event.points, 0) });
  } catch (err) {
    next(err);
  }
});
meRouter.get('/approving', authenticate, async (req, res, next) => {
  try {
    res.json(
      await prisma.event.findMany({
        where: { deletedAt: null, approvals: { some: { approverId: req.user!.id } } },
        select: { id: true, title: true },
        orderBy: { startsAt: 'desc' },
      }),
    );
  } catch (err) {
    next(err);
  }
});