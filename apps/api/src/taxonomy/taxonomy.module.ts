import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MediaModule } from '../media/media.module.js';
import { CategoryService } from './category.service.js';
import { TagService } from './tag.service.js';
import { TaxonomyController } from './taxonomy.controller.js';

/** Editorial categories and content tags. Topics (interests) live in ProfilesModule. */
@Module({
  imports: [AuthModule, MediaModule],
  controllers: [TaxonomyController],
  providers: [CategoryService, TagService],
  exports: [CategoryService, TagService],
})
export class TaxonomyModule {}
