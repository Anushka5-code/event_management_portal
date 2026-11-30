# Design Document — Phase 1: Foundation

## Overview

Phase 1 builds the complete skeleton of the College Event & Certificate Portal: monorepo scaffolding, database schema, the full authentication flow (register → verify → login → refresh → logout → password reset), admin user-management with concurrency-safe transactions, a shared permission helper, global middleware, and a React frontend shell. No event, registration, certificate, or notification features are built in this phase.

---

## 1. Monorepo Structure

```
college-event-portal/
├── apps/
│   ├── api/          # Express + TypeScript backend
│   └── web/          # React + Vite frontend
├── packages/
│   └── shared/       # enums, Zod schemas, can(), canDetailed(), action constants
├── docker-compose.yml
├── .env.example
└── package.json      # npm workspaces root
```

The root `package.json` declares `workspaces: ["apps/*", "packages/*"]`. A single `npm run dev` from the root (via `concurrently` or similar) starts the API dev server, Vite, and relies on `docker-compose up -d` for PostgreSQL and Mailpit.

**`.env.example`** lists every required variable with inline comments:

```
DATABASE_URL=              # postgres connection string
JWT_ACCESS_SECRET=         # secret for signing access tokens
JWT_REFRESH_SECRET=        # secret for signing refresh tokens
REFRESH_TOKEN_EXPIRY=      # e.g. 7d
ACCESS_TOKEN_EXPIRY=15m
COLLEGE_EMAIL_DOMAIN=      # e.g. college.edu
FRONTEND_URL=              # e.g. http://localhost:5173
PORT=3000
SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_FROM=noreply@college.edu
NODE_ENV=development
```

---

## 2. Environment Validation (`apps/api/src/config/env.ts`)

All environment variables are parsed and validated at module load time using a Zod schema. The exported `env` object is the only place in the codebase that reads `process.env`.

```typescript
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  ACCESS_TOKEN_EXPIRY: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRY: z.string().min(1),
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
```

The process exits before the HTTP server binds to its port if any variable is missing or invalid.

---

## 3. Database Schema (Prisma)

### 3.1 Full `schema.prisma`

```prisma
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

  eventTeams          EventOrganizer[]
  registrations       Registration[]
  attendance          Attendance[]
  certificates        Certificate[]
  feedback            Feedback[]
  notifications       Notification[]
  refreshTokens       RefreshToken[]
  resetTokens         PasswordResetToken[]
  verificationTokens  EmailVerificationToken[]
  approvals           EventApproval[]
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
  id           String              @id @default(cuid())
  eventId      String
  userId       String
  type         CertificateType     @default(PARTICIPANT)
  code         String              @unique
  status       CertificateStatus   @default(ISSUED)
  pdfKey       String?
  templateId   String?
  issuedAt     DateTime            @default(now())
  issuedById   String
  revokedAt    DateTime?
  revokeReason String?
  event        Event               @relation(fields: [eventId], references: [id])
  user         User                @relation(fields: [userId], references: [id])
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
  id         String    @id @default(cuid())
  userId     String
  tokenHash  String    @unique
  expiresAt  DateTime
  revokedAt  DateTime?
  user       User      @relation(fields: [userId], references: [id])
}

model PasswordResetToken {
  id        String    @id @default(cuid())
  userId    String
  tokenHash String    @unique
  expiresAt DateTime
  usedAt    DateTime?
  user      User      @relation(fields: [userId], references: [id])
}

model EmailVerificationToken {
  id        String    @id @default(cuid())
  userId    String
  tokenHash String    @unique
  expiresAt DateTime
  usedAt    DateTime?
  user      User      @relation(fields: [userId], references: [id])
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
```

### 3.2 Key schema decisions

- `EmailVerificationToken` and `PasswordResetToken` both store `tokenHash` (never plaintext), `expiresAt`, and `usedAt`.
- `Event.feedbackRequired` defaults to `false`; the feedback gate is toggled per event.
- `Event.deletedAt` enables soft delete. Hard deletes are never performed on events, certificates, or users.
- Unique constraints on `Registration(eventId, userId)`, `Attendance(eventId, userId)`, and `Certificate(eventId, userId, type)` are enforced at the database level.
- `EventOrganizer` uses a composite primary key `(eventId, userId)`.

---

## 4. Development Seed (`apps/api/prisma/seed.ts`)

The seed is idempotent: it uses `upsert` keyed on email/name and prints generated passwords only on first creation (when `upsert` performs a create, not an update).

```
Guards:
  - if NODE_ENV === 'production' → console.error + process.exit(1)

Data created (idempotent):
  - 2 departments: "Computer Science" (CS), "Electronics" (EC)
  - 1 admin:   admin@college.edu   roles:[ADMIN]
  - 2 faculty: faculty1@..., faculty2@...  roles:[FACULTY]
  - 5 students: student1@... – student5@...  roles:[STUDENT]

Password strategy:
  - crypto.randomBytes(16).toString('hex') per user
  - argon2.hash(plaintext)
  - On first create: print plaintext to stdout
  - On subsequent runs (upsert hits update path): do not print
  - emailVerifiedAt = new Date() for all seeded users
```

---

## 5. Authentication Flows

### 5.1 Token design

| Token | Lifetime | Storage (server) | Storage (client) |
|---|---|---|---|
| Access token (JWT) | 15 min | Not stored | JS memory only |
| Refresh token (opaque) | Configured (e.g. 7d) | `RefreshToken.tokenHash` (SHA-256) | `httpOnly` cookie |
| Email verification token | 24 hours | `EmailVerificationToken.tokenHash` (SHA-256) | URL query param in email |
| Password reset token | 1 hour | `PasswordResetToken.tokenHash` (SHA-256) | URL query param in email |

All tokens are generated with `crypto.randomBytes(32).toString('hex')`. The plaintext is sent to the client; only `SHA-256(plaintext)` is stored.

### 5.2 Registration flow

```
Client                    Auth Service              DB               Mailer
  |                           |                      |                  |
  |-- POST /auth/register --> |                      |                  |
  |   {name,email,password,   |                      |                  |
  |    rollNo?}               |                      |                  |
  |                           |-- validate schema    |                  |
  |                           |-- check domain       |                  |
  |                           |   (COLLEGE_EMAIL_DOMAIN)                |
  |                           |-- check email unique-|----------------> |
  |                           |<- exists? ---------- |                  |
  |                           |   409 if yes         |                  |
  |                           |-- argon2.hash(pw)    |                  |
  |                           |-- generate token     |                  |
  |                           |-- SHA-256(token)     |                  |
  |                           |-- tx: createUser +   |                  |
  |                           |   createVerifToken ->|                  |
  |                           |<- ok ------------    |                  |
  |                           |-- queue email -------|----------------> |
  |<-- 201 {message} -------- |                      |                  |
```

Validation steps (in order): Zod schema → domain check → uniqueness. Any failure before the DB write returns the appropriate error code without touching the database.

### 5.3 Email verification flow

```
Client                    Auth Service              DB
  |                           |                      |
  |-- POST /auth/verify-email |                      |
  |   {token}                 |                      |
  |                           |-- SHA-256(token)     |
  |                           |-- find by tokenHash->|
  |                           |<- record ----------- |
  |                           |   if not found → 400 |
  |                           |   if usedAt ≠ null → 400
  |                           |   if expiresAt < now → 400
  |                           |-- tx: mark usedAt,   |
  |                           |   set emailVerifiedAt|
  |<-- 200 {message} -------- |                      |
```

`POST /auth/resend-verification`: invalidates previous unused tokens for that user (sets `usedAt = now`), generates a new token (24 h expiry), sends a new email. Always returns HTTP 200 regardless of whether the email exists.

### 5.4 Login flow (sequence diagram)

```
Client                    Auth Service              DB
  |                           |                      |
  |-- POST /auth/login -----> |                      |
  |   {email, password}       |                      |
  |                           |-- find user by email-|->
  |                           |<- user or null ----- |
  |                           |                      |
  |                           |-- argon2.verify(     |
  |                           |   stored hash OR     |
  |                           |   dummy hash,        |
  |                           |   provided password) |
  |                           |   (always runs)      |
  |                           |                      |
  |                           |-- if no match:       |
  |<-- 401 generic error ---- |   return 401         |
  |                           |                      |
  |                           |-- if emailVerifiedAt |
  |                           |   is null:           |
  |<-- 403 EMAIL_NOT_VERIFIED |   return 403         |
  |                           |                      |
  |                           |-- if isActive=false: |
  |<-- 403 Forbidden -------- |   return 403         |
  |                           |                      |
  |                           |-- generate RT        |
  |                           |   (randomBytes(32))  |
  |                           |-- SHA-256(RT)        |
  |                           |-- sign JWT (AT)      |
  |                           |-- store RT hash ---->|
  |                           |<- ok -------------- -|
  |<-- 200 {accessToken}      |                      |
  |    Set-Cookie: RT --------| (httpOnly, Secure,   |
  |                           |  SameSite=Lax,       |
  |                           |  Path=/auth)         |
```

The dummy-hash path: when no user is found, `argon2.verify(DUMMY_HASH, password)` is called (and ignored) to ensure constant-time response regardless of whether the email exists.

### 5.5 Refresh rotation (sequence diagram)

```
Client                    Auth Service              DB
  |                           |                      |
  |-- POST /auth/refresh ---> |                      |
  |   Cookie: RT=<token>      |                      |
  |                           |-- validate Origin    |
  |                           |   vs FRONTEND_URL    |
  |                           |   → 403 if mismatch  |
  |                           |                      |
  |                           |-- SHA-256(token)     |
  |                           |-- find RT by hash -> |
  |                           |<- record or null --- |
  |                           |                      |
  |                           |-- if null:           |
  |<-- 401 ------------------- |  return 401         |
  |                           |                      |
  |                           |-- if revokedAt ≠ null (REUSE DETECTED):
  |                           |-- tx: revoke ALL     |
  |                           |   RT for user ------>|
  |<-- 401 (reuse) ---------- |  return 401          |
  |                           |                      |
  |                           |-- if expiresAt < now:|
  |<-- 401 expired ---------- |  return 401          |
  |                           |                      |
  |                           |-- load user          |
  |                           |-- if isActive=false: |
  |<-- 403 ------------------- |  return 403         |
  |                           |                      |
  |                           |-- tx:                |
  |                           |   set old RT revokedAt
  |                           |   create new RT ----->|
  |                           |<- ok -------------- -|
  |                           |-- sign new AT        |
  |<-- 200 {accessToken}      |                      |
  |    Set-Cookie: new RT ----| (replaces old cookie)|
```

**Reuse detection**: if `tokenHash` is found but `revokedAt` is already set, a previous token has been replayed. All refresh tokens for that user are revoked immediately and 401 is returned. This invalidates all active sessions for that user.

### 5.6 Logout flow

```
Client                    Auth Service              DB
  |                           |                      |
  |-- POST /auth/logout ----> |                      |
  |   Cookie: RT=<token>      |                      |
  |                           |-- validate Origin    |
  |                           |   → 403 if mismatch  |
  |                           |-- SHA-256(token)     |
  |                           |-- find + set         |
  |                           |   revokedAt -------->|
  |                           |   (no-op if not found)
  |<-- 200                    |                      |
  |    Set-Cookie: RT=""      |                      |
  |    (Max-Age=0) -----------|                      |
```

- Logout does **not** require a valid Access Token.
- Only the current session's refresh token is revoked. Other sessions remain active.
- The cookie is always cleared in the response, regardless of token validity.

### 5.7 Forgot / reset password flow

```
POST /auth/forgot-password {email}
  → find user by email (if not found, return 200 anyway)
  → tx: set usedAt=now on all unused PasswordResetTokens for user
  → generate new token (randomBytes(32)), expires in 1 hour
  → store SHA-256(token)
  → send reset email with link containing plaintext token
  → return 200

POST /auth/reset-password {token, newPassword}
  → SHA-256(token) → find by tokenHash
  → if not found, expired, or usedAt ≠ null → 400
  → validate newPassword against Password_Policy (10–128 chars)
  → tx:
      argon2.hash(newPassword) → update user.passwordHash
      mark token usedAt = now
      revoke ALL RefreshTokens for user (revokedAt = now)
  → return 200
```

---

## 6. Admin Flows

### 6.1 Role management (`POST /admin/users/:id/roles`)

**Request body** (validated via `GrantRevokeRoleSchema` from `packages/shared`):
```typescript
{ action: 'grant' | 'revoke', role: 'FACULTY' | 'ADMIN' }
```

Attempts to grant/revoke `STUDENT` return HTTP 400 immediately.

**Last-Admin protection (sequence diagram):**

```
Admin A                   Admin Service             DB (transaction)
  |                           |                      |
  |-- POST /admin/users/B/    |                      |
  |   roles {revoke, ADMIN}   |                      |
  |                           |-- BEGIN TRANSACTION  |
  |                           |-- SELECT COUNT(*)    |
  |                           |   FROM User          |
  |                           |   WHERE ADMIN IN     |
  |                           |   roles AND          |
  |                           |   isActive=true      |
  |                           |   FOR UPDATE ------->| (row lock)
  |                           |<- count ------------ |
  |                           |                      |
  |                           |-- if count <= 1 AND  |
  |                           |   target IS last:    |
  |<-- 409 Conflict ----------|   ROLLBACK, 409      |
  |                           |                      |
  |                           |-- update user.roles  |
  |                           |-- insert AuditLog    |
  |                           |-- COMMIT ----------->|
  |<-- 200 OK --------------- |                      |
```

The `FOR UPDATE` row lock on the admin-count query prevents two concurrent requests from simultaneously reading a count of 2 and both proceeding to revoke, leaving 0 admins.

### 6.2 User deactivation (`PATCH /admin/users/:id`)

```
BEGIN TRANSACTION
  SELECT user FOR UPDATE
  if user.roles contains ADMIN:
    count active admins FOR UPDATE
    if count <= 1 → ROLLBACK → 409
  UPDATE user SET isActive = false
  UPDATE RefreshToken SET revokedAt = now()
    WHERE userId = target AND revokedAt IS NULL
  INSERT AuditLog
COMMIT
```

### 6.3 Toggle `canCreateEvents` (`PATCH /admin/users/:id`)

```
BEGIN TRANSACTION
  UPDATE user SET canCreateEvents = <value>
  INSERT AuditLog { action: 'user:block-creator' or 'user:unblock-creator' }
COMMIT
```

The `PATCH /admin/users/:id` endpoint handles both `isActive` and `canCreateEvents` from the same request body (`PatchUserSchema`). The service applies each change that is present and writes one `AuditLog` entry per changed field.

### 6.4 Create first admin script (`apps/api/scripts/create-admin.ts`)

Accepts `--name` and `--email` flags (or interactive prompts). Runs in any `NODE_ENV`. Generates a random password, hashes it with argon2, creates the user with `roles: [ADMIN]` and `emailVerifiedAt = now()`, inserts an `AuditLog` entry, and prints the plaintext password once.

---

## 7. Permission Helper (`packages/shared/src/permissions/`)

### 7.1 File layout

```
packages/shared/src/permissions/
├── actions.ts       # exported action string constants
├── can.ts           # can() and canDetailed() implementations
└── can.test.ts      # vitest unit tests
```

### 7.2 Input type

```typescript
type PermissionUser = {
  id: string;
  roles: GlobalRole[];
  canCreateEvents: boolean;
  // pre-loaded event context, if relevant
  eventRole?: EventRole;      // this user's role on the resource event
  isEventOwnerCount?: number; // number of OWNERs on the event (for last-owner check)
  isSelf?: boolean;           // true when actor === target (for self-role-grant check)
  isLastAdmin?: boolean;      // true when actor is the only active Admin
};
```

Callers (services) query the database, populate this object, and pass it in. `can()` and `canDetailed()` make no database calls.

### 7.3 Function signatures

```typescript
export function can(
  user: PermissionUser,
  action: string,
  resource?: unknown
): boolean

export function canDetailed(
  user: PermissionUser,
  action: string,
  resource?: unknown
): { allowed: boolean; override: boolean }
```

`can()` is a thin wrapper: `return canDetailed(user, action, resource).allowed`.

### 7.4 Override logic

Cells in the permission matrix marked "Override" (Admin can act, but only in exceptional cases, and the action is always audited) are handled as:

```typescript
// inside canDetailed():
if (isOverrideCell && user.roles.includes(GlobalRole.ADMIN)) {
  return { allowed: true, override: true };
}
```

Callers that use `canDetailed()` write an `AuditLog` entry when `override === true`. The `useCan` frontend hook uses `can()` only and never sees `override`.

### 7.5 System rules (enforced inside the permission functions)

| Rule | Action affected | Condition for denial |
|---|---|---|
| Owner cannot self-register | `registration:create` | `user.eventRole === OWNER` |
| Last Owner cannot be removed | `team:remove-coordinator`, `team:transfer-ownership`, `team:leave` | `user.eventRole === OWNER && user.isEventOwnerCount === 1` |
| Faculty role cannot be self-granted | `role:grant` | `user.isSelf === true && role === FACULTY` |
| Last Admin cannot remove own ADMIN | `role:revoke` | `user.isSelf === true && user.isLastAdmin === true` |
| `canCreateEvents = false` blocks creation | `event:create` | `user.canCreateEvents === false` |

### 7.6 Action constants (`actions.ts`)

```typescript
export const Actions = {
  EVENT_BROWSE:          'event:browse',
  EVENT_CREATE:          'event:create',
  EVENT_EDIT:            'event:edit',
  EVENT_SUBMIT:          'event:submit',
  EVENT_APPROVE:         'event:approve',
  EVENT_REJECT:          'event:reject',
  EVENT_CANCEL:          'event:cancel',
  EVENT_COMPLETE:        'event:complete',
  REGISTRATION_CREATE:   'registration:create',
  REGISTRATION_CANCEL:   'registration:cancel',
  REGISTRATION_LIST:     'registration:list',
  REGISTRATION_EXPORT:   'registration:export',
  ATTENDANCE_CHECKIN:    'attendance:checkin',
  ATTENDANCE_CSV:        'attendance:csv',
  ATTENDANCE_EDIT:       'attendance:edit',
  FEEDBACK_SUBMIT:       'feedback:submit',
  FEEDBACK_VIEW:         'feedback:view',
  CERTIFICATE_GENERATE:  'certificate:generate',
  CERTIFICATE_REVOKE:    'certificate:revoke',
  CERTIFICATE_REISSUE:   'certificate:reissue',
  CERTIFICATE_DOWNLOAD:  'certificate:download',
  CERTIFICATE_VERIFY:    'certificate:verify',
  AUDITLOG_VIEW:         'auditlog:view',
  TEMPLATE_MANAGE:       'template:manage',
  ROLE_GRANT:            'role:grant',
  ROLE_REVOKE:           'role:revoke',
  USER_DEACTIVATE:       'user:deactivate',
  EVENT_BLOCK_CREATOR:   'event:block-creator',
  TEAM_ADD_COORDINATOR:  'team:add-coordinator',
  TEAM_REMOVE_COORDINATOR: 'team:remove-coordinator',
  TEAM_ADD_VOLUNTEER:    'team:add-volunteer',
  TEAM_REMOVE_VOLUNTEER: 'team:remove-volunteer',
  TEAM_TRANSFER_OWNERSHIP: 'team:transfer-ownership',
  TEAM_LEAVE:            'team:leave',
  APPROVER_ASSIGN:       'approver:assign',
} as const;

export type Action = typeof Actions[keyof typeof Actions];
```

---

## 8. `packages/shared` Exports

```
packages/shared/src/
├── enums.ts                     # GlobalRole, EventRole, EventStatus, etc.
├── permissions/
│   ├── actions.ts
│   ├── can.ts                   # can() + canDetailed()
│   └── can.test.ts
└── schemas/
    ├── auth.schemas.ts          # RegisterSchema, LoginSchema, etc.
    └── admin.schemas.ts         # GrantRevokeRoleSchema, PatchUserSchema
```

### Zod schemas

**`auth.schemas.ts`**:
```typescript
RegisterSchema          = z.object({ name, email, password, rollNo? })
VerifyEmailSchema       = z.object({ token: z.string() })
ResendVerificationSchema = z.object({ email: z.string().email() })
LoginSchema             = z.object({ email, password })
ForgotPasswordSchema    = z.object({ email: z.string().email() })
ResetPasswordSchema     = z.object({ token, newPassword })
UpdateProfileSchema     = z.object({ name?, rollNo?, departmentId?, year? })
```

**`admin.schemas.ts`**:
```typescript
GrantRevokeRoleSchema   = z.object({ action: z.enum(['grant','revoke']), role: z.enum(['FACULTY','ADMIN']) })
PatchUserSchema         = z.object({ isActive?: z.boolean(), canCreateEvents?: z.boolean() })
```

The `password` / `newPassword` field in auth schemas enforces `.min(10).max(128)`.

---

## 9. API Middleware Stack

Middleware is applied in this order in `app.ts`:

```
1. helmet()                         # security headers
2. cors({ origin: FRONTEND_URL,     # CORS
          credentials: true })
3. express.json()                   # body parsing
4. pinoHttp(logger)                 # request logging (redacts sensitive fields)
5. authRateLimiter                  # rate limit on /auth/* routes only
   (applied as router-level middleware on the auth router)
6. Routes:
     /auth/*  → authRouter
     /me      → meRouter
     /admin/* → adminRouter (authenticate middleware inline)
7. 404 handler                      # catches unmatched routes → NotFound
8. errorHandler                     # global error handler (last)
```

### `authenticate` middleware (`src/common/middleware/authenticate.ts`)

```
1. Read Authorization header: "Bearer <token>"
2. jwt.verify(token, JWT_ACCESS_SECRET)
   → if expired or invalid → throw Unauthorized
3. Load user from DB by id in token payload
   → if not found or isActive=false → throw Unauthorized
4. Attach user to req.user
5. next()
```

### `validate` middleware (`src/common/middleware/validate.ts`)

```typescript
export const validate = (schema: ZodSchema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) throw new BadRequest('Validation failed', result.error);
  req.body = result.data;
  next();
};
```

### Error handler (`src/common/middleware/errorHandler.ts`)

```typescript
// maps AppError subclasses → HTTP status
// maps ZodError inside BadRequest → { error, code, details }
// unknown errors → log at 'error' level → HTTP 500 generic message
```

---

## 10. Auth Module Structure (`apps/api/src/modules/auth/`)

```
auth.routes.ts       # mounts endpoints, applies validate() and authenticate()
auth.controller.ts   # calls service, returns response
auth.service.ts      # all business logic
auth.schema.ts       # re-exports from packages/shared
```

### Endpoint responsibilities

| Endpoint | Middleware chain | Service method |
|---|---|---|
| `POST /auth/register` | validate(RegisterSchema) | `register()` |
| `POST /auth/verify-email` | validate(VerifyEmailSchema) | `verifyEmail()` |
| `POST /auth/resend-verification` | validate(ResendVerificationSchema) | `resendVerification()` |
| `POST /auth/login` | validate(LoginSchema) | `login()` |
| `POST /auth/refresh` | — | `refresh()` |
| `POST /auth/logout` | — | `logout()` |
| `POST /auth/forgot-password` | validate(ForgotPasswordSchema) | `forgotPassword()` |
| `POST /auth/reset-password` | validate(ResetPasswordSchema) | `resetPassword()` |
| `GET /me` | authenticate | `getProfile()` |
| `PATCH /me` | authenticate, validate(UpdateProfileSchema) | `updateProfile()` |

---

## 11. Admin Module Structure (`apps/api/src/modules/admin/`)

```
admin.routes.ts      # all routes require authenticate + requireAdmin middleware
admin.controller.ts
admin.service.ts     # uses prisma.$transaction with row locking
admin.schema.ts      # re-exports from packages/shared
```

`requireAdmin` is a small inline middleware: `if (!req.user.roles.includes('ADMIN')) throw new Forbidden()`.

---

## 12. Frontend Shell

### 12.1 Application entry and providers

```
main.tsx
  └── <BrowserRouter>
        └── <QueryClientProvider client={queryClient}>
              └── <AuthProvider>
                    └── <App /> (router.tsx)
```

`AuthProvider` (in `src/app/providers.tsx`) holds the access token in a `useRef` / React state variable (never `localStorage`). On mount it fires `POST /auth/refresh` to restore an existing session before rendering protected content.

### 12.2 Router (`src/app/router.tsx`)

```
Public routes (no redirect if unauthenticated):
  /login             → LoginPage
  /register          → RegisterPage
  /verify-email      → VerifyEmailPage
  /forgot-password   → ForgotPasswordPage (placeholder)

Protected routes (redirect to /login if unauthenticated):
  /                  → DashboardPage  (AppLayout)
  ...future routes

Authenticated → public routes redirect:
  /login, /register  → redirect to /
```

### 12.3 `useAuth` hook

```typescript
interface AuthContext {
  user: MeResponse | null;
  isLoading: boolean;          // true during initial refresh attempt
  login(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string, rollNo?: string): Promise<void>;
  logout(): Promise<void>;
}
```

- `login()` calls `POST /auth/login`, stores the returned `accessToken` in a module-level variable (not state, to avoid re-renders), sets `user` state.
- `logout()` calls `POST /auth/logout`, clears `user` and the in-memory token, navigates to `/login`.
- On mount the provider calls `POST /auth/refresh`; if it fails, `user` stays `null`.

### 12.4 Axios instance and single-flight refresh (`src/lib/api.ts`)

```typescript
// Response interceptor:
// - On 401: check if a refresh is already in-flight
//   - If yes: queue this request and wait for the in-flight promise
//   - If no: start a new refresh, store the promise, retry all queued requests
// - On refresh failure: clear session, navigate to /login, reject all queued requests
```

This ensures concurrent expired-token requests trigger exactly one `POST /auth/refresh`.

### 12.5 `useCan` hook (`src/hooks/useCan.ts`)

```typescript
export function useCan(action: Action, resource?: unknown): boolean {
  const { user } = useAuth();
  if (!user) return false;
  return can(buildPermissionUser(user), action, resource);
}
```

`buildPermissionUser` maps the `GET /me` response to a `PermissionUser`. It does not make any additional API call.

### 12.6 Pages in this phase

| Page | Route | Notes |
|---|---|---|
| `LoginPage` | `/login` | Email + password form; handles 401, 403 EMAIL_NOT_VERIFIED |
| `RegisterPage` | `/register` | Name, email, password, optional rollNo; on success → confirmation screen |
| `VerifyEmailPage` | `/verify-email` | Reads `?token=` from URL; calls verify-email; shows result |
| `ForgotPasswordPage` | `/forgot-password` | Placeholder form in this phase |
| `DashboardPage` | `/` | "Participating" and "Organizing" tabs with empty placeholder states |
| `AppLayout` | (wrapper) | Sidebar nav, user name, logout button |

---

## 13. Test Strategy

### 13.1 Unit tests — permission helper (`packages/shared/src/permissions/can.test.ts`)

Tested with `vitest`. Each test passes a hand-constructed `PermissionUser` and asserts `can()` returns `true` or `false`.

Coverage required:
- Every action constant × every relevant role combination from the permission matrix.
- `canDetailed()` returns `{ allowed: true, override: true }` for Admin on Override cells.
- System rules: last-Admin denial, last-Owner denial, Owner self-registration denial, `canCreateEvents = false`.

### 13.2 Integration tests (`apps/api/src/tests/`)

Tested with `vitest` + `supertest` against a real PostgreSQL test database (separate `DATABASE_URL` for test env).

Flows covered:

| Flow | Key assertions |
|---|---|
| Register + verify | 201 on register; 401 on login before verify; 200 on verify; 200 on login after |
| Login | Valid → 200 + AT + RT cookie; wrong password → 401; unverified → 403 EMAIL_NOT_VERIFIED; inactive → 403 |
| Refresh rotation | Valid RT → new AT + new RT; old RT → 401 |
| Reuse detection | Replayed revoked RT → all tokens revoked → 401 |
| Logout | After logout: RT → 401; cookie cleared |
| Password reset | Forgot → 200; reset with valid token → 200; old RTs revoked; expired token → 400 |
| Admin role grant | Admin grants FACULTY → 200 + AuditLog; non-admin → 403 |
| Last-Admin protection | Sole Admin cannot revoke own ADMIN → 409; concurrent requests leave ≥1 Admin |
| Deactivation | Deactivated user → 403 on login; deactivating last Admin → 409 |

Each test resets the database before the suite (or uses isolated transactions rolled back after each test).
