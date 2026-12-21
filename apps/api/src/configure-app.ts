import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppConfigService } from './config/app-config.service.js';
import { AppLogger } from './common/logging.js';
import { bindRequestContext } from './common/request-context.js';
import { setupSwagger } from './swagger.js';

const JSON_BODY_LIMIT = '100kb';
/** Article drafts carry a full rich-text document; the service enforces the real content limits. */
const ARTICLE_BODY_LIMIT = '1mb';
const ARTICLE_ROUTES = '/api/v1/creator/articles';
/**
 * Private responses: every media read needs a session, admin responses carry unpublished
 * drafts and staff notes, and account, author and engagement responses are per reader, so no
 * browser or proxy may keep a copy, including error responses.
 */
const NO_STORE_ROUTES = [
  '/api/v1/auth',
  '/api/v1/creator',
  '/api/v1/media',
  '/api/v1/admin',
  '/api/v1/me',
  '/api/v1/authors',
  '/api/v1/articles',
  '/api/v1/topics',
  '/api/v1/analytics',
];
/**
 * Anonymous reads hold no personal data, but nothing purges a cached copy when an article is
 * unpublished yet, so none is kept. Public media sets its own revalidating policy.
 */
const PUBLIC_ROUTES = '/api/v1/public';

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
    if (NO_STORE_ROUTES.some((prefix) => url.startsWith(prefix))) {
      response.setHeader('Cache-Control', 'private, no-store');
      response.setHeader('Pragma', 'no-cache');
    } else if (url.startsWith(PUBLIC_ROUTES)) {
      response.setHeader('Cache-Control', 'no-store');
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
  // The first parser to accept a request reads its body; later parsers skip it.
  app.useBodyParser('json', {
    limit: ARTICLE_BODY_LIMIT,
    type: (request) => {
      const req = request as Request;
      return (req.originalUrl ?? req.url).startsWith(ARTICLE_ROUTES) && Boolean(req.is('application/json'));
    },
  });
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.useBodyParser('urlencoded', { extended: true, limit: JSON_BODY_LIMIT });

  if (config.swaggerEnabled) {
    setupSwagger(app);
  }
}
