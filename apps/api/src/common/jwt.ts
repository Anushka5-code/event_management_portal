import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Unauthorized } from './errors.js';

export interface AccessTokenPayload {
  sub: string; // user id
  iat?: number;
  exp?: number;
}

/**
 * Signs a new access token for the given user id.
 * Expiry is controlled by ACCESS_TOKEN_EXPIRY (default "15m").
 */
export function signAccessToken(userId: string): string {
  return jwt.sign({ sub: userId } satisfies AccessTokenPayload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.ACCESS_TOKEN_EXPIRY as jwt.SignOptions['expiresIn'],
  });
}

/**
 * Verifies an access token and returns its payload.
 * Throws `Unauthorized` if the token is missing, malformed, or expired.
 */
export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    return payload;
  } catch {
    throw new Unauthorized('Invalid or expired access token');
  }
}
