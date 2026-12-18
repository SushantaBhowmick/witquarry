import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AppLogger } from '../common/logging.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { PERMISSIONS, ROLE_KEYS, seedAccessCatalog } from './catalog.js';
import { authError } from './http.js';

@Injectable()
export class CatalogService implements OnModuleInit {
  private ready = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly logger: AppLogger,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.seed();
    } catch (error) {
      this.logger.error('Role catalog was not seeded', {
        errorName: error instanceof Error ? error.name : 'Error',
        context: 'CatalogService',
      });
      if (this.config.nodeEnv === 'test') {
        throw error;
      }
    }
  }

  isReady(): boolean {
    return this.ready;
  }

  async ensureReady(): Promise<void> {
    if (this.ready) {
      return;
    }

    try {
      await this.seed();
    } catch {
      throw authError(
        503,
        'SERVICE_UNAVAILABLE',
        'Authorization catalog is not ready',
      );
    }

    if (!this.ready) {
      throw authError(
        503,
        'SERVICE_UNAVAILABLE',
        'Authorization catalog is not ready',
      );
    }
  }

  private async seed(): Promise<void> {
    await seedAccessCatalog(this.prisma.client);
    const [permissionCount, roleCount] = await Promise.all([
      this.prisma.client.permission.count(),
      this.prisma.client.role.count(),
    ]);
    this.ready =
      permissionCount >= PERMISSIONS.length && roleCount >= ROLE_KEYS.length;
    if (!this.ready) {
      throw new Error('Role catalog seed completed without required rows');
    }
  }
}
