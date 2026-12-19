import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { AuthModule } from '../auth/auth.module.js';
import { AppConfigModule } from '../config/app-config.module.js';
import { AppConfigService } from '../config/app-config.service.js';
import { StorageModule } from '../storage/storage.module.js';
import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';

/** Multipart parsing is registered here only; every other route stays JSON-only. */
@Module({
  imports: [
    AppConfigModule,
    AuthModule,
    StorageModule,
    MulterModule.registerAsync({
      imports: [AppConfigModule],
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        // No `dest`: multer keeps the file in memory, capped by fileSize while streaming.
        limits: { fileSize: config.mediaMaxUploadBytes, files: 1, fields: 0, parts: 1 },
      }),
    }),
  ],
  controllers: [MediaController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
