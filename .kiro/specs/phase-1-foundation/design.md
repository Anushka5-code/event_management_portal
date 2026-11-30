Design Document — Phase 1: Foundation
Overview

Phase 1 builds the skeleton of the College Event & Certificate Portal: monorepo scaffolding, database schema, the full authentication flow (register → verify → login → refresh → logout → password reset), admin user management with concurrency-safe transactions, a shared permission helper, global middleware, and a React frontend shell. No event, registration, certificate, queue (pg-boss) or notification features are built in this phase.

1. Monorepo Structure
college-event-portal/
├── apps/
│   ├── api/          # Express + TypeScript backend
│   └── web/          # React + Vite frontend
├── packages/
│   └── shared/       # enums, Zod schemas, can(), canDetailed(), action constants
├── docker-compose.yml
├── .env.example
└── package.json      # npm workspaces root

The root package.json declares workspaces: ["apps/*", "packages/*"]. npm run dev from the root (via concurrently) starts the API and Vite. PostgreSQL and Mailpit run via docker-compose up -d.

.env.example lists every variable with comments:

DATABASE_URL=              # postgres connection string
JWT_ACCESS_SECRET=         # secret for signing access tokens (min 32 chars)
ACCESS_TOKEN_EXPIRY=15m
REFRESH_TOKEN_EXPIRY_DAYS=7   # refresh tokens are random + hashed, not JWTs
COLLEGE_EMAIL_DOMAIN=      # e.g. svce.edu.in
FRONTEND_URL=              # e.g. http://localhost:5173
PORT=3000
SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_FROM=noreply@college.edu
NODE_ENV=development

There is no JWT_REFRESH_SECRET. Refresh tokens are opaque random strings stored only as SHA-256 hashes.

2. Environment Validation (apps/api/src/config/env.ts)

All variables are validated at module load with Zod. env is the only place that reads process.env.

typescript
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  ACCESS_TOKEN_EXPIRY: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRY_DAYS: z.coerce.number().int().positive().default(7),
  COLLEGE_EMAIL_DOMAIN: z.string().min(1),
  FRONTEND_URL: z.string().url(),
  PORT: z.coerce.number().default(3000),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_FROM: z.string().email(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.format());
  process.exit(1);
}
export const env = parsed.data;

The process exits before the HTTP server binds if any variable is missing or invalid.

3. Database Schema (Prisma)
3.1 Full schema.prisma
prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum GlobalRole        { STUDENT FACULTY ADMIN }
enum EventRole         { OWNER COORDINATOR VOLUNTEER }
enum EventStatus       {
  DRAFT PENDING_APPROVAL REJECTED PUBLISHED
  REGISTRATION_CLOSED COMPLETED CERTIFICATES_ISSUED CANCELLED
}
enum RegistrationStatus { REGISTERED WAITLISTED CANCELLED }
enum AttendanceSource   { QR CSV MANUAL }
enum CertificateType    { PARTICIPANT WINNER VOLUNTEER ORGANIZER }
enum CertificateStatus  { ISSUED REVOKED }
enum ApprovalDecision   { PENDING APPROVED REJECTED }

model Department {
  id    String @id @default(cuid())
  name  String @unique
  code  String @unique
  users User[]
}

model User {
  id              String       @id @default(cuid())
  name            String
  email           String       @unique
  passwordHash    String
  rollNo          String?      @unique
  departmentId    String?
  department      Department?  @relation(fields: [departmentId], references: [id])
  year            Int?
  roles           GlobalRole[] @default([STUDENT])
  canCreateEvents Boolean      @default(true)
  isActive        Boolean      @default(true)
  emailVerifiedAt DateTime?
  createdAt       DateTime     @default(now())
  updatedAt       DateTime     @updatedAt

  eventTeams         EventOrganizer[]
  registrations      Registration[]
  attendance         Attendance[]
  certificates       Certificate[]
  feedback           Feedback[]
  notifications      Notification[]
  refreshTokens      RefreshToken[]
  resetTokens        PasswordResetToken[]
  verificationTokens EmailVerificationToken[]
  approvals          EventApproval[]
}

model Club {
  id        String  @id @default(cuid())
  name      String  @unique
  advisorId String?
  events    Event[]
}

model Event {
  id                   String      @id @default(cuid())
  title                String
  description          String
  venue                String
  startsAt             DateTime
  endsAt               DateTime
  registrationDeadline DateTime
  capacity             Int?
  points               Int         @default(0)
  status               EventStatus @default(DRAFT)
  feedbackRequired     Boolean     @default(false)
  clubId               String?
  club                 Club?       @relation(fields: [clubId], references: [id])
  createdById          String
  deletedAt            DateTime?
  createdAt            DateTime    @default(now())
  updatedAt            DateTime    @updatedAt

  team          EventOrganizer[]
  registrations Registration[]
  attendance    Attendance[]
  certificates  Certificate[]
  feedback      Feedback[]
  approvals     EventApproval[]

  @@index([status, startsAt])
}

model EventOrganizer {
  eventId   String
  userId    String
  role      EventRole
  addedById String
  addedAt   DateTime  @default(now())
  event     Event     @relation(fields: [eventId], references: [id])
  user      User      @relation(fields: [userId], references: [id])

  @@id([eventId, userId])
}

model EventApproval {
  id         String           @id @default(cuid())
  eventId    String
  approverId String
  decision   ApprovalDecision @default(PENDING)
  remarks    String?
  decidedAt  DateTime?
  event      Event            @relation(fields: [eventId], references: [id])
  approver   User             @relation(fields: [approverId], references: [id])
}

model Registration {
  id        String             @id @default(cuid())
  eventId   String
  userId    String
  status    RegistrationStatus @default(REGISTERED)
  createdAt DateTime           @default(now())
  event     Event              @relation(fields: [eventId], references: [id])
  user      User               @relation(fields: [userId], references: [id])

  @@unique([eventId, userId])
}

model Attendance {
  id         String           @id @default(cuid())
  eventId    String
  userId     String
  source     AttendanceSource
  markedById String?
  markedAt   DateTime         @default(now())
  event      Event            @relation(fields: [eventId], references: [id])
  user       User             @relation(fields: [userId], references: [id])

  @@unique([eventId, userId])
}

model CertificateTemplate {
  id           String        @id @default(cuid())
  name         String
  layoutJson   Json
  logoKey      String?
  signatories  Json
  isDefault    Boolean       @default(false)
  certificates Certificate[]
}

model Certificate {
  id           String               @id @default(cuid())
  eventId      String
  userId       String
  type         CertificateType      @default(PARTICIPANT)
  code         String               @unique
  status       CertificateStatus    @default(ISSUED)
  pdfKey       String?
  templateId   String?
  issuedAt     DateTime             @default(now())
  issuedById   String
  revokedAt    DateTime?
  revokeReason String?
  event        Event                @relation(fields: [eventId], references: [id])
  user         User                 @relation(fields: [userId], references: [id])
  template     CertificateTemplate? @relation(fields: [templateId], references: [id])

  @@unique([eventId, userId, type])
}

model Feedback {
  id        String   @id @default(cuid())
  eventId   String
  userId    String
  rating    Int
  comment   String?
  createdAt DateTime @default(now())
  event     Event    @relation(fields: [eventId], references: [id])
  user      User     @relation(fields: [userId], references: [id])

  @@unique([eventId, userId])
}

model Notification {
  id        String    @id @default(cuid())
  userId    String
  type      String
  payload   Json
  readAt    DateTime?
  createdAt DateTime  @default(now())
  user      User      @relation(fields: [userId], references: [id])

  @@index([userId, readAt])
}

model RefreshToken {
  id        String    @id @default(cuid())
  userId    String
  tokenHash String    @unique
  expiresAt DateTime
  revokedAt DateTime?
  createdAt DateTime  @default(now())
  user      User      @relation(fields: [userId], references: [id])

  @@index([userId])
}

model PasswordResetToken {
  id        String    @id @default(cuid())
  userId    String
  tokenHash String    @unique
  expiresAt DateTime
  usedAt    DateTime?
  user      User      @relation(fields: [userId], references: [id])

  @@index([userId])
}

model EmailVerificationToken {
  id        String    @id @default(cuid())
  userId    String
  tokenHash String    @unique
  expiresAt DateTime
  usedAt    DateTime?
  user      User      @relation(fields: [userId], references: [id])

  @@index([userId])
}

model AuditLog {
  id        String   @id @default(cuid())
  actorId   String?
  action    String
  entity    String
  entityId  String
  meta      Json?
  createdAt DateTime @default(now())

  @@index([entity, entityId])
}
3.2 Key schema decisions
All three token tables store tokenHash (never plaintext), expiresAt, and a used/revoked timestamp.
RefreshToken, PasswordResetToken, EmailVerificationToken have @@index([userId]) for fast per-user revoke/invalidate.
Event.feedbackRequired defaults to false.
Event.deletedAt enables soft delete. Hard deletes are never performed on events, certificates, or users.
Unique constraints on Registration(eventId, userId), Attendance(eventId, userId), Certificate(eventId, userId, type) and Certificate.code are enforced by the database.
EventOrganizer uses composite primary key (eventId, userId).
All timestamps are stored in UTC. The UI converts to IST.
4. Development Seed (apps/api/prisma/seed.ts)

The seed is dev-only and idempotent. It uses findUnique, then create (not upsert) so the password is printed only when a user is actually created.

Guards:
  - if NODE_ENV === 'production' -> console.error + process.exit(1)

Emails are built from COLLEGE_EMAIL_DOMAIN (never hard-coded):
  admin@<domain>, faculty1@<domain>, faculty2@<domain>, student1..5@<domain>

Data:
  - 2 departments: "Computer Science" (CS), "Electronics" (EC)  (findUnique by code, create if missing)
  - 1 admin   roles:[ADMIN]
  - 2 faculty roles:[FACULTY]
  - 5 students roles:[STUDENT]

For each user:
  existing = findUnique({ email })
  if existing -> skip (print nothing)
  else:
    password = crypto.randomBytes(16).toString('hex')
    passwordHash = argon2.hash(password)
    create user with emailVerifiedAt = now
    print "email : password" to stdout (once)
5. Authentication Flows
5.1 Token design
Token	Lifetime	Server storage	Client storage
Access token (JWT)	15 min	Not stored	JS module variable (memory only)
Refresh token (opaque)	REFRESH_TOKEN_EXPIRY_DAYS (7d)	RefreshToken.tokenHash (SHA-256)	httpOnly cookie
Email verification token	24 hours	EmailVerificationToken.tokenHash	URL query param in email
Password reset token	1 hour	PasswordResetToken.tokenHash	URL query param in email

All opaque tokens are crypto.randomBytes(32).toString('hex'). Only SHA-256(plaintext) is stored.

Refresh cookie: name rt, httpOnly: true, secure: NODE_ENV !== 'development', sameSite: 'lax', path: '/auth', maxAge = refresh expiry.

Password policy: length 10 to 128. Hashing: argon2 (argon2id).

5.2 Registration flow

Validation order: Zod schema → email domain check → uniqueness. Any failure returns its error without a DB write.

Nodemailer (SMTP)
PostgreSQL
AuthService
Client
Nodemailer (SMTP)
PostgreSQL
AuthService
Client
A mail failure is logged and does NOT fail registration
alt
[exists]
[new]
POST /auth/register {name,email,password,rollNo?}
Zod validate, check COLLEGE_EMAIL_DOMAIN
email exists?
409 Conflict
argon2.hash(password), generate token, SHA-256
tx: create User + EmailVerificationToken
committed
send verification email (after commit)
201 {message}

pg-boss is not used in Phase 1. Email is sent directly with nodemailer after the transaction commits.

5.3 Email verification flow

POST /auth/verify-email {token}: SHA-256(token) → find by tokenHash → 400 if not found, usedAt set, or expiresAt < now → transaction: set usedAt, set User.emailVerifiedAt → 200.

POST /auth/resend-verification {email}: if the user exists and is unverified, set usedAt = now on previous unused tokens, create a new token (24 h), send email. Always returns 200, whether or not the email exists.

5.4 Login flow

Order of checks: password first, then 403 EMAIL_NOT_VERIFIED, then 403 inactive.

PostgreSQL
AuthService
Client
PostgreSQL
AuthService
Client
alt
[user null or password wrong]
[emailVerifiedAt is null]
[isActive = false]
[ok]
POST /auth/login {email,password}
find user by email
user or null
argon2.verify(user.hash OR DUMMY_HASH, password) (always runs)
401 generic "Invalid credentials"
403 EMAIL_NOT_VERIFIED
403 Forbidden
generate RT (randomBytes 32), SHA-256, sign JWT (15m)
store RT hash + expiresAt
200 {accessToken} + Set-Cookie rt (httpOnly, Secure*, SameSite=Lax, Path=/auth)

DUMMY_HASH is a valid precomputed argon2 hash, so an unknown email takes the same time as a wrong password and returns the same generic 401.

5.5 Refresh rotation and reuse detection

POST /auth/refresh first passes the requireSameOrigin middleware: the Origin header must equal the origin of FRONTEND_URL, otherwise 403. A missing Origin is also rejected.

Rotation is atomic: the old token is revoked with updateMany({ where: { id, revokedAt: null }, data: { revokedAt: now } }). If count !== 1, another request already used it, so it is treated as reuse.

Reuse detection must commit first, then respond. The revoke-all transaction runs to COMMIT and returns a result flag. Only after the commit does the service throw Unauthorized. Throwing inside $transaction would roll back the revoke-all.

typescript
// refresh() pseudocode
const outcome = await prisma.$transaction(async (tx) => {
  const rt = await tx.refreshToken.findUnique({ where: { tokenHash } });
  if (!rt) return { kind: 'invalid' };
  if (rt.revokedAt) {
    await tx.refreshToken.updateMany({ where: { userId: rt.userId, revokedAt: null }, data: { revokedAt: now } });
    await tx.auditLog.create({ data: { actorId: rt.userId, action: 'auth:refresh-reuse', entity: 'User', entityId: rt.userId } });
    return { kind: 'reuse' };                       // returned, NOT thrown -> tx commits
  }
  if (rt.expiresAt < now) return { kind: 'expired' };
  const user = await tx.user.findUnique({ where: { id: rt.userId } });
  if (!user || !user.isActive) return { kind: 'inactive' };
  const { count } = await tx.refreshToken.updateMany({ where: { id: rt.id, revokedAt: null }, data: { revokedAt: now } });
  if (count !== 1) return { kind: 'reuse-race' };   // handled like reuse (revoke all) in a second short tx
  await tx.refreshToken.create({ data: newTokenRow });
  return { kind: 'ok', user };
});
// After commit:
if (outcome.kind !== 'ok') throw new Unauthorized();   // 'inactive' -> Forbidden 403
PostgreSQL
AuthService
Client
PostgreSQL
AuthService
Client
alt
[not found]
[revokedAt set (REUSE)]
[expired]
[user inactive]
[valid]
POST /auth/refresh (Cookie rt)
requireSameOrigin (403 if Origin wrong/missing)
BEGIN, find RT by SHA-256(token)
COMMIT
401
revoke ALL RTs of user + AuditLog
COMMIT
401 (cookie cleared)
COMMIT
401
COMMIT
403
updateMany revoke old (revokedAt null), count must be 1
create new RT, COMMIT
200 {accessToken} + Set-Cookie new rt
5.6 Logout flow
Passes requireSameOrigin (403 on wrong Origin).
Works from the refresh cookie alone. No access token is required.
Revokes only the current session's refresh token (revokedAt = now for the matching hash; no-op if not found).
Always clears the cookie (Max-Age=0, same path=/auth) and returns 200.
Other sessions stay active.
5.7 Forgot / reset password
POST /auth/forgot-password {email}
  -> user not found: return 200 anyway (no leak)
  -> tx: set usedAt=now on all unused reset tokens of the user
  -> create new token (randomBytes 32), expires in 1 hour, store SHA-256
  -> send reset email directly via nodemailer after commit (failure logged, still 200)
  -> 200

POST /auth/reset-password {token, newPassword}
  -> SHA-256(token) -> find by tokenHash
  -> not found / expired / usedAt set -> 400
  -> newPassword validated by Zod (10-128)
  -> tx: argon2.hash -> update passwordHash
         mark token usedAt = now
         revoke ALL refresh tokens of the user
         insert AuditLog
  -> 200
6. Admin Flows
6.1 Role management (POST /admin/users/:id/roles)

Body validated by GrantRevokeRoleSchema: { action: 'grant' | 'revoke', role: 'FACULTY' | 'ADMIN' }. STUDENT is rejected with 400.

Last-Admin protection. PostgreSQL cannot use FOR UPDATE with COUNT(*), so the service locks the admin rows and counts them in code:

typescript
await prisma.$transaction(async (tx) => {
  const admins = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "User"
    WHERE 'ADMIN'::"GlobalRole" = ANY("roles") AND "isActive" = true
    FOR UPDATE`;
  const targetIsAdmin = admins.some(a => a.id === targetId);
  const isLastAdmin = targetIsAdmin && admins.length === 1;   // computed inside the lock
  // revoke ADMIN when isLastAdmin -> throw Conflict (rolls back, nothing changed)
  // else update roles + insert AuditLog (same tx)
});

Two concurrent revokes serialize on the row locks. The second one sees the updated state and gets 409, so at least one active Admin always remains.

PostgreSQL
AdminService
Admin
PostgreSQL
AdminService
Admin
alt
[isLastAdmin]
[safe]
POST /admin/users/B/roles {revoke, ADMIN}
BEGIN
SELECT id FROM User WHERE ADMIN and active FOR UPDATE
locked admin rows
isLastAdmin = (B is admin AND rows == 1)
ROLLBACK
409 Conflict
UPDATE User.roles
INSERT AuditLog (same tx)
COMMIT
200 OK
6.2 User deactivation (PATCH /admin/users/:id)
BEGIN
  lock target row (SELECT ... FOR UPDATE)
  if target has ADMIN and isActive:
     lock all active admin rows (same query as 6.1), count in code
     if target is the only one -> ROLLBACK -> 409
  UPDATE User SET isActive = false
  UPDATE RefreshToken SET revokedAt = now WHERE userId = target AND revokedAt IS NULL
  INSERT AuditLog
COMMIT
6.3 Toggle canCreateEvents (PATCH /admin/users/:id)

PATCH /admin/users/:id accepts PatchUserSchema (isActive?, canCreateEvents?). The service applies each present field inside one transaction and writes one AuditLog row per changed field (user:deactivate, user:activate, user:block-creator, user:unblock-creator).

6.4 Create first admin script (apps/api/scripts/create-admin.ts)

Accepts --name and --email (or prompts). Runs in any NODE_ENV. Generates a random password, hashes with argon2, creates the user with roles: [ADMIN] and emailVerifiedAt = now, writes an AuditLog row, prints the plaintext password once.

7. Permission Helper (packages/shared/src/permissions/)
7.1 File layout
packages/shared/src/permissions/
├── actions.ts       # action string constants
├── can.ts           # can() and canDetailed()
└── can.test.ts      # vitest unit tests
7.2 Input types

PermissionUser holds only what is on the user. Everything about the target (event team info, flags, self, last-admin) goes in resource. Callers load these values and pass them in.

typescript
type PermissionUser = {
  id: string;
  roles: GlobalRole[];
  canCreateEvents: boolean;
};

type PermissionResource = {
  // event context (loaded by the caller)
  eventRole?: EventRole;                    // the actor's role on this event
  isFacultyApprover?: boolean;              // actor is this event's assigned approver
  ownerCount?: number;                      // number of OWNERs on the event
  eventStatus?: EventStatus;
  coordinatorsCanAddVolunteers?: boolean;   // "Optional" cell in the matrix
  coordinatorsCanManageCertificates?: boolean; // "Optional" cell in the matrix
  hasAttended?: boolean;                    // for feedback:submit
  isOwnCertificate?: boolean;               // for certificate:download
  // user-management context
  isSelf?: boolean;                         // actor === target
  isLastAdmin?: boolean;                    // computed inside the locked transaction
  role?: GlobalRole;                        // role being granted or revoked
};
7.3 Signatures
typescript
export function can(user: PermissionUser | null, action: Action, resource?: PermissionResource): boolean;

export function canDetailed(
  user: PermissionUser | null, action: Action, resource?: PermissionResource
): { allowed: boolean; override: boolean };

Both are pure and synchronous: no database calls, no async. can() is canDetailed(...).allowed. No code anywhere checks user.role === 'organizer'.

How a decision is made:

user === null (Public): only certificate:verify is allowed.
System rules (7.5) are checked first. A matching rule denies.
Roles combine: the action is allowed if any of the user's global roles or their event role allows it (table in 7.4).
If nothing allows it and the action is an Override action (7.6) and the user is ADMIN, return { allowed: true, override: true }.
Otherwise { allowed: false, override: false }.

Event-role permission is checked before the Admin fallback, so an Admin who is also the Owner acts as Owner (override: false).

7.4 Who is allowed (from ROLES_AND_PERMISSIONS.md)
Action	Allowed
event:browse	any logged-in user
event:create	any logged-in user with canCreateEvents = true
event:edit, event:submit, event:complete	Coordinator, Owner, Admin
event:approve, event:reject	Faculty Approver (isFacultyApprover), Admin
event:cancel	Owner, Admin
registration:create, registration:cancel	any logged-in user except the event's Owner
registration:list, registration:export	Coordinator, Owner, Faculty Approver, any FACULTY (read only), Admin. Never a Volunteer
attendance:checkin	Volunteer, Coordinator, Owner, Admin
attendance:csv, attendance:edit	Coordinator, Owner, Admin
feedback:submit	not the event's Owner; and hasAttended is true, or the user is Coordinator / Volunteer of the event
feedback:view	Coordinator, Owner, Faculty Approver, any FACULTY (read only), Admin
certificate:generate, certificate:revoke, certificate:reissue	Owner, Admin; Coordinator only if coordinatorsCanManageCertificates
certificate:download	any logged-in user, own certificate only (isOwnCertificate)
certificate:verify	everyone, including Public
auditlog:view, template:manage	Admin
role:grant, role:revoke, user:deactivate, user:block-creator, approver:assign	Admin only
team:add-coordinator, team:remove-coordinator	Owner (Admin = Override)
team:add-volunteer, team:remove-volunteer	Owner; Coordinator only if coordinatorsCanAddVolunteers (Admin = Override)
team:transfer-ownership	Owner (Admin = Override)
team:leave	Coordinator, Volunteer; Owner only if ownerCount > 1

Reading note: the matrix lists Faculty (other) as "Read only" for the registration list and feedback. This is covered because they get list/view/export but none of the edit actions. Faculty and Admin users also keep the STUDENT role, so they can register for events and submit feedback after attending.

7.5 System rules (checked first, deny)
Rule	Action	Denied when
Owner cannot register for own event	registration:create	resource.eventRole === 'OWNER'
Organizer cannot approve own event	event:approve, event:reject	resource.eventRole === 'OWNER' and the user is not Admin
An event always has at least one Owner	team:leave, team:transfer-ownership	resource.eventRole === 'OWNER' && resource.ownerCount === 1 (no other Owner)
Last Admin cannot lose ADMIN	role:revoke	resource.role === 'ADMIN' && resource.isLastAdmin === true
Blocked creators cannot create	event:create	user.canCreateEvents === false
Team locks after the event is completed	all team:* actions	resource.eventStatus is COMPLETED, CERTIFICATES_ISSUED or CANCELLED, unless Admin (Override)
Volunteers never see the registration list	registration:list, registration:export	resource.eventRole === 'VOLUNTEER' and the user has no other allowing role
Faculty role cannot be self-selected	role:grant	Admin only; signup always creates STUDENT
Organizer cannot choose own approver	approver:assign	Admin only
7.6 Override actions

Admin gets { allowed: true, override: true } only for: team:add-coordinator, team:remove-coordinator, team:add-volunteer, team:remove-volunteer, team:transfer-ownership, and any team action after the event is completed. Services using canDetailed() write an AuditLog row in the same transaction when override === true. The frontend useCan hook uses can() only.

7.7 Action constants (actions.ts)
typescript
export const Actions = {
  EVENT_BROWSE: 'event:browse',
  EVENT_CREATE: 'event:create',
  EVENT_EDIT: 'event:edit',
  EVENT_SUBMIT: 'event:submit',
  EVENT_APPROVE: 'event:approve',
  EVENT_REJECT: 'event:reject',
  EVENT_CANCEL: 'event:cancel',
  EVENT_COMPLETE: 'event:complete',
  REGISTRATION_CREATE: 'registration:create',
  REGISTRATION_CANCEL: 'registration:cancel',
  REGISTRATION_LIST: 'registration:list',
  REGISTRATION_EXPORT: 'registration:export',
  ATTENDANCE_CHECKIN: 'attendance:checkin',
  ATTENDANCE_CSV: 'attendance:csv',
  ATTENDANCE_EDIT: 'attendance:edit',
  FEEDBACK_SUBMIT: 'feedback:submit',
  FEEDBACK_VIEW: 'feedback:view',
  CERTIFICATE_GENERATE: 'certificate:generate',
  CERTIFICATE_REVOKE: 'certificate:revoke',
  CERTIFICATE_REISSUE: 'certificate:reissue',
  CERTIFICATE_DOWNLOAD: 'certificate:download',
  CERTIFICATE_VERIFY: 'certificate:verify',
  AUDITLOG_VIEW: 'auditlog:view',
  TEMPLATE_MANAGE: 'template:manage',
  ROLE_GRANT: 'role:grant',
  ROLE_REVOKE: 'role:revoke',
  USER_DEACTIVATE: 'user:deactivate',
  USER_BLOCK_CREATOR: 'user:block-creator',
  TEAM_ADD_COORDINATOR: 'team:add-coordinator',
  TEAM_REMOVE_COORDINATOR: 'team:remove-coordinator',
  TEAM_ADD_VOLUNTEER: 'team:add-volunteer',
  TEAM_REMOVE_VOLUNTEER: 'team:remove-volunteer',
  TEAM_TRANSFER_OWNERSHIP: 'team:transfer-ownership',
  TEAM_LEAVE: 'team:leave',
  APPROVER_ASSIGN: 'approver:assign',
} as const;

export type Action = typeof Actions[keyof typeof Actions];
8. packages/shared Exports
packages/shared/src/
├── enums.ts                  # GlobalRole, EventRole, EventStatus, etc.
├── permissions/
│   ├── actions.ts
│   ├── can.ts                # can() + canDetailed()
│   └── can.test.ts
└── schemas/
    ├── auth.schemas.ts
    └── admin.schemas.ts

auth.schemas.ts

typescript
RegisterSchema           = z.object({ name, email, password, rollNo? })
VerifyEmailSchema        = z.object({ token: z.string().min(1) })
ResendVerificationSchema = z.object({ email: z.string().email() })
LoginSchema              = z.object({ email, password: z.string().min(1) })
ForgotPasswordSchema     = z.object({ email: z.string().email() })
ResetPasswordSchema      = z.object({ token, newPassword })
UpdateProfileSchema      = z.object({ name?, rollNo?, departmentId?, year? })

admin.schemas.ts

typescript
GrantRevokeRoleSchema = z.object({ action: z.enum(['grant','revoke']), role: z.enum(['FACULTY','ADMIN']) })
PatchUserSchema       = z.object({ isActive: z.boolean().optional(), canCreateEvents: z.boolean().optional() })

password and newPassword use .min(10).max(128). (LoginSchema does not enforce length, so old passwords still get the generic 401.)

9. API Middleware Stack

Applied in this order in app.ts:

1. helmet()                              # security headers
2. cors({ origin: FRONTEND_URL, credentials: true })   # allow-list
3. cookie-parser                         # refresh/logout read the rt cookie
4. express.json()                        # body parsing
5. pinoHttp(logger)                      # logging with redaction
6. Routes
     /auth/*   -> authRateLimiter (router-level) -> authRouter
     /me       -> meRouter       (authenticate)
     /admin/*  -> adminRouter    (authenticate + requireAdmin)
7. 404 handler  -> NotFound
8. errorHandler (last)
Logger redaction (pino)
typescript
redact: {
  paths: [
    'req.headers.authorization',
    'req.headers.cookie',
    'res.headers["set-cookie"]',
    '*.password',
    '*.newPassword',
    '*.token',
  ],
  censor: '[REDACTED]',
}
authenticate
Read Authorization: Bearer <token>.
jwt.verify(token, JWT_ACCESS_SECRET); invalid or expired → Unauthorized.
Load user by id; missing or isActive = false → Unauthorized.
Attach to req.user, call next().
validate(schema)

Parses req.body with Zod. Failure → BadRequest handled as 400 { error, code, details }. Success replaces req.body with parsed data.

requireSameOrigin

Used on /auth/refresh and /auth/logout. The Origin header must equal the origin of FRONTEND_URL; otherwise 403.

Error handler

Maps AppError subclasses (NotFound 404, Forbidden 403, Conflict 409, Unauthorized 401, BadRequest 400) to JSON { error, code, details? }. Unknown errors are logged at error level and return a generic 500.

10. Auth Module (apps/api/src/modules/auth/)
auth.routes.ts       # mounts endpoints, applies validate() / authenticate() / requireSameOrigin
auth.controller.ts   # thin: calls service, sets/clears cookie
auth.service.ts      # all business logic
auth.schema.ts       # re-exports from packages/shared
Endpoint	Middleware	Service
POST /auth/register	validate(RegisterSchema)	register()
POST /auth/verify-email	validate(VerifyEmailSchema)	verifyEmail()
POST /auth/resend-verification	validate(ResendVerificationSchema)	resendVerification()
POST /auth/login	validate(LoginSchema)	login()
POST /auth/refresh	requireSameOrigin	refresh()
POST /auth/logout	requireSameOrigin	logout()
POST /auth/forgot-password	validate(ForgotPasswordSchema)	forgotPassword()
POST /auth/reset-password	validate(ResetPasswordSchema)	resetPassword()
GET /me	authenticate	getProfile()
PATCH /me	authenticate, validate(UpdateProfileSchema)	updateProfile()
11. Admin Module (apps/api/src/modules/admin/)
admin.routes.ts      # authenticate + requireAdmin on all routes
admin.controller.ts
admin.service.ts     # prisma.$transaction with row locking
admin.schema.ts

requireAdmin: if (!req.user.roles.includes('ADMIN')) throw new Forbidden().

12. Frontend Shell
12.1 Providers
main.tsx
  └── <BrowserRouter>
        └── <QueryClientProvider>
              └── <AuthProvider>
                    └── <App /> (router)
12.2 Access token and single-flight refresh (src/lib/api.ts)

The access token lives in a module-level variable only (never localStorage, no useRef/state).

One shared function owns refresh:

typescript
let accessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function refreshSession(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post('/auth/refresh', null, { withCredentials: true })
      .then(r => (accessToken = r.data.accessToken))
      .catch(() => { accessToken = null; return null; })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}
AuthProvider's initial session restore calls refreshSession(), the same function as the interceptor. So React StrictMode's double effect run in development sends only one refresh request. Two refresh calls with the same cookie would look like token reuse and revoke all sessions.
Axios request interceptor attaches Authorization: Bearer <accessToken>.
Axios response interceptor on 401:
Never tries refresh when the failing request is /auth/login or /auth/refresh (prevents loops).
Otherwise awaits refreshSession(), then retries the original request once.
If refresh fails: clear session, navigate to /login.
12.3 useAuth
typescript
interface AuthContext {
  user: MeResponse | null;
  isLoading: boolean;        // true during the initial restore
  login(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string, rollNo?: string): Promise<void>;
  logout(): Promise<void>;
}
login() → POST /auth/login, stores token in the module variable, loads /me.
logout() → POST /auth/logout, clears token and user, navigates to /login.
On mount: refreshSession() then GET /me; on failure user stays null.
12.4 Router
Public:     /login, /register, /verify-email, /forgot-password (placeholder)
Protected:  /  -> DashboardPage (inside AppLayout); redirects to /login if unauthenticated
Logged-in users visiting /login or /register are redirected to /

There is no "switch role" button. The dashboard has two tabs: Participating and Organizing.

12.5 useCan
typescript
export function useCan(action: Action, resource?: PermissionResource): boolean {
  const { user } = useAuth();
  const pu = user ? { id: user.id, roles: user.roles, canCreateEvents: user.canCreateEvents } : null;
  return can(pu, action, resource);   // null user (Public) is allowed only certificate:verify
}

No extra API call. It uses can() only and never sees override.

12.6 Pages
Page	Route	Notes
LoginPage	/login	Handles 401 and 403 EMAIL_NOT_VERIFIED (with resend link)
RegisterPage	/register	Name, email, password, optional rollNo; success → "check your email" screen
VerifyEmailPage	/verify-email	Reads ?token=, calls verify-email, shows result
ForgotPasswordPage	/forgot-password	Form calls forgot-password (reset page may be added later)
DashboardPage	/	Participating / Organizing tabs with empty states
AppLayout	wrapper	Sidebar nav, user name, logout button

Times shown in the UI are converted from UTC to IST.

13. Test Strategy
13.1 Unit tests — permission helper

vitest, in packages/shared/src/permissions/can.test.ts. Hand-built PermissionUser and PermissionResource objects.

Every action × relevant role combination from ROLES_AND_PERMISSIONS.md.
canDetailed() returns { allowed: true, override: true } for Admin on Override cells.
System rules: last-Admin denial, last-Owner denial, Owner self-registration denial, canCreateEvents = false, Volunteer cannot list registrations.
Public (null user) is allowed only certificate:verify.
Roles combine (a user with STUDENT + FACULTY gets both sets).
"Optional" cells: Coordinator is denied without the flag and allowed with it.
Override cells return override: true only for Admin who is not on the team; an Admin who is the Owner gets override: false.
Admin can edit/cancel events with override: false.
can() and canDetailed() never return a Promise (pure and synchronous).
13.2 Integration tests

vitest + supertest against a real PostgreSQL test database (separate DATABASE_URL). Mailer is mocked. Requests to /auth/refresh and /auth/logout send a correct Origin header unless the test is about Origin.

Flow	Key assertions
Register + verify	Register → 201; login before verify (correct password) → 403 EMAIL_NOT_VERIFIED; verify → 200; login → 200
Domain check	Email outside COLLEGE_EMAIL_DOMAIN → 400; duplicate email → 409
Login	Valid → 200 + access token + refresh cookie with correct flags; wrong password → 401; unknown email → same 401; inactive → 403
Refresh rotation	Valid RT → new AT + new RT; old RT → 401
Reuse detection	Replayed revoked RT → 401 and all user RTs revoked (still revoked after the response, proving the commit)
Wrong Origin	/auth/refresh and /auth/logout with wrong Origin → 403
Logout	Works with cookie only (no Authorization header); that RT is revoked; cookie cleared; a second session's RT still works
Password reset	Forgot → 200 (also for unknown email); reset with valid token → 200; all RTs revoked; expired or used token → 400
Admin role grant	Admin grants FACULTY → 200 + AuditLog; non-admin → 403
Last-Admin protection	Sole Admin revoking own ADMIN → 409; two concurrent revokes between two Admins leave ≥ 1 active Admin
Deactivation	Deactivated user login → 403; their RTs revoked; deactivating last Admin → 409
Seed safety	Seed exits with error when NODE_ENV=production

Each suite resets the database before running, or uses isolated data per test.