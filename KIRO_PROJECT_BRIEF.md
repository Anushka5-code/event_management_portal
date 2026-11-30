# College Event & Certificate Portal: Kiro Project Brief

This file has two parts:

1. **Project structure**: backend, frontend, database (the reference for Kiro)
2. **The prompt**: copy-paste into Kiro, in phases

---

# Part 1: Project Structure

## 1.1 Monorepo layout

```
college-event-portal/
├── apps/
│   ├── api/                  # Express + TypeScript backend
│   └── web/                  # React + Vite frontend
├── packages/
│   └── shared/               # zod schemas, enums, types used by both
├── docker-compose.yml        # PostgreSQL (+ Mailpit for dev email)
├── .env.example
├── package.json              # npm workspaces
└── README.md
```

## 1.2 Backend structure (`apps/api`)

Organized **by feature**, not by layer. Each module owns its routes, controller, service, validation, and tests.

```
apps/api/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts                       # dev only, never run in production
├── src/
│   ├── server.ts                     # starts HTTP server and workers
│   ├── app.ts                        # express app, middleware, route mounting
│   ├── config/
│   │   ├── env.ts                    # zod-validated environment variables
│   │   └── constants.ts
│   ├── common/
│   │   ├── middleware/
│   │   │   ├── authenticate.ts       # verifies access token, loads user
│   │   │   ├── validate.ts           # zod request validation
│   │   │   ├── errorHandler.ts
│   │   │   ├── rateLimit.ts
│   │   │   └── upload.ts             # multer: size/type limits
│   │   ├── permissions/
│   │   │   ├── can.ts                # can(user, action, resource)
│   │   │   ├── actions.ts            # list of all action strings
│   │   │   └── can.test.ts
│   │   ├── errors.ts                 # AppError, NotFound, Forbidden, Conflict
│   │   ├── logger.ts                 # pino
│   │   └── pagination.ts
│   ├── modules/
│   │   ├── auth/                     # login, refresh, logout, password reset
│   │   ├── users/                    # profile, admin user management
│   │   ├── departments/
│   │   ├── clubs/                    # optional
│   │   ├── events/                   # CRUD, lifecycle transitions
│   │   ├── event-team/               # owner/coordinator/volunteer management
│   │   ├── approvals/                # faculty approve / reject
│   │   ├── registrations/            # register, waitlist, cancel
│   │   ├── attendance/               # QR check-in, CSV import, manual
│   │   ├── feedback/
│   │   ├── certificates/             # templates, generate, revoke, verify
│   │   ├── notifications/
│   │   └── admin/                    # audit log, stats
│   │       (each module: *.routes.ts, *.controller.ts,
│   │        *.service.ts, *.schema.ts, *.test.ts)
│   ├── jobs/
│   │   ├── queue.ts                  # pg-boss setup
│   │   ├── certificate.worker.ts
│   │   ├── email.worker.ts
│   │   └── waitlist.worker.ts        # promote waitlisted on cancellation
│   ├── integrations/
│   │   ├── mailer.ts                 # nodemailer
│   │   ├── storage/                  # local disk now, S3 later (same interface)
│   │   ├── pdf.ts                    # pdfkit certificate renderer
│   │   └── qr.ts                     # qrcode generation + signed check-in tokens
│   └── tests/                        # integration tests (vitest + supertest)
└── package.json
```

### API surface (planned)

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password` |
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

## 1.3 Frontend structure (`apps/web`)

```
apps/web/
├── src/
│   ├── main.tsx
│   ├── app/
│   │   ├── router.tsx                # routes + route guards
│   │   ├── providers.tsx             # QueryClient, AuthProvider
│   │   └── layouts/                  # AppLayout (sidebar), PublicLayout
│   ├── features/
│   │   ├── auth/                     # login, forgot/reset password
│   │   ├── dashboard/                # tabs: Participating | Organizing
│   │   ├── events/                   # list, filters, detail page
│   │   ├── registrations/
│   │   ├── organizing/
│   │   │   ├── EventForm.tsx
│   │   │   ├── TeamManager.tsx       # add coordinators / volunteers
│   │   │   ├── RegistrationsTable.tsx
│   │   │   ├── AttendancePanel.tsx   # QR display, CSV upload, manual edit
│   │   │   └── CertificatesPanel.tsx
│   │   ├── scanner/                  # volunteer QR scanner (mobile-first)
│   │   ├── approvals/                # faculty approval queue
│   │   ├── certificates/             # my certificates list
│   │   ├── notifications/
│   │   ├── profile/
│   │   └── admin/                    # users, roles, templates, audit log
│   ├── components/                   # Button, Table, Modal, Badge, Toast...
│   ├── hooks/                        # useAuth, useCan
│   ├── lib/
│   │   ├── api.ts                    # axios instance + refresh interceptor
│   │   └── queryClient.ts
│   └── pages/
│       └── public/
│           └── VerifyCertificate.tsx # /verify/:code
└── package.json
```

### Routes

| Route | Who sees it |
|---|---|
| `/login`, `/forgot-password` | Public |
| `/verify/:code` | Public |
| `/` (dashboard) | Any logged-in user |
| `/events`, `/events/:id` | Any logged-in user |
| `/events/new`, `/events/:id/manage` | Event Owner / Coordinator |
| `/events/:id/scan` | Volunteer / Coordinator / Owner |
| `/approvals` | Faculty approver |
| `/me/certificates` | Any logged-in user |
| `/admin/*` | Admin |

UI is **permission-driven**: a `useCan(action, resource)` hook decides what is shown. There is no "switch role" button; the dashboard shows what the user's roles and event memberships allow.

## 1.4 Database structure (PostgreSQL via Prisma)

### Entity relationships

```
Department 1─* User
User *─* Event          via EventOrganizer (OWNER / COORDINATOR / VOLUNTEER)
User *─* Event          via Registration
Event 1─* Attendance *─1 User
Event 1─* Certificate *─1 User
Event 1─* Feedback *─1 User
Event 1─* EventApproval (approval history)
Club 1─* Event (optional)
User 1─* Notification
User 1─* AuditLog (as actor)
```

### `schema.prisma` (starting point)

```prisma
generator client { provider = "prisma-client-js" }
datasource db { provider = "postgresql"; url = env("DATABASE_URL") }

enum GlobalRole { STUDENT FACULTY ADMIN }
enum EventRole { OWNER COORDINATOR VOLUNTEER }
enum EventStatus {
  DRAFT PENDING_APPROVAL REJECTED PUBLISHED
  REGISTRATION_CLOSED COMPLETED CERTIFICATES_ISSUED CANCELLED
}
enum RegistrationStatus { REGISTERED WAITLISTED CANCELLED }
enum AttendanceSource { QR CSV MANUAL }
enum CertificateType { PARTICIPANT WINNER VOLUNTEER ORGANIZER }
enum CertificateStatus { ISSUED REVOKED }
enum ApprovalDecision { PENDING APPROVED REJECTED }

model Department {
  id    String @id @default(cuid())
  name  String @unique
  code  String @unique
  users User[]
}

model User {
  id               String       @id @default(cuid())
  name             String
  email            String       @unique
  passwordHash     String
  rollNo           String?      @unique
  departmentId     String?
  department       Department?  @relation(fields: [departmentId], references: [id])
  year             Int?
  roles            GlobalRole[] @default([STUDENT])
  canCreateEvents  Boolean      @default(true)
  isActive         Boolean      @default(true)
  emailVerifiedAt  DateTime?
  createdAt        DateTime     @default(now())
  updatedAt        DateTime     @updatedAt

  eventTeams       EventOrganizer[]
  registrations    Registration[]
  attendance       Attendance[]
  certificates     Certificate[]
  feedback         Feedback[]
  notifications    Notification[]
  refreshTokens    RefreshToken[]
  resetTokens      PasswordResetToken[]
  approvals        EventApproval[]
}

model Club {
  id          String  @id @default(cuid())
  name        String  @unique
  advisorId   String?
  events      Event[]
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
  eventId  String
  userId   String
  role     EventRole
  addedById String
  addedAt  DateTime @default(now())
  event    Event @relation(fields: [eventId], references: [id])
  user     User  @relation(fields: [userId], references: [id])

  @@id([eventId, userId])
}

model EventApproval {
  id          String           @id @default(cuid())
  eventId     String
  approverId  String
  decision    ApprovalDecision @default(PENDING)
  remarks     String?
  decidedAt   DateTime?
  event       Event @relation(fields: [eventId], references: [id])
  approver    User  @relation(fields: [approverId], references: [id])
}

model Registration {
  id        String             @id @default(cuid())
  eventId   String
  userId    String
  status    RegistrationStatus @default(REGISTERED)
  createdAt DateTime           @default(now())
  event     Event @relation(fields: [eventId], references: [id])
  user      User  @relation(fields: [userId], references: [id])

  @@unique([eventId, userId])
}

model Attendance {
  id        String           @id @default(cuid())
  eventId   String
  userId    String
  source    AttendanceSource
  markedById String?
  markedAt  DateTime         @default(now())
  event     Event @relation(fields: [eventId], references: [id])
  user      User  @relation(fields: [userId], references: [id])

  @@unique([eventId, userId])
}

model CertificateTemplate {
  id          String @id @default(cuid())
  name        String
  layoutJson  Json
  logoKey     String?
  signatories Json
  isDefault   Boolean @default(false)
  certificates Certificate[]
}

model Certificate {
  id         String            @id @default(cuid())
  eventId    String
  userId     String
  type       CertificateType   @default(PARTICIPANT)
  code       String            @unique
  status     CertificateStatus @default(ISSUED)
  pdfKey     String?
  templateId String?
  issuedAt   DateTime          @default(now())
  issuedById String
  revokedAt  DateTime?
  revokeReason String?
  event      Event @relation(fields: [eventId], references: [id])
  user       User  @relation(fields: [userId], references: [id])
  template   CertificateTemplate? @relation(fields: [templateId], references: [id])

  @@unique([eventId, userId, type])
}

model Feedback {
  id        String   @id @default(cuid())
  eventId   String
  userId    String
  rating    Int
  comment   String?
  createdAt DateTime @default(now())
  event     Event @relation(fields: [eventId], references: [id])
  user      User  @relation(fields: [userId], references: [id])

  @@unique([eventId, userId])
}

model Notification {
  id        String    @id @default(cuid())
  userId    String
  type      String
  payload   Json
  readAt    DateTime?
  createdAt DateTime  @default(now())
  user      User @relation(fields: [userId], references: [id])

  @@index([userId, readAt])
}

model RefreshToken {
  id        String    @id @default(cuid())
  userId    String
  tokenHash String    @unique
  expiresAt DateTime
  revokedAt DateTime?
  user      User @relation(fields: [userId], references: [id])
}

model PasswordResetToken {
  id        String    @id @default(cuid())
  userId    String
  tokenHash String    @unique
  expiresAt DateTime
  usedAt    DateTime?
  user      User @relation(fields: [userId], references: [id])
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

### Database rules to enforce

- `Certificate`: unique `(eventId, userId, type)` and unique `code` (random, 12+ characters).
- `Registration` and `Attendance`: unique `(eventId, userId)`.
- `EventOrganizer`: at least one `OWNER` per event (checked in service code inside a transaction).
- Events use **soft delete** (`deletedAt`), never hard delete.
- All timestamps stored in UTC; the frontend displays IST.

---


