import { validateEnv } from './env.js';

const databaseUrl = 'postgresql://app:local-password@127.0.0.1:5432/witquarry';
const jwtSecret = 'local-test-jwt-secret-with-enough-length';
const mfaEncryptionKey = Buffer.alloc(32, 3).toString('base64');

function withSecrets(
  source: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    JWT_SECRET: jwtSecret,
    MFA_ENCRYPTION_KEY: mfaEncryptionKey,
    ...source,
  };
}

describe('validateEnv', () => {
  it('applies local defaults and keeps the database URL', () => {
    expect(validateEnv(withSecrets({ DATABASE_URL: databaseUrl }))).toEqual({
      nodeEnv: 'development',
      port: 4000,
      webOrigin: 'http://localhost:3000',
      databaseUrl,
      logLevel: 'debug',
      jwtSecret,
      jwtIssuer: 'witquarry',
      jwtAudience: 'witquarry-api',
      accessTtlSeconds: 600,
      memberIdleSeconds: 7 * 24 * 60 * 60,
      memberAbsoluteSeconds: 30 * 24 * 60 * 60,
      staffIdleSeconds: 12 * 60 * 60,
      staffAbsoluteSeconds: 24 * 60 * 60,
      mfaEncryptionKey,
      googleAuthEnabled: false,
      googleClientId: null,
      googleClientSecret: null,
      googleRedirectUri: null,
      smtpHost: null,
      smtpPort: 587,
      smtpUser: null,
      smtpPassword: null,
      smtpFrom: null,
      emailLinkOrigin: 'http://localhost:3000',
      authLoginLimit: 10,
      authLoginWindowSeconds: 900,
      authRegisterLimit: 5,
      authRegisterWindowSeconds: 3600,
      authRecoveryLimit: 5,
      authRecoveryWindowSeconds: 3600,
      authMfaLimit: 8,
      authMfaWindowSeconds: 900,
    });
  });

  it('accepts explicit development settings', () => {
    expect(
      validateEnv(
        withSecrets({
          NODE_ENV: 'test',
          PORT: '4100',
          WEB_ORIGIN: 'http://localhost:3000',
          DATABASE_URL: databaseUrl,
          LOG_LEVEL: 'warn',
        }),
      ),
    ).toMatchObject({
      nodeEnv: 'test',
      port: 4100,
      webOrigin: 'http://localhost:3000',
      logLevel: 'warn',
    });
  });

  it('fails clearly without echoing secrets', () => {
    const secret = 'super-secret-password';

    expect(() =>
      validateEnv({
        DATABASE_URL: `postgresql://app:${secret}@127.0.0.1:5432/witquarry extra`,
        PORT: 'nope',
        WEB_ORIGIN: '*',
        LOG_LEVEL: 'verbose',
        JWT_SECRET: 'short',
        MFA_ENCRYPTION_KEY: secret,
      }),
    ).toThrow(Error);

    try {
      validateEnv({
        DATABASE_URL: `postgresql://app:${secret}@127.0.0.1:5432/witquarry extra`,
        PORT: 'nope',
        WEB_ORIGIN: '*',
        LOG_LEVEL: 'verbose',
        JWT_SECRET: 'short',
        MFA_ENCRYPTION_KEY: secret,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      expect(message).toContain(
        'DATABASE_URL must be a PostgreSQL connection URL',
      );
      expect(message).toContain('PORT must be an integer');
      expect(message).toContain(
        'WEB_ORIGIN must be one explicit http(s) origin',
      );
      expect(message).toContain(
        'LOG_LEVEL must be debug, info, warn, or error',
      );
      expect(message).toContain('JWT_SECRET must be set');
      expect(message).toContain('MFA_ENCRYPTION_KEY must be 32 bytes of base64');
      expect(message).not.toContain(secret);
    }
  });

  it('requires an explicit origin in production', () => {
    expect(() =>
      validateEnv(
        withSecrets({
          NODE_ENV: 'production',
          DATABASE_URL: databaseUrl,
        }),
      ),
    ).toThrow(/WEB_ORIGIN is required in production/);
  });

  it('requires Google and SMTP settings only when they apply', () => {
    expect(() =>
      validateEnv(
        withSecrets({
          DATABASE_URL: databaseUrl,
          GOOGLE_AUTH_ENABLED: 'true',
        }),
      ),
    ).toThrow(/GOOGLE_CLIENT_ID is required/);

    expect(
      validateEnv(
        withSecrets({
          NODE_ENV: 'production',
          DATABASE_URL: databaseUrl,
          WEB_ORIGIN: 'https://witquarry.example',
          SMTP_HOST: 'smtp.example.com',
          SMTP_FROM: 'Witquarry <no-reply@witquarry.example>',
          GOOGLE_AUTH_ENABLED: 'false',
        }),
      ).googleAuthEnabled,
    ).toBe(false);
  });
});
