import type { Prisma } from '@prisma/client';

// Creates one in-app notification per user, inside the caller's transaction.
export async function notify(
  tx: Prisma.TransactionClient,
  userIds: string[],
  type: string,
  message: string,
  link?: string,
): Promise<void> {
  const unique = Array.from(new Set(userIds));
  if (unique.length === 0) return;

  await tx.notification.createMany({
    data: unique.map((userId) => ({
      userId,
      type,
      payload: { message, link: link ?? null },
    })),
  });
}