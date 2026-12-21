import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { SearchDemandService } from '../src/analytics/search-demand.service.js';
import { MailerService } from '../src/auth/mailer.service.js';
import { RateLimitService } from '../src/auth/rate-limit.service.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { SearchDictionaryService } from '../src/search/search-dictionary.service.js';
import { ORIGIN, publishing } from './support/publishing.js';
import { resetTestStorage } from './support/test-storage.js';
import { truncateTables } from './support/truncate.js';

const LONG = 120_000;
const PUBLIC = '/api/v1/public';

describe('Search dictionary and demand analytics (M1.5.1)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let dictionary: SearchDictionaryService;
  let demand: SearchDemandService;
  let flow: ReturnType<typeof publishing>;
  let guest: () => ReturnType<typeof request>;

  beforeAll(async () => {
    await resetTestStorage();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    dictionary = app.get(SearchDictionaryService);
    demand = app.get(SearchDemandService);
    flow = publishing(app, 'e2e-search-');
    guest = () => request(app.getHttpServer());
  });

  afterAll(async () => {
    await restoreDictionary();
    await app?.close();
  });

  beforeEach(async () => {
    await truncateTables(
      prisma,
      'TRUNCATE TABLE "search_daily_demand", "search_demand_events", "users", "media_assets", "tags", "categories" CASCADE',
    );
    await prisma.client.topic.deleteMany({ where: { slug: { startsWith: 'e2e-search-' } } });
    await restoreDictionary();
    app.get(MailerService).captured.length = 0;
    app.get(RateLimitService).reset();
  });

  async function restoreDictionary() {
    await prisma.client.searchAlias.deleteMany();
    await dictionary.seedMissingAliases();
  }

  async function search(q: string) {
    return (await guest().get(`${PUBLIC}/search?q=${encodeURIComponent(q)}`).expect(200)).body;
  }

  async function editor(email: string) {
    const agent = await flow.member(email);
    const user = await prisma.client.user.findFirstOrThrow({ where: { emailNormalized: email } });
    const role = await prisma.client.role.findUniqueOrThrow({ where: { key: 'EDITOR' } });
    await prisma.client.userRole.create({ data: { userId: user.id, roleId: role.id } });
    return agent;
  }

  it(
    'preserves seeded aliases, applies create/edit/disable immediately, and records audit history',
    async () => {
      const fixture = await flow.taxonomy();
      const writer = await flow.author('search-writer@example.com', 'search-writer');
      const desk = await flow.staff('search-owner@example.com');
      await flow.publishNew(writer, desk, fixture, 'quasar-notes', {
        title: 'Quasar Observation Notes',
        subtitle: 'A field guide to distant quasars.',
      });

      expect((await search('LLM')).meta.total).toBeGreaterThanOrEqual(0);
      const seeded = await search('large language models');
      expect(seeded.data.query).toBe('large language models');

      await guest().get('/api/v1/admin/search/aliases').expect(401);
      await (await editor('search-editor@example.com')).get('/api/v1/admin/search/aliases').expect(403);

      const created = await flow.mutate(desk, 'post', '/api/v1/admin/search/aliases', {
        alias: 'qsr',
        canonicalTerm: 'quasar',
      });
      expect(created.status).toBe(201);
      const aliasId = created.body.data.id as string;
      expect((await search('qsr')).data.articles.map((item: { slug: string }) => item.slug)).toContain('quasar-notes');

      const duplicate = await flow.mutate(desk, 'post', '/api/v1/admin/search/aliases', {
        alias: 'QSR',
        canonicalTerm: 'Quasar',
      });
      expect(duplicate.status).toBe(409);

      const invalid = await flow.mutate(desk, 'post', '/api/v1/admin/search/aliases', {
        alias: 'q.*',
        canonicalTerm: 'quasar',
      });
      expect(invalid.status).toBe(400);

      const edited = await flow.mutate(desk, 'patch', `/api/v1/admin/search/aliases/${aliasId}`, {
        alias: 'qsrs',
        canonicalTerm: 'quasar',
      });
      expect(edited.status).toBe(200);
      expect((await search('qsr')).data.articles.map((item: { slug: string }) => item.slug)).not.toContain(
        'quasar-notes',
      );
      expect((await search('qsrs')).data.articles.map((item: { slug: string }) => item.slug)).toContain('quasar-notes');

      const disabled = await flow.mutate(desk, 'post', `/api/v1/admin/search/aliases/${aliasId}/status`, {
        isActive: false,
      });
      expect(disabled.status).toBe(200);
      expect((await search('qsrs')).data.articles.map((item: { slug: string }) => item.slug)).not.toContain(
        'quasar-notes',
      );

      const detail = await desk.get(`/api/v1/admin/search/aliases/${aliasId}`).expect(200);
      expect(detail.body.data.history.map((event: { action: string }) => event.action)).toEqual(
        expect.arrayContaining(['search.alias.create', 'search.alias.update', 'search.alias.disable']),
      );

      const listed = await desk.get('/api/v1/admin/search/aliases?q=qsrs').expect(200);
      expect(listed.body.meta.total).toBe(1);
      expect(listed.body.meta.activeCount).toBeGreaterThan(0);
    },
    LONG,
  );

  it(
    'records consented intentional searches from signed receipts and ignores unsafe, duplicate, disabled and unsigned counts',
    async () => {
      const fixture = await flow.taxonomy();
      const writer = await flow.author('demand-writer@example.com', 'demand-writer');
      const desk = await flow.staff('demand-owner@example.com');
      const reader = await flow.member('demand-reader@example.com');
      await flow.publishNew(writer, desk, fixture, 'demand-article', {
        title: 'Coastal Demand Article',
      });

      const hit = await search('coastal');
      expect(hit.meta.total).toBeGreaterThan(0);
      expect(typeof hit.meta.searchReceipt).toBe('string');
      const miss = await search('zzzxxyyqq');
      expect(miss.meta.total).toBe(0);
      expect(miss.data.authors).toEqual([]);

      const noConsent = await guest()
        .post('/api/v1/analytics/search')
        .set('Origin', ORIGIN)
        .send({ eventId: randomUUID(), receipt: hit.meta.searchReceipt })
        .expect(202);
      expect(noConsent.body.data).toMatchObject({ accepted: false, reason: 'consent_required' });

      const recorded = await guest()
        .post('/api/v1/analytics/search')
        .set('Origin', ORIGIN)
        .send({ eventId: randomUUID(), receipt: hit.meta.searchReceipt, consentGranted: true })
        .expect(202);
      expect(recorded.body.data).toMatchObject({ accepted: true });

      const deniedAfterWithdraw = await guest()
        .post('/api/v1/analytics/search')
        .set('Origin', ORIGIN)
        .set('Cookie', 'wq_ac=denied')
        .send({
          eventId: randomUUID(),
          receipt: (await search('coastal')).meta.searchReceipt,
          consentGranted: true,
        })
        .expect(202);
      expect(deniedAfterWithdraw.body.data).toMatchObject({ accepted: false, reason: 'consent_required' });

      const replay = await guest()
        .post('/api/v1/analytics/search')
        .set('Origin', ORIGIN)
        .send({ eventId: randomUUID(), receipt: hit.meta.searchReceipt, consentGranted: true })
        .expect(202);
      expect(replay.body.data).toMatchObject({ accepted: false, reason: 'duplicate' });

      const zero = await guest()
        .post('/api/v1/analytics/search')
        .set('Origin', ORIGIN)
        .send({ eventId: randomUUID(), receipt: miss.meta.searchReceipt, consentGranted: true })
        .expect(202);
      expect(zero.body.data).toMatchObject({ accepted: true });

      const unsafe = await search('reader@example.com');
      const unsafeRecord = await guest()
        .post('/api/v1/analytics/search')
        .set('Origin', ORIGIN)
        .send({ eventId: randomUUID(), receipt: unsafe.meta.searchReceipt, consentGranted: true })
        .expect(202);
      expect(unsafeRecord.body.data).toMatchObject({ accepted: false, reason: 'unsafe_query' });

      await flow.mutate(reader, 'patch', '/api/v1/me/analytics-preference', { analyticsEnabled: false });
      const disabled = await reader
        .post('/api/v1/analytics/search')
        .set('Origin', ORIGIN)
        .send({
          eventId: randomUUID(),
          receipt: (await search('coastal')).meta.searchReceipt,
          consentGranted: true,
        })
        .expect(202);
      expect(disabled.body.data).toMatchObject({ accepted: false, reason: 'disabled' });

      await reader.get('/api/v1/admin/search/insights').expect(403);
      const insights = await desk.get('/api/v1/admin/search/insights?preset=today').expect(200);
      expect(insights.body.data.measured.totalSearches).toBe(2);
      expect(insights.body.data.measured.searchesWithResults).toBe(1);
      expect(insights.body.data.measured.zeroResultSearches).toBe(1);
      expect(insights.body.data.measured.successRate).toBe(50);
      expect(insights.body.data.topTerms.map((row: { term: string }) => row.term)).toEqual(
        expect.arrayContaining(['coastal', 'zzzxxyyqq']),
      );
      expect(insights.body.data.activeAliasCount).toBeGreaterThan(0);

      const paged = await search('coastal');
      expect(paged.meta.searchReceipt).toBeTruthy();
      const insightsAgain = await desk.get('/api/v1/admin/search/insights?preset=today').expect(200);
      expect(insightsAgain.body.data.measured.totalSearches).toBe(2);

      const old = new Date(Date.now() - 3 * 86_400_000);
      await prisma.client.searchDemandEvent.updateMany({ data: { createdAt: old } });
      const pruned = await demand.pruneExpiredEvents(2, true);
      expect(pruned.applied).toBe(true);
      expect(await prisma.client.searchDemandEvent.count()).toBe(0);
      expect(await prisma.client.searchDailyDemand.count()).toBeGreaterThan(0);
      await prisma.client.searchDailyDemand.updateMany({
        data: { day: new Date(Date.now() - 91 * 86_400_000) },
      });
      const prunedAggregates = await demand.pruneExpiredAggregates(90, true);
      expect(prunedAggregates.applied).toBe(true);
      expect(await prisma.client.searchDailyDemand.count()).toBe(0);
    },
    LONG,
  );
});
