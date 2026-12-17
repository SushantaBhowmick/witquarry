import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppConfigService } from './config/app-config.service.js';
import { AppLogger } from './common/logging.js';
import { bindRequestContext } from './common/request-context.js';
import { setupSwagger } from './swagger.js';

const JSON_BODY_LIMIT = '100kb';

type ExpressLike = {
  set(setting: string, value: unknown): void;
};

export function configureApp(app: NestExpressApplication): void {
  const config = app.get(AppConfigService);
  app.useLogger(app.get(AppLogger));
  app.setGlobalPrefix('api/v1');

  const server = app.getHttpAdapter().getInstance() as ExpressLike;
  server.set('trust proxy', false);

  app.use(bindRequestContext);
  app.use((request: Request, response: Response, next: NextFunction) => {
    const url = request.originalUrl ?? request.url;
    if (url.startsWith('/api/v1/auth')) {
      response.setHeader('Cache-Control', 'private, no-store');
      response.setHeader('Pragma', 'no-cache');
    }
    next();
  });
  app.use(
    helmet(config.swaggerEnabled ? { contentSecurityPolicy: false } : {}),
  );
  app.enableCors({
    origin: config.webOrigin,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Accept', 'Content-Type', 'X-Request-Id', 'X-CSRF-Token'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.useBodyParser('urlencoded', { extended: true, limit: JSON_BODY_LIMIT });

  if (config.swaggerEnabled) {
    setupSwagger(app);
  }
}
