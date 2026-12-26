import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { prisma } from '../../common/prisma';
import { PUBLIC_STATUSES } from '../events/events.service';
import { NotificationController as C } from './notifications.controller';

// Mounted at /me/notifications
export const notificationsRouter = Router();
notificationsRouter.use(authenticate);
notificationsRouter.get('/', C.list);

// Posters of the events mentioned in my notifications, as { eventId: image }.
notificationsRouter.get('/posters', async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const notes = await prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const ids = notes
      .map((n) => (n.payload as { link?: string | null }).link?.match(/^\/events\/([^/]+)/)?.[1])
      .filter((id): id is string => !!id);
    const events = await prisma.event.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
        poster: { not: null },
        OR: [
          { status: { in: PUBLIC_STATUSES } },
          { team: { some: { userId } } },
          { approvals: { some: { approverId: userId } } },
        ],
      },
      select: { id: true, poster: true },
    });
    res.json(Object.fromEntries(events.map((e) => [e.id, e.poster])));
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/read-all', C.markAllRead);
notificationsRouter.post('/:id/read', C.markRead);