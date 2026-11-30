## 👥 Roles & Permissions

The portal uses a **two-level role model**. A person never has a single fixed "student" or "organizer" identity. Global roles belong to the user, and event roles belong to a person *for one specific event*. The same person can organize Event A and attend Event B.

### Role Levels

| Role | Level | How a person gets it |
|------|-------|----------------------|
| Student | Global | Automatic on signup with a college email |
| Faculty | Global | Assigned by Admin, or matched from an imported faculty email list |
| Admin | Global | Assigned by another Admin (first Admin is created at setup) |
| Event Owner | Per event | Automatic for whoever creates the event |
| Coordinator | Per event | Added by the Event Owner |
| Volunteer | Per event | Added by the Owner (and Coordinators, if enabled) |
| Faculty Approver | Per event | Assigned by Admin (or club advisor), never by the organizer |
| Public | None | No login; anyone with a certificate link or QR code |

### Who Can Assign or Remove Roles

| Action | Admin | Event Owner | Coordinator | Faculty | Student |
|--------|:-----:|:-----------:|:-----------:|:-------:|:-------:|
| Grant or remove Faculty role | ✅ | ❌ | ❌ | ❌ | ❌ |
| Grant or remove Admin role | ✅ | ❌ | ❌ | ❌ | ❌ |
| Deactivate a user account | ✅ | ❌ | ❌ | ❌ | ❌ |
| Block a user from creating events | ✅ | ❌ | ❌ | ❌ | ❌ |
| Assign Faculty Approver to an event | ✅ | ❌ | ❌ | ❌ | ❌ |
| Add or remove Coordinator | Override | ✅ | ❌ | ❌ | ❌ |
| Add or remove Volunteer | Override | ✅ | Optional | ❌ | ❌ |
| Transfer event ownership | Override | ✅ | ❌ | ❌ | ❌ |
| Leave an event team | n/a | Only if another Owner exists | ✅ | n/a | ✅ (as volunteer) |

> **Override** means the Admin can do it only in exceptional cases, and the action is always written to the audit log.

### Action Permission Matrix

| Action | Student | Volunteer | Coordinator | Owner | Faculty Approver | Faculty (other) | Admin | Public |
|--------|:-------:|:---------:|:-----------:|:-----:|:----------------:|:---------------:|:-----:|:------:|
| Browse published events | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Create event (draft) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Edit event details | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ✅ | ❌ |
| Submit event for approval | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ✅ | ❌ |
| Approve or reject event | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ | ❌ |
| Cancel event | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ✅ | ❌ |
| Register for event | ✅ | ✅ | ✅ | ❌ (own event) | ✅ | ✅ | ✅ | ❌ |
| Cancel own registration | ✅ | ✅ | ✅ | n/a | ✅ | ✅ | ✅ | ❌ |
| View full registration list | ❌ | ❌ | ✅ | ✅ | ✅ | Read only | ✅ | ❌ |
| Export registrations | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Scan QR check-in | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ | ❌ |
| Upload CSV attendance | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ✅ | ❌ |
| Edit attendance manually | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ✅ | ❌ |
| Mark event completed | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ✅ | ❌ |
| Submit feedback | ✅ (if attended) | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| View feedback results | ❌ | ❌ | ✅ | ✅ | ✅ | Read only | ✅ | ❌ |
| Generate certificates | ❌ | ❌ | Optional | ✅ | ❌ | ❌ | ✅ | ❌ |
| Revoke or reissue certificate | ❌ | ❌ | Optional | ✅ | ❌ | ❌ | ✅ | ❌ |
| Download own certificate | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Verify a certificate | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| View audit log | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ |
| Manage certificate templates | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ |

### Rules Enforced by the System

- **Faculty role cannot be self-selected.** Only an Admin (or an imported faculty list) can grant it.
- **The organizer cannot choose their own approver.** If the Owner is faculty, a second faculty member or the HOD must approve.
- **Owners cannot register for their own event** (conflict of interest).
- **An event always has at least one Owner.** Removing or demoting the last Owner is blocked.
- **Only active college users can be added** to an event team, searched by email or roll number.
- **Team changes lock after the event is marked completed**, except by Admin.
- **One certificate per person per event per type**, enforced by a database unique constraint on `(eventId, userId, type)`.
- **Volunteers see the minimum**: the event name and the QR scanner screen, never the registration list.
- **Public verification shows only** name, event, date, and status (valid or revoked). Never email or roll number.
- **Every role or team change is written to the audit log** (who changed what, for whom, and when).

### Data Model Notes

- `User` has `roles[]` (`STUDENT`, `FACULTY`, `ADMIN`) and a `canCreateEvents` flag (default `true`).
- `EventOrganizer` has `eventId`, `userId`, `role` (`OWNER` | `COORDINATOR` | `VOLUNTEER`), `addedBy`, `addedAt`.
- Permissions are checked per action, for example `can(user, 'event:manage', event)`, never with `if (role === 'organizer')`.
