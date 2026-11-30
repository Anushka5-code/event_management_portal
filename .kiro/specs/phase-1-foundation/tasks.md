# Implementation Plan: Phase 1 — Foundation

Tasks follow `design.md` (section numbers shown as "Design §x"). Run them in order. Commit to git after each **Checkpoint**.

## Group A — Project setup

- [x] 1. Monorepo scaffolding and dev infrastructure
  - Create root `package.json` with `workspaces: ["apps/*", "packages/*"]` and scripts: `dev`, `build`, `test`, `lint`
  - Create `apps/api`, `apps/web`, `packages/shared` with `package.json` and `tsconfig.json` (TypeScript `strict: true`)
  - Add `docker-compose.yml` with PostgreSQL and Mailpit
  - Add `.env.example` exactly as in the design (no `JWT_REFRESH_SECRET`; use `REFRESH_TOKEN_EXPIRY_DAYS`)
  - Add `.gitignore` (node_modules, .env, dist)
  - Install vitest in api and shared; supertest in api
  - _Design §1_

- [x] 2. Shared package: enums, schemas, action constants
  - `packages/shared/src/enums.ts`: GlobalRole, EventRole, EventStatus and the other enums
  - `schemas/auth.schemas.ts`: Register, VerifyEmail, ResendVerification, Login, ForgotPassword, ResetPassword, UpdateProfile (password and newPassword: min 10, max 128; Login password only min 1)
  - `schemas/admin.schemas.ts`: GrantRevokeRole (FACULTY or ADMIN only), PatchUser
  - `permissions/actions.ts`: all action constants (use `USER_BLOCK_CREATOR: 'user:block-creator'`)
  - Export everything from the package index
  - _Design §7.7, §8_

- [x] 3. Permission helper `can()` and `canDetailed()` with unit tests
  - `permissions/can.ts`: `PermissionUser`, `PermissionResource`, `can()`, `canDetailed()`
  - Pure and synchronous, no database calls, accept `null` user (Public: only `certificate:verify`)
  - Check system rules first, then combine roles, then Admin Override fallback only for the Override actions
  - Implement the "who is allowed" table and system rules exactly as in the design
  - Write `can.test.ts` covering every item in Design §13.1
  - _Design §7.2 to §7.6, §13.1_

- [-] 4. Checkpoint — shared package
  - Run the shared unit tests and make sure they pass
  - Commit: "Phase 1: monorepo setup and shared package"

## Group B — API foundation

- [ ] 5. Environment config and logger
  - `apps/api/src/config/env.ts` with the Zod schema; exit on invalid config
  - `common/logger`: pino with the exact redaction paths (`req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]`, `*.password`, `*.newPassword`, `*.token`)
  - _Design §2, §9_

- [ ] 6. Prisma schema and first migration
  - Add the full `schema.prisma` from the design, including `EmailVerificationToken` and `@@index([userId])` on the three token tables
  - Run the initial migration against the Docker PostgreSQL
  - Create the Prisma client singleton
  - _Design §3_

- [ ] 7. Errors and common utilities
  - `common/errors`: AppError, NotFound 404, Forbidden 403, Conflict 409, Unauthorized 401, BadRequest 400 (BadRequest carries Zod details)
  - Token helpers: `generateToken()` (randomBytes 32 hex) and `sha256()`
  - Password helpers: argon2id `hashPassword`, `verifyPassword`, and a precomputed `DUMMY_HASH`
  - JWT helper: sign and verify the access token (15 min)
  - Mailer: nodemailer using the SMTP env values; helpers for verification and reset emails; send failures are logged, never thrown to the caller
  - Audit helper that accepts a transaction client so the log row is written in the same transaction
  - _Design §5.1, §5.4, §9_

- [ ] 8. Middleware and app bootstrap
  - `authenticate`, `validate(schema)`, `requireSameOrigin`, `requireAdmin`, `errorHandler`, 404 handler
  - `app.ts` with this order: helmet, CORS allow-list (`FRONTEND_URL`, credentials), cookie-parser, express.json, pino-http, routes, 404, errorHandler
  - Auth rate limiter on `/auth/*` only
  - `server.ts` binds the port only after env validation
  - Validation errors return 400 `{ error, code, details }`
  - _Design §9_

- [ ] 9. Checkpoint — API boots
  - Start the API against Docker PostgreSQL; check that a bad env exits and an unknown route returns 404 JSON
  - Commit: "Phase 1: API foundation"

## Group C — Authentication

- [ ] 10. Register, verify email, resend verification
  - `POST /auth/register`: Zod → domain check (`COLLEGE_EMAIL_DOMAIN`) → uniqueness (409) → argon2 → transaction (create user + verification token, 24 h)
  - Send the email after commit; a mail failure must not fail registration
  - `POST /auth/verify-email`: 400 if not found, used or expired; transaction sets `usedAt` and `emailVerifiedAt`
  - `POST /auth/resend-verification`: invalidate old tokens, create new one, always 200
  - _Design §5.2, §5.3_

- [ ] 11. Login
  - Order: find user → always run argon2 verify (user hash or `DUMMY_HASH`) → generic 401 → 403 `EMAIL_NOT_VERIFIED` → 403 inactive
  - On success: create refresh token (hash stored), sign access token, set the `rt` cookie (httpOnly, `secure: NODE_ENV !== 'development'`, SameSite=Lax, Path=/auth)
  - _Design §5.1, §5.4_

- [ ] 12. Refresh rotation, reuse detection, logout
  - `POST /auth/refresh` with `requireSameOrigin`
  - Atomic rotation using `updateMany where revokedAt is null` and checking `count === 1`
  - Reuse detection: revoke all tokens and write an AuditLog inside the transaction, **return** a flag, commit, and only then throw 401 (never throw inside the transaction)
  - `POST /auth/logout` with `requireSameOrigin`; works from the cookie alone; revokes only the current token; always clears the cookie and returns 200
  - _Design §5.5, §5.6_

- [ ] 13. Forgot / reset password and `/me`
  - `POST /auth/forgot-password`: always 200; invalidate old reset tokens; new token (1 h); email after commit
  - `POST /auth/reset-password`: 400 if invalid, expired or used; one transaction updates password, marks token used, revokes all refresh tokens, writes AuditLog
  - `GET /me` and `PATCH /me` (profile fields only; never roles)
  - _Design §5.7, §10_

- [ ] 14. Checkpoint — auth works
  - Try register → Mailpit email → verify → login → refresh → logout by hand (curl or REST client)
  - Commit: "Phase 1: authentication"

## Group D — Admin

- [ ] 15. Admin role management with Last-Admin protection
  - `POST /admin/users/:id/roles` with `authenticate` + `requireAdmin` + `validate(GrantRevokeRoleSchema)`
  - In one `$transaction`: `SELECT id FROM "User" WHERE 'ADMIN'::"GlobalRole" = ANY("roles") AND "isActive" = true FOR UPDATE`, count rows in code, compute `isLastAdmin`, use `can()` / `canDetailed()`, then update roles and insert AuditLog; 409 if it would remove the last Admin
  - Granting or revoking STUDENT returns 400
  - _Design §6.1_

- [ ] 16. Admin user patch (deactivate and block creators)
  - `PATCH /admin/users/:id` with `PatchUserSchema`
  - Deactivation: lock target row, apply the Last-Admin check, set `isActive=false`, revoke all refresh tokens, write AuditLog
  - `canCreateEvents` changes write `user:block-creator` or `user:unblock-creator`; one AuditLog row per changed field
  - _Design §6.2, §6.3_

- [ ] 17. Seed and create-admin script
  - `prisma/seed.ts`: refuses to run when `NODE_ENV=production`; findUnique then create (not upsert); emails built from `COLLEGE_EMAIL_DOMAIN`; random passwords printed once on create only
  - `scripts/create-admin.ts`: `--name` and `--email`, works in any environment, random password printed once, AuditLog row
  - _Design §4, §6.4_

- [ ] 18. Checkpoint — admin works
  - Run seed, run create-admin, try the role endpoints by hand
  - Commit: "Phase 1: admin and seed"

## Group E — Integration tests

- [ ] 19. Test setup
  - vitest config for the API with a separate test `DATABASE_URL`
  - Helpers: reset database, create verified user, login helper, mocked mailer
  - Requests to refresh and logout send a correct `Origin` header unless the test is about Origin
  - _Design §13.2_

- [ ] 20. Auth integration tests
  - Register + verify: login before verify returns **403 EMAIL_NOT_VERIFIED**
  - Domain check (400) and duplicate email (409)
  - Login: valid, wrong password, unknown email (same 401), inactive (403), cookie flags
  - Refresh rotation; reuse detection (all tokens stay revoked after the 401)
  - Wrong Origin returns 403 on refresh and logout
  - Logout with cookie only; other session still works
  - Password reset: valid, expired, used; refresh tokens revoked
  - _Design §13.2_

- [ ] 21. Admin and seed integration tests
  - Role grant (Admin 200 + AuditLog, non-admin 403)
  - Last-Admin protection, including two concurrent revokes leaving at least one active Admin
  - Deactivation (login 403, tokens revoked, last Admin 409)
  - Seed refuses to run in production
  - _Design §13.2_

- [ ] 22. Checkpoint — all tests green
  - Run the full test suite and make sure it passes
  - Commit: "Phase 1: integration tests"

## Group F — Frontend shell

- [ ] 23. Frontend setup
  - Vite + React 18 + TypeScript in `apps/web`; Tailwind CSS; React Router; TanStack Query; axios
  - `lib/queryClient.ts`
  - _Design §12_

- [ ] 24. API client and session handling
  - `lib/api.ts`: module-level `accessToken`; one shared `refreshSession()` with a single in-flight promise
  - Request interceptor adds the Bearer token
  - Response interceptor: on 401, never refresh for `/auth/login` or `/auth/refresh`; otherwise await `refreshSession()` and retry once; if refresh fails, clear session and go to `/login`
  - `AuthProvider` initial restore must call the same `refreshSession()` so React StrictMode does not send two refresh calls
  - `useAuth` hook (`login`, `register`, `logout`, `isLoading`)
  - _Design §12.2, §12.3_

- [ ] 25. Router, layout, hooks and pages
  - Router with public and protected routes; logged-in users are redirected away from `/login` and `/register`
  - `AppLayout` (sidebar, user name, logout)
  - `useCan` hook using `can()` with `null` support
  - Pages: Login (handles 401 and EMAIL_NOT_VERIFIED with resend), Register, VerifyEmail, ForgotPassword, Dashboard with **Participating** and **Organizing** tabs (empty states)
  - No "switch role" button; show times in IST
  - _Design §12.4 to §12.6_

- [ ] 26. Final checkpoint — Phase 1 complete
  - Run all tests and the TypeScript build for all workspaces
  - Manual check in the browser: register → verify from Mailpit → login → refresh the page (session restored) → logout
  - Add a short `README.md` with setup steps (docker, env, migrate, seed, dev)
  - Commit: "Phase 1: frontend shell and wrap-up"