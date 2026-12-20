import { beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { mockMailer, resetMailerMocks } from './helpers/mailer';
import { resetDatabase } from './helpers/db';
import { prisma } from '../common/prisma';
import { initDummyHash } from '../common/password';

// ---------------------------------------------------------------------------
// SAFETY: resetDatabase() deletes every row. Refuse to run unless the
// database name ends in "_test".
// ---------------------------------------------------------------------------
const dbUrl = process.env.DATABASE_URL ?? '';
const dbName = dbUrl.split('?')[0].split('/').pop() ?? '';
if (!dbName.endsWith('_test')) {
  throw new Error(
    `Refusing to run tests: database "${dbName}" does not end with "_test".`,
  );
}

// Mock the mailer so no real emails are sent during tests.
vi.mock('../common/mailer', () => mockMailer);

// The server calls this at startup. Tests load the app without the server,
// so we call it here once.
beforeAll(async () => {
  await initDummyHash();
});

// Before each test: clean the database and reset mailer call history.
beforeEach(async () => {
  await resetDatabase();
  resetMailerMocks();
});

// After all tests in a file: disconnect Prisma.
afterAll(async () => {
  await prisma.$disconnect();
});
