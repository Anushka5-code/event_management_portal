import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app';
import { prisma } from '../common/prisma';
import { createVerifiedUser, loginHelper, getOriginHeader } from './helpers';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Role = 'STUDENT' | 'FACULTY' | 'ADMIN';

/** Creates a verified user, logs in, and returns the user plus a Bearer header. */
async function userWithToken(roles: Role[] = ['STUDENT']) {
  const { user, password } = await createVerifiedUser({ roles });
  const { accessToken, cookie } = await loginHelper(app, user.email, password);
  return {
    user,
    password,
    cookie,
    auth: { Authorization: `Bearer ${accessToken}` },
  };
}

// ---------------------------------------------------------------------------
// POST /admin/users/:id/roles
// ---------------------------------------------------------------------------

describe('POST /admin/users/:id/roles', () => {
  it('200 when Admin grants FACULTY, roles are updated and AuditLog row is written', async () => {
    const admin = await userWithToken(['ADMIN']);
    const { user: target } = await createVerifiedUser();

    const res = await request(app)
      .post(`/admin/users/${target.id}/roles`)
      .set(admin.auth)
      .send({ action: 'grant', role: 'FACULTY' });

    expect(res.status).toBe(200);

    const updated = await prisma.user.findUnique({ where: { id: target.id } });
    expect(updated?.roles).toContain('FACULTY');
    expect(updated?.roles).toContain('STUDENT');

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'role:grant', entityId: target.id },
    });
    expect(audit).not.toBeNull();
    expect(audit?.actorId).toBe(admin.user.id);
  });

  it('200 when Admin revokes ADMIN from a second Admin, and AuditLog row is written', async () => {
    const admin = await userWithToken(['ADMIN']);
    const { user: otherAdmin } = await createVerifiedUser({ roles: ['ADMIN'] });

    const res = await request(app)
      .post(`/admin/users/${otherAdmin.id}/roles`)
      .set(admin.auth)
      .send({ action: 'revoke', role: 'ADMIN' });

    expect(res.status).toBe(200);

    const updated = await prisma.user.findUnique({ where: { id: otherAdmin.id } });
    expect(updated?.roles).not.toContain('ADMIN');

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'role:revoke', entityId: otherAdmin.id },
    });
    expect(audit).not.toBeNull();
  });

  it('403 when a non-Admin tries to grant a role, and nothing changes', async () => {
    const student = await userWithToken(['STUDENT']);
    const { user: target } = await createVerifiedUser();

    const res = await request(app)
      .post(`/admin/users/${target.id}/roles`)
      .set(student.auth)
      .send({ action: 'grant', role: 'FACULTY' });

    expect(res.status).toBe(403);

    const unchanged = await prisma.user.findUnique({ where: { id: target.id } });
    expect(unchanged?.roles).not.toContain('FACULTY');
  });

  it('403 when a Faculty user (not Admin) tries to grant a role', async () => {
    const faculty = await userWithToken(['STUDENT', 'FACULTY']);
    const { user: target } = await createVerifiedUser();

    const res = await request(app)
      .post(`/admin/users/${target.id}/roles`)
      .set(faculty.auth)
      .send({ action: 'grant', role: 'ADMIN' });

    expect(res.status).toBe(403);
  });

  it('401 with no access token', async () => {
    const { user: target } = await createVerifiedUser();

    const res = await request(app)
      .post(`/admin/users/${target.id}/roles`)
      .send({ action: 'grant', role: 'FACULTY' });

    expect(res.status).toBe(401);
  });

  it('400 when the role is STUDENT', async () => {
    const admin = await userWithToken(['ADMIN']);
    const { user: target } = await createVerifiedUser();

    const res = await request(app)
      .post(`/admin/users/${target.id}/roles`)
      .set(admin.auth)
      .send({ action: 'grant', role: 'STUDENT' });

    expect(res.status).toBe(400);
  });

  it('404 when the target user does not exist', async () => {
    const admin = await userWithToken(['ADMIN']);

    const res = await request(app)
      .post('/admin/users/does-not-exist/roles')
      .set(admin.auth)
      .send({ action: 'grant', role: 'FACULTY' });

    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// Last-Admin protection
// ---------------------------------------------------------------------------

describe('Last-Admin protection', () => {
  it('409 when the only Admin revokes their own ADMIN role, and they stay Admin', async () => {
    const admin = await userWithToken(['ADMIN']);

    const res = await request(app)
      .post(`/admin/users/${admin.user.id}/roles`)
      .set(admin.auth)
      .send({ action: 'revoke', role: 'ADMIN' });

    expect(res.status).toBe(409);

    const still = await prisma.user.findUnique({ where: { id: admin.user.id } });
    expect(still?.roles).toContain('ADMIN');
  });

  it('two Admins revoke each other at the same time: at least one active Admin remains', async () => {
    const adminA = await userWithToken(['ADMIN']);
    const adminB = await userWithToken(['ADMIN']);

    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/admin/users/${adminB.user.id}/roles`)
        .set(adminA.auth)
        .send({ action: 'revoke', role: 'ADMIN' }),
      request(app)
        .post(`/admin/users/${adminA.user.id}/roles`)
        .set(adminB.auth)
        .send({ action: 'revoke', role: 'ADMIN' }),
    ]);

    const statuses = [resA.status, resB.status];

    // Both must never succeed
    expect(statuses.filter((s) => s === 200).length).toBeLessThanOrEqual(1);
    // The loser is blocked (409 last Admin, or 403 if it lost its Admin rights first)
    for (const s of statuses) {
      expect([200, 403, 409]).toContain(s);
    }

    const activeAdmins = await prisma.user.count({
      where: { roles: { has: 'ADMIN' }, isActive: true },
    });
    expect(activeAdmins).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// PATCH /admin/users/:id  (deactivation and block-creator)
// ---------------------------------------------------------------------------

describe('PATCH /admin/users/:id', () => {
  it('deactivation: 200, isActive=false, all refresh tokens revoked, AuditLog row, login then 403', async () => {
    const admin = await userWithToken(['ADMIN']);
    const { user: target, password } = await createVerifiedUser();

    // Give the target two active sessions
    await loginHelper(app, target.email, password);
    await loginHelper(app, target.email, password);

    const before = await prisma.refreshToken.count({
      where: { userId: target.id, revokedAt: null },
    });
    expect(before).toBe(2);

    const res = await request(app)
      .patch(`/admin/users/${target.id}`)
      .set(admin.auth)
      .send({ isActive: false });

    expect(res.status).toBe(200);
    expect(res.body.isActive).toBe(false);

    const after = await prisma.refreshToken.count({
      where: { userId: target.id, revokedAt: null },
    });
    expect(after).toBe(0);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'user:deactivate', entityId: target.id },
    });
    expect(audit).not.toBeNull();
    expect(audit?.actorId).toBe(admin.user.id);

    // Correct password, but the account is inactive
    const loginRes = await request(app)
      .post('/auth/login')
      .send({ email: target.email, password });
    expect(loginRes.status).toBe(403);
  });

  it('deactivated user cannot refresh an old session', async () => {
    const admin = await userWithToken(['ADMIN']);
    const { user: target, password } = await createVerifiedUser();
    const { cookie } = await loginHelper(app, target.email, password);

    await request(app)
      .patch(`/admin/users/${target.id}`)
      .set(admin.auth)
      .send({ isActive: false })
      .expect(200);

    const res = await request(app)
      .post('/auth/refresh')
      .set(getOriginHeader())
      .set('Cookie', cookie);

    expect([401, 403]).toContain(res.status);
  });

  it('409 when deactivating the last active Admin, and they stay active', async () => {
    const admin = await userWithToken(['ADMIN']);

    const res = await request(app)
      .patch(`/admin/users/${admin.user.id}`)
      .set(admin.auth)
      .send({ isActive: false });

    expect(res.status).toBe(409);

    const still = await prisma.user.findUnique({ where: { id: admin.user.id } });
    expect(still?.isActive).toBe(true);
  });

  it('200 when deactivating an Admin while another active Admin exists', async () => {
    const admin = await userWithToken(['ADMIN']);
    const { user: otherAdmin } = await createVerifiedUser({ roles: ['ADMIN'] });

    const res = await request(app)
      .patch(`/admin/users/${otherAdmin.id}`)
      .set(admin.auth)
      .send({ isActive: false });

    expect(res.status).toBe(200);
  });

  it('canCreateEvents=false writes a user:block-creator AuditLog row', async () => {
    const admin = await userWithToken(['ADMIN']);
    const { user: target } = await createVerifiedUser({ canCreateEvents: true });

    const res = await request(app)
      .patch(`/admin/users/${target.id}`)
      .set(admin.auth)
      .send({ canCreateEvents: false });

    expect(res.status).toBe(200);
    expect(res.body.canCreateEvents).toBe(false);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'user:block-creator', entityId: target.id },
    });
    expect(audit).not.toBeNull();
  });

  it('403 when a non-Admin tries to patch a user, and nothing changes', async () => {
    const student = await userWithToken(['STUDENT']);
    const { user: target } = await createVerifiedUser();

    const res = await request(app)
      .patch(`/admin/users/${target.id}`)
      .set(student.auth)
      .send({ isActive: false });

    expect(res.status).toBe(403);

    const unchanged = await prisma.user.findUnique({ where: { id: target.id } });
    expect(unchanged?.isActive).toBe(true);
  });

  it('404 when the target user does not exist', async () => {
    const admin = await userWithToken(['ADMIN']);

    const res = await request(app)
      .patch('/admin/users/does-not-exist')
      .set(admin.auth)
      .send({ isActive: false });

    expect(res.status).toBe(404);
  });
});