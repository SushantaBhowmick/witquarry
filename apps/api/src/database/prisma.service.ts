import {
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { createPrismaClient, type PrismaClient } from '@witquarry/database';
import { AppConfigService } from '../config/app-config.service.js';
import { AppLogger } from '../common/logging.js';

const API_CONNECTION_TIMEOUT_MS = 3_000;
const API_QUERY_TIMEOUT_MS = 2_000;
const API_POOL_SIZE = 10;

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  readonly client: PrismaClient;

  constructor(
    config: AppConfigService,
    private readonly logger: AppLogger,
  ) {
    this.client = createPrismaClient(config.databaseUrl, {
      connectionTimeoutMillis: API_CONNECTION_TIMEOUT_MS,
      queryTimeoutMillis: API_QUERY_TIMEOUT_MS,
      maxConnections: API_POOL_SIZE,
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.$connect();
    } catch (error) {
      this.logger.error('Database connection was not ready at startup', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
        prismaCode: prismaCode(error),
      });
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}

function prismaCode(error: unknown): string | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }

  return undefined;
}
