import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AdminSearchController } from './admin-search.controller.js';
import { SearchDictionaryService } from './search-dictionary.service.js';

@Module({
  imports: [AuthModule, AnalyticsModule],
  controllers: [AdminSearchController],
  providers: [SearchDictionaryService],
  exports: [SearchDictionaryService],
})
export class SearchModule {}
