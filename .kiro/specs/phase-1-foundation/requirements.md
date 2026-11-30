# Requirements Document

## Introduction

Phase 1 establishes the complete foundation of the College Event & Certificate Portal. It covers the monorepo structure, development infrastructure, database schema, authentication (including registration and email verification), multi-role permission system, admin user-management endpoints, global middleware, and the React frontend shell. No event, registration, certificate, or notification features are included; those belong to later phases.

---

## Glossary

- **API**: The Express + TypeScript backend application (`apps/api`).
- **Web**: The React + Vite frontend application (`apps/web`).
- **Shared**: The `packages/shared` package containing Zod schemas, TypeScript enums, shared types, and the `can()` permission function consumed by both API and Web.
- **Monorepo**: The root npm-workspaces repository containing API, Web, and Shared.
- **Env_Config**: The Zod-validated environment-variable loader at `apps/api/src/config/env.ts`.
- **Prisma**: The ORM used for schema definition, migrations, and database access.
- **Seed**: The dev-only database seeding script at `apps/api/prisma/seed.ts`.
- **Auth_Module**: The Express module handling register, verify-email, resend-verification, login, refresh, logout, forgot-password, reset-password, and profile endpoints.
- **Permission_Helper**: The pure, synchronous `can(user, action, resource)` function and `canDetailed(user, action, resource)` function in `packages/shared/src/permissions/can.ts`, wrapped for middleware use by `apps/api`.
- **Admin_Module**: The Express module handling role grants/revocations, user deactivation, and `canCreateEvents` toggling.
- **Audit_Log**: The `AuditLog` database table that records every state-changing action with actor, action string, entity name, entity ID, and timestamp.
- **Frontend_Shell**: The minimal React application containing the login page, register page, verify-email page, protected routes, `AppLayout`, `useAuth` hook, `useCan` hook, and an empty dashboard.
- **Access_Token**: A short-lived JWT (15 minutes) kept in memory only, sent in the `Authorization` header.
- **Refresh_Token**: A long-lived token stored as an `httpOnly`, Secure (outside development), `SameSite=Lax`, `Path=/auth` cookie, and stored hashed in the `RefreshToken` table.
- **College_Email_Domain**: The email domain string loaded from the `COLLEGE_EMAIL_DOMAIN` environment variable.
- **GlobalRole**: The `STUDENT | FACULTY | ADMIN` enum stored on the `User` model.
- **EventRole**: The `OWNER | COORDINATOR | VOLUNTEER` enum stored on `EventOrganizer`.
- **Error_Handler**: The global Express error-handling middleware at `apps/api/src/common/middleware/errorHandler.ts`.
- **Rate_Limiter**: The `express-rate-limit` middleware configured for authentication routes.
- **Logger**: The pino logger instance at `apps/api/src/common/logger.ts`.
- **EmailVerificationToken**: A model storing a hashed one-time token used to verify a user's email address before first login.
- **Password_Policy**: Minimum 10 characters, maximum 128 characters. Applied on registration and password reset.
- **FRONTEND_URL**: The environment variable used to configure the CORS allow-list and validate `Origin` headers on refresh and logout requests.

---

## Requirements

### Requirement 1: Monorepo Setup

**User Story:** As a developer, I want a single repository with clearly separated API, Web, and Shared packages, so that I can install dependencies and start all services with one command.

#### Acceptance Criteria

1. THE Monorepo SHALL define an npm workspaces root `package.json` referencing `apps/api`, `apps/web`, and `packages/shared`.
2. THE Monorepo SHALL include a `docker-compose.yml` that starts a PostgreSQL instance and a Mailpit instance for development email.
3. THE Monorepo SHALL include an `.env.example` file listing every environment variable required by the API (including `FRONTEND_URL` and `COLLEGE_EMAIL_DOMAIN`), with placeholder values and inline comments explaining each variable.
4. WHEN a developer runs the documented single development command from the monorepo root, THE Monorepo SHALL start the API, Web, and PostgreSQL services concurrently.
5. THE Shared package SHALL contain only Zod schemas, TypeScript enums, shared types, and the pure `can()` permission function — no Express middleware, React hooks, or database queries.

---

### Requirement 2: Environment Validation

**User Story:** As an operator, I want the API to fail immediately at startup if any required environment variable is missing or invalid, so that misconfiguration is caught before serving traffic.

#### Acceptance Criteria

1. THE Env_Config SHALL declare every required environment variable using a Zod schema and export a typed configuration object.
2. WHEN the API starts and a required environment variable is absent or fails Zod validation, THE Env_Config SHALL throw a descriptive error and terminate the process before the HTTP server binds to its port.
3. THE Env_Config SHALL expose `COLLEGE_EMAIL_DOMAIN` as a validated non-empty string.
4. THE Env_Config SHALL expose `FRONTEND_URL` as a validated non-empty string used for the CORS allow-list.
5. THE Env_Config SHALL expose database URL, JWT secrets, token expiry durations, and email configuration as validated fields.
6. WHERE a variable has a sensible default (e.g. `PORT`), THE Env_Config SHALL apply that default only when the variable is absent and the default is safe for production use.

---

### Requirement 3: Prisma Schema and Database Migration

**User Story:** As a developer, I want the full database schema defined in Prisma with a versioned migration, so that the database can be created reproducibly on any machine.

#### Acceptance Criteria

1. THE Prisma schema SHALL define all models: `Department`, `User`, `Club`, `Event`, `EventOrganizer`, `EventApproval`, `Registration`, `Attendance`, `CertificateTemplate`, `Certificate`, `Feedback`, `Notification`, `RefreshToken`, `PasswordResetToken`, `EmailVerificationToken`, and `AuditLog`.
2. THE `EmailVerificationToken` model SHALL include fields: `id` (cuid), `userId` (foreign key to `User`), `tokenHash` (unique string), `expiresAt` (DateTime), and `usedAt` (nullable DateTime).
3. THE `Event` model SHALL include a `feedbackRequired` Boolean field with a default value of `false`.
4. THE `User` model SHALL include a `roles` field typed as `GlobalRole[]` with a default of `[STUDENT]`, and a `canCreateEvents` Boolean field with a default of `true`.
5. THE Prisma schema SHALL enforce the unique constraints `(eventId, userId, type)` and `code` on `Certificate`, `(eventId, userId)` on `Registration`, and `(eventId, userId)` on `Attendance`.
6. THE Prisma schema SHALL define a composite primary key `(eventId, userId)` on `EventOrganizer`.
7. WHEN `prisma migrate dev` is run, THE Prisma SHALL apply the initial migration and produce a valid PostgreSQL schema without errors.
8. THE `AuditLog` model SHALL include an index on `(entity, entityId)` and the `Notification` model SHALL include an index on `(userId, readAt)`.

---

### Requirement 4: Development Seed

**User Story:** As a developer, I want the database pre-populated with representative data, so that I can test all roles and permissions immediately after setup.

#### Acceptance Criteria

1. WHEN `prisma db seed` is run against a non-production database, THE Seed SHALL insert 2 departments, 1 admin user, 2 faculty users, and 5 student users.
2. THE Seed SHALL generate all user passwords randomly at runtime using a cryptographically secure method and print each plaintext password to the console exactly once on the first run.
3. THE Seed SHALL never store a hard-coded password in source code or any committed file.
4. WHEN the Seed is run more than once, THE Seed SHALL be idempotent — existing users SHALL be left unchanged and no passwords SHALL be printed again.
5. THE Seed SHALL assign the `ADMIN` global role to the admin user, the `FACULTY` global role to the two faculty users, and the `STUDENT` global role to the five student users.
6. THE Seed SHALL set `emailVerifiedAt` to the current timestamp for all seeded users so they can log in immediately.
7. WHEN `NODE_ENV` is set to `production`, THE Seed SHALL refuse to run and exit with a non-zero code and a descriptive error message.

---

### Requirement 5: Authentication — Registration

**User Story:** As a prospective user, I want to register with my college email and receive a verification link, so that I can create an account and access the portal.

#### Acceptance Criteria

1. WHEN a `POST /auth/register` request is received with a valid `name`, college-domain `email`, `password`, and optional `rollNo`, THE Auth_Module SHALL create a new `User` with `roles: [STUDENT]`, generate an `EmailVerificationToken`, store its hash in the `EmailVerificationToken` table, and send a verification email via the configured mailer.
2. WHEN a `POST /auth/register` request is received with an email whose domain does not match `COLLEGE_EMAIL_DOMAIN`, THE Auth_Module SHALL return HTTP 400 with a descriptive error — the domain SHALL be read exclusively from the `COLLEGE_EMAIL_DOMAIN` environment variable and SHALL NOT be hard-coded.
3. WHEN a `POST /auth/register` request is received with a password shorter than 10 characters or longer than 128 characters, THE Auth_Module SHALL return HTTP 400.
4. WHEN a `POST /auth/register` request is received with an email that is already registered, THE Auth_Module SHALL return HTTP 409.
5. THE Auth_Module SHALL store the user's password as an argon2 hash — never plaintext.

---

### Requirement 6: Authentication — Email Verification

**User Story:** As a newly registered user, I want to verify my email address so that I can log in to the portal.

#### Acceptance Criteria

1. WHEN a `POST /auth/verify-email` request is received with a valid, unexpired, unused `EmailVerificationToken`, THE Auth_Module SHALL mark the token as used, set `emailVerifiedAt` on the user, and return HTTP 200.
2. WHEN a `POST /auth/verify-email` request is received with an expired or already-used token, THE Auth_Module SHALL return HTTP 400 with a descriptive error.
3. WHEN a `POST /auth/resend-verification` request is received with a registered email that is not yet verified, THE Auth_Module SHALL generate a new `EmailVerificationToken`, invalidate any unused previous tokens for that user, and send a new verification email.
4. WHEN a `POST /auth/resend-verification` request is received with any email (whether registered or not, whether already verified or not), THE Auth_Module SHALL return HTTP 200 with the same response body to avoid confirming whether the email exists or is verified.
5. Email verification tokens SHALL expire after 24 hours.

---

### Requirement 7: Authentication — Login and Token Issuance

**User Story:** As a registered user, I want to log in with my email and password and receive tokens, so that I can access protected resources.

#### Acceptance Criteria

1. WHEN a `POST /auth/login` request is received with valid credentials for a verified, active user, THE Auth_Module SHALL return an Access_Token in the response body and set a Refresh_Token cookie (`httpOnly`, `Secure` outside development, `SameSite=Lax`, `Path=/auth`).
2. WHEN a `POST /auth/login` request is received with any email, THE Auth_Module SHALL always perform a full argon2 hash verification (using a dummy hash if no matching user is found) before returning, to prevent timing-based user enumeration.
3. WHEN the password check fails (whether because the email does not match any user or because the password is wrong), THE Auth_Module SHALL return HTTP 401 with a single generic error message that does not distinguish between the two cases.
4. WHEN the password check succeeds but the user's `emailVerifiedAt` is null, THE Auth_Module SHALL return HTTP 403 with error code `EMAIL_NOT_VERIFIED`.
5. WHEN the password check succeeds but the user's `isActive` flag is `false`, THE Auth_Module SHALL return HTTP 403.
6. THE Auth_Module SHALL store only the hash of the Refresh_Token in the `RefreshToken` table, never the plaintext token.
7. THE Auth_Module SHALL set the Access_Token expiry to 15 minutes and the Refresh_Token expiry to the value specified in the environment configuration.
8. THE API SHALL configure CORS to accept requests only from `FRONTEND_URL` and to allow credentials.

---

### Requirement 8: Authentication — Token Refresh

**User Story:** As a logged-in user, I want to obtain a new access token using my refresh token, so that my session continues without requiring me to re-enter my credentials.

#### Acceptance Criteria

1. WHEN a `POST /auth/refresh` request is received with a valid, unexpired, unrevoked Refresh_Token cookie, THE Auth_Module SHALL issue a new Access_Token and rotate the Refresh_Token (revoke the old one, issue a new one).
2. WHEN a `POST /auth/refresh` request is received with an expired Refresh_Token, THE Auth_Module SHALL return HTTP 401.
3. WHEN a `POST /auth/refresh` request is received with a Refresh_Token that has been revoked, THE Auth_Module SHALL revoke all Refresh_Tokens for that user and return HTTP 401.
4. WHEN a `POST /auth/refresh` request is received with a Refresh_Token that does not match any stored hash, THE Auth_Module SHALL return HTTP 401.
5. WHEN a `POST /auth/refresh` request is received for a user whose `isActive` flag is `false`, THE Auth_Module SHALL return HTTP 403.
6. WHEN a `POST /auth/refresh` request is received with an `Origin` header that does not match `FRONTEND_URL`, THE Auth_Module SHALL return HTTP 403.

---

### Requirement 9: Authentication — Logout

**User Story:** As a logged-in user, I want to log out and invalidate my session tokens, so that no one can reuse my tokens after I leave.

#### Acceptance Criteria

1. WHEN a `POST /auth/logout` request is received with a valid Refresh_Token cookie, THE Auth_Module SHALL revoke that Refresh_Token by setting its `revokedAt` timestamp.
2. THE Auth_Module SHALL clear the Refresh_Token `httpOnly` cookie from the response on every logout request, regardless of whether the token was valid or already expired.
3. WHEN a `POST /auth/logout` request is received with an `Origin` header that does not match `FRONTEND_URL`, THE Auth_Module SHALL return HTTP 403.
4. WHEN a `POST /auth/refresh` request is made using the Refresh_Token from a session that has been logged out, THE Auth_Module SHALL return HTTP 401.
5. THE logout endpoint SHALL function using the Refresh_Token cookie alone and SHALL NOT require a valid Access_Token.

---

### Requirement 10: Authentication — Forgot and Reset Password

**User Story:** As a user who has forgotten their password, I want to receive a reset link by email and set a new password, so that I can regain access to my account.

#### Acceptance Criteria

1. WHEN a `POST /auth/forgot-password` request is received with a registered email, THE Auth_Module SHALL generate a password-reset token, invalidate any earlier unused tokens for that user, store the new token's hash in the `PasswordResetToken` table, and send a reset-link email via the configured mailer. Reset tokens SHALL expire after 1 hour.
2. WHEN a `POST /auth/forgot-password` request is received with an email that does not match any user, THE Auth_Module SHALL return HTTP 200 with the same response body used for successful requests, to avoid confirming whether the email is registered.
3. WHEN a `POST /auth/reset-password` request is received with a valid, unexpired, unused reset token and a password meeting the Password_Policy, THE Auth_Module SHALL update the user's `passwordHash` using argon2, mark the reset token as used, and revoke all existing Refresh_Tokens for that user.
4. WHEN a `POST /auth/reset-password` request is received with an expired or already-used reset token, THE Auth_Module SHALL return HTTP 400 with a descriptive error.
5. WHEN a `POST /auth/reset-password` request is received with a password that violates the Password_Policy, THE Auth_Module SHALL return HTTP 400.

---

### Requirement 11: Authentication — Profile Endpoints

**User Story:** As a logged-in user, I want to view and update my own profile, so that my account information stays current.

#### Acceptance Criteria

1. WHEN a `GET /me` request is received with a valid Access_Token, THE Auth_Module SHALL return the authenticated user's `id`, `name`, `email`, `rollNo`, `roles`, `canCreateEvents`, `departmentId`, and `year` — and SHALL NOT return `passwordHash` or any token hash.
2. WHEN a `PATCH /me` request is received with a valid Access_Token and a valid request body, THE Auth_Module SHALL update the user's `name`, `rollNo`, `departmentId`, or `year` and return the updated profile.
3. WHEN a `PATCH /me` request is received with an invalid or missing field, THE Auth_Module SHALL return HTTP 400 with a Zod validation error listing the offending fields.
4. THE Auth_Module SHALL prevent users from modifying their `roles`, `isActive`, or `canCreateEvents` via `PATCH /me`.
5. WHEN a `PATCH /me` request is received with a `rollNo` that is already assigned to a different user, THE Auth_Module SHALL return HTTP 409.

---

### Requirement 12: Admin — Create First Admin

**User Story:** As an operator setting up the portal for the first time, I want a safe way to create the initial Admin account in any environment, so that I do not need to hard-code credentials.

#### Acceptance Criteria

1. THE Monorepo SHALL include an npm script (e.g. `create-admin`) that prompts for or accepts a name and email, generates a secure random password, creates a `User` with `roles: [ADMIN]` and `emailVerifiedAt` set, and writes an `AuditLog` entry for the role grant.
2. THE script SHALL print the generated password to the console exactly once and SHALL NOT store it in any file or environment variable.
3. THE script SHALL work in any `NODE_ENV`, including production.
4. THE script SHALL return a non-zero exit code and a descriptive error if the email is already in use.

---

### Requirement 13: Permission Helper

**User Story:** As a developer, I want a single `can(user, action, resource)` function that encodes every permission rule, so that authorization logic is never duplicated across route handlers or UI components.

#### Acceptance Criteria

1. THE Permission_Helper SHALL be a pure, synchronous function in `packages/shared` that accepts a user object (with `roles`, `canCreateEvents`, and pre-loaded event-team membership context), an action string constant, and an optional resource object, and returns a boolean. THE Shared package SHALL also export a pure, synchronous function `canDetailed(user, action, resource)` that returns `{ allowed: boolean, override: boolean }`.
2. THE Permission_Helper SHALL have no database calls — callers are responsible for loading team membership and passing it in.
3. THE Permission_Helper SHALL implement every cell of the Action Permission Matrix and the Role Assignment Matrix.
4. For cells marked "Override" in the matrix, `can()` SHALL return `true` for Admin callers, and `canDetailed()` SHALL return `{ allowed: true, override: true }` so that callers can write an audit entry.
5. THE Permission_Helper SHALL enforce the following system rules:
   - An Owner cannot register for their own event.
   - The last Owner of an event cannot be removed from the event team.
   - Faculty role cannot be granted to a user by that user themselves.
   - An Admin cannot remove their own Admin role if they are the only remaining Admin.
6. THE Permission_Helper SHALL treat `canCreateEvents = false` on a user as a denial for the `event:create` action regardless of GlobalRole.
7. THE `can` function and all action constants SHALL live in `packages/shared` and SHALL be importable by both `apps/api` and `apps/web` without circular dependencies.
8. THE `actions` constants SHALL cover: `event:browse`, `event:create`, `event:edit`, `event:submit`, `event:approve`, `event:reject`, `event:cancel`, `registration:create`, `registration:cancel`, `registration:list`, `registration:export`, `attendance:checkin`, `attendance:csv`, `attendance:edit`, `event:complete`, `feedback:submit`, `feedback:view`, `certificate:generate`, `certificate:revoke`, `certificate:reissue`, `certificate:download`, `certificate:verify`, `auditlog:view`, `template:manage`, `role:grant`, `role:revoke`, `user:deactivate`, `event:block-creator`, `team:add-coordinator`, `team:remove-coordinator`, `team:add-volunteer`, `team:remove-volunteer`, `team:transfer-ownership`, `team:leave`, `approver:assign`.

---

### Requirement 14: Permission Helper Unit Tests

**User Story:** As a developer, I want a unit test for every row of the permission matrix, so that regressions in authorization logic are caught immediately.

#### Acceptance Criteria

1. THE `can.test.ts` file SHALL contain at least one test case for every action constant, covering each role that is explicitly permitted or denied in the permission matrix.
2. WHEN the Permission_Helper is called with a role that is permitted for a given action, THE test SHALL assert the return value is `true`.
3. WHEN the Permission_Helper is called with a role that is denied for a given action, THE test SHALL assert the return value is `false`.
4. THE test suite SHALL include tests for all system-rule edge cases: last-Admin self-removal denial, last-Owner removal denial, Owner self-registration denial, `canCreateEvents = false` override, and Override cells returning `{ allowed: true, override: true }` from `canDetailed()` for Admin.
5. WHEN `vitest run` is executed against `can.test.ts`, THE test suite SHALL pass with zero failures.

---

### Requirement 15: Admin — Role Management

**User Story:** As an Admin, I want to grant or revoke the FACULTY and ADMIN global roles on user accounts, so that I can control who has elevated access.

#### Acceptance Criteria

1. WHEN a `POST /admin/users/:id/roles` request is received from a user with the ADMIN GlobalRole and the request body specifies a role to grant, THE Admin_Module SHALL add that role to the target user's `roles` array and write an `AuditLog` entry in the same database transaction.
2. WHEN a `POST /admin/users/:id/roles` request is received that would remove the ADMIN role from the last remaining active Admin, THE Admin_Module SHALL return HTTP 409 and SHALL NOT modify the database. This check SHALL run inside a transaction with row locking so that two concurrent requests cannot leave zero active Admins.
3. WHEN a `POST /admin/users/:id/roles` request is received from a user who does not have the ADMIN GlobalRole, THE Admin_Module SHALL return HTTP 403.
4. THE Admin_Module SHALL allow granting and revoking only the `FACULTY` and `ADMIN` global roles — attempts to grant or revoke `STUDENT` SHALL return HTTP 400.

---

### Requirement 16: Admin — User Deactivation

**User Story:** As an Admin, I want to deactivate a user account, so that the user can no longer log in without permanently deleting their data.

#### Acceptance Criteria

1. WHEN a `PATCH /admin/users/:id` request is received from an Admin with `isActive: false`, THE Admin_Module SHALL set the target user's `isActive` to `false`, revoke all of that user's active Refresh_Tokens, and write an `AuditLog` entry in the same transaction.
2. WHEN the target user is the last remaining active Admin, THE Admin_Module SHALL return HTTP 409 and SHALL NOT modify the database. This check SHALL run inside a transaction with row locking.
3. WHEN a deactivated user attempts to log in, THE Auth_Module SHALL return HTTP 403.
4. WHEN a `PATCH /admin/users/:id` request is received from a non-Admin, THE Admin_Module SHALL return HTTP 403.

---

### Requirement 17: Admin — Toggle canCreateEvents

**User Story:** As an Admin, I want to toggle the `canCreateEvents` flag on a user, so that I can block specific users from creating events without deactivating their account.

#### Acceptance Criteria

1. WHEN a `PATCH /admin/users/:id` request is received from an Admin with `canCreateEvents: false`, THE Admin_Module SHALL set the flag to `false` on the target user and write an `AuditLog` entry in the same transaction.
2. WHEN the same request is received with `canCreateEvents: true`, THE Admin_Module SHALL restore the flag and write an `AuditLog` entry in the same transaction.
3. WHILE a user's `canCreateEvents` flag is `false`, THE Permission_Helper SHALL return `false` for the `event:create` action for that user, regardless of their GlobalRole.

---

### Requirement 18: Global Middleware — Error Handling, Logging, Security, and Rate Limiting

**User Story:** As an operator, I want consistent error responses, structured logs, security headers, and rate limiting, so that the API is observable and resistant to basic abuse.

#### Acceptance Criteria

1. THE Error_Handler SHALL intercept all unhandled errors from route handlers, map `AppError` subclasses to their corresponding HTTP status codes, and return a JSON response with `{ error: string, code?: string }`. The subclasses SHALL include: `NotFound` (404), `Forbidden` (403), `Conflict` (409), `Unauthorized` (401), and `BadRequest` (400).
2. WHEN a validation error occurs (Zod schema failure), THE Error_Handler SHALL return HTTP 400 with `{ error: string, code: string, details: object }` listing every offending field.
3. WHEN an unexpected error that is not an `AppError` subclass reaches the Error_Handler, THE Error_Handler SHALL log the full error with the Logger at the `error` level and return HTTP 500 with a generic message that does not expose internal details.
4. THE API SHALL apply helmet middleware to every response to set secure HTTP headers.
5. THE Rate_Limiter SHALL be applied to all routes under `/auth/*` and SHALL reject requests exceeding the configured threshold with HTTP 429.
6. THE Logger SHALL emit structured JSON logs (pino format) for every incoming request, including method, URL, response status, and duration in milliseconds.
7. THE Logger SHALL redact the `Authorization` header value, cookie values, and any field named `password`, `passwordHash`, `tokenHash`, or `token` from log output.
8. THE API SHALL never throw a plain `Error` object from service code — all thrown errors SHALL be instances of `AppError` or one of its subclasses.

---

### Requirement 19: Frontend Shell — Authentication Pages

**User Story:** As a user, I want login, registration, and email-verification pages so that I can create an account and access the portal.

#### Acceptance Criteria

1. THE Web SHALL render a login page at the `/login` route that is accessible without authentication.
2. WHEN the login form is submitted with valid credentials, THE Web SHALL store the Access_Token in memory (not in `localStorage` or `sessionStorage`) and navigate the user to the dashboard.
3. WHEN the login form is submitted and the API returns HTTP 401, THE Web SHALL display a generic credentials error without navigating away.
4. WHEN the login form is submitted and the API returns HTTP 403 with code `EMAIL_NOT_VERIFIED`, THE Web SHALL display a message prompting the user to verify their email, with a link to resend the verification.
5. THE Web SHALL render a registration page at the `/register` route that is accessible without authentication, with fields for name, email, password, and optional roll number.
6. WHEN the registration form is submitted successfully, THE Web SHALL navigate to a confirmation screen telling the user to check their email.
7. THE Web SHALL render a verify-email page at the `/verify-email` route that reads a token from the URL query string, calls `POST /auth/verify-email`, and shows success or error feedback.
8. THE Web SHALL include a link on the login page to the forgot-password page (the forgot-password page can be a placeholder in this phase).

---

### Requirement 20: Frontend Shell — Protected Routes and Layout

**User Story:** As an authenticated user, I want all application routes to be protected from unauthenticated access, so that content is only shown to logged-in users.

#### Acceptance Criteria

1. WHEN an unauthenticated user navigates to any route other than `/login`, `/register`, `/verify-email`, or `/forgot-password`, THE Web SHALL redirect that user to `/login`.
2. WHEN an authenticated user navigates to `/login` or `/register`, THE Web SHALL redirect that user to the dashboard (`/`).
3. THE Web SHALL render the `AppLayout` component (containing a navigation sidebar) for all authenticated routes.
4. THE `AppLayout` SHALL display the authenticated user's name and provide a logout button that calls `POST /auth/logout` and clears local session state.

---

### Requirement 21: Frontend Shell — useAuth Hook and Session Management

**User Story:** As a frontend developer, I want a `useAuth` hook that centralizes authentication state and handles token refresh transparently, so that any component can access the current user and auth actions.

#### Acceptance Criteria

1. THE `useAuth` hook SHALL expose the current authenticated user object (or `null` if unauthenticated), a `login(email, password)` function, a `register(name, email, password, rollNo?)` function, and a `logout()` function.
2. THE Access_Token SHALL be stored in memory only — never written to `localStorage` or `sessionStorage`.
3. ON application load, THE Web SHALL call `POST /auth/refresh` to restore an existing session from the Refresh_Token cookie before rendering protected content.
4. WHEN multiple concurrent requests require a token refresh simultaneously, THE axios instance SHALL deduplicate them into a single in-flight `POST /auth/refresh` call and resolve all waiting requests with the new token.
5. WHEN `POST /auth/refresh` fails (e.g. the Refresh_Token is revoked), THE axios instance SHALL clear local session state and redirect the user to `/login`.
6. THE `useAuth` hook SHALL be backed by an `AuthProvider` in `src/app/providers.tsx` that wraps the entire application.

---

### Requirement 22: Frontend Shell — useCan Hook

**User Story:** As a frontend developer, I want a `useCan(action, resource)` hook that mirrors the backend permission logic, so that the UI shows and hides controls based on what the user is actually allowed to do.

#### Acceptance Criteria

1. THE `useCan` hook SHALL accept an action string and an optional resource object, and SHALL return a boolean.
2. THE `useCan` hook SHALL call the same `can()` function from `packages/shared` as the backend — it SHALL NOT re-implement permission logic.
3. THE `useCan` hook SHALL derive its result from the current user's `roles` and `canCreateEvents` as returned by `GET /me` — it SHALL NOT make a separate API call per permission check.
4. WHEN no user is authenticated, THE `useCan` hook SHALL return `false` for every action.

---

### Requirement 23: Frontend Shell — Dashboard

**User Story:** As a logged-in user, I want a dashboard with "Participating" and "Organizing" tabs, so that I have a clear entry point into events I attend and events I manage.

#### Acceptance Criteria

1. THE Web SHALL render a dashboard page at the `/` route accessible only to authenticated users.
2. THE dashboard SHALL display two tabs labelled "Participating" and "Organizing".
3. WHILE the Phase 1 foundation is in place, THE dashboard tab content areas SHALL render empty placeholder states (e.g. "No events yet") — event data is populated in a later phase.
4. THE dashboard SHALL display the authenticated user's name and global roles.

---

### Requirement 24: Shared Package — Zod Schemas and Enums

**User Story:** As a developer, I want all shared types, enums, validation schemas, and permission logic defined once in `packages/shared`, so that the API and Web never duplicate definitions.

#### Acceptance Criteria

1. THE Shared package SHALL export TypeScript enums or `const` objects for `GlobalRole`, `EventRole`, `EventStatus`, `RegistrationStatus`, `AttendanceSource`, `CertificateType`, `CertificateStatus`, and `ApprovalDecision`, matching the values defined in the Prisma schema.
2. THE Shared package SHALL export Zod schemas for all Auth_Module request bodies: `RegisterSchema`, `VerifyEmailSchema`, `ResendVerificationSchema`, `LoginSchema`, `ForgotPasswordSchema`, `ResetPasswordSchema`, `UpdateProfileSchema`.
3. THE Shared package SHALL export Zod schemas for Admin_Module request bodies: `GrantRevokeRoleSchema`, `PatchUserSchema`.
4. THE Shared package SHALL export the `can()` function and all action constants so that both `apps/api` and `apps/web` import them from the same location.
5. THE API SHALL import request validation schemas and the `can()` function from `packages/shared` — no Zod schema for a request body or permission logic SHALL be defined solely inside `apps/api`.
6. THE Web SHALL import type definitions and the `can()` function from `packages/shared` — no request or response type or permission logic SHALL be duplicated between `apps/api` and `apps/web`.

---

### Requirement 25: Integration Tests

**User Story:** As a developer, I want supertest integration tests covering the full auth and admin flows, so that regressions in the core session and permission logic are caught by CI.

#### Acceptance Criteria

1. THE integration test suite SHALL include tests for the following flows, executed against a real test database:
   - **Register and verify**: register a new user, assert login fails before verification, verify email with the token, assert login succeeds after verification.
   - **Login**: valid credentials succeed; wrong password returns 401; inactive account returns 403; unverified email returns 403 with `EMAIL_NOT_VERIFIED`.
   - **Refresh rotation**: a valid refresh token issues a new access token and a new refresh token; the old refresh token is then rejected.
   - **Refresh reuse detection**: presenting a previously rotated (revoked) refresh token revokes all tokens for that user.
   - **Logout**: after logout the refresh token returns 401; the cookie is cleared.
   - **Password reset**: request a reset link; use the token to set a new password; assert the old refresh tokens are revoked; assert the old token cannot be reused.
   - **Admin role grant**: an Admin can grant FACULTY to a user; a non-Admin receives 403.
   - **Last-Admin protection**: the sole Admin cannot remove their own ADMIN role; two concurrent demotions leave at least one Admin.
   - **Deactivation**: a deactivated user cannot log in; deactivating the last Admin is rejected.
2. WHEN `vitest run` is executed against the integration test suite, THE suite SHALL pass with zero failures.
