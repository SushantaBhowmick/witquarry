import { rm } from 'node:fs/promises';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { MailerService } from '../src/auth/mailer.service.js';
import { RateLimitService } from '../src/auth/rate-limit.service.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { localStorageRoot } from '../src/storage/storage.js';
import { publishing } from './support/publishing.js';

const PUBLIC = '/api/v1/public';
const LONG = 120_000;

describe('Personalized discovery & reading history', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let flow: ReturnType<typeof publishing>;
  let guest: () => ReturnType<typeof request>;

  beforeAll(async () => {
    await rm(localStorageRoot('test'), { recursive: true, force: true });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    flow = publishing(app, 'e2e-disc-');
    guest = () => request(app.getHttpServer());
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await prisma.client.$executeRawUnsafe(
      'TRUNCATE TABLE "users", "media_assets", "tags", "categories" CASCADE',
    );
    await prisma.client.topic.deleteMany({ where: { slug: { startsWith: 'e2e-disc-' } } });
    app.get(MailerService).captured.length = 0;
    app.get(RateLimitService).reset();
  });

  it(
    'rejects unauthenticated requests to all discovery and reading-history endpoints',
    async () => {
      await guest().get('/api/v1/me/feed/for-you').expect(401);
      await guest().get('/api/v1/me/feed/following').expect(401);
      await guest().get('/api/v1/me/reading-history').expect(401);
      await guest().get('/api/v1/me/reading-progress').expect(401);
      await guest().delete('/api/v1/me/reading-history').expect(401);
    },
    LONG,
  );

  it(
    'ranks For You by followed authors & interests, respects dislikes and personalization toggle, and serves Following feed',
    async () => {
      const fixture = await flow.taxonomy();
      const writerA = await flow.author('disc-a@example.com', 'disc-a');
      const writerB = await flow.author('disc-b@example.com', 'disc-b');
      const desk = await flow.staff('disc-desk@example.com');
      const reader = await flow.member('disc-reader@example.com');

      const articleA = await flow.publishNew(writerA, desk, fixture, 'disc-article-a');
      const articleB = await flow.publishNew(writerB, desk, fixture, 'disc-article-b');
      const authorAId = (await guest().get(`${PUBLIC}/authors/disc-a`).expect(200)).body.data
        .id as string;

      // Before following anyone, Following feed is empty.
      const emptyFollow = await reader.get('/api/v1/me/feed/following').expect(200);
      expect(emptyFollow.headers['cache-control']).toContain('no-store');
      expect(emptyFollow.body.data.items).toEqual([]);
      expect(emptyFollow.body.data.followingCount).toBe(0);

      // Follow writerA -> Following feed returns only writerA's article.
      expect((await flow.mutate(reader, 'put', `/api/v1/authors/${authorAId}/follow`)).status).toBe(200);
      const followFeed = await reader.get('/api/v1/me/feed/following').expect(200);
      expect(followFeed.body.data.followingCount).toBe(1);
      expect(followFeed.body.data.items.map((i: { id: string }) => i.id)).toEqual([articleA]);

      // For You ranks followed author A ahead of B.
      const forYou = await reader.get('/api/v1/me/feed/for-you').expect(200);
      expect(forYou.headers['cache-control']).toContain('no-store');
      expect(forYou.body.data.personalized).toBe(true);
      expect(forYou.body.data.usingDefaults).toBe(true);
      expect(forYou.body.data.items[0].id).toBe(articleA);

      // Disliking articleA pushes it below articleB.
      expect(
        (await flow.mutate(reader, 'put', `/api/v1/articles/${articleA}/reaction`, { type: 'DISLIKE' }))
          .status,
      ).toBe(200);
      const afterDislike = await reader.get('/api/v1/me/feed/for-you').expect(200);
      expect(afterDislike.body.data.items[0].id).toBe(articleB);

      // Turning personalization off falls back to Latest order with personalized: false.
      expect(
        (await flow.mutate(reader, 'patch', '/api/v1/me/preferences', { personalizationEnabled: false }))
          .status,
      ).toBe(200);
      const nonPers = await reader.get('/api/v1/me/feed/for-you').expect(200);
      expect(nonPers.body.data.personalized).toBe(false);
    },
    LONG,
  );

  it(
    'enforces opt-in reading history, validates revision & percent, handles completion, unpublish, clear race, and user isolation',
    async () => {
      const fixture = await flow.taxonomy();
      const writer = await flow.author('hist-writer@example.com', 'hist-writer');
      const desk = await flow.staff('hist-desk@example.com');
      const readerA = await flow.member('hist-reader-a@example.com');
      const readerB = await flow.member('hist-reader-b@example.com');

      const articleId = await flow.publishNew(writer, desk, fixture, 'hist-article');
      const detail = (await guest().get(`${PUBLIC}/articles/hist-article`).expect(200)).body.data;
      const publishedRevisionId = detail.publishedRevisionId as string;
      expect(publishedRevisionId).toBeTruthy();

      // Default: readingHistoryEnabled is false -> progress is not stored.
      const defaultPrefs = await readerA.get('/api/v1/me/preferences').expect(200);
      expect(defaultPrefs.body.data.readingHistoryEnabled).toBe(false);
      expect(defaultPrefs.body.data.historyPersonalizationEnabled).toBe(false);

      const skipped = await flow.mutate(readerA, 'put', `/api/v1/me/articles/${articleId}/reading-progress`, {
        publishedRevisionId,
        progressPercent: 40,
      });
      expect(skipped.status).toBe(200);
      expect(skipped.body.data.recorded).toBe(false);
      expect(skipped.body.data.reason).toBe('HISTORY_DISABLED');

      // Enable reading history (keep historyPersonalizationEnabled false to verify separation).
      const enabledPrefs = await flow.mutate(readerA, 'patch', '/api/v1/me/preferences', {
        readingHistoryEnabled: true,
      });
      expect(enabledPrefs.status).toBe(200);
      expect(enabledPrefs.body.data.readingHistoryEnabled).toBe(true);
      expect(enabledPrefs.body.data.historyPersonalizationEnabled).toBe(false);

      // Invalid progressPercent -> 400; wrong revision -> 409.
      expect(
        (
          await flow.mutate(readerA, 'put', `/api/v1/me/articles/${articleId}/reading-progress`, {
            publishedRevisionId,
            progressPercent: 150,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await flow.mutate(readerA, 'put', `/api/v1/me/articles/${articleId}/reading-progress`, {
            publishedRevisionId: '00000000-0000-4000-8000-000000000000',
            progressPercent: 40,
          })
        ).status,
      ).toBe(409);

      // Save 45% progress -> appears in Continue Reading & Reading History for readerA only.
      const sessionBeforeClear = new Date().toISOString();
      const saved = await flow.mutate(readerA, 'put', `/api/v1/me/articles/${articleId}/reading-progress`, {
        publishedRevisionId,
        progressPercent: 45,
        sessionStartedAt: sessionBeforeClear,
      });
      expect(saved.status).toBe(200);
      expect(saved.body.data.recorded).toBe(true);
      expect(saved.body.data.progressPercent).toBe(45);
      expect(saved.body.data.completedAt).toBeNull();

      const contA = await readerA.get('/api/v1/me/reading-progress').expect(200);
      expect(contA.body.data).toHaveLength(1);
      expect(contA.body.data[0].progressPercent).toBe(45);

      const contB = await readerB.get('/api/v1/me/reading-progress').expect(200);
      expect(contB.body.data).toHaveLength(0);

      // Reach 96% -> marked completed, leaves Continue Reading, stays in Reading History.
      const completed = await flow.mutate(
        readerA,
        'put',
        `/api/v1/me/articles/${articleId}/reading-progress`,
        {
          publishedRevisionId,
          progressPercent: 96,
        },
      );
      expect(completed.status).toBe(200);
      expect(completed.body.data.completedAt).toBeTruthy();

      const contAfterComplete = await readerA.get('/api/v1/me/reading-progress').expect(200);
      expect(contAfterComplete.body.data).toHaveLength(0);

      const histAfterComplete = await readerA.get('/api/v1/me/reading-history').expect(200);
      expect(histAfterComplete.body.data).toHaveLength(1);
      expect(histAfterComplete.body.data[0].completedAt).toBeTruthy();

      // Clear all history -> removes entries and rejects stale writes from before clear.
      expect((await flow.mutate(readerA, 'delete', '/api/v1/me/reading-history')).status).toBe(200);
      const histAfterClear = await readerA.get('/api/v1/me/reading-history').expect(200);
      expect(histAfterClear.body.data).toHaveLength(0);

      const staleWrite = await flow.mutate(
        readerA,
        'put',
        `/api/v1/me/articles/${articleId}/reading-progress`,
        {
          publishedRevisionId,
          progressPercent: 50,
          sessionStartedAt: sessionBeforeClear,
        },
      );
      expect(staleWrite.status).toBe(200);
      expect(staleWrite.body.data.recorded).toBe(false);
      expect(staleWrite.body.data.reason).toBe('STALE_AFTER_CLEAR');

      const missingSession = await flow.mutate(
        readerA,
        'put',
        `/api/v1/me/articles/${articleId}/reading-progress`,
        {
          publishedRevisionId,
          progressPercent: 50,
        },
      );
      expect(missingSession.status).toBe(200);
      expect(missingSession.body.data.recorded).toBe(false);
      expect(missingSession.body.data.reason).toBe('STALE_AFTER_CLEAR');

      // New session after clear records again, and unpublishing makes history show unavailable: true.
      const freshSession = new Date(Date.now() + 1000).toISOString();
      expect(
        (
          await flow.mutate(readerA, 'put', `/api/v1/me/articles/${articleId}/reading-progress`, {
            publishedRevisionId,
            progressPercent: 30,
            sessionStartedAt: freshSession,
          })
        ).status,
      ).toBe(200);

      await prisma.client.articleLocale.updateMany({
        where: { articleId },
        data: { workflowState: 'DRAFT', publishedRevisionId: null },
      });

      const histUnpublished = await readerA.get('/api/v1/me/reading-history').expect(200);
      expect(histUnpublished.body.data).toHaveLength(1);
      expect(histUnpublished.body.data[0].unavailable).toBe(true);
      expect(histUnpublished.body.data[0].article).toBeNull();

      // Single-entry delete still works on unavailable articles.
      expect(
        (await flow.mutate(readerA, 'delete', `/api/v1/me/reading-history/${articleId}`)).status,
      ).toBe(200);
      const histFinal = await readerA.get('/api/v1/me/reading-history').expect(200);
      expect(histFinal.body.data).toHaveLength(0);
    },
    LONG,
  );
});
