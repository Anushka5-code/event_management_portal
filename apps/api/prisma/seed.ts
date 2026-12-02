/**
 * Development seed — idempotent, refuses to run in production.
 *
 * Run with:  npx prisma db seed
 *
 * For each user it checks for an existing record with findUnique.
 * If the user does not yet exist it is created and the plaintext password is
 * printed once to stdout.  On subsequent runs the user is skipped silently.
 */

import 'dotenv/config';
import crypto from 'crypto';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';

// ── Guard ────────────────────────────────────────────────────────────────────

if (process.env.NODE_ENV === 'production') {
  console.error('ERROR: Seed script must not run in production (NODE_ENV=production).');
  process.exit(1);
}

const domain = process.env.COLLEGE_EMAIL_DOMAIN;
if (!domain) {
  console.error('ERROR: COLLEGE_EMAIL_DOMAIN environment variable is not set.');
  process.exit(1);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function randomPassword(): string {
  // 16 hex bytes → 32 character string, well above the 10-char minimum policy
  return crypto.randomBytes(16).toString('hex');
}

async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

// ── Seed data ─────────────────────────────────────────────────────────────────

interface UserSeed {
  name: string;
  email: string;
  roles: ('STUDENT' | 'FACULTY' | 'ADMIN')[];
}

const DEPARTMENTS: Array<{ name: string; code: string }> = [
  { name: 'Computer Science', code: 'CS' },
  { name: 'Electronics', code: 'EC' },
];

function buildUsers(d: string): UserSeed[] {
  return [
    { name: 'Admin User',   email: `admin@${d}`,    roles: ['ADMIN'] },
    { name: 'Faculty One',  email: `faculty1@${d}`, roles: ['FACULTY'] },
    { name: 'Faculty Two',  email: `faculty2@${d}`, roles: ['FACULTY'] },
    { name: 'Student One',  email: `student1@${d}`, roles: ['STUDENT'] },
    { name: 'Student Two',  email: `student2@${d}`, roles: ['STUDENT'] },
    { name: 'Student Three',email: `student3@${d}`, roles: ['STUDENT'] },
    { name: 'Student Four', email: `student4@${d}`, roles: ['STUDENT'] },
    { name: 'Student Five', email: `student5@${d}`, roles: ['STUDENT'] },
  ];
}

// ── Main ─────────────────────────────────────────────────────────────────────

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('Seeding database…\n');

  // ── Departments ────────────────────────────────────────────────────────────
  for (const dept of DEPARTMENTS) {
    const existing = await prisma.department.findUnique({ where: { code: dept.code } });
    if (!existing) {
      await prisma.department.create({ data: dept });
      console.log(`  Created department: ${dept.name} (${dept.code})`);
    } else {
      console.log(`  Department exists, skipped: ${dept.code}`);
    }
  }

  console.log('');

  // ── Users ──────────────────────────────────────────────────────────────────
  const users = buildUsers(domain as string);

  for (const seed of users) {
    const existing = await prisma.user.findUnique({ where: { email: seed.email } });

    if (existing) {
      console.log(`  User exists, skipped: ${seed.email}`);
      continue;
    }

    const password = randomPassword();
    const passwordHash = await hashPassword(password);
    const now = new Date();

    await prisma.user.create({
      data: {
        name: seed.name,
        email: seed.email,
        passwordHash,
        // Cast through 'any' to satisfy the generated Prisma enum union type
        roles: seed.roles as any, // eslint-disable-line @typescript-eslint/no-explicit-any
        emailVerifiedAt: now,
        isActive: true,
      },
    });

    // Print the password exactly once — on the first creation run only
    console.log(`  Created user: ${seed.email}`);
    console.log(`    password : ${password}`);
  }

  console.log('\nSeed complete.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
