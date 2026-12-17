import { ConfigService } from '@nestjs/config';
import { AppConfigService } from './app-config.service.js';
import type { AppEnv } from './env.js';

describe('AppConfigService', () => {
  it('prepares a secure cookie and disables Swagger in production', () => {
    const values = {
      nodeEnv: 'production',
      port: 4000,
      webOrigin: 'https://witquarry.example',
      databaseUrl: 'postgresql://app:local-password@127.0.0.1:5432/witquarry',
      logLevel: 'info',
    } as AppEnv;
    const service = new AppConfigService({
      get: (key: keyof AppEnv) => values[key],
    } as ConfigService<AppEnv, true>);

    expect(service.swaggerEnabled).toBe(false);
    expect(service.cookie).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
  });
});
