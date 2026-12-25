import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { AppConfigService } from './config/app-config.service.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  bodyParser: false,
  bufferLogs: true,
});

console.log(`working.`);

configureApp(app);
app.enableShutdownHooks();

const config = app.get(AppConfigService);
await app.listen(config.port, '127.0.0.1');
