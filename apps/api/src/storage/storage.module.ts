import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/app-config.module.js';
import { AppConfigService } from '../config/app-config.service.js';
import { createStorage } from './storage.js';

export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE');

/** One storage client per process, chosen by STORAGE_DRIVER. */
@Module({
  imports: [AppConfigModule],
  providers: [
    {
      provide: OBJECT_STORAGE,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) =>
        createStorage({ nodeEnv: config.nodeEnv, storageDriver: config.storageDriver, r2: config.r2 }),
    },
  ],
  exports: [OBJECT_STORAGE],
})
export class StorageModule {}
