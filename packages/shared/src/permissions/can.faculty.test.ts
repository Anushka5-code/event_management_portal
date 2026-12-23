import { describe, it, expect } from 'vitest';
import { can } from './can';
import { Actions } from './actions';
import { EventStatus, GlobalRole } from '../enums';

const faculty = {
  id: 'fac-1',
  roles: [GlobalRole.STUDENT, GlobalRole.FACULTY],
  canCreateEvents: true,
};

const approverOn = (eventStatus: EventStatus) => ({ isFacultyApprover: true, eventStatus });

const RUN_ACTIONS = [
  Actions.EVENT_COMPLETE,
  Actions.EVENT_CANCEL,
  Actions.ATTENDANCE_CHECKIN,
  Actions.ATTENDANCE_CSV,
  Actions.ATTENDANCE_EDIT,
  Actions.CERTIFICATE_GENERATE,
  Actions.CERTIFICATE_REVOKE,
  Actions.CERTIFICATE_REISSUE,
  Actions.TEAM_ADD_COORDINATOR,
  Actions.TEAM_REMOVE_COORDINATOR,
  Actions.TEAM_ADD_VOLUNTEER,
  Actions.TEAM_REMOVE_VOLUNTEER,
] as const;

const NEVER = [
  Actions.TEAM_TRANSFER_OWNERSHIP,
  Actions.APPROVER_ASSIGN,
  Actions.EVENT_EDIT,
  Actions.EVENT_SUBMIT,
] as const;

describe('assigned faculty approver: backup powers', () => {
  describe.each([
    EventStatus.DRAFT,
    EventStatus.PENDING_APPROVAL,
    EventStatus.REJECTED,
    EventStatus.CANCELLED,
  ])('while the event is %s', (status) => {
    it.each(RUN_ACTIONS)('cannot %s', (action) => {
      expect(can(faculty, action, approverOn(status))).toBe(false);
    });
  });

  describe.each([EventStatus.PUBLISHED, EventStatus.REGISTRATION_CLOSED])(
    'while the event is %s',
    (status) => {
      it.each(RUN_ACTIONS)('can %s', (action) => {
        expect(can(faculty, action, approverOn(status))).toBe(true);
      });
    },
  );

  describe.each([EventStatus.COMPLETED, EventStatus.CERTIFICATES_ISSUED])(
    'after the event is %s',
    (status) => {
      it.each([
        Actions.ATTENDANCE_CSV,
        Actions.ATTENDANCE_EDIT,
        Actions.CERTIFICATE_GENERATE,
        Actions.CERTIFICATE_REVOKE,
        Actions.CERTIFICATE_REISSUE,
      ])('can still %s', (action) => {
        expect(can(faculty, action, approverOn(status))).toBe(true);
      });

      it.each([
        Actions.TEAM_ADD_COORDINATOR,
        Actions.TEAM_REMOVE_COORDINATOR,
        Actions.TEAM_ADD_VOLUNTEER,
        Actions.TEAM_REMOVE_VOLUNTEER,
      ])('cannot %s (the team is locked)', (action) => {
        expect(can(faculty, action, approverOn(status))).toBe(false);
      });
    },
  );

  describe.each([
    EventStatus.PUBLISHED,
    EventStatus.COMPLETED,
  ])('in every status, for example %s', (status) => {
    it.each(NEVER)('can never %s', (action) => {
      expect(can(faculty, action, approverOn(status))).toBe(false);
    });
  });

  it('a faculty member who is NOT the approver gets no backup powers', () => {
    for (const action of RUN_ACTIONS) {
      expect(
        can(faculty, action, { isFacultyApprover: false, eventStatus: EventStatus.PUBLISHED }),
      ).toBe(false);
    }
  });

  it('can still approve and reject while the event waits for approval', () => {
    const r = approverOn(EventStatus.PENDING_APPROVAL);
    expect(can(faculty, Actions.EVENT_APPROVE, r)).toBe(true);
    expect(can(faculty, Actions.EVENT_REJECT, r)).toBe(true);
  });
});