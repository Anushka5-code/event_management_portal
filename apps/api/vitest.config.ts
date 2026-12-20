import { defineConfig } from 'vitest/config';
import { parse } from 'dotenv';
import fs from 'fs';
import path from 'path';

// Read the dev DATABASE_URL from apps/api/.env and switch the database name to the test one.
const envFile = path.resolve(__dirname, '.env');
const devEnv = fs.existsSync(envFile) ? parse(fs.readFileSync(envFile)) : {};
const baseUrl = devEnv.DATABASE_URL ?? '';
const testUrl = baseUrl.replace(/\/[^/?]+(\?|$)/, '/college_portal_test$1');

if (!testUrl || !/\/[^/?]+_test(\?|$)/.test(testUrl)) {
  throw new Error('Test DATABASE_URL could not be built. Check DATABASE_URL in apps/api/.env.');
}

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['src/tests/setup.ts'],
    testTimeout: 30000,
    include: ['src/tests/**/*.test.ts'],
    // One test file at a time, because all files share one database.
    fileParallelism: false,
    env: {
      DATABASE_URL: testUrl,
      JWT_ACCESS_SECRET: 'test-secret-for-vitest-must-be-at-least-32-chars',
      ACCESS_TOKEN_EXPIRY: '15m',
      REFRESH_TOKEN_EXPIRY_DAYS: '7',
      COLLEGE_EMAIL_DOMAIN: 'test.edu',
      FRONTEND_URL: 'http://localhost:5173',
      PORT: '3001',
      SMTP_HOST: 'localhost',
      SMTP_PORT: '1025',
      SMTP_FROM: 'noreply@test.edu',
      NODE_ENV: 'test',
    },
  },
});