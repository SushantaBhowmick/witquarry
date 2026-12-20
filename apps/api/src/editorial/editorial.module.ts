import { Module } from '@nestjs/common';
import { ArticlesModule } from '../articles/articles.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AdminEditorialController } from './admin-editorial.controller.js';
import { CreatorEditorialController } from './creator-editorial.controller.js';
import { EditorialReviewService } from './editorial-review.service.js';
import { EditorialService } from './editorial.service.js';
import { PublishedArticleService } from './published-article.service.js';

/** Submission, review decisions and publication of article revisions. */
@Module({
  imports: [AuthModule, ArticlesModule],
  controllers: [CreatorEditorialController, AdminEditorialController],
  providers: [EditorialService, EditorialReviewService, PublishedArticleService],
  exports: [PublishedArticleService],
})
export class EditorialModule {}
