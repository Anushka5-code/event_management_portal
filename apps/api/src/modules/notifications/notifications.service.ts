import { prisma } from '../../common/prisma';
import { NotFound } from '../../common/errors';

export const NotificationService = {
  // Latest 50 notifications of this user, plus the unread count.
  async list(userId: string) {
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items, unread };
  },

  // A user can mark only their own notification.
  async markRead(userId: string, id: string) {
    const found = await prisma.notification.findFirst({ where: { id, userId } });
    if (!found) throw new NotFound('Notification not found');
    if (!found.readAt) {
      await prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
    }
  },

  async markAllRead(userId: string) {
    await prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  },
};