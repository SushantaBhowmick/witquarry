import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnv, LogLevel, NodeEnvironment } from './env.js';

export type SessionCookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
};

@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  get nodeEnv(): NodeEnvironment {
    return this.config.get('nodeEnv', { infer: true });
  }

  get port(): number {
    return this.config.get('port', { infer: true });
  }

  get webOrigin(): string {
    return this.config.get('webOrigin', { infer: true });
  }

  get databaseUrl(): string {
    return this.config.get('databaseUrl', { infer: true });
  }

  get logLevel(): LogLevel {
    return this.config.get('logLevel', { infer: true });
  }

  get swaggerEnabled(): boolean {
    return this.nodeEnv === 'development';
  }

  /**
   * Reserved for the future first-party session cookie.
   * Authentication is not active in this foundation.
   */
  get cookie(): SessionCookieOptions {
    return {
      httpOnly: true,
      secure: this.nodeEnv === 'production',
      sameSite: 'lax',
      path: '/',
    };
  }
}
