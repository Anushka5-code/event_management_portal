import { EventStatus } from '@prisma/client';
import { prisma } from './prisma';
import logger from './logger';

async function closeExpired(): Promise<void> {
  await prisma.event.updateMany({
    where: {
      status: EventStatus.PUBLISHED,
      deletedAt: null,
      registrationDeadline: { lt: new Date() },
    },
    data: { status: EventStatus.REGISTRATION_CLOSED },
  });
}

// Runs when the API starts, then every minute.
export function startRegistrationCloser(): void {
  const run = () => {
    closeExpired().catch((err) => logger.error({ err }, 'closing registrations failed'));
  };
  run();
  setInterval(run, 60_000);
}