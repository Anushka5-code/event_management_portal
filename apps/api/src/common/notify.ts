import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import logger from './logger';
import { sendNotificationEmail } from './mailer';

// Longer than the 5 second transaction limit, so the change is saved or undone by then.
const EMAIL_DELAY_MS = 6000;

async function emailSaved(ids: string[], message: string, link: string | null): Promise<void> {
  // If the transaction was undone, these rows do not exist and no email goes out.
  const rows = await prisma.notification.findMany({
    where: { id: { in: ids } },
    select: { user: { select: { email: true } } },
  });
  for (const row of rows) {
    await sendNotificationEmail(row.user.email, message, link);
  }
}

// Creates one in-app notification per user, then emails them.
export async function notify(
  tx: Prisma.TransactionClient,
  userIds: string[],
  type: string,
  message: string,
  link?: string,
): Promise<void> {
  const unique = Array.from(new Set(userIds));
  if (unique.length === 0) return;

  const ids: string[] = [];
  for (const userId of unique) {
    const row = await tx.notification.create({
      data: { userId, type, payload: { message, link: link ?? null } },
    });
    ids.push(row.id);
  }

  setTimeout(() => {
    emailSaved(ids, message, link ?? null).catch((err) =>
      logger.error({ err }, 'notification email failed'),
    );
  }, EMAIL_DELAY_MS);
}