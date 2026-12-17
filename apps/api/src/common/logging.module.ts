import { Global, Module } from '@nestjs/common';
import { AppConfigModule } from '../config/app-config.module.js';
import { AppLogger } from './logging.js';

@Global()
@Module({
  imports: [AppConfigModule],
  providers: [AppLogger],
  exports: [AppLogger],
})
export class LoggingModule {}
