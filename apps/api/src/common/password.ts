import argon2 from 'argon2';

/**
 * Hash a plaintext password using argon2id.
 */
export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

/**
 * Verify a plaintext password against an argon2 hash.
 */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

/**
 * Module-level storage for the precomputed dummy hash.
 * Initialised once during application startup via `initDummyHash()`.
 *
 * Purpose: when a login attempt uses an email that does not match any user, we
 * still run argon2.verify() against this hash so that the response time is
 * indistinguishable from a wrong-password attempt, preventing user enumeration.
 */
let _dummyHash: string | null = null;

/**
 * Returns the precomputed dummy hash.
 * Throws if `initDummyHash()` has not been called yet.
 */
export function getDummyHash(): string {
  if (_dummyHash === null) {
    throw new Error('Dummy hash has not been initialised. Call initDummyHash() at startup.');
  }
  return _dummyHash;
}

/**
 * Generates and caches a real argon2id hash of a random string.
 * Must be called once at application startup before any login attempts are served.
 *
 * Also performs one warm-up verification so the first failed login is not
 * noticeably slower than subsequent ones due to argon2 internal state.
 */
export async function initDummyHash(): Promise<void> {
  _dummyHash = await argon2.hash('dummy-password-for-timing-safety', {
    type: argon2.argon2id,
  });
  // Warm-up: run one verify so argon2's thread pool is live before the first request
  await argon2.verify(_dummyHash, 'warm-up').catch(() => {
    /* intentionally ignored — result does not matter */
  });
}
