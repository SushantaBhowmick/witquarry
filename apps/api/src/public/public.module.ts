import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PublicContentService } from './public-content.service.js';
import { PublicController } from './public.controller.js';
import { PublicSearchService } from './public-search.service.js';

/** Anonymous reader APIs. Public images are served by the media module under /public/media. */
@Module({
  imports: [AuthModule],
  controllers: [PublicController],
  providers: [PublicContentService, PublicSearchService],
  exports: [PublicContentService],
})
export class PublicModule {}
