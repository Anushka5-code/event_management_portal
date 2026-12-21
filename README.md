# College Event & Certificate Portal

A web portal for managing college events and issuing digital certificates with QR verification.

## What it does

- Sign up with a college email, verify the email, log in, reset a forgotten password
- Create an event, assign a faculty approver, get it approved and published
- Students register for events. When an event is full they join a waitlist, and the first person is moved up when a seat opens
- Attendance: a QR code on the organizer's screen that changes every 20 seconds, a personal QR code for volunteers to scan, CSV import with a check report, and manual marking
- After an event is completed, the organizer generates certificates (participant, winner, volunteer, organizer). Each one is a PDF with a QR code
- A public page checks a certificate by its code. It shows only the name, event, date, type and valid or revoked
- Certificates can be revoked and reissued. A reissued certificate gets a new code and the old code stops working
- Optional feedback gate: students give feedback before they download a participation certificate
- Admin page: grant or remove Faculty and Admin roles, deactivate users, block event creation, read the audit log
- Every important change is written to an audit log

## Roles

- Global roles: Student (default), Faculty, Admin. A person can have several.
- Event roles: Owner (the creator), Coordinator, Volunteer, and a faculty approver for each event.
- Only an Admin grants Faculty or Admin and assigns the approver. An organizer can never choose their own approver.
- All permission checks use one shared function, `can()`, in `packages/shared`. The API and the frontend use the same code.

## What you need

- Node.js 20 or newer
- PostgreSQL 17 running on your computer
- Mailpit (catches the emails in development)

Docker is not used.

## Project folders

- `apps/api`: backend (Express, Prisma, PostgreSQL)
- `apps/web`: frontend (React, Vite, Tailwind)
- `packages/shared`: shared types, Zod schemas and the `can()` permission helper

## Setup

1. Install packages from the project root:

   ```
   npm install
   ```

2. Create two PostgreSQL databases: `college_portal` (development) and `college_portal_test` (tests only).

3. Create the file `apps/api/.env` with these keys:

   ```
   DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/college_portal
   JWT_ACCESS_SECRET=use_a_long_random_string_of_at_least_32_characters
   ACCESS_TOKEN_EXPIRY=15m
   REFRESH_TOKEN_EXPIRY_DAYS=7
   COLLEGE_EMAIL_DOMAIN=college.edu
   FRONTEND_URL=http://localhost:5173
   PORT=3000
   SMTP_HOST=localhost
   SMTP_PORT=1025
   SMTP_FROM=noreply@college.edu
   NODE_ENV=development
   ```

   Never commit this file.

4. Build the shared package:

   ```
   npm run build --workspace packages/shared
   ```

5. Create the database tables (run in `apps/api`):

   ```
   npx prisma migrate deploy
   ```

6. Add sample users (run in `apps/api`). The seed only runs in development, and it prints each password once:

   ```
   npx prisma db seed
   ```

7. Create the first Admin (run in `apps/api`). The password is printed once:

   ```
   npx ts-node --project tsconfig.seed.json scripts/create-admin.ts --name "Admin Name" --email admin@college.edu
   ```

## Run in development

Use three terminal windows.

1. Mailpit (web page at http://localhost:8025):

   ```
   .\mailpit.exe
   ```

2. API (port 3000), in `apps/api`:

   ```
   npm run dev
   ```

3. Frontend (port 5173), in `apps/web`:

   ```
   npm run dev
   ```

Open http://localhost:5173.

Certificate PDFs are saved in `apps/api/storage/certificates`. This folder is not in git.

## Tests

- Shared unit tests (from the project root):

  ```
  npm test --workspace packages/shared
  ```

- API integration tests (in `apps/api`). They use `college_portal_test` and refuse to run on any other database:

  ```
  npx vitest run
  ```

## Status

Built and covered by automated tests (248 unit tests and 60 integration tests):

- Sign up, email verification, login, refresh token rotation with reuse detection, logout, password reset
- Admin role management with last-Admin protection, user deactivation
- The `can()` permission helper

Built and tested by hand with API calls:

- Events, faculty approval and the event team
- Registration and the waitlist
- Attendance (rotating QR, volunteer scan, CSV with a check report, manual)
- Certificates, PDF with QR, public check page, revoke and reissue, feedback gate

Built, browser testing in progress:

- The frontend screens for events, approvals, attendance, certificates, feedback, the public check page and the Admin page

Planned, not built yet:

- Excel (XLSX) import for attendance (CSV is built)
- A background job queue (pg-boss). Certificate PDFs are currently made inside the API after the response
- Certificate templates and logos (one built-in design is used)
- Email and in-app notifications (only a waitlist notice row is saved)
- Activity point totals per student and analytics
- QR codes that a phone camera can open (the links use `localhost`)
- Dockerfiles and a full security review

## Security notes

- The access token is kept in memory only. The refresh token is an httpOnly cookie and is stored hashed.
- Passwords use Argon2id.
- Logs hide authorization headers, cookies, passwords and tokens.
- Check-in codes are signed and short-lived. A repeated scan does nothing.
- CSV cells that start with `=`, `+`, `-` or `@` are rejected.
- Dependency vulnerabilities (`npm audit`) will be reviewed before the final release.