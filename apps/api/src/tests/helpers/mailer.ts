import { vi } from 'vitest';

/**
 * Mock implementation of the mailer module.
 *
 * Usage in setup.ts:
 *   vi.mock('../../common/mailer', () => mockMailer)
 *
 * Tests can inspect calls via:
 *   mockMailer.sendVerificationEmail.mock.calls
 *   mockMailer.sendPasswordResetEmail.mock.lastCall
 */
export const mockMailer = {
  sendVerificationEmail: vi.fn().mockResolvedValue(undefined),
  sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
};

/**
 * Resets all mailer mock call history.
 * Call this in beforeEach (after resetDatabase) to keep tests isolated.
 */
export function resetMailerMocks(): void {
  mockMailer.sendVerificationEmail.mockClear();
  mockMailer.sendPasswordResetEmail.mockClear();
}
