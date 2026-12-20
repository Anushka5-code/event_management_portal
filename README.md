# College Event & Certificate Portal

A web portal for managing college events and issuing digital certificates with QR verification.

Status: Phase 1 (foundation) is built. It has authentication, admin role management, and the frontend shell. Events, registrations, attendance and certificates come in later phases.

## What you need

- Node.js 20 or newer
- PostgreSQL 17 (running on your computer)
- Mailpit (catches the emails in development)

Docker is not used.

## Project folders

- `apps/api`: backend (Express, Prisma, PostgreSQL)
- `apps/web`: frontend (React, Vite, Tailwind)
- `packages/shared`: shared types, Zod schemas, and the `can()` permission helper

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

6. Add sample users (run in `apps/api`). The seed only runs in development:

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

## Tests

- Shared unit tests (from the project root):

  ```
  npm test --workspace packages/shared
  ```

- API integration tests (in `apps/api`). They use `college_portal_test` and refuse to run on any other database:

  ```
  npx vitest run
  ```

## Security notes

- The access token is kept in memory only. The refresh token is an httpOnly cookie and is stored hashed.
- Passwords use Argon2id.
- Logs hide authorization headers, cookies, passwords and tokens.
- Dependency vulnerabilities (`npm audit`) will be reviewed in Phase 6.