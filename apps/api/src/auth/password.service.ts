import { Injectable } from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';
import { AppConfigService } from '../config/app-config.service.js';

const PRODUCTION_OPTIONS = {
  type: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

const TEST_OPTIONS = {
  type: argon2id,
  memoryCost: 8_192,
  timeCost: 1,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordService {
  private dummy: Promise<string> | undefined;

  constructor(private readonly config: AppConfigService) {}

  hash(password: string): Promise<string> {
    return hash(password, this.options());
  }

  async verify(
    passwordHash: string | null,
    password: string,
  ): Promise<boolean> {
    try {
      const matches = await verify(
        passwordHash ?? (await this.dummyHash()),
        password,
      );
      return passwordHash !== null && matches;
    } catch {
      return false;
    }
  }

  private dummyHash(): Promise<string> {
    this.dummy ??= hash('not-a-registered-password', this.options());
    return this.dummy;
  }

  private options() {
    return this.config.nodeEnv === 'test' ? TEST_OPTIONS : PRODUCTION_OPTIONS;
  }
}
