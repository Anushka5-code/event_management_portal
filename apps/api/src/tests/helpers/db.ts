import { randomUUID } from 'crypto';
import { prisma } from '../../common/prisma';
import { hashPassword } from '../../common/password';

/**
 * Truncates all tables in FK-safe order (children before parents).
 * Call this in beforeEach to start each test with a clean database.
 */
export async function resetDatabase(): Promise<void> {
  // Level 1: leaf nodes with no outgoing FKs to other non-enum tables
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.emailVerificationToken.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.refreshToken.deleteMany();

  // Level 2: tables that reference Event and User
  await prisma.certificate.deleteMany();
  await prisma.attendance.deleteMany();
  await prisma.registration.deleteMany();
  await prisma.feedback.deleteMany();
  await prisma.eventApproval.deleteMany();
  await prisma.eventOrganizer.deleteMany();

  // Level 3: Event (references Club, User via createdById — stored as plain string, no FK)
  await prisma.event.deleteMany();

  // Level 4: Club
  await prisma.club.deleteMany();

  // Level 5: CertificateTemplate (no FK to User/Event after certificates deleted)
  await prisma.certificateTemplate.deleteMany();

  // Level 6: User (references Department)
  await prisma.user.deleteMany();

  // Level 7: Department
  await prisma.department.deleteMany();
}

export interface VerifiedUserResult {
  user: {
    id: string;
    name: string;
    email: string;
    roles: string[];
    canCreateEvents: boolean;
    isActive: boolean;
    emailVerifiedAt: Date;
  };
  password: string;
}

/**
 * Creates a fully-verified user with a hashed password and emailVerifiedAt set.
 * Returns both the user record and the plaintext password for use in login helpers.
 *
 * @param overrides  Optional partial fields to override defaults.
 */
export async function createVerifiedUser(
  overrides: {
    name?: string;
    email?: string;
    password?: string;
    roles?: ('STUDENT' | 'FACULTY' | 'ADMIN')[];
    canCreateEvents?: boolean;
    isActive?: boolean;
  } = {},
): Promise<VerifiedUserResult> {
  const uuid = randomUUID();
  const password = overrides.password ?? `testpassword-${uuid.slice(0, 8)}`;
  const email = overrides.email ?? `user-${uuid}@test.edu`;
  const name = overrides.name ?? `Test User ${uuid.slice(0, 6)}`;

  const passwordHash = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      roles: overrides.roles ?? ['STUDENT'],
      canCreateEvents: overrides.canCreateEvents ?? true,
      isActive: overrides.isActive ?? true,
      emailVerifiedAt: new Date(),
    },
  });

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      roles: user.roles,
      canCreateEvents: user.canCreateEvents,
      isActive: user.isActive,
      emailVerifiedAt: user.emailVerifiedAt!,
    },
    password,
  };
}
