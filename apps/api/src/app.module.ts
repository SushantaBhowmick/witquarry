import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ApiExceptionFilter } from './common/api-exception.filter.js';
import { HttpLoggingInterceptor } from './common/http-logging.interceptor.js';
import { LoggingModule } from './common/logging.module.js';
import { ResponseInterceptor } from './common/response.js';
import { createValidationPipe } from './common/validation.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { ArticlesModule } from './articles/articles.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CommentsModule } from './comments/comments.module.js';
import { DiscoveryModule } from './discovery/discovery.module.js';
import { EditorialModule } from './editorial/editorial.module.js';
import { EngagementModule } from './engagement/engagement.module.js';
import { MediaModule } from './media/media.module.js';
import { ProfilesModule } from './profiles.module.js';
import { PublicModule } from './public/public.module.js';
import { SearchModule } from './search/search.module.js';
import { TaxonomyModule } from './taxonomy/taxonomy.module.js';

@Module({
  imports: [
    LoggingModule,
    DatabaseModule,
    HealthModule,
    AuthModule,
    MediaModule,
    ProfilesModule,
    TaxonomyModule,
    ArticlesModule,
    EditorialModule,
    PublicModule,
    EngagementModule,
    CommentsModule,
    DiscoveryModule,
    AnalyticsModule,
    SearchModule,
  ],
  providers: [
    {
      provide: APP_PIPE,
      useFactory: () => createValidationPipe(),
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: HttpLoggingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: ApiExceptionFilter,
    },
  ],
})
export class AppModule {}
