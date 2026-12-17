import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AppLogger } from '../common/logging.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { seedAccessCatalog } from './catalog.js';

@Injectable()
export class CatalogService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly logger: AppLogger,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await seedAccessCatalog(this.prisma.client);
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
}
