import request from 'supertest';
import type { Express } from 'express';

/**
 * Returns the Origin header value that matches FRONTEND_URL.
 * Any test that calls POST /auth/refresh or POST /auth/logout must include
 * this header (unless the test is specifically verifying wrong-Origin behaviour).
 */
export function getOriginHeader(): { Origin: string } {
  return { Origin: 'http://localhost:5173' };
}

export interface LoginResult {
  accessToken: string;
  /** The raw value of the Set-Cookie header for the `rt` cookie. */
  cookie: string;
}

/**
 * Logs in via POST /auth/login and returns the access token and rt cookie.
 *
 * @param app      The Express application instance (from apps/api/src/app.ts).
 * @param email    User's email address.
 * @param password User's plaintext password.
 */
export async function loginHelper(
  app: Express,
  email: string,
  password: string,
): Promise<LoginResult> {
  const res = await request(app)
    .post('/auth/login')
    .send({ email, password })
    .expect(200);

  const accessToken: string = res.body.accessToken;

  // supertest exposes Set-Cookie as an array of strings; take the rt cookie.
    const cookieArray: string[] = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const rtCookie = cookieArray.find((c) => c.startsWith('rt='));

  if (!rtCookie) {
    throw new Error('loginHelper: no rt cookie found in Set-Cookie response header');
  }

  return { accessToken, cookie: rtCookie };
}
