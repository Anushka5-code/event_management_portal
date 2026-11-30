# Tech Stack & Conventions

## Monorepo

npm workspaces with three packages:

| Package | Purpose |
|---|---|
| `apps/api` | Express + TypeScript backend |
| `apps/web` | React + Vite frontend |
| `packages/shared` | Zod schemas, enums, shared types, and the pure `can()` permission function |

## Backend (`apps/api`)

| Concern | Library / Approach |
|---|---|
| Runtime | Node 20 |
| Framework | Express |
| Language | TypeScript (strict mode) |
| ORM | Prisma with PostgreSQL |
| Background jobs | pg-boss |
| Validation | Zod (schemas live in `packages/shared`) |
| Logging | pino |
| Security headers | helmet |
| Rate limiting | express-rate-limit |
| Email | nodemailer (Mailpit in dev) |
| PDF generation | pdfkit |
| QR codes | qrcode |
| Testing | vitest + supertest |

### Authentication

- Short-lived JWT **access token** (15 min, in `Authorization` header). Stored in memory only on the frontend — never `localStorage` or `sessionStorage`.
- Long-lived **refresh token** stored in an `httpOnly`, `Secure` (outside dev), `SameSite=Lax`, `Path=/auth` cookie.
- Refresh tokens are stored **hashed** (not plaintext) in the `RefreshToken` table.
- Passwords hashed with **argon2**. Password policy: minimum 10 characters, maximum 128.
- On logout, only the refresh token for the **current session** is revoked. All refresh tokens for a user are revoked only on password reset, account deactivation, and refresh-token reuse detection.
- Presenting a revoked refresh token (refresh-token reuse) revokes **all** refresh tokens for that user.
- Email verification tokens and password reset tokens are stored **hashed**. Password reset tokens expire after **1 hour**; issuing a new one invalidates all earlier unused ones for that user.
- CORS is restricted to `FRONTEND_URL` with credentials. Refresh and logout reject requests whose `Origin` does not match.

### Authorization

**Always use `can(user, action, resource)`** imported from `packages/shared`.

- Never write `if (user.role === 'organizer')` or any role string comparison in route handlers or React components.
- The `can` function and all action constants live in `packages/shared/src/permissions/` so both `apps/api` and `apps/web` import from the same location.
- `can()` is pure and synchronous — no database calls. Callers load team membership and pass it in.
- `can(user, action, resource)` returns a plain `boolean`.
- A second pure function, `canDetailed(user, action, resource)`, returns `{ allowed: boolean, override: boolean }`. `override` is `true` when the action is allowed only because the user is an Admin acting on a matrix cell marked "Override". Service methods that need to write an audit entry for an Admin override call `canDetailed()`; all other callers use `can()`.
- `useCan` in the frontend wraps `can()`, not `canDetailed()`.
- The `can` and `canDetailed` functions are the single source of truth for permission logic and are unit-tested in `can.test.ts`.

### Validation

- Every endpoint validates its request body, query, and params with a Zod schema imported from `packages/shared`.
- Use the `validate` middleware from `src/common/middleware/validate.ts`, not inline validation.

### Business Logic

- All business logic lives in `*.service.ts` files.
- Controllers only: parse validated input, call a service method, and return the response.
- Controllers never query the database directly.

### Audit Logging

Every state-changing action on roles, events, registrations, attendance, or certificates must write an `AuditLog` row **inside the same database transaction** as the change itself.

### Error Handling

Use the typed error classes from `src/common/errors.ts`: `AppError`, `NotFound` (404), `Forbidden` (403), `Conflict` (409), `Unauthorized` (401), `BadRequest` (400). Never throw plain `Error` objects from service code.

Validation failures (Zod) return HTTP 400 with `{ error, code, details }` listing every offending field.

### Time

- All timestamps are stored in **UTC** in PostgreSQL.
- The frontend is responsible for displaying times in **IST**.
- Never store or return a locale-adjusted timestamp from the API.

### Secrets and Environment

- Never hard-code secrets, connection strings, or API keys.
- All environment variables are declared and **validated with Zod** in `src/config/env.ts`. The app must fail fast at startup if a required variable is missing.
- Use `.env.example` as the canonical list of required variables.

## Frontend (`apps/web`)

| Concern | Library / Approach |
|---|---|
| Framework | React 18 |
| Bundler | Vite |
| Language | TypeScript |
| Routing | React Router |
| Server state | TanStack Query |
| Styling | Tailwind CSS |
| HTTP client | axios (instance with refresh interceptor in `src/lib/api.ts`) |

### Permission-driven UI

- Use the `useCan(action, resource)` hook to decide what to render.
- `useCan` wraps `can()` from `packages/shared` — it does not re-implement permission logic and does not use `canDetailed()`.
- Never show or hide UI based on a role string comparison.
- There is no "switch role" button. The UI reflects what the user's actual roles and event memberships allow.

### Shared types

- Import all request/response types and Zod schemas from `packages/shared`.
- Do not duplicate type definitions between `apps/api` and `apps/web`.

## Database Rules

- **No hard deletes** on events, certificates, or users. Use `deletedAt` for soft deletes.
- All foreign keys reference `cuid()` primary keys.
- Unique constraints enforced at the database level:
  - `Certificate`: `(eventId, userId, type)` and `code`
  - `Registration`: `(eventId, userId)`
  - `Attendance`: `(eventId, userId)`
- Every `EventOrganizer` record for an event must leave at least one `OWNER` — enforced in service code inside a transaction, not only by a DB constraint.
