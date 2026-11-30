import crypto from 'crypto';

/**
 * Generates a cryptographically random token (32 bytes, hex-encoded).
 * Used for email verification tokens, password reset tokens, and refresh tokens.
 */
export function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Returns the SHA-256 hex digest of the given plaintext token.
 * This is the value stored in the database — never the plaintext.
 */
export function sha256(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
