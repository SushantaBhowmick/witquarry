import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/test-database.js';

const jwtSecret = 'test-only-jwt-secret-not-for-production-use';
const mfaEncryptionKey = Buffer.alloc(32, 9).toString('base64');

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/google.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    pool: 'threads',
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl(),
      JWT_SECRET: jwtSecret,
      MFA_ENCRYPTION_KEY: mfaEncryptionKey,
      WEB_ORIGIN: 'http://localhost:3000',
      GOOGLE_AUTH_ENABLED: 'true',
      GOOGLE_CLIENT_ID: 'test-google-client',
      GOOGLE_CLIENT_SECRET: 'test-google-secret',
      GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/v1/auth/google/callback',
      AUTH_LOGIN_LIMIT: '20',
      AUTH_REGISTER_LIMIT: '40',
      AUTH_RECOVERY_LIMIT: '40',
      AUTH_MFA_LIMIT: '20',
    },
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
});
