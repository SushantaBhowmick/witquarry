import { validateEnv } from './env.js';

const databaseUrl = 'postgresql://app:local-password@127.0.0.1:5432/witquarry';

describe('validateEnv', () => {
  it('applies local defaults and keeps the database URL', () => {
    expect(validateEnv({ DATABASE_URL: databaseUrl })).toEqual({
      nodeEnv: 'development',
      port: 4000,
      webOrigin: 'http://localhost:3000',
      databaseUrl,
      logLevel: 'debug',
    });
  });

  it('accepts explicit development settings', () => {
    expect(
      validateEnv({
        NODE_ENV: 'test',
        PORT: '4100',
        WEB_ORIGIN: 'http://localhost:3000',
        DATABASE_URL: databaseUrl,
        LOG_LEVEL: 'warn',
      }),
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
      }),
    ).toThrow(Error);

    try {
      validateEnv({
        DATABASE_URL: `postgresql://app:${secret}@127.0.0.1:5432/witquarry extra`,
        PORT: 'nope',
        WEB_ORIGIN: '*',
        LOG_LEVEL: 'verbose',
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
      expect(message).not.toContain(secret);
    }
  });

  it('requires an explicit origin in production', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: databaseUrl,
      }),
    ).toThrow(/WEB_ORIGIN is required in production/);
  });
});
