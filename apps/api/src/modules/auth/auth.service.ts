import type {
  RegisterInput,
  VerifyEmailInput,
  ResendVerificationInput,
  LoginInput,
  UpdateProfileInput,
} from '@college-portal/shared';
import { prisma } from '../../common/prisma';
import { env } from '../../config/env';
import { hashPassword, verifyPassword, getDummyHash } from '../../common/password';
import { generateToken, sha256 } from '../../common/tokens';
import { sendVerificationEmail, sendPasswordResetEmail } from '../../common/mailer';
import { BadRequest, Conflict, Unauthorized, Forbidden } from '../../common/errors';
import logger from '../../common/logger';
import { signAccessToken } from '../../common/jwt';
import { writeAuditLog } from '../../common/audit';

export class AuthService {
  static async register(input: RegisterInput): Promise<{ message: string }> {
    // 1. Validate email domain
    if (!input.email.endsWith('@' + env.COLLEGE_EMAIL_DOMAIN)) {
      throw new BadRequest('Email domain not allowed');
    }

    // 2. Check uniqueness
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new Conflict('Email already registered');
    }
if (input.rollNo) {
      const sameRoll = await prisma.user.findUnique({ where: { rollNo: input.rollNo } });
      if (sameRoll) throw new Conflict('Roll number already in use');
    }
    // 3. Hash password
    const passwordHash = await hashPassword(input.password);

    // 4. Generate verification token
    const token = generateToken();
    const tokenHash = sha256(token);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // 5. Create user and verification token in a single transaction
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
          rollNo: input.rollNo ?? null,
          roles: ['STUDENT'],
          canCreateEvents: true,
          isActive: true,
        },
      });

      await tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
          usedAt: null,
        },
      });
    });

    // 6. Send verification email (mailer swallows errors internally)
    await sendVerificationEmail(input.email, token, env.FRONTEND_URL);

    // 7. Return success message
    return { message: 'Registration successful. Please check your email to verify your account.' };
  }

  static async verifyEmail(input: VerifyEmailInput): Promise<{ message: string }> {
    // 1. Hash the incoming token
    const tokenHash = sha256(input.token);

    // 2. Find the token record
    const tokenRecord = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
    });

    // 3. Validate token
    if (!tokenRecord || tokenRecord.usedAt !== null || tokenRecord.expiresAt < new Date()) {
      throw new BadRequest('Invalid or expired verification token');
    }

    // 4. Mark token used and verify user in one transaction
    await prisma.$transaction(async (tx) => {
      await tx.emailVerificationToken.update({
        where: { id: tokenRecord.id },
        data: { usedAt: new Date() },
      });

      await tx.user.update({
        where: { id: tokenRecord.userId },
        data: { emailVerifiedAt: new Date() },
      });
    });

    return { message: 'Email verified successfully.' };
  }

  static async login(input: LoginInput): Promise<{
    accessToken: string;
    rawRefreshToken: string;
    expiresAt: Date;
  }> {
    // 1. Find user by email (null if not found)
    const user = await prisma.user.findUnique({ where: { email: input.email } });

    // 2. Always run argon2 verify to prevent timing attacks
    //    Use user.passwordHash if found, DUMMY_HASH if not
    const hash = user?.passwordHash ?? getDummyHash();
    const valid = await verifyPassword(hash, input.password);

    // 3. Generic 401 if user not found or password wrong
    if (!user || !valid) {
      throw new Unauthorized('Invalid credentials');
    }

    // 4. 403 EMAIL_NOT_VERIFIED
    if (!user.emailVerifiedAt) {
      throw new Forbidden('Email not verified', 'EMAIL_NOT_VERIFIED');
    }

    // 5. 403 inactive
    if (!user.isActive) {
      throw new Forbidden('Account is inactive');
    }

    // 6. Generate refresh token (opaque random, store hash)
    const rawToken = generateToken();
    const tokenHash = sha256(rawToken);
    const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    // 7. Sign access token
    const accessToken = signAccessToken(user.id);

    return { accessToken, rawRefreshToken: rawToken, expiresAt };
  }

  static async refresh(rawToken: string): Promise<{
    accessToken: string;
    newRawToken: string;
    userId: string;
  }> {
    const tokenHash = sha256(rawToken);
    const now = new Date();

    type RefreshOutcome =
      | { kind: 'invalid' }
      | { kind: 'reuse'; userId: string }
      | { kind: 'expired' }
      | { kind: 'inactive' }
      | { kind: 'reuse-race'; userId: string }
      | { kind: 'ok'; userId: string; newRawToken: string; accessToken: string };

    const outcome = await prisma.$transaction(async (tx): Promise<RefreshOutcome> => {
      const rt = await tx.refreshToken.findUnique({ where: { tokenHash } });

      if (!rt) return { kind: 'invalid' };

      if (rt.revokedAt !== null) {
        // Token was already revoked — reuse detected
        await tx.refreshToken.updateMany({
          where: { userId: rt.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        await writeAuditLog({
          tx,
          actorId: rt.userId,
          action: 'auth:refresh-reuse',
          entity: 'User',
          entityId: rt.userId,
        });
        return { kind: 'reuse', userId: rt.userId };
      }

      if (rt.expiresAt < now) return { kind: 'expired' };

      const user = await tx.user.findUnique({ where: { id: rt.userId } });
      if (!user || !user.isActive) return { kind: 'inactive' };

      // Atomic rotation: revoke old token only if still active
      const { count } = await tx.refreshToken.updateMany({
        where: { id: rt.id, revokedAt: null },
        data: { revokedAt: now },
      });

      if (count !== 1) {
        // Race condition — another request beat us; treat as reuse
        return { kind: 'reuse-race', userId: rt.userId };
      }

      // Issue new token
      const newRawToken = generateToken();
      const newTokenHash = sha256(newRawToken);
      const expiresAt = new Date(now.getTime() + env.REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: newTokenHash,
          expiresAt,
        },
      });

      const accessToken = signAccessToken(user.id);
      return { kind: 'ok', userId: user.id, newRawToken, accessToken };
    });

    // Handle reuse-race: revoke all tokens for the user in a second transaction
    if (outcome.kind === 'reuse-race') {
      await prisma.refreshToken.updateMany({
        where: { userId: outcome.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      throw new Unauthorized();
    }

    if (outcome.kind === 'inactive') throw new Forbidden('Account is inactive');
    if (outcome.kind !== 'ok') throw new Unauthorized();

    return {
      accessToken: outcome.accessToken,
      newRawToken: outcome.newRawToken,
      userId: outcome.userId,
    };
  }

  static async logout(rawToken: string): Promise<void> {
    const tokenHash = sha256(rawToken);
    const now = new Date();

    // Revoke only the matching token; no-op if already revoked or not found
    await prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  static async resendVerification(input: ResendVerificationInput): Promise<{ message: string }> {
    const user = await prisma.user.findUnique({ where: { email: input.email } });

    if (user && user.emailVerifiedAt === null) {
      // Invalidate all existing unused tokens
      await prisma.emailVerificationToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      // Create a new token
      const token = generateToken();
      const tokenHash = sha256(token);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      await prisma.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
          usedAt: null,
        },
      });

      // Send verification email
      await sendVerificationEmail(input.email, token, env.FRONTEND_URL);
    }

    // Always return the same response to prevent email enumeration
    return {
      message:
        'If your email is registered and unverified, a new verification link has been sent.',
    };
  }

  static async forgotPassword(email: string): Promise<void> {
    const user = await prisma.user.findUnique({ where: { email } });

    // Always return silently — no information leak about whether the email exists
    if (!user) return;

    const token = generateToken();
    const tokenHash = sha256(token);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await prisma.$transaction(async (tx) => {
      // Invalidate all existing unused reset tokens for this user
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      // Create the new reset token
      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
          usedAt: null,
        },
      });
    });

    // Send reset email after commit — failure is logged but never thrown
    sendPasswordResetEmail(user.email, token, env.FRONTEND_URL).catch((err: unknown) => {
      logger.error({ err, userId: user.id }, 'Failed to send password reset email');
    });
  }

  static async resetPassword(token: string, newPassword: string): Promise<void> {
    const tokenHash = sha256(token);
    const now = new Date();

    // Find the token record
    const tokenRecord = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });

    if (!tokenRecord || tokenRecord.usedAt !== null || tokenRecord.expiresAt < now) {
      throw new BadRequest('Invalid or expired reset token');
    }

    const userId = tokenRecord.userId;
    const passwordHash = await hashPassword(newPassword);

    await prisma.$transaction(async (tx) => {
      // Update the user's password
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });

      // Mark the reset token as used
      await tx.passwordResetToken.update({
        where: { id: tokenRecord.id },
        data: { usedAt: now },
      });

      // Revoke all active refresh tokens for the user
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });

      // Write audit log
      await writeAuditLog({
        tx,
        actorId: userId,
        action: 'auth:password-reset',
        entity: 'User',
        entityId: userId,
      });
    });
  }

  static async getProfile(userId: string): Promise<{
    id: string;
    name: string;
    email: string;
    rollNo: string | null;
    roles: string[];
    canCreateEvents: boolean;
    departmentId: string | null;
    year: number | null;
  }> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequest('User not found');

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      rollNo: user.rollNo,
      roles: user.roles,
      canCreateEvents: user.canCreateEvents,
      departmentId: user.departmentId,
      year: user.year,
    };
  }

  static async updateProfile(
    userId: string,
    input: UpdateProfileInput,
  ): Promise<{
    id: string;
    name: string;
    email: string;
    rollNo: string | null;
    roles: string[];
    canCreateEvents: boolean;
    departmentId: string | null;
    year: number | null;
  }> {
    // Check rollNo uniqueness if provided
    if (input.rollNo !== undefined) {
      const conflict = await prisma.user.findUnique({ where: { rollNo: input.rollNo } });
      if (conflict && conflict.id !== userId) {
        throw new Conflict('Roll number already in use');
      }
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.rollNo !== undefined && { rollNo: input.rollNo }),
        ...(input.departmentId !== undefined && { departmentId: input.departmentId }),
        ...(input.year !== undefined && { year: input.year }),
      },
    });

    return {
      id: updated.id,
      name: updated.name,
      email: updated.email,
      rollNo: updated.rollNo,
      roles: updated.roles,
      canCreateEvents: updated.canCreateEvents,
      departmentId: updated.departmentId,
      year: updated.year,
    };
  }
}
