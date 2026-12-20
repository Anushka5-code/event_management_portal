import { describe, it, expect } from 'vitest';
import { spawnSync } from 'child_process';
import path from 'path';
import { prisma } from '../common/prisma';

// apps/api folder (this file is in apps/api/src/tests)
const API_DIR = path.resolve(__dirname, '..', '..');
const TS_NODE_BIN = require.resolve('ts-node/dist/bin.js');

/**
 * Runs prisma/seed.ts in a separate process.
 * DATABASE_URL is inherited from this test run, so it points to the _test database.
 * dotenv does not override variables that are already set.
 */
function runSeed(nodeEnv: string) {
  const dbName = (process.env.DATABASE_URL ?? '').split('?')[0].split('/').pop() ?? '';
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to run the seed: database "${dbName}" does not end with "_test".`);
  }

  return spawnSync(
    process.execPath,
    [TS_NODE_BIN, '--transpile-only', '--project', 'tsconfig.seed.json', 'prisma/seed.ts'],
    {
      cwd: API_DIR,
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_ENV: nodeEnv,
        COLLEGE_EMAIL_DOMAIN: 'test.edu',
      },
    },
  );
}

describe('prisma/seed.ts', () => {
  it('refuses to run when NODE_ENV=production (exit code 1, nothing written)', () => {
    const res = runSeed('production');

    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/must not run in production/i);

    return prisma.user.count().then((count) => {
      expect(count).toBe(0);
    });
  }, 90000);

  it('creates users on the first run and prints each password once', async () => {
    const res = runSeed('development');

    expect(res.status).toBe(0);

    const printedPasswords = (res.stdout.match(/password\s*:/g) ?? []).length;
    expect(printedPasswords).toBe(8);

    const admin = await prisma.user.findUnique({ where: { email: 'admin@test.edu' } });
    expect(admin).not.toBeNull();
    expect(admin?.roles).toContain('ADMIN');
    expect(admin?.emailVerifiedAt).not.toBeNull();

    const userCount = await prisma.user.count();
    expect(userCount).toBe(8);
  }, 90000);

  it('second run skips existing users and prints no passwords', async () => {
    const first = runSeed('development');
    expect(first.status).toBe(0);

    const second = runSeed('development');
    expect(second.status).toBe(0);

    expect(second.stdout).not.toMatch(/password\s*:/);
    expect((second.stdout.match(/User exists, skipped/g) ?? []).length).toBe(8);

    const userCount = await prisma.user.count();
    expect(userCount).toBe(8);
  }, 90000);
});