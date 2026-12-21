import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AppConfigModule } from '../config/app-config.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { AdminAnalyticsController } from './admin-analytics.controller.js';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';
import { CreatorAnalyticsController } from './creator-analytics.controller.js';
import { SearchDemandService } from './search-demand.service.js';

@Module({
  imports: [DatabaseModule, AuthModule, AppConfigModule],
  controllers: [AnalyticsController, AdminAnalyticsController, CreatorAnalyticsController],
  providers: [AnalyticsService, SearchDemandService],
  exports: [AnalyticsService, SearchDemandService],
})
export class AnalyticsModule {}
