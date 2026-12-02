/**
 * create-admin — creates the first (or any additional) Admin user.
 *
 * Works in any NODE_ENV including production.
 *
 * Usage:
 *   npx ts-node --project scripts/tsconfig.json scripts/create-admin.ts \
 *     --name "Alice Smith" --email alice@college.edu
 *
 * Or via the npm script:
 *   npm run create-admin -- --name "Alice Smith" --email alice@college.edu
 *
 * The generated password is printed exactly once and never stored anywhere.
 */

import 'dotenv/config';
import crypto from 'crypto';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';

// ── Argument parsing ──────────────────────────────────────────────────────────

function parseArgs(argv: string[]): { name: string; email: string } {
  const args = argv.slice(2); // strip 'node' and script path
  let name: string | undefined;
  let email: string | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--name' && args[i + 1]) {
      name = args[++i];
    } else if (args[i] === '--email' && args[i + 1]) {
      email = args[++i];
    }
  }

  if (!name || name.trim() === '') {
    console.error('ERROR: --name is required and must not be empty.');
    console.error('Usage: create-admin --name "Full Name" --email user@domain.com');
    process.exit(1);
  }
  if (!email || email.trim() === '') {
    console.error('ERROR: --email is required and must not be empty.');
    console.error('Usage: create-admin --name "Full Name" --email user@domain.com');
    process.exit(1);
  }

  return { name: name.trim(), email: email.trim().toLowerCase() };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function randomPassword(): string {
  // 16 random bytes → 32 hex chars, comfortably above the 10-char minimum
  return crypto.randomBytes(16).toString('hex');
}

async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

// ── Main ─────────────────────────────────────────────────────────────────────

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const { name, email } = parseArgs(process.argv);

  // Fail fast if the email is already taken
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.error(`ERROR: A user with email "${email}" already exists.`);
    process.exit(1);
  }

  const password = randomPassword();
  const passwordHash = await hashPassword(password);
  const now = new Date();

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name,
        email,
        passwordHash,
        roles: ['ADMIN'],
        emailVerifiedAt: now,
        isActive: true,
      },
    });

    // Audit log entry for the role grant
    await tx.auditLog.create({
      data: {
        actorId: null, // system-level action — no authenticated actor
        action: 'role:grant',
        entity: 'User',
        entityId: created.id,
        meta: {
          role: 'ADMIN',
          source: 'create-admin script',
        },
      },
    });

    return created;
  });

  console.log('\nAdmin user created successfully.');
  console.log(`  id    : ${user.id}`);
  console.log(`  name  : ${user.name}`);
  console.log(`  email : ${user.email}`);
  console.log(`\n  password : ${password}`);
  console.log('\n  Store this password now — it will not be shown again.\n');
}

main()
  .catch((err) => {
    console.error('create-admin failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
