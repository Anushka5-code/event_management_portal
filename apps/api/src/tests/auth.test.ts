import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app';
import { prisma } from '../common/prisma';
import { createVerifiedUser, loginHelper, getOriginHeader, mockMailer } from './helpers';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_EMAIL = 'newuser@test.edu';
const VALID_PASSWORD = 'password1234';
const VALID_NAME = 'Test User';

function longPassword(length: number): string {
  return 'a'.repeat(length);
}

// ---------------------------------------------------------------------------
// POST /auth/register
// ---------------------------------------------------------------------------

describe('POST /auth/register', () => {
  it('201 on valid registration', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: VALID_EMAIL, password: VALID_PASSWORD });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('message');
    expect(mockMailer.sendVerificationEmail).toHaveBeenCalledOnce();
    expect(mockMailer.sendVerificationEmail.mock.calls[0][0]).toBe(VALID_EMAIL);
  });

  it('400 on wrong email domain', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: 'user@gmail.com', password: VALID_PASSWORD });

    expect(res.status).toBe(400);
  });

  it('400 on password too short', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: VALID_EMAIL, password: 'short' });

    expect(res.status).toBe(400);
  });

  it('400 on password too long', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: VALID_EMAIL, password: longPassword(129) });

    expect(res.status).toBe(400);
  });

  it('409 on duplicate email', async () => {
    await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: VALID_EMAIL, password: VALID_PASSWORD })
      .expect(201);

    const res = await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: VALID_EMAIL, password: VALID_PASSWORD });

    expect(res.status).toBe(409);
  });
});

// ---------------------------------------------------------------------------
// POST /auth/verify-email
// ---------------------------------------------------------------------------

describe('POST /auth/verify-email', () => {
  it('200 on valid token and sets emailVerifiedAt', async () => {
    await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: VALID_EMAIL, password: VALID_PASSWORD })
      .expect(201);

    const token: string = mockMailer.sendVerificationEmail.mock.calls[0][1];

    const res = await request(app)
      .post('/auth/verify-email')
      .send({ token });

    expect(res.status).toBe(200);

    const user = await prisma.user.findUnique({ where: { email: VALID_EMAIL } });
    expect(user?.emailVerifiedAt).not.toBeNull();
  });

  it('400 on unknown token', async () => {
    const res = await request(app)
      .post('/auth/verify-email')
      .send({ token: 'this-is-not-a-real-token-at-all-00000000000000000000000000000000' });

    expect(res.status).toBe(400);
  });

  it('400 on used token', async () => {
    await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: VALID_EMAIL, password: VALID_PASSWORD })
      .expect(201);

    const token: string = mockMailer.sendVerificationEmail.mock.calls[0][1];

    await request(app).post('/auth/verify-email').send({ token }).expect(200);

    const res = await request(app)
      .post('/auth/verify-email')
      .send({ token });

    expect(res.status).toBe(400);
  });

  it('400 on expired token', async () => {
    await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: VALID_EMAIL, password: VALID_PASSWORD })
      .expect(201);

    const token: string = mockMailer.sendVerificationEmail.mock.calls[0][1];

    // Manually expire the token
    await prisma.emailVerificationToken.updateMany({
      where: { usedAt: null },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await request(app)
      .post('/auth/verify-email')
      .send({ token });

    expect(res.status).toBe(400);
  });

  it('403 EMAIL_NOT_VERIFIED on login before verify', async () => {
    await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: VALID_EMAIL, password: VALID_PASSWORD })
      .expect(201);

    const res = await request(app)
      .post('/auth/login')
      .send({ email: VALID_EMAIL, password: VALID_PASSWORD });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
  });
});

// ---------------------------------------------------------------------------
// POST /auth/resend-verification
// ---------------------------------------------------------------------------

describe('POST /auth/resend-verification', () => {
  it('200 always, even for unknown email', async () => {
    const res = await request(app)
      .post('/auth/resend-verification')
      .send({ email: 'unknown@test.edu' });

    expect(res.status).toBe(200);
  });

  it('200 always, even for verified email', async () => {
    const { user } = await createVerifiedUser();

    const res = await request(app)
      .post('/auth/resend-verification')
      .send({ email: user.email });

    expect(res.status).toBe(200);
  });

  it('new token invalidates old — old returns 400, new returns 200', async () => {
    // Register (creates token1)
    await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: VALID_EMAIL, password: VALID_PASSWORD })
      .expect(201);

    const token1: string = mockMailer.sendVerificationEmail.mock.calls[0][1];

    // Reset mock call history to capture token2 cleanly
    mockMailer.sendVerificationEmail.mockClear();

    // Resend (creates token2, invalidates token1)
    await request(app)
      .post('/auth/resend-verification')
      .send({ email: VALID_EMAIL })
      .expect(200);

    const token2: string = mockMailer.sendVerificationEmail.mock.calls[0][1];

    // token1 should now be invalid
    const res1 = await request(app)
      .post('/auth/verify-email')
      .send({ token: token1 });
    expect(res1.status).toBe(400);

    // token2 should work
    const res2 = await request(app)
      .post('/auth/verify-email')
      .send({ token: token2 });
    expect(res2.status).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// POST /auth/login
// ---------------------------------------------------------------------------

describe('POST /auth/login', () => {
  it('200 with valid credentials and returns accessToken and Set-Cookie rt', async () => {
    const { user, password } = await createVerifiedUser();

    const res = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('accessToken');

    const cookies: string[] = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const rtCookie = cookies.find((c) => c.startsWith('rt='));
    expect(rtCookie).toBeDefined();
  });

  it('cookie flags include HttpOnly, SameSite=Lax, Path=/auth', async () => {
    const { user, password } = await createVerifiedUser();

    const res = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password });

    const cookies: string[] = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const rtCookie = cookies.find((c) => c.startsWith('rt='))!;

    expect(rtCookie).toMatch(/HttpOnly/i);
    expect(rtCookie).toMatch(/SameSite=Lax/i);
    expect(rtCookie).toMatch(/Path=\/auth/i);
  });

  it('401 on wrong password', async () => {
    const { user } = await createVerifiedUser();

    const res = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: 'wrong-password-xyz' });

    expect(res.status).toBe(401);
  });

  it('401 on unknown email', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'nobody@test.edu', password: 'some-password-xyz' });

    expect(res.status).toBe(401);
  });

  it('assert 401 messages are identical for wrong password vs unknown email', async () => {
    const { user } = await createVerifiedUser();

    const wrongPassword = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: 'wrong-password-xyz' });

    const unknownEmail = await request(app)
      .post('/auth/login')
      .send({ email: 'nobody@test.edu', password: 'some-password-xyz' });

    expect(wrongPassword.body.error).toBe(unknownEmail.body.error);
  });

  it('403 EMAIL_NOT_VERIFIED when not verified', async () => {
    // Register but don't verify
    await request(app)
      .post('/auth/register')
      .send({ name: VALID_NAME, email: VALID_EMAIL, password: VALID_PASSWORD })
      .expect(201);

    const res = await request(app)
      .post('/auth/login')
      .send({ email: VALID_EMAIL, password: VALID_PASSWORD });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('403 on inactive user', async () => {
    const { user, password } = await createVerifiedUser({ isActive: false });

    const res = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password });

    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// POST /auth/refresh
// ---------------------------------------------------------------------------

describe('POST /auth/refresh', () => {
  it('200 with rotation — returns new accessToken and new rt cookie', async () => {
    const { user, password } = await createVerifiedUser();
    const { cookie } = await loginHelper(app, user.email, password);

    const res = await request(app)
      .post('/auth/refresh')
      .set(getOriginHeader())
      .set('Cookie', cookie);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('accessToken');

    const cookies: string[] = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const newRtCookie = cookies.find((c) => c.startsWith('rt='));
    expect(newRtCookie).toBeDefined();
  });

  it('old token is revoked after rotation — reusing it returns 401', async () => {
    const { user, password } = await createVerifiedUser();
    const { cookie: originalCookie } = await loginHelper(app, user.email, password);

    // First refresh — succeeds, rotates the token
    await request(app)
      .post('/auth/refresh')
      .set(getOriginHeader())
      .set('Cookie', originalCookie)
      .expect(200);

    // Reusing the original (now revoked) cookie
    const res = await request(app)
      .post('/auth/refresh')
      .set(getOriginHeader())
      .set('Cookie', originalCookie);

    expect(res.status).toBe(401);
  });

  it('reuse detection — all tokens revoked after replaying original login cookie', async () => {
    const { user, password } = await createVerifiedUser();
    const { cookie: originalCookie } = await loginHelper(app, user.email, password);

    // First refresh — succeeds
    await request(app)
      .post('/auth/refresh')
      .set(getOriginHeader())
      .set('Cookie', originalCookie)
      .expect(200);

    // Second refresh using original cookie — reuse detected
    const res = await request(app)
      .post('/auth/refresh')
      .set(getOriginHeader())
      .set('Cookie', originalCookie);

    expect(res.status).toBe(401);

    // All refresh tokens for the user must now be revoked
    const unrevokedCount = await prisma.refreshToken.count({
      where: { userId: user.id, revokedAt: null },
    });
    expect(unrevokedCount).toBe(0);
  });

  it('401 with no cookie', async () => {
    const res = await request(app)
      .post('/auth/refresh')
      .set(getOriginHeader());

    expect(res.status).toBe(401);
  });

  it('401 with expired token', async () => {
    const { user, password } = await createVerifiedUser();
    const { cookie } = await loginHelper(app, user.email, password);

    // Manually expire the refresh token
    await prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await request(app)
      .post('/auth/refresh')
      .set(getOriginHeader())
      .set('Cookie', cookie);

    expect(res.status).toBe(401);
  });

  it('403 wrong Origin', async () => {
    const { user, password } = await createVerifiedUser();
    const { cookie } = await loginHelper(app, user.email, password);

    const res = await request(app)
      .post('/auth/refresh')
      .set('Origin', 'http://evil.com')
      .set('Cookie', cookie);

    expect(res.status).toBe(403);
  });

  it('403 missing Origin', async () => {
    const { user, password } = await createVerifiedUser();
    const { cookie } = await loginHelper(app, user.email, password);

    const res = await request(app)
      .post('/auth/refresh')
      .set('Cookie', cookie);
    // No Origin header set

    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// POST /auth/logout
// ---------------------------------------------------------------------------

describe('POST /auth/logout', () => {
  it('200 with valid cookie and cookie is cleared in response', async () => {
    const { user, password } = await createVerifiedUser();
    const { cookie } = await loginHelper(app, user.email, password);

    const res = await request(app)
      .post('/auth/logout')
      .set(getOriginHeader())
      .set('Cookie', cookie);

    expect(res.status).toBe(200);

    // Cookie should be cleared (Max-Age=0 or rt=;)
    const cookies: string[] = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const clearedCookie = cookies.find((c) => c.startsWith('rt='));
    expect(clearedCookie).toBeDefined();
    // Either Max-Age=0 or the value is empty
    const isCleared =
      (clearedCookie?.includes('Max-Age=0') ?? false) ||
      (clearedCookie?.startsWith('rt=;') ?? false);
    expect(isCleared).toBe(true);
  });

  it('200 with no cookie (no-op)', async () => {
    const res = await request(app)
      .post('/auth/logout')
      .set(getOriginHeader());

    expect(res.status).toBe(200);
  });

  it('other session still works after one session is logged out', async () => {
    const { user, password } = await createVerifiedUser();

    // Create two independent sessions
    const { cookie: cookie1 } = await loginHelper(app, user.email, password);
    const { cookie: cookie2 } = await loginHelper(app, user.email, password);

    // Logout session 1
    await request(app)
      .post('/auth/logout')
      .set(getOriginHeader())
      .set('Cookie', cookie1)
      .expect(200);

    // Session 2 should still work
    const res = await request(app)
      .post('/auth/refresh')
      .set(getOriginHeader())
      .set('Cookie', cookie2);

    expect(res.status).toBe(200);
  });

  it('403 wrong Origin', async () => {
    const { user, password } = await createVerifiedUser();
    const { cookie } = await loginHelper(app, user.email, password);

    const res = await request(app)
      .post('/auth/logout')
      .set('Origin', 'http://evil.com')
      .set('Cookie', cookie);

    expect(res.status).toBe(403);
  });

  it('401 on refresh after logout', async () => {
    const { user, password } = await createVerifiedUser();
    const { cookie } = await loginHelper(app, user.email, password);

    await request(app)
      .post('/auth/logout')
      .set(getOriginHeader())
      .set('Cookie', cookie)
      .expect(200);

    const res = await request(app)
      .post('/auth/refresh')
      .set(getOriginHeader())
      .set('Cookie', cookie);

    expect(res.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// POST /auth/forgot-password
// ---------------------------------------------------------------------------

describe('POST /auth/forgot-password', () => {
  it('200 for registered email and calls sendPasswordResetEmail', async () => {
    const { user } = await createVerifiedUser();

    const res = await request(app)
      .post('/auth/forgot-password')
      .send({ email: user.email });

    expect(res.status).toBe(200);
    expect(mockMailer.sendPasswordResetEmail).toHaveBeenCalledOnce();
  });

  it('200 for unknown email and does NOT call sendPasswordResetEmail', async () => {
    const res = await request(app)
      .post('/auth/forgot-password')
      .send({ email: 'nobody@test.edu' });

    expect(res.status).toBe(200);
    expect(mockMailer.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('same response body for registered and unknown email', async () => {
    const { user } = await createVerifiedUser();

    const registeredRes = await request(app)
      .post('/auth/forgot-password')
      .send({ email: user.email });

    const unknownRes = await request(app)
      .post('/auth/forgot-password')
      .send({ email: 'nobody@test.edu' });

    expect(registeredRes.body.message).toBe(unknownRes.body.message);
  });
});

// ---------------------------------------------------------------------------
// POST /auth/reset-password
// ---------------------------------------------------------------------------

describe('POST /auth/reset-password', () => {
  it('200 on valid reset — login with new password succeeds, old fails', async () => {
    const { user, password: oldPassword } = await createVerifiedUser();

    // Create an active session
    await loginHelper(app, user.email, oldPassword);

    // Request password reset
    await request(app)
      .post('/auth/forgot-password')
      .send({ email: user.email })
      .expect(200);

    const resetToken: string = mockMailer.sendPasswordResetEmail.mock.calls[0][1];
    const newPassword = 'mynewpassword99';

    const res = await request(app)
      .post('/auth/reset-password')
      .send({ token: resetToken, newPassword });

    expect(res.status).toBe(200);

    // Login with new password should succeed
    const newLoginRes = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: newPassword });
    expect(newLoginRes.status).toBe(200);

    // Login with old password should fail
    const oldLoginRes = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: oldPassword });
    expect(oldLoginRes.status).toBe(401);
  });

  it('all refresh tokens revoked on password reset', async () => {
    const { user, password } = await createVerifiedUser();

    // Create an active session
    await loginHelper(app, user.email, password);

    // Reset password
    await request(app)
      .post('/auth/forgot-password')
      .send({ email: user.email })
      .expect(200);

    const resetToken: string = mockMailer.sendPasswordResetEmail.mock.calls[0][1];

    await request(app)
      .post('/auth/reset-password')
      .send({ token: resetToken, newPassword: 'mynewpassword99' })
      .expect(200);

    // All refresh tokens for the user must be revoked
    const unrevokedCount = await prisma.refreshToken.count({
      where: { userId: user.id, revokedAt: null },
    });
    expect(unrevokedCount).toBe(0);
  });

  it('400 on unknown token', async () => {
    const res = await request(app)
      .post('/auth/reset-password')
      .send({ token: 'randomtokenthatisinvalid00000000000000000000000000000000000000', newPassword: 'newpassword123' });

    expect(res.status).toBe(400);
  });

  it('400 on expired token', async () => {
    const { user } = await createVerifiedUser();

    await request(app)
      .post('/auth/forgot-password')
      .send({ email: user.email })
      .expect(200);

    // Manually expire the reset token
    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const resetToken: string = mockMailer.sendPasswordResetEmail.mock.calls[0][1];

    const res = await request(app)
      .post('/auth/reset-password')
      .send({ token: resetToken, newPassword: 'newpassword123' });

    expect(res.status).toBe(400);
  });

  it('400 on used token', async () => {
    const { user } = await createVerifiedUser();

    await request(app)
      .post('/auth/forgot-password')
      .send({ email: user.email })
      .expect(200);

    const resetToken: string = mockMailer.sendPasswordResetEmail.mock.calls[0][1];

    // First reset — success
    await request(app)
      .post('/auth/reset-password')
      .send({ token: resetToken, newPassword: 'firstnewpassword99' })
      .expect(200);

    // Second reset with same token — should fail
    const res = await request(app)
      .post('/auth/reset-password')
      .send({ token: resetToken, newPassword: 'secondnewpassword99' });

    expect(res.status).toBe(400);
  });

  it('400 on password too short', async () => {
    const { user } = await createVerifiedUser();

    await request(app)
      .post('/auth/forgot-password')
      .send({ email: user.email })
      .expect(200);

    const resetToken: string = mockMailer.sendPasswordResetEmail.mock.calls[0][1];

    const res = await request(app)
      .post('/auth/reset-password')
      .send({ token: resetToken, newPassword: 'short' });

    expect(res.status).toBe(400);
  });
});
