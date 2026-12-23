import { GlobalRole, EventRole, EventStatus } from '../enums';
import { Actions, Action } from './actions';

// ---------------------------------------------------------------------------
// Input types
// ---------------------------------------------------------------------------

export type PermissionUser = {
  id: string;
  roles: GlobalRole[];
  canCreateEvents: boolean;
};

export type PermissionResource = {
  // Event context — loaded by the caller, passed in
  eventRole?: EventRole; // actor's role on this specific event
  isFacultyApprover?: boolean; // actor is this event's assigned approver
  ownerCount?: number; // number of OWNERs on the event
  eventStatus?: EventStatus;
  coordinatorsCanAddVolunteers?: boolean;
  coordinatorsCanManageCertificates?: boolean;
  hasAttended?: boolean; // for feedback:submit
  isOwnCertificate?: boolean; // for certificate:download

  // User-management context
  isSelf?: boolean; // actor === target user
  isLastAdmin?: boolean; // computed inside the locked transaction
  role?: GlobalRole; // role being granted or revoked
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TERMINAL_STATUSES: EventStatus[] = [
  EventStatus.COMPLETED,
  EventStatus.CERTIFICATES_ISSUED,
  EventStatus.CANCELLED,
];

function isAdmin(user: PermissionUser): boolean {
  return user.roles.includes(GlobalRole.ADMIN);
}

function isFaculty(user: PermissionUser): boolean {
  return user.roles.includes(GlobalRole.FACULTY);
}

function hasEventRole(resource: PermissionResource | undefined, role: EventRole): boolean {
  return resource?.eventRole === role;
}
// The assigned faculty approver runs the event as a backup, but only after it is published.
const FACULTY_RUN_STATUSES: EventStatus[] = [
  EventStatus.PUBLISHED,
  EventStatus.REGISTRATION_CLOSED,
  EventStatus.COMPLETED,
  EventStatus.CERTIFICATES_ISSUED,
];

function facultyRunsEvent(resource: PermissionResource | undefined): boolean {
  return (
    resource?.isFacultyApprover === true &&
    resource.eventStatus !== undefined &&
    FACULTY_RUN_STATUSES.includes(resource.eventStatus)
  );
}
// Override actions: Admin gets { allowed: true, override: true } when no other rule allows
const OVERRIDE_ACTIONS = new Set<Action>([
  Actions.TEAM_ADD_COORDINATOR,
  Actions.TEAM_REMOVE_COORDINATOR,
  Actions.TEAM_ADD_VOLUNTEER,
  Actions.TEAM_REMOVE_VOLUNTEER,
  Actions.TEAM_TRANSFER_OWNERSHIP,
]);

// ---------------------------------------------------------------------------
// System rules — checked first; return true (deny) to short-circuit
// ---------------------------------------------------------------------------

function isDeniedBySystemRules(
  user: PermissionUser,
  action: Action,
  resource: PermissionResource | undefined,
): boolean {
  // Owner cannot register for their own event
  if (action === Actions.REGISTRATION_CREATE && hasEventRole(resource, EventRole.OWNER)) {
    return true;
  }

  // Blocked creator cannot create events (regardless of GlobalRole)
  if (action === Actions.EVENT_CREATE && !user.canCreateEvents) {
    return true;
  }

  // Last Admin cannot lose the ADMIN role
  if (
    action === Actions.ROLE_REVOKE &&
    resource?.role === GlobalRole.ADMIN &&
    resource?.isLastAdmin === true
  ) {
    return true;
  }

  // Organizer cannot approve their own event (Owner who is not Admin)
  if (
    (action === Actions.EVENT_APPROVE || action === Actions.EVENT_REJECT) &&
    hasEventRole(resource, EventRole.OWNER) &&
    !isAdmin(user)
  ) {
    return true;
  }

  // Event always has at least one Owner — cannot leave or transfer if sole owner
  if (
    (action === Actions.TEAM_LEAVE || action === Actions.TEAM_TRANSFER_OWNERSHIP) &&
    hasEventRole(resource, EventRole.OWNER) &&
    (resource?.ownerCount ?? 0) <= 1
  ) {
    return true;
  }

  // Team locks after event is completed/cancelled — non-Admin cannot make team changes
  const isTeamAction = (
    action === Actions.TEAM_ADD_COORDINATOR ||
    action === Actions.TEAM_REMOVE_COORDINATOR ||
    action === Actions.TEAM_ADD_VOLUNTEER ||
    action === Actions.TEAM_REMOVE_VOLUNTEER ||
    action === Actions.TEAM_TRANSFER_OWNERSHIP ||
    action === Actions.TEAM_LEAVE
  );
  if (
    isTeamAction &&
    resource?.eventStatus !== undefined &&
    TERMINAL_STATUSES.includes(resource.eventStatus) &&
    !isAdmin(user)
  ) {
    return true;
  }

  // Volunteers never see the registration list (unless they also hold an allowing role)
  if (
    (action === Actions.REGISTRATION_LIST || action === Actions.REGISTRATION_EXPORT) &&
    hasEventRole(resource, EventRole.VOLUNTEER) &&
    !hasEventRole(resource, EventRole.COORDINATOR) &&
    !hasEventRole(resource, EventRole.OWNER) &&
    !isAdmin(user) &&
    !resource?.isFacultyApprover
  ) {
    return true;
  }

  return false;
}

// ---------------------------------------------------------------------------
// Role-based allow rules (after system rules pass)
// ---------------------------------------------------------------------------

function isAllowedByRole(
  user: PermissionUser,
  action: Action,
  resource: PermissionResource | undefined,
): boolean {
  const admin = isAdmin(user);
  const faculty = isFaculty(user);
  const owner = hasEventRole(resource, EventRole.OWNER);
  const coordinator = hasEventRole(resource, EventRole.COORDINATOR);
  const volunteer = hasEventRole(resource, EventRole.VOLUNTEER);
  const facultyApprover = resource?.isFacultyApprover === true;
  const runs = facultyRunsEvent(resource);
  // Any logged-in user (all global roles)
  const loggedIn = true; // user is non-null at this point

  switch (action) {
    // ------------------------------------------------------------------ events
    case Actions.EVENT_BROWSE:
      return loggedIn;

    case Actions.EVENT_CREATE:
      // canCreateEvents check is a system rule (already denied above if false)
      return loggedIn;

       case Actions.EVENT_EDIT:
    case Actions.EVENT_SUBMIT:
      return coordinator || owner || admin;

    case Actions.EVENT_COMPLETE:
      return coordinator || owner || admin || runs;

    case Actions.EVENT_APPROVE:
    case Actions.EVENT_REJECT:
      return facultyApprover || admin;

        case Actions.EVENT_CANCEL:
      return owner || admin || runs;

    // ---------------------------------------------------------- registrations
    case Actions.REGISTRATION_CREATE:
    case Actions.REGISTRATION_CANCEL:
      // Owner is already denied by system rule for REGISTRATION_CREATE
      return loggedIn;

    case Actions.REGISTRATION_LIST:
    case Actions.REGISTRATION_EXPORT:
      // Volunteer is already denied by system rule above
      return coordinator || owner || facultyApprover || faculty || admin;

    // ------------------------------------------------------------ attendance
      case Actions.ATTENDANCE_CHECKIN:
      return volunteer || coordinator || owner || admin || runs;

    case Actions.ATTENDANCE_CSV:
    case Actions.ATTENDANCE_EDIT:
      return coordinator || owner || admin || runs;

    // --------------------------------------------------------------- feedback
    case Actions.FEEDBACK_SUBMIT: {
      // Owner cannot submit feedback for their own event
      if (owner) return false;
      // Coordinator and Volunteer can submit regardless of attendance
      if (coordinator || volunteer) return true;
      // Other users need to have attended
      return resource?.hasAttended === true;
    }

    case Actions.FEEDBACK_VIEW:
      return coordinator || owner || facultyApprover || faculty || admin;

    // ---------------------------------------------------------- certificates
    case Actions.CERTIFICATE_GENERATE:
    case Actions.CERTIFICATE_REVOKE:
    case Actions.CERTIFICATE_REISSUE:
            if (resource?.coordinatorsCanManageCertificates && coordinator) return true;
      return owner || admin || runs;

    case Actions.CERTIFICATE_DOWNLOAD:
      return resource?.isOwnCertificate === true;

    case Actions.CERTIFICATE_VERIFY:
      // Allowed for everyone including public — handled before this in canDetailed
      return true;

    // ------------------------------------------------------------ admin-only
    case Actions.AUDITLOG_VIEW:
    case Actions.TEMPLATE_MANAGE:
    case Actions.ROLE_GRANT:
    case Actions.ROLE_REVOKE:
    case Actions.USER_DEACTIVATE:
    case Actions.USER_BLOCK_CREATOR:
    case Actions.APPROVER_ASSIGN:
      return admin;

    // --------------------------------------------------------------- team
     case Actions.TEAM_ADD_COORDINATOR:
    case Actions.TEAM_REMOVE_COORDINATOR:
      return owner || runs; // Admin fallback handled via Override

    case Actions.TEAM_TRANSFER_OWNERSHIP:
      return owner; // Admin fallback handled via Override

    case Actions.TEAM_ADD_VOLUNTEER:
    case Actions.TEAM_REMOVE_VOLUNTEER:
          if (owner || runs) return true;
      if (coordinator && resource?.coordinatorsCanAddVolunteers) return true;
      return false; // Admin fallback handled via Override

    case Actions.TEAM_LEAVE:
      // System rule already blocks last Owner from leaving
      return coordinator || volunteer || owner;

    default:
      return false;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function canDetailed(
  user: PermissionUser | null,
  action: Action,
  resource?: PermissionResource,
): { allowed: boolean; override: boolean } {
  // Public (null user): only certificate:verify
  if (user === null) {
    return {
      allowed: action === Actions.CERTIFICATE_VERIFY,
      override: false,
    };
  }

  // System rules checked first — a matching rule always denies
  if (isDeniedBySystemRules(user, action, resource)) {
    return { allowed: false, override: false };
  }

  // Role-based allow check
  if (isAllowedByRole(user, action, resource)) {
    // Determine override: an action is an override when it is in the Override set AND
    // the user is Admin AND the user is NOT already allowed by an event role (Owner/Coordinator).
    // Admin acting as Owner/Coordinator gets override: false (they hold the role legitimately).
    const isAdminOverride =
      isAdmin(user) &&
      OVERRIDE_ACTIONS.has(action) &&
      !hasEventRole(resource, EventRole.OWNER) &&
      !hasEventRole(resource, EventRole.COORDINATOR);

    return { allowed: true, override: isAdminOverride };
  }

  // Admin Override fallback — only for Override actions
  if (isAdmin(user) && OVERRIDE_ACTIONS.has(action)) {
    return { allowed: true, override: true };
  }

  return { allowed: false, override: false };
}

export function can(
  user: PermissionUser | null,
  action: Action,
  resource?: PermissionResource,
): boolean {
  return canDetailed(user, action, resource).allowed;
}
