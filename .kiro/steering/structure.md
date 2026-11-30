# Project Structure

## Monorepo Root

```
college-event-portal/
├── apps/
│   ├── api/                  # Express + TypeScript backend
│   └── web/                  # React + Vite frontend
├── packages/
│   └── shared/               # zod schemas, enums, types used by both
├── docker-compose.yml        # PostgreSQL + Mailpit for dev
├── .env.example
├── package.json              # npm workspaces root
└── README.md
```

## Backend (`apps/api`)

Organized **by feature module**, not by layer. Each module owns its routes, controller, service, validation schema, and tests together.

```
apps/api/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts                       # dev only — refuses to run in production
├── src/
│   ├── server.ts                     # starts HTTP server and pg-boss workers
│   ├── app.ts                        # express app, middleware stack, route mounting
│   ├── config/
│   │   ├── env.ts                    # zod-validated environment variables (fail fast)
│   │   └── constants.ts
│   ├── common/
│   │   ├── middleware/
│   │   │   ├── authenticate.ts       # verifies access token, attaches user to req
│   │   │   ├── validate.ts           # zod request validation middleware
│   │   │   ├── errorHandler.ts       # maps AppError subclasses to HTTP responses
│   │   │   ├── rateLimit.ts
│   │   │   └── upload.ts             # multer with size/type limits
│   │   ├── permissions/
│   │   │   └── index.ts              # re-exports can() and actions from packages/shared; wraps for middleware
│   │   ├── errors.ts                 # AppError, NotFound, Forbidden, Conflict, Unauthorized, BadRequest
│   │   ├── logger.ts                 # pino instance (redacts Authorization, cookies, passwords, tokens)
│   │   └── pagination.ts
│   ├── modules/
│   │   ├── auth/                     # register, verify-email, resend-verification, login, refresh, logout, forgot/reset password
│   │   ├── users/                    # profile, admin user management
│   │   ├── departments/
│   │   ├── clubs/
│   │   ├── events/                   # CRUD, lifecycle transitions
│   │   ├── event-team/               # owner / coordinator / volunteer management
│   │   ├── approvals/                # faculty approve / reject
│   │   ├── registrations/            # register, waitlist, cancel
│   │   ├── attendance/               # QR check-in, CSV import, manual edit
│   │   ├── feedback/
│   │   ├── certificates/             # templates, generate, revoke, reissue, verify
│   │   ├── notifications/
│   │   └── admin/                    # audit log, stats, template management
│   │
│   │   Each module contains:
│   │       *.routes.ts
│   │       *.controller.ts
│   │       *.service.ts
│   │       *.schema.ts               # re-exports or extends from packages/shared
│   │       *.test.ts
│   │
│   ├── jobs/
│   │   ├── queue.ts                  # pg-boss setup and export
│   │   ├── certificate.worker.ts     # generates PDFs + stores keys
│   │   ├── email.worker.ts           # sends notifications via nodemailer
│   │   └── waitlist.worker.ts        # promotes waitlisted registrations on cancellation
│   ├── integrations/
│   │   ├── mailer.ts                 # nodemailer transport wrapper
│   │   ├── storage/                  # local disk now, S3-compatible later (same interface)
│   │   ├── pdf.ts                    # pdfkit certificate renderer
│   │   └── qr.ts                     # qrcode generation + signed check-in token helpers
│   └── tests/                        # integration tests (vitest + supertest)
└── package.json
```

## Frontend (`apps/web`)

Organized **by feature**, with shared components and hooks at the top level.

```
apps/web/
├── src/
│   ├── main.tsx
│   ├── app/
│   │   ├── router.tsx                # all routes + route guards
│   │   ├── providers.tsx             # QueryClient, AuthProvider
│   │   └── layouts/
│   │       ├── AppLayout.tsx         # authenticated shell with sidebar
│   │       └── PublicLayout.tsx      # unauthenticated shell
│   ├── features/
│   │   ├── auth/                     # login, register, verify-email, forgot-password, reset-password
│   │   ├── dashboard/                # tabs: Participating | Organizing
│   │   ├── events/                   # event list, filters, event detail page
│   │   ├── registrations/
│   │   ├── organizing/
│   │   │   ├── EventForm.tsx
│   │   │   ├── TeamManager.tsx       # add / remove coordinators and volunteers
│   │   │   ├── RegistrationsTable.tsx
│   │   │   ├── AttendancePanel.tsx   # QR display, CSV upload, manual edit
│   │   │   └── CertificatesPanel.tsx
│   │   ├── scanner/                  # volunteer QR scanner, mobile-first
│   │   ├── approvals/                # faculty approval queue
│   │   ├── certificates/             # my certificates list + download
│   │   ├── notifications/
│   │   ├── profile/
│   │   └── admin/                    # users, roles, templates, audit log
│   ├── components/                   # Button, Table, Modal, Badge, Toast, etc.
│   ├── hooks/
│   │   ├── useAuth.ts
│   │   └── useCan.ts                 # wraps the shared can() from packages/shared
│   ├── lib/
│   │   ├── api.ts                    # axios instance with refresh token interceptor
│   │   └── queryClient.ts
│   └── pages/
│       └── public/
│           └── VerifyCertificate.tsx # /verify/:code — no login required
└── package.json
```

## Shared Package (`packages/shared`)

Contains everything imported by both `apps/api` and `apps/web`:

- Zod schemas for all request and response bodies
- TypeScript enums (`GlobalRole`, `EventRole`, `EventStatus`, `RegistrationStatus`, etc.)
- The `can(user, action, resource)` and `canDetailed(user, action, resource)` permission functions and all action constants
- Permission matrix tests (`can.test.ts`) live here alongside `can()` and are run with vitest
- Shared utility types

Do not put any runtime logic (Express middleware, React hooks, DB queries) in `packages/shared`.
The `can()` function must remain pure and synchronous — no imports from Express, React, or Prisma.

## Route Map

| Route | Access |
|---|---|
| `/login`, `/forgot-password`, `/reset-password`, `/register`, `/verify-email` | Public |
| `/verify/:code` | Public |
| `/` (dashboard) | Any authenticated user |
| `/events`, `/events/:id` | Any authenticated user |
| `/events/new`, `/events/:id/manage` | Owner or Coordinator of that event |
| `/events/:id/scan` | Volunteer, Coordinator, or Owner of that event |
| `/approvals` | Faculty Approver |
| `/me/certificates` | Any authenticated user |
| `/admin/*` | Admin only |

## API Surface

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/verify-email`, `POST /auth/resend-verification`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password` |
| Me | `GET /me`, `PATCH /me`, `GET /me/registrations`, `GET /me/organizing`, `GET /me/certificates`, `GET /me/notifications` |
| Events | `GET /events`, `GET /events/:id`, `POST /events`, `PATCH /events/:id`, `POST /events/:id/submit`, `POST /events/:id/cancel`, `POST /events/:id/complete` |
| Team | `GET /events/:id/team`, `POST /events/:id/team`, `DELETE /events/:id/team/:userId` |
| Approvals | `GET /approvals/pending`, `POST /events/:id/approve`, `POST /events/:id/reject` |
| Registrations | `POST /events/:id/register`, `DELETE /events/:id/register`, `GET /events/:id/registrations` |
| Attendance | `POST /events/:id/checkin-token`, `POST /events/:id/checkin`, `POST /events/:id/attendance/import`, `POST /events/:id/attendance/confirm`, `PUT /events/:id/attendance/:userId` |
| Feedback | `POST /events/:id/feedback`, `GET /events/:id/feedback` |
| Certificates | `POST /events/:id/certificates/generate`, `POST /certificates/:id/revoke`, `POST /certificates/:id/reissue`, `GET /certificates/:id/download` |
| Public | `GET /verify/:code` |
| Admin | `GET/PATCH /admin/users`, `POST /admin/users/:id/roles`, `GET /admin/audit-log`, `GET/POST /admin/templates` |
