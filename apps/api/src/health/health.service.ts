import { Injectable } from '@nestjs/common';
import { AppLogger } from '../common/logging.js';
import { withTimeout } from '../common/timing.js';
import { PrismaService } from '../database/prisma.service.js';

const READY_TIMEOUT_MS = 1_500;

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLogger,
  ) {}

  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  async isReady(): Promise<boolean> {
    try {
      await withTimeout(
        this.prisma.client.$queryRaw`SELECT 1`,
        READY_TIMEOUT_MS,
      );
      return true;
    } catch (error) {
      this.logger.error('Readiness check failed', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorCode: 'SERVICE_UNAVAILABLE',
      });
      return false;
    }
  }
}
