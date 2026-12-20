import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/app-config.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AuthorAdminController } from './authors/author-admin.controller.js';
import { AuthorAdminService } from './authors/author-admin.service.js';
import { AuthorController } from './authors/author.controller.js';
import { AuthorService } from './authors/author.service.js';
import { MediaModule } from './media/media.module.js';
import { ReaderPreferenceController } from './readers/reader-preference.controller.js';
import { ReaderPreferenceService } from './readers/reader-preference.service.js';
import { TopicController } from './topics/topic.controller.js';
import { TopicService } from './topics/topic.service.js';

/** Topic catalog, reader preferences and author onboarding/administration. */
@Module({
  imports: [AppConfigModule, AuthModule, MediaModule],
  controllers: [
    TopicController,
    ReaderPreferenceController,
    AuthorController,
    AuthorAdminController,
  ],
  providers: [TopicService, ReaderPreferenceService, AuthorService, AuthorAdminService],
  exports: [TopicService],
})
export class ProfilesModule {}
