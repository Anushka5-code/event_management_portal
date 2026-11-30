/**
 * Unit tests for can() and canDetailed()
 * Covers Design §13.1 — every action × relevant role combination,
 * system rules, Override cells, and edge cases.
 */

import { describe, it, expect } from 'vitest';
import { can, canDetailed, PermissionUser, PermissionResource } from './can';
import { GlobalRole, EventRole, EventStatus } from '../enums';
import { Actions } from './actions';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeUser(overrides: Partial<PermissionUser> = {}): PermissionUser {
  return {
    id: 'user-1',
    roles: [GlobalRole.STUDENT],
    canCreateEvents: true,
    ...overrides,
  };
}

const student = makeUser();
const faculty = makeUser({ id: 'faculty-1', roles: [GlobalRole.STUDENT, GlobalRole.FACULTY] });
const admin = makeUser({ id: 'admin-1', roles: [GlobalRole.ADMIN] });

function withEventRole(user: PermissionUser, role: EventRole): PermissionResource {
  return { eventRole: role };
}

const asOwner: PermissionResource = { eventRole: EventRole.OWNER };
const asCoordinator: PermissionResource = { eventRole: EventRole.COORDINATOR };
const asVolunteer: PermissionResource = { eventRole: EventRole.VOLUNTEER };
const asFacultyApprover: PermissionResource = { isFacultyApprover: true };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function allowed(u: PermissionUser | null, a: (typeof Actions)[keyof typeof Actions], r?: PermissionResource) {
  return can(u, a, r);
}
function denied(u: PermissionUser | null, a: (typeof Actions)[keyof typeof Actions], r?: PermissionResource) {
  return !can(u, a, r);
}

// ===========================================================================
// 1. Public (null user)
// ===========================================================================
describe('Public (null user)', () => {
  it('is allowed certificate:verify', () => {
    expect(can(null, Actions.CERTIFICATE_VERIFY)).toBe(true);
  });

  it('is denied every other action', () => {
    const otherActions = Object.values(Actions).filter((a) => a !== Actions.CERTIFICATE_VERIFY);
    for (const action of otherActions) {
      expect(can(null, action)).toBe(false);
    }
  });

  it('canDetailed returns override: false for certificate:verify', () => {
    const result = canDetailed(null, Actions.CERTIFICATE_VERIFY);
    expect(result).toEqual({ allowed: true, override: false });
  });
});

// ===========================================================================
// 2. event:browse — any logged-in user
// ===========================================================================
describe('event:browse', () => {
  it('student can browse', () => expect(allowed(student, Actions.EVENT_BROWSE)).toBe(true));
  it('faculty can browse', () => expect(allowed(faculty, Actions.EVENT_BROWSE)).toBe(true));
  it('admin can browse', () => expect(allowed(admin, Actions.EVENT_BROWSE)).toBe(true));
  it('owner can browse', () => expect(allowed(student, Actions.EVENT_BROWSE, asOwner)).toBe(true));
  it('public cannot browse', () => expect(denied(null, Actions.EVENT_BROWSE)).toBe(true));
});

// ===========================================================================
// 3. event:create
// ===========================================================================
describe('event:create', () => {
  it('student can create when canCreateEvents=true', () =>
    expect(allowed(student, Actions.EVENT_CREATE)).toBe(true));

  it('faculty can create when canCreateEvents=true', () =>
    expect(allowed(faculty, Actions.EVENT_CREATE)).toBe(true));

  it('admin can create', () => expect(allowed(admin, Actions.EVENT_CREATE)).toBe(true));

  it('blocked user (canCreateEvents=false) is denied regardless of role', () => {
    const blocked = makeUser({ canCreateEvents: false });
    expect(denied(blocked, Actions.EVENT_CREATE)).toBe(true);

    const blockedAdmin = makeUser({ roles: [GlobalRole.ADMIN], canCreateEvents: false });
    expect(denied(blockedAdmin, Actions.EVENT_CREATE)).toBe(true);
  });

  it('public cannot create', () => expect(denied(null, Actions.EVENT_CREATE)).toBe(true));
});

// ===========================================================================
// 4. event:edit, event:submit, event:complete
// ===========================================================================
describe('event:edit / submit / complete', () => {
  for (const action of [Actions.EVENT_EDIT, Actions.EVENT_SUBMIT, Actions.EVENT_COMPLETE] as const) {
    describe(action, () => {
      it('coordinator is allowed', () => expect(allowed(student, action, asCoordinator)).toBe(true));
      it('owner is allowed', () => expect(allowed(student, action, asOwner)).toBe(true));
      it('admin is allowed', () => expect(allowed(admin, action)).toBe(true));
      it('volunteer is denied', () => expect(denied(student, action, asVolunteer)).toBe(true));
      it('plain student is denied', () => expect(denied(student, action)).toBe(true));
      it('plain faculty is denied', () => expect(denied(faculty, action)).toBe(true));
      it('faculty approver is denied', () =>
        expect(denied(faculty, action, asFacultyApprover)).toBe(true));
    });
  }
});

// ===========================================================================
// 5. event:approve, event:reject
// ===========================================================================
describe('event:approve / reject', () => {
  for (const action of [Actions.EVENT_APPROVE, Actions.EVENT_REJECT] as const) {
    describe(action, () => {
      it('faculty approver is allowed', () =>
        expect(allowed(faculty, action, asFacultyApprover)).toBe(true));
      it('admin is allowed', () => expect(allowed(admin, action)).toBe(true));
      it('owner is DENIED (system rule: organizer cannot approve own event)', () =>
        expect(denied(student, action, asOwner)).toBe(true));
      it('coordinator is denied', () =>
        expect(denied(student, action, asCoordinator)).toBe(true));
      it('plain student is denied', () => expect(denied(student, action)).toBe(true));
    });
  }

  it('admin who is Owner is ALLOWED (system rule exempts Admin)', () => {
    // Design §7.5: "Organizer cannot approve own event" only applies when "user is not Admin"
    expect(allowed(admin, Actions.EVENT_APPROVE, asOwner)).toBe(true);
  });

  it('admin who is NOT owner is allowed', () =>
    expect(allowed(admin, Actions.EVENT_APPROVE)).toBe(true));
});

// ===========================================================================
// 6. event:cancel
// ===========================================================================
describe('event:cancel', () => {
  it('owner is allowed', () => expect(allowed(student, Actions.EVENT_CANCEL, asOwner)).toBe(true));
  it('admin is allowed', () => expect(allowed(admin, Actions.EVENT_CANCEL)).toBe(true));
  it('coordinator is denied', () =>
    expect(denied(student, Actions.EVENT_CANCEL, asCoordinator)).toBe(true));
  it('volunteer is denied', () =>
    expect(denied(student, Actions.EVENT_CANCEL, asVolunteer)).toBe(true));
  it('plain student is denied', () => expect(denied(student, Actions.EVENT_CANCEL)).toBe(true));
});

// ===========================================================================
// 7. registration:create, registration:cancel
// ===========================================================================
describe('registration:create', () => {
  it('student can register', () =>
    expect(allowed(student, Actions.REGISTRATION_CREATE)).toBe(true));
  it('faculty can register', () =>
    expect(allowed(faculty, Actions.REGISTRATION_CREATE)).toBe(true));
  it('admin can register', () =>
    expect(allowed(admin, Actions.REGISTRATION_CREATE)).toBe(true));
  it('coordinator can register (not their own event as owner)', () =>
    expect(allowed(student, Actions.REGISTRATION_CREATE, asCoordinator)).toBe(true));
  it('owner CANNOT register for their own event (system rule)', () =>
    expect(denied(student, Actions.REGISTRATION_CREATE, asOwner)).toBe(true));
  it('admin who is owner also cannot register for own event', () =>
    expect(denied(admin, Actions.REGISTRATION_CREATE, asOwner)).toBe(true));
  it('public is denied', () =>
    expect(denied(null, Actions.REGISTRATION_CREATE)).toBe(true));
});

describe('registration:cancel', () => {
  it('student can cancel', () =>
    expect(allowed(student, Actions.REGISTRATION_CANCEL)).toBe(true));
  it('faculty can cancel', () =>
    expect(allowed(faculty, Actions.REGISTRATION_CANCEL)).toBe(true));
  it('public is denied', () =>
    expect(denied(null, Actions.REGISTRATION_CANCEL)).toBe(true));
});

// ===========================================================================
// 8. registration:list, registration:export
// ===========================================================================
describe('registration:list / export', () => {
  for (const action of [Actions.REGISTRATION_LIST, Actions.REGISTRATION_EXPORT] as const) {
    describe(action, () => {
      it('coordinator is allowed', () =>
        expect(allowed(student, action, asCoordinator)).toBe(true));
      it('owner is allowed', () => expect(allowed(student, action, asOwner)).toBe(true));
      it('faculty approver is allowed', () =>
        expect(allowed(faculty, action, asFacultyApprover)).toBe(true));
      it('faculty (other) is allowed', () => expect(allowed(faculty, action)).toBe(true));
      it('admin is allowed', () => expect(allowed(admin, action)).toBe(true));

      it('volunteer is DENIED (system rule)', () =>
        expect(denied(student, action, asVolunteer)).toBe(true));
      it('plain student is denied', () => expect(denied(student, action)).toBe(true));
      it('public is denied', () => expect(denied(null, action)).toBe(true));
    });
  }
});

// ===========================================================================
// 9. attendance:checkin
// ===========================================================================
describe('attendance:checkin', () => {
  it('volunteer is allowed', () =>
    expect(allowed(student, Actions.ATTENDANCE_CHECKIN, asVolunteer)).toBe(true));
  it('coordinator is allowed', () =>
    expect(allowed(student, Actions.ATTENDANCE_CHECKIN, asCoordinator)).toBe(true));
  it('owner is allowed', () =>
    expect(allowed(student, Actions.ATTENDANCE_CHECKIN, asOwner)).toBe(true));
  it('admin is allowed', () => expect(allowed(admin, Actions.ATTENDANCE_CHECKIN)).toBe(true));
  it('plain student is denied', () =>
    expect(denied(student, Actions.ATTENDANCE_CHECKIN)).toBe(true));
  it('faculty approver without event role is denied', () =>
    expect(denied(faculty, Actions.ATTENDANCE_CHECKIN, asFacultyApprover)).toBe(true));
});

// ===========================================================================
// 10. attendance:csv, attendance:edit
// ===========================================================================
describe('attendance:csv / edit', () => {
  for (const action of [Actions.ATTENDANCE_CSV, Actions.ATTENDANCE_EDIT] as const) {
    describe(action, () => {
      it('coordinator is allowed', () =>
        expect(allowed(student, action, asCoordinator)).toBe(true));
      it('owner is allowed', () => expect(allowed(student, action, asOwner)).toBe(true));
      it('admin is allowed', () => expect(allowed(admin, action)).toBe(true));
      it('volunteer is denied', () => expect(denied(student, action, asVolunteer)).toBe(true));
      it('plain student is denied', () => expect(denied(student, action)).toBe(true));
    });
  }
});

// ===========================================================================
// 11. feedback:submit
// ===========================================================================
describe('feedback:submit', () => {
  it('coordinator can submit (even without hasAttended)', () =>
    expect(allowed(student, Actions.FEEDBACK_SUBMIT, asCoordinator)).toBe(true));
  it('volunteer can submit (even without hasAttended)', () =>
    expect(allowed(student, Actions.FEEDBACK_SUBMIT, asVolunteer)).toBe(true));
  it('student who attended can submit', () =>
    expect(allowed(student, Actions.FEEDBACK_SUBMIT, { hasAttended: true })).toBe(true));
  it('student who did NOT attend is denied', () =>
    expect(denied(student, Actions.FEEDBACK_SUBMIT, { hasAttended: false })).toBe(true));
  it('student with no attendance info is denied', () =>
    expect(denied(student, Actions.FEEDBACK_SUBMIT)).toBe(true));
  it('owner is DENIED for their own event', () =>
    expect(denied(student, Actions.FEEDBACK_SUBMIT, asOwner)).toBe(true));
  it('admin is denied (not in the allowed list)', () =>
    expect(denied(admin, Actions.FEEDBACK_SUBMIT)).toBe(true));
  it('public is denied', () => expect(denied(null, Actions.FEEDBACK_SUBMIT)).toBe(true));
});

// ===========================================================================
// 12. feedback:view
// ===========================================================================
describe('feedback:view', () => {
  it('coordinator is allowed', () =>
    expect(allowed(student, Actions.FEEDBACK_VIEW, asCoordinator)).toBe(true));
  it('owner is allowed', () => expect(allowed(student, Actions.FEEDBACK_VIEW, asOwner)).toBe(true));
  it('faculty approver is allowed', () =>
    expect(allowed(faculty, Actions.FEEDBACK_VIEW, asFacultyApprover)).toBe(true));
  it('faculty (other) is allowed', () => expect(allowed(faculty, Actions.FEEDBACK_VIEW)).toBe(true));
  it('admin is allowed', () => expect(allowed(admin, Actions.FEEDBACK_VIEW)).toBe(true));
  it('plain student is denied', () => expect(denied(student, Actions.FEEDBACK_VIEW)).toBe(true));
  it('volunteer is denied', () =>
    expect(denied(student, Actions.FEEDBACK_VIEW, asVolunteer)).toBe(true));
});

// ===========================================================================
// 13. certificate:generate, certificate:revoke, certificate:reissue
// ===========================================================================
describe('certificate:generate / revoke / reissue', () => {
  for (const action of [
    Actions.CERTIFICATE_GENERATE,
    Actions.CERTIFICATE_REVOKE,
    Actions.CERTIFICATE_REISSUE,
  ] as const) {
    describe(action, () => {
      it('owner is allowed', () => expect(allowed(student, action, asOwner)).toBe(true));
      it('admin is allowed', () => expect(allowed(admin, action)).toBe(true));

      it('coordinator WITHOUT flag is denied', () =>
        expect(denied(student, action, { ...asCoordinator, coordinatorsCanManageCertificates: false })).toBe(true));
      it('coordinator WITHOUT flag (default) is denied', () =>
        expect(denied(student, action, asCoordinator)).toBe(true));
      it('coordinator WITH flag is allowed', () =>
        expect(
          allowed(student, action, {
            ...asCoordinator,
            coordinatorsCanManageCertificates: true,
          }),
        ).toBe(true));

      it('volunteer is denied', () => expect(denied(student, action, asVolunteer)).toBe(true));
      it('plain student is denied', () => expect(denied(student, action)).toBe(true));
      it('faculty is denied', () => expect(denied(faculty, action)).toBe(true));
    });
  }
});

// ===========================================================================
// 14. certificate:download — own certificate only
// ===========================================================================
describe('certificate:download', () => {
  it('any logged-in user with isOwnCertificate=true is allowed', () => {
    expect(allowed(student, Actions.CERTIFICATE_DOWNLOAD, { isOwnCertificate: true })).toBe(true);
    expect(allowed(faculty, Actions.CERTIFICATE_DOWNLOAD, { isOwnCertificate: true })).toBe(true);
    expect(allowed(admin, Actions.CERTIFICATE_DOWNLOAD, { isOwnCertificate: true })).toBe(true);
  });

  it('without isOwnCertificate is denied', () => {
    expect(denied(student, Actions.CERTIFICATE_DOWNLOAD, { isOwnCertificate: false })).toBe(true);
    expect(denied(student, Actions.CERTIFICATE_DOWNLOAD)).toBe(true);
    expect(denied(admin, Actions.CERTIFICATE_DOWNLOAD)).toBe(true);
  });

  it('public is denied', () =>
    expect(denied(null, Actions.CERTIFICATE_DOWNLOAD, { isOwnCertificate: true })).toBe(true));
});

// ===========================================================================
// 15. certificate:verify — everyone including public
// ===========================================================================
describe('certificate:verify', () => {
  it('public is allowed', () => expect(allowed(null, Actions.CERTIFICATE_VERIFY)).toBe(true));
  it('student is allowed', () => expect(allowed(student, Actions.CERTIFICATE_VERIFY)).toBe(true));
  it('admin is allowed', () => expect(allowed(admin, Actions.CERTIFICATE_VERIFY)).toBe(true));
});

// ===========================================================================
// 16. auditlog:view, template:manage — Admin only
// ===========================================================================
describe('auditlog:view / template:manage', () => {
  for (const action of [Actions.AUDITLOG_VIEW, Actions.TEMPLATE_MANAGE] as const) {
    it(`${action} — admin is allowed`, () => expect(allowed(admin, action)).toBe(true));
    it(`${action} — student is denied`, () => expect(denied(student, action)).toBe(true));
    it(`${action} — faculty is denied`, () => expect(denied(faculty, action)).toBe(true));
    it(`${action} — owner is denied`, () =>
      expect(denied(student, action, asOwner)).toBe(true));
  }
});

// ===========================================================================
// 17. role:grant, role:revoke, user:deactivate, user:block-creator, approver:assign — Admin only
// ===========================================================================
describe('admin-only user/role actions', () => {
  for (const action of [
    Actions.ROLE_GRANT,
    Actions.ROLE_REVOKE,
    Actions.USER_DEACTIVATE,
    Actions.USER_BLOCK_CREATOR,
    Actions.APPROVER_ASSIGN,
  ] as const) {
    it(`${action} — admin is allowed`, () => expect(allowed(admin, action)).toBe(true));
    it(`${action} — student is denied`, () => expect(denied(student, action)).toBe(true));
    it(`${action} — faculty is denied`, () => expect(denied(faculty, action)).toBe(true));
  }
});

// ===========================================================================
// 18. team:add-coordinator, team:remove-coordinator — Owner (Admin = Override)
// ===========================================================================
describe('team:add-coordinator / remove-coordinator', () => {
  for (const action of [Actions.TEAM_ADD_COORDINATOR, Actions.TEAM_REMOVE_COORDINATOR] as const) {
    describe(action, () => {
      it('owner is allowed (override: false)', () => {
        const result = canDetailed(student, action, asOwner);
        expect(result).toEqual({ allowed: true, override: false });
      });
      it('admin without event role is allowed with override: true', () => {
        const result = canDetailed(admin, action);
        expect(result).toEqual({ allowed: true, override: true });
      });
      it('admin who is Owner gets override: false', () => {
        const result = canDetailed(admin, action, asOwner);
        expect(result).toEqual({ allowed: true, override: false });
      });
      it('coordinator is denied', () =>
        expect(denied(student, action, asCoordinator)).toBe(true));
      it('plain student is denied', () => expect(denied(student, action)).toBe(true));
    });
  }
});

// ===========================================================================
// 19. team:add-volunteer, team:remove-volunteer
// ===========================================================================
describe('team:add-volunteer / remove-volunteer', () => {
  for (const action of [Actions.TEAM_ADD_VOLUNTEER, Actions.TEAM_REMOVE_VOLUNTEER] as const) {
    describe(action, () => {
      it('owner is allowed', () => expect(allowed(student, action, asOwner)).toBe(true));
      it('coordinator WITHOUT flag is denied', () =>
        expect(
          denied(student, action, { ...asCoordinator, coordinatorsCanAddVolunteers: false }),
        ).toBe(true));
      it('coordinator WITH flag is allowed', () =>
        expect(
          allowed(student, action, { ...asCoordinator, coordinatorsCanAddVolunteers: true }),
        ).toBe(true));
      it('admin without event role gets override: true', () => {
        const result = canDetailed(admin, action);
        expect(result).toEqual({ allowed: true, override: true });
      });
      it('plain student is denied', () => expect(denied(student, action)).toBe(true));
    });
  }
});

// ===========================================================================
// 20. team:transfer-ownership
// ===========================================================================
describe('team:transfer-ownership', () => {
  it('owner can transfer (ownerCount=2)', () => {
    expect(allowed(student, Actions.TEAM_TRANSFER_OWNERSHIP, { ...asOwner, ownerCount: 2 })).toBe(true);
  });
  it('sole owner is DENIED (system rule)', () => {
    expect(denied(student, Actions.TEAM_TRANSFER_OWNERSHIP, { ...asOwner, ownerCount: 1 })).toBe(true);
  });
  it('admin without event role gets override: true', () => {
    const result = canDetailed(admin, Actions.TEAM_TRANSFER_OWNERSHIP, { ownerCount: 2 });
    expect(result).toEqual({ allowed: true, override: true });
  });
  it('coordinator is denied', () =>
    expect(denied(student, Actions.TEAM_TRANSFER_OWNERSHIP, asCoordinator)).toBe(true));
});

// ===========================================================================
// 21. team:leave
// ===========================================================================
describe('team:leave', () => {
  it('coordinator can leave', () =>
    expect(allowed(student, Actions.TEAM_LEAVE, asCoordinator)).toBe(true));
  it('volunteer can leave', () =>
    expect(allowed(student, Actions.TEAM_LEAVE, asVolunteer)).toBe(true));
  it('owner can leave when ownerCount > 1', () =>
    expect(allowed(student, Actions.TEAM_LEAVE, { ...asOwner, ownerCount: 2 })).toBe(true));
  it('sole owner CANNOT leave (system rule)', () =>
    expect(denied(student, Actions.TEAM_LEAVE, { ...asOwner, ownerCount: 1 })).toBe(true));
  it('plain student is denied', () => expect(denied(student, Actions.TEAM_LEAVE)).toBe(true));
});

// ===========================================================================
// 22. System rules
// ===========================================================================
describe('System rules', () => {
  describe('Last-Admin self-removal denial', () => {
    it('Admin revoking own ADMIN when last admin is denied', () => {
      expect(
        denied(admin, Actions.ROLE_REVOKE, {
          role: GlobalRole.ADMIN,
          isLastAdmin: true,
          isSelf: true,
        }),
      ).toBe(true);
    });

    it('Admin revoking someone else ADMIN when last admin is denied', () => {
      expect(
        denied(admin, Actions.ROLE_REVOKE, {
          role: GlobalRole.ADMIN,
          isLastAdmin: true,
          isSelf: false,
        }),
      ).toBe(true);
    });

    it('Admin revoking ADMIN when NOT last admin is allowed', () => {
      expect(
        allowed(admin, Actions.ROLE_REVOKE, {
          role: GlobalRole.ADMIN,
          isLastAdmin: false,
        }),
      ).toBe(true);
    });

    it('Admin revoking FACULTY is always allowed', () => {
      expect(
        allowed(admin, Actions.ROLE_REVOKE, {
          role: GlobalRole.FACULTY,
          isLastAdmin: false,
        }),
      ).toBe(true);
    });
  });

  describe('canCreateEvents = false blocks event:create', () => {
    it('blocked student cannot create', () => {
      const blocked = makeUser({ canCreateEvents: false });
      expect(denied(blocked, Actions.EVENT_CREATE)).toBe(true);
    });

    it('blocked admin cannot create', () => {
      const blockedAdmin = makeUser({ roles: [GlobalRole.ADMIN], canCreateEvents: false });
      expect(denied(blockedAdmin, Actions.EVENT_CREATE)).toBe(true);
    });

    it('unblocked student can create', () => {
      expect(allowed(student, Actions.EVENT_CREATE)).toBe(true);
    });
  });

  describe('Owner cannot register for own event', () => {
    it('denied when eventRole=OWNER', () =>
      expect(denied(student, Actions.REGISTRATION_CREATE, asOwner)).toBe(true));
    it('allowed when no event role', () =>
      expect(allowed(student, Actions.REGISTRATION_CREATE)).toBe(true));
    it('admin who is owner is also denied', () =>
      expect(denied(admin, Actions.REGISTRATION_CREATE, asOwner)).toBe(true));
  });

  describe('Team locks after event is completed/cancelled', () => {
    const terminalStatuses = [
      EventStatus.COMPLETED,
      EventStatus.CERTIFICATES_ISSUED,
      EventStatus.CANCELLED,
    ];
    const teamActions = [
      Actions.TEAM_ADD_COORDINATOR,
      Actions.TEAM_REMOVE_COORDINATOR,
      Actions.TEAM_ADD_VOLUNTEER,
      Actions.TEAM_REMOVE_VOLUNTEER,
      Actions.TEAM_TRANSFER_OWNERSHIP,
    ];

    for (const status of terminalStatuses) {
      for (const action of teamActions) {
        it(`non-Admin cannot ${action} when status=${status}`, () => {
          expect(
            denied(student, action, { eventStatus: status, eventRole: EventRole.OWNER }),
          ).toBe(true);
        });

        it(`Admin CAN ${action} when status=${status} (override)`, () => {
          const result = canDetailed(admin, action, { eventStatus: status });
          expect(result.allowed).toBe(true);
          expect(result.override).toBe(true);
        });
      }
    }

    it('owner can still act on non-terminal status', () => {
      expect(
        allowed(student, Actions.TEAM_ADD_COORDINATOR, {
          ...asOwner,
          eventStatus: EventStatus.PUBLISHED,
        }),
      ).toBe(true);
    });
  });

  describe('Volunteer never sees registration list', () => {
    it('volunteer is denied registration:list', () =>
      expect(denied(student, Actions.REGISTRATION_LIST, asVolunteer)).toBe(true));
    it('volunteer is denied registration:export', () =>
      expect(denied(student, Actions.REGISTRATION_EXPORT, asVolunteer)).toBe(true));
    it('coordinator IS allowed registration:list', () =>
      expect(allowed(student, Actions.REGISTRATION_LIST, asCoordinator)).toBe(true));
  });

  describe('Faculty role self-grant denial', () => {
    it('Admin cannot self-grant Faculty (system rule blocks)', () => {
      expect(
        denied(admin, Actions.ROLE_GRANT, {
          role: GlobalRole.FACULTY,
          isSelf: true,
        }),
      ).toBe(true);
    });

    it('Admin can grant Faculty to someone else', () => {
      expect(
        allowed(admin, Actions.ROLE_GRANT, {
          role: GlobalRole.FACULTY,
          isSelf: false,
        }),
      ).toBe(true);
    });
  });
});

// ===========================================================================
// 23. Override cells — canDetailed() returns override: true only for Admin
// ===========================================================================
describe('Override cells — canDetailed()', () => {
  it('Admin gets override:true for team:add-coordinator when not on team', () => {
    expect(canDetailed(admin, Actions.TEAM_ADD_COORDINATOR)).toEqual({
      allowed: true,
      override: true,
    });
  });

  it('Admin who is Owner does NOT get override (legitimate role)', () => {
    expect(canDetailed(admin, Actions.TEAM_ADD_COORDINATOR, asOwner)).toEqual({
      allowed: true,
      override: false,
    });
  });

  it('Admin gets override:true for team:remove-coordinator', () => {
    expect(canDetailed(admin, Actions.TEAM_REMOVE_COORDINATOR)).toEqual({
      allowed: true,
      override: true,
    });
  });

  it('Admin gets override:true for team:add-volunteer', () => {
    expect(canDetailed(admin, Actions.TEAM_ADD_VOLUNTEER)).toEqual({
      allowed: true,
      override: true,
    });
  });

  it('Admin gets override:true for team:remove-volunteer', () => {
    expect(canDetailed(admin, Actions.TEAM_REMOVE_VOLUNTEER)).toEqual({
      allowed: true,
      override: true,
    });
  });

  it('Admin gets override:true for team:transfer-ownership', () => {
    expect(canDetailed(admin, Actions.TEAM_TRANSFER_OWNERSHIP)).toEqual({
      allowed: true,
      override: true,
    });
  });

  it('Non-Override Admin actions return override: false (e.g. event:cancel)', () => {
    expect(canDetailed(admin, Actions.EVENT_CANCEL)).toEqual({
      allowed: true,
      override: false,
    });
  });

  it('Admin can edit events with override: false (not an Override action)', () => {
    expect(canDetailed(admin, Actions.EVENT_EDIT)).toEqual({
      allowed: true,
      override: false,
    });
  });
});

// ===========================================================================
// 24. Roles combine — STUDENT + FACULTY gets both permission sets
// ===========================================================================
describe('Roles combine', () => {
  it('user with STUDENT+FACULTY gets faculty-level permissions', () => {
    // Faculty can view registration list
    expect(allowed(faculty, Actions.REGISTRATION_LIST)).toBe(true);
    // Faculty can view feedback
    expect(allowed(faculty, Actions.FEEDBACK_VIEW)).toBe(true);
  });

  it('user with STUDENT+FACULTY still cannot do admin actions', () => {
    expect(denied(faculty, Actions.AUDITLOG_VIEW)).toBe(true);
    expect(denied(faculty, Actions.ROLE_GRANT)).toBe(true);
  });

  it('STUDENT+ADMIN combination gets admin-level permissions', () => {
    const studentAdmin = makeUser({ roles: [GlobalRole.STUDENT, GlobalRole.ADMIN] });
    expect(allowed(studentAdmin, Actions.AUDITLOG_VIEW)).toBe(true);
    expect(allowed(studentAdmin, Actions.ROLE_GRANT, { role: GlobalRole.FACULTY, isSelf: false })).toBe(true);
  });
});

// ===========================================================================
// 25. Pure and synchronous — can() and canDetailed() never return a Promise
// ===========================================================================
describe('Purity and synchronous contract', () => {
  it('can() returns a boolean, not a Promise', () => {
    const result = can(student, Actions.EVENT_BROWSE);
    expect(typeof result).toBe('boolean');
    expect(result).not.toBeInstanceOf(Promise);
  });

  it('canDetailed() returns a plain object synchronously', () => {
    const result = canDetailed(student, Actions.EVENT_BROWSE);
    expect(result).not.toBeInstanceOf(Promise);
    expect(typeof result.allowed).toBe('boolean');
    expect(typeof result.override).toBe('boolean');
  });

  it('can() equals canDetailed().allowed', () => {
    const cases: Array<[PermissionUser | null, (typeof Actions)[keyof typeof Actions], PermissionResource?]> = [
      [student, Actions.EVENT_BROWSE],
      [null, Actions.CERTIFICATE_VERIFY],
      [admin, Actions.TEAM_ADD_COORDINATOR],
      [student, Actions.REGISTRATION_CREATE, asOwner],
      [faculty, Actions.FEEDBACK_VIEW],
    ];
    for (const [u, a, r] of cases) {
      expect(can(u, a, r)).toBe(canDetailed(u, a, r).allowed);
    }
  });
});
