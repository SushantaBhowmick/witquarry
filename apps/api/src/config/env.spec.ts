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
      mailTransport: 'capture',
      smtpHost: null,
      smtpPort: 587,
      smtpSecure: false,
      smtpRequireTls: true,
      smtpUser: null,
      smtpPassword: null,
      smtpFrom: null,
      mailDevAllowedRecipients: [],
      mailCaptureFiles: false,
      emailLinkOrigin: 'http://localhost:3000',
      authLoginLimit: 10,
      authLoginWindowSeconds: 900,
      authRegisterLimit: 5,
      authRegisterWindowSeconds: 3600,
      authRecoveryLimit: 5,
      authRecoveryWindowSeconds: 3600,
      authMfaLimit: 8,
      authMfaWindowSeconds: 900,
      storageDriver: 'local',
      r2: null,
      mediaMaxUploadBytes: 5 * 1024 * 1024,
      mediaUploadLimit: 20,
      mediaUploadWindowSeconds: 3600,
      mediaUserQuotaBytes: 25 * 1024 * 1024,
      mediaTotalQuotaBytes: 5 * 1024 * 1024 * 1024,
      mediaOrphanGraceHours: 24,
      articleRevisionLimit: 50,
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

  it('validates SMTP mode without echoing credentials', () => {
    const password = 'smtp-secret-value';
    const smtp = (extra: Record<string, unknown>) =>
      withSecrets({
        DATABASE_URL: databaseUrl,
        MAIL_TRANSPORT: 'smtp',
        SMTP_HOST: 'smtp.example.com',
        SMTP_FROM: 'Witquarry <no-reply@witquarry.example>',
        SMTP_USER: 'sender@witquarry.example',
        SMTP_PASSWORD: password,
        MAIL_DEV_ALLOWED_RECIPIENTS: 'founder@witquarry.example, @team.example',
        ...extra,
      });

    expect(validateEnv(smtp({}))).toMatchObject({
      mailTransport: 'smtp',
      smtpSecure: false,
      smtpRequireTls: true,
      mailDevAllowedRecipients: ['founder@witquarry.example', '@team.example'],
    });
    expect(validateEnv(smtp({ SMTP_PORT: '465' })).smtpSecure).toBe(true);
    expect(
      validateEnv(smtp({ MAIL_DEV_ALLOWED_RECIPIENTS: ' * ' })).mailDevAllowedRecipients,
    ).toEqual(['*']);

    const failures: Array<[Record<string, unknown>, RegExp]> = [
      [{ SMTP_HOST: '' }, /SMTP_HOST is required when MAIL_TRANSPORT=smtp/],
      [{ SMTP_FROM: '' }, /SMTP_FROM is required/],
      [{ SMTP_FROM: 'not an address' }, /SMTP_FROM must be/],
      [{ SMTP_PORT: '465', SMTP_SECURE: 'false' }, /465 requires SMTP_SECURE=true/],
      [{ SMTP_REQUIRE_TLS: 'false' }, /SMTP_REQUIRE_TLS must be true/],
      [{ MAIL_DEV_ALLOWED_RECIPIENTS: '' }, /MAIL_DEV_ALLOWED_RECIPIENTS is required/],
      [{ MAIL_DEV_ALLOWED_RECIPIENTS: 'nobody' }, /must list email addresses/],
      [{ MAIL_TRANSPORT: 'sendgrid' }, /MAIL_TRANSPORT must be capture or smtp/],
      [{ MAIL_CAPTURE_FILES: 'true' }, /MAIL_CAPTURE_FILES is only allowed/],
    ];
    for (const [extra, expected] of failures) {
      try {
        validateEnv(smtp(extra));
        throw new Error('expected validation to fail');
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        expect(message).toMatch(expected);
        expect(message).not.toContain(password);
      }
    }
  });

  it('keeps capture files opt-in for development capture mode only', () => {
    const base = { DATABASE_URL: databaseUrl, MAIL_TRANSPORT: 'capture' };
    expect(validateEnv(withSecrets(base)).mailCaptureFiles).toBe(false);
    expect(
      validateEnv(withSecrets({ ...base, MAIL_CAPTURE_FILES: 'true' })).mailCaptureFiles,
    ).toBe(true);
    expect(
      validateEnv(withSecrets({ ...base, NODE_ENV: 'test', MAIL_CAPTURE_FILES: 'true' }))
        .mailCaptureFiles,
    ).toBe(false);
  });

  it('forces capture in tests and smtp in production', () => {
    expect(
      validateEnv(
        withSecrets({ NODE_ENV: 'test', DATABASE_URL: databaseUrl, MAIL_TRANSPORT: 'smtp' }),
      ).mailTransport,
    ).toBe('capture');

    expect(() =>
      validateEnv(
        withSecrets({
          NODE_ENV: 'production',
          DATABASE_URL: databaseUrl,
          WEB_ORIGIN: 'https://witquarry.example',
          MAIL_TRANSPORT: 'capture',
        }),
      ),
    ).toThrow(/MAIL_TRANSPORT must be smtp in production/);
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

  describe('object storage', () => {
    const endpoint = `https://${'a1'.repeat(16)}.r2.cloudflarestorage.com`;
    const r2 = {
      DATABASE_URL: databaseUrl,
      STORAGE_DRIVER: 'r2',
      R2_BUCKET: 'witquarry-media',
      R2_ENDPOINT: endpoint,
      R2_ACCESS_KEY_ID: 'test-access-key',
      R2_SECRET_ACCESS_KEY: 'test-secret-key',
    };

    it('reads R2 settings only when the R2 driver is selected', () => {
      expect(validateEnv(withSecrets(r2)).r2).toEqual({
        bucket: 'witquarry-media',
        region: 'auto',
        endpoint,
        accessKeyId: 'test-access-key',
        secretAccessKey: 'test-secret-key',
      });
      expect(
        validateEnv(withSecrets({ ...r2, STORAGE_DRIVER: 'local', R2_ENDPOINT: 'nonsense' })).r2,
      ).toBeNull();
    });

    it('requires every R2 credential when the driver is enabled', () => {
      expect(() =>
        validateEnv(withSecrets({ ...r2, R2_SECRET_ACCESS_KEY: '' })),
      ).toThrow(/R2_SECRET_ACCESS_KEY is required/);
    });

    it('accepts only a trusted HTTPS R2 endpoint', () => {
      for (const bad of [
        endpoint.replace('https:', 'http:'),
        'https://example.com',
        `${endpoint}/bucket`,
        endpoint.replace('https://', 'https://user:pass@'),
        'https://attacker.r2.cloudflarestorage.com.evil.test',
      ]) {
        expect(() => validateEnv(withSecrets({ ...r2, R2_ENDPOINT: bad }))).toThrow(/R2_ENDPOINT/);
      }
    });

    it('never errors with credential values', () => {
      try {
        validateEnv(withSecrets({ ...r2, R2_BUCKET: 'Bad_Bucket' }));
        throw new Error('expected a validation error');
      } catch (error) {
        expect((error as Error).message).toMatch(/R2_BUCKET/);
        expect((error as Error).message).not.toMatch(/test-secret-key|test-access-key/);
      }
    });

    it('keeps automated tests on local storage whatever the file says', () => {
      const env = validateEnv(withSecrets({ ...r2, NODE_ENV: 'test' }));
      expect(env.storageDriver).toBe('local');
      expect(env.r2).toBeNull();
    });
  });
});
