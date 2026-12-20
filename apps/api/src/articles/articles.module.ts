import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/app-config.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { MediaModule } from '../media/media.module.js';
import { ProfilesModule } from '../profiles.module.js';
import { TaxonomyModule } from '../taxonomy/taxonomy.module.js';
import { ArticleController } from './article.controller.js';
import { ArticleRevisionService } from './article-revision.service.js';
import { ArticleService } from './article.service.js';

/** Private article drafting: drafts, versions and previews. Editorial review builds on the revisions. */
@Module({
  imports: [AppConfigModule, AuthModule, MediaModule, TaxonomyModule, ProfilesModule],
  controllers: [ArticleController],
  providers: [ArticleService, ArticleRevisionService],
  exports: [ArticleRevisionService],
})
export class ArticlesModule {}
