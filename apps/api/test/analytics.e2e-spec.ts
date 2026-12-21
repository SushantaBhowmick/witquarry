import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { AnalyticsService } from '../src/analytics/analytics.service.js';
import { MailerService } from '../src/auth/mailer.service.js';
import { RateLimitService } from '../src/auth/rate-limit.service.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { publishing } from './support/publishing.js';
import { resetTestStorage } from './support/test-storage.js';
import { truncateTables } from './support/truncate.js';

const LONG = 120_000;
const ORIGIN = 'http://localhost:3000';

describe('First-party analytics & author/admin dashboards (M1.4.4)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let analytics: AnalyticsService;
  let flow: ReturnType<typeof publishing>;
  let guest: () => ReturnType<typeof request>;

  beforeAll(async () => {
    await resetTestStorage();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    analytics = app.get(AnalyticsService);
    flow = publishing(app, 'e2e-an-');
    guest = () => request(app.getHttpServer());
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await truncateTables(
      prisma,
      'TRUNCATE TABLE "analytics_events", "analytics_sessions", "analytics_daily_platform", "analytics_daily_article", "search_daily_demand", "search_demand_events", "users", "media_assets", "tags", "categories" CASCADE',
    );
    await prisma.client.topic.deleteMany({ where: { slug: { startsWith: 'e2e-an-' } } });
    app.get(MailerService).captured.length = 0;
    app.get(RateLimitService).reset();
  });

  it(
    'enforces explicit consent, withdrawal, duplicate prevention, bot filtering, attribution sanitization, untrusted geo rejection, and session inactivity',
    async () => {
      // 1. Anonymous request without consentGranted=true is rejected without creating records or cookies
      const noConsent = await guest()
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'PAGE_VIEW',
          routePath: '/en',
        })
        .expect(202);
      expect(noConsent.body.data).toMatchObject({ accepted: false, reason: 'consent_required' });
      expect(await prisma.client.analyticsEvent.count()).toBe(0);

      // 2. Bot user-agent is dropped
      const botRes = await guest()
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .set('User-Agent', 'Mozilla/5.0 (compatible; Googlebot/2.1)')
        .send({
          eventId: randomUUID(),
          eventType: 'PAGE_VIEW',
          routePath: '/en',
          consentGranted: true,
        })
        .expect(202);
      expect(botRes.body.data).toMatchObject({ accepted: false, reason: 'bot' });

      // 3. Private/admin routes are rejected with 400
      await guest()
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'PAGE_VIEW',
          routePath: '/en/admin/analytics',
          consentGranted: true,
        })
        .expect(400);

      // 4. Anonymous consented page view with referrer + untrusted cf-ipcountry header
      const anonAgent = request.agent(app.getHttpServer());
      const pvEventId = randomUUID();
      const pv1 = await anonAgent
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .set('cf-ipcountry', 'IN')
        .send({
          eventId: pvEventId,
          eventType: 'PAGE_VIEW',
          routePath: '/en?secret=token123',
          referrer: 'https://www.google.com/search?q=private+query',
          consentGranted: true,
        })
        .expect(202);
      expect(pv1.body.data).toMatchObject({ accepted: true });

      const sessions = await prisma.client.analyticsSession.findMany();
      expect(sessions).toHaveLength(1);
      expect(sessions[0]!.trafficSource).toBe('ORGANIC_SEARCH');
      expect(sessions[0]!.referrerDomain).toBe('google.com');
      expect(sessions[0]!.countryCode).toBe('UNKNOWN'); // Untrusted proxy header ignored

      const events = await prisma.client.analyticsEvent.findMany();
      expect(events).toHaveLength(1);
      expect(events[0]!.routePath).toBe('/en'); // Query string stripped

      // 5. Duplicate eventId is prevented
      const dup = await anonAgent
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: pvEventId,
          eventType: 'PAGE_VIEW',
          routePath: '/en',
          consentGranted: true,
        })
        .expect(202);
      expect(dup.body.data).toMatchObject({ accepted: false, reason: 'duplicate' });
      expect(await prisma.client.analyticsEvent.count()).toBe(1);

      // 6. Session inactivity > 30 minutes starts a new session for the same visitor
      await prisma.client.analyticsSession.update({
        where: { id: sessions[0]!.id },
        data: { lastActivityAt: new Date(Date.now() - 35 * 60 * 1000) },
      });
      await anonAgent
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'PAGE_VIEW',
          routePath: '/en/articles',
          consentGranted: true,
        })
        .expect(202);
      expect(await prisma.client.analyticsSession.count()).toBe(2);

      // 7. Signed-in user consent opt-in, withdrawal, and reading-history independence
      const reader = await flow.member('an-reader@example.com');
      const pref0 = await reader.get('/api/v1/me/analytics-preference').expect(200);
      expect(pref0.body.data.analyticsEnabled).toBe(false);

      // Pending request while signed-in user has analyticsEnabled=false is rejected
      const blocked = await reader
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'PAGE_VIEW',
          routePath: '/en',
          consentGranted: true,
        })
        .expect(202);
      expect(blocked.body.data).toMatchObject({ accepted: false, reason: 'disabled' });

      // Enable analytics -> accepted as authenticated view, readingHistoryEnabled stays false
      expect(
        (await flow.mutate(reader, 'patch', '/api/v1/me/analytics-preference', { analyticsEnabled: true })).status,
      ).toBe(200);
      const readerPrefs = await reader.get('/api/v1/me/preferences').expect(200);
      expect(readerPrefs.body.data.readingHistoryEnabled).toBe(false);

      const authPv = await reader
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'PAGE_VIEW',
          routePath: '/en',
          consentGranted: true,
        })
        .expect(202);
      expect(authPv.body.data).toMatchObject({ accepted: true });

      // Withdraw consent -> subsequent / pending requests immediately rejected
      expect(
        (await flow.mutate(reader, 'patch', '/api/v1/me/analytics-preference', { analyticsEnabled: false })).status,
      ).toBe(200);
      const afterWithdraw = await reader
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'PAGE_VIEW',
          routePath: '/en/categories',
          consentGranted: true,
        })
        .expect(202);
      expect(afterWithdraw.body.data).toMatchObject({ accepted: false, reason: 'disabled' });

      const deniedCookie = await guest()
        .post('/api/v1/analytics/consent')
        .set('Origin', ORIGIN)
        .send({ granted: false })
        .expect(200);
      expect(deniedCookie.body.data).toMatchObject({ granted: false });
      const staleGrant = await guest()
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .set('Cookie', 'wq_ac=denied')
        .send({
          eventId: randomUUID(),
          eventType: 'PAGE_VIEW',
          routePath: '/en',
          consentGranted: true,
        })
        .expect(202);
      expect(staleGrant.body.data).toMatchObject({ accepted: false, reason: 'consent_required' });
    },
    LONG,
  );

  it(
    'validates qualified reads, excludes self-reads and unpublished articles, enforces creator/admin permissions, and preserves aggregates across retention cleanup',
    async () => {
      const fixture = await flow.taxonomy();
      const authorA = await flow.author('an-author-a@example.com', 'an-author-a');
      const authorB = await flow.author('an-author-b@example.com', 'an-author-b');
      const desk = await flow.staff('an-owner@example.com');
      const reader = await flow.member('an-reader2@example.com');

      const articleA = await flow.publishNew(authorA, desk, fixture, 'an-article-a');
      const articleB = await flow.publishNew(authorB, desk, fixture, 'an-article-b');
      const pubA = (await guest().get('/api/v1/public/articles/an-article-a').expect(200)).body.data as {
        id: string;
        publishedRevisionId: string;
      };

      // Enable analytics for reader and authorA
      await flow.mutate(reader, 'patch', '/api/v1/me/analytics-preference', { analyticsEnabled: true });
      await flow.mutate(authorA, 'patch', '/api/v1/me/analytics-preference', { analyticsEnabled: true });

      // 1. Invalid qualified-read thresholds rejected (400)
      await reader
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'QUALIFIED_READ',
          routePath: '/en/articles/an-article-a',
          articleId: articleA,
          publishedRevisionId: pubA.publishedRevisionId,
          activeSeconds: 10,
          progressPercent: 80,
          consentGranted: true,
        })
        .expect(400);

      await reader
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'QUALIFIED_READ',
          routePath: '/en/articles/an-article-a',
          articleId: articleA,
          publishedRevisionId: pubA.publishedRevisionId,
          activeSeconds: 45,
          progressPercent: 20,
          consentGranted: true,
        })
        .expect(400);

      // 2. Author self-read excluded from QUALIFIED_READ
      const selfRead = await authorA
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'QUALIFIED_READ',
          routePath: '/en/articles/an-article-a',
          articleId: articleA,
          publishedRevisionId: pubA.publishedRevisionId,
          activeSeconds: 45,
          progressPercent: 80,
          consentGranted: true,
        })
        .expect(202);
      expect(selfRead.body.data).toMatchObject({ accepted: false, reason: 'self_read' });

      // 3. Valid ARTICLE_VIEW + QUALIFIED_READ by reader accepted; second QUALIFIED_READ same day deduplicated
      await reader
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'ARTICLE_VIEW',
          routePath: '/en/articles/an-article-a',
          articleId: articleA,
          publishedRevisionId: pubA.publishedRevisionId,
          consentGranted: true,
        })
        .expect(202);

      const qr1 = await reader
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'QUALIFIED_READ',
          routePath: '/en/articles/an-article-a',
          articleId: articleA,
          publishedRevisionId: pubA.publishedRevisionId,
          activeSeconds: 40,
          progressPercent: 75,
          consentGranted: true,
        })
        .expect(202);
      expect(qr1.body.data).toMatchObject({ accepted: true });

      const qr2 = await reader
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'QUALIFIED_READ',
          routePath: '/en/articles/an-article-a',
          articleId: articleA,
          publishedRevisionId: pubA.publishedRevisionId,
          activeSeconds: 60,
          progressPercent: 95,
          consentGranted: true,
        })
        .expect(202);
      expect(qr2.body.data).toMatchObject({ accepted: false, reason: 'duplicate' });

      // 4. Unpublished / unknown article excluded
      const unpubRes = await reader
        .post('/api/v1/analytics/events')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          eventType: 'ARTICLE_VIEW',
          routePath: '/en/articles/missing',
          articleId: randomUUID(),
          consentGranted: true,
        })
        .expect(202);
      expect(unpubRes.body.data).toMatchObject({ accepted: false, reason: 'ineligible_article' });

      // 5. Creator ownership & permissions
      await reader.get('/api/v1/creator/analytics/overview').expect(403);
      await authorA.get('/api/v1/admin/analytics/overview').expect(403);

      const creatorAOverview = await authorA.get('/api/v1/creator/analytics/overview?preset=7d').expect(200);
      expect(creatorAOverview.body.data.period).toMatchObject({ articleViews: 1, qualifiedReads: 1 });
      const creatorAArticles = await authorA.get('/api/v1/creator/analytics/articles?preset=7d').expect(200);
      expect(creatorAArticles.body.data.items.map((i: { articleId: string }) => i.articleId)).toEqual([articleA]);

      const creatorBArticles = await authorB.get('/api/v1/creator/analytics/articles?preset=7d').expect(200);
      expect(creatorBArticles.body.data.items.map((i: { articleId: string }) => i.articleId)).toEqual([articleB]);
      expect(creatorBArticles.body.data.items[0].articleViews).toBe(0);

      // 6. Admin analytics accessible to owner with MFA
      const adminOverview = await desk.get('/api/v1/admin/analytics/overview?preset=7d').expect(200);
      expect(adminOverview.body.data.measured.articleViews).toBe(1);
      expect(adminOverview.body.data.measured.qualifiedReads).toBe(1);
      expect(adminOverview.body.data.measured.uniqueVisitors).toBe(1);
      expect(adminOverview.body.data.platform.newRegistrations).toBeGreaterThanOrEqual(4);

      await desk.get('/api/v1/admin/analytics/content?preset=7d').expect(200);
      await desk.get('/api/v1/admin/analytics/authors?preset=7d').expect(200);
      const acq = await desk.get('/api/v1/admin/analytics/acquisition?preset=7d').expect(200);
      expect(acq.body.data.geoAvailable).toBe(false);

      // 7. Retention & aggregation cleanup is safe, retryable, and preserves daily aggregates
      const oldDate = new Date(Date.now() - 120 * 86_400_000);
      await prisma.client.analyticsEvent.updateMany({ data: { eventDate: oldDate } });
      await prisma.client.analyticsSession.updateMany({ data: { lastActivityAt: oldDate } });

      const dryRun = await analytics.runRetentionAndAggregation(90, false);
      expect(dryRun.eventsEligible).toBe(2);
      expect(dryRun.applied).toBe(false);

      const applied1 = await analytics.runRetentionAndAggregation(90, true);
      expect(applied1.applied).toBe(true);
      expect(await prisma.client.analyticsEvent.count()).toBe(0);
      expect(await prisma.client.analyticsSession.count()).toBe(0);
      // Daily aggregates remain intact!
      expect(await prisma.client.analyticsDailyPlatform.count()).toBe(1);
      expect(await prisma.client.analyticsDailyArticle.count()).toBe(1);

      // Safe to retry
      const applied2 = await analytics.runRetentionAndAggregation(90, true);
      expect(applied2.eventsEligible).toBe(0);
      expect(await prisma.client.analyticsDailyPlatform.count()).toBe(1);
    },
    LONG,
  );

  it('rejects public ingest when an access cookie is present but the session is not authenticated', async () => {
    const rejected = await guest()
      .post('/api/v1/analytics/events')
      .set('Origin', ORIGIN)
      .set('Cookie', 'wq_access=not-a-valid-access-token')
      .send({
        eventId: randomUUID(),
        eventType: 'PAGE_VIEW',
        routePath: '/en',
        consentGranted: true,
      })
      .expect(401);
    expect(rejected.body.error.code).toBe('UNAUTHORIZED');
    expect(await prisma.client.analyticsEvent.count()).toBe(0);
  });
});
