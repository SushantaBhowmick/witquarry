import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/test-database.js';

const jwtSecret = 'test-only-jwt-secret-not-for-production-use';
const mfaEncryptionKey = Buffer.alloc(32, 9).toString('base64');

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    exclude: ['test/google.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // Forked workers intermittently exit without an error on Windows; threads are stable.
    pool: 'threads',
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl(),
      JWT_SECRET: jwtSecret,
      MFA_ENCRYPTION_KEY: mfaEncryptionKey,
      WEB_ORIGIN: 'http://localhost:3000',
      GOOGLE_AUTH_ENABLED: 'false',
      AUTH_LOGIN_LIMIT: '20',
      AUTH_REGISTER_LIMIT: '40',
      AUTH_RECOVERY_LIMIT: '40',
      AUTH_MFA_LIMIT: '20',
      ARTICLE_REVISION_LIMIT: '5',
    },
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
});
