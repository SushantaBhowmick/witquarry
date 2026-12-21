import { randomUUID } from 'node:crypto';
import { TOTP, URI } from 'otpauth';
import sharp from 'sharp';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { MailerService } from '../src/auth/mailer.service.js';
import { RateLimitService } from '../src/auth/rate-limit.service.js';
import { CREATOR_TERMS_VERSION } from '../src/authors/terms.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { SearchDictionaryService } from '../src/search/search-dictionary.service.js';
import { resetTestStorage } from './support/test-storage.js';
import { truncateTables } from './support/truncate.js';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Correct-horse1!';
const ARTICLES = '/api/v1/creator/articles';
const ADMIN = '/api/v1/admin/editorial';
const PUBLIC = '/api/v1/public';
const SOURCE_NOTE = 'Private note: checked the tide tables by phone';
/** Anything that must never reach a public response. */
const PRIVATE = /@example\.com|1990-02-28|Private note|lockVersion|storageKey|objectKey|uploads\/|avatars\/|internalNote/;
const LONG = 90_000;

type Agent = ReturnType<typeof request.agent>;
type Body = Record<string, unknown>;
type Fixture = { categoryId: string; topicId: string; tagId: string };
type Live = { articleId: string; lockVersion: number };

describe('Public content platform', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let mailer: MailerService;
  let png: Buffer;
  let guest: () => ReturnType<typeof request>;

  beforeAll(async () => {
    await resetTestStorage();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    mailer = app.get(MailerService);
    guest = () => request(app.getHttpServer());
    png = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 21, g: 94, b: 99 } } })
      .png()
      .toBuffer();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await truncateTables(prisma, 'TRUNCATE TABLE "users", "media_assets", "tags", "categories" CASCADE');
    await prisma.client.topic.deleteMany({ where: { slug: { startsWith: 'e2e-public-' } } });
    await prisma.client.searchAlias.deleteMany();
    await app.get(SearchDictionaryService).seedMissingAliases();
    mailer.captured.length = 0;
    app.get(RateLimitService).reset();
  });

  it(
    'serves guests only live published articles, with public fields only',
    async () => {
      const fixture = await taxonomy();
      const writer = await author('mira@example.com', 'mira-stone');
      const desk = await staff('desk@example.com');
      await publishNew(writer, desk, fixture, 'live-tides', {
        title: 'How tides shape our coastlines',
        seoTitle: 'Tides explained in plain language',
        seoDescription: 'Why the sea rises and falls twice a day.',
        tagIds: [fixture.tagId],
      });
      await readyArticle(writer, fixture, 'private-draft', { title: 'A draft nobody has reviewed' });
      const rejected = await submitNew(writer, fixture, 'rejected-piece', { title: 'Rejected glacier essay' });
      const rejection = await mutate(desk, 'post', `${ADMIN}/submissions/${rejected.id}/reject`, {
        revisionId: rejected.revisionId,
        feedback: 'This topic is outside what Witquarry publishes.',
      });
      expect(rejection.status).toBe(200);
      const inReview = await submitNew(writer, fixture, 'in-review', { title: 'Still in review' });
      await approve(desk, inReview);

      const list = await guest().get(`${PUBLIC}/articles`).expect(200);
      expect(list.headers['cache-control']).toBe('no-store');
      expect(list.body.meta).toMatchObject({ page: 1, pageSize: 12, total: 1 });
      expect(list.body.data.map((item: { slug: string }) => item.slug)).toEqual(['live-tides']);
      expect(Object.keys(list.body.data[0]).sort()).toEqual(
        ['author', 'category', 'contentType', 'cover', 'firstPublishedAt', 'id', 'publishedAt', 'readingMinutes', 'slug', 'subtitle', 'title'].sort(),
      );
      expect(Object.keys(list.body.data[0].author).sort()).toEqual(['avatarUrl', 'displayName', 'username']);

      const article = (await guest().get(`${PUBLIC}/articles/live-tides`).expect(200)).body.data;
      expect(article).toMatchObject({
        title: 'How tides shape our coastlines',
        seo: { title: 'Tides explained in plain language', description: 'Why the sea rises and falls twice a day.' },
        category: { slug: 'science', name: 'Science' },
        topics: [{ name: 'E2E Oceans' }],
        tags: [{ slug: 'moon', name: 'Moon' }],
        sources: [{ title: 'NOAA', url: 'https://oceanservice.noaa.gov/' }],
        author: { username: 'mira-stone', displayName: 'Mira Stone', avatarUrl: null },
      });
      expect(Object.keys(article.sources[0])).toEqual(['title', 'url']);
      expect(Object.keys(article.author).sort()).toEqual(['avatarUrl', 'bio', 'displayName', 'followerCount', 'id', 'username']);
      expect(article.reactions).toEqual({ likes: 0, dislikes: 0 });
      expect(article.cover.url).toMatch(/^\/api\/v1\/public\/media\/[0-9a-f-]{36}$/);

      for (const slug of ['private-draft', 'rejected-piece', 'in-review', 'never-existed']) {
        await guest().get(`${PUBLIC}/articles/${slug}`).expect(404);
        await guest().head(`${PUBLIC}/articles/${slug}`).expect(404);
        await guest().get(`${PUBLIC}/articles/${slug}/related`).expect(404);
      }
      await guest().head(`${PUBLIC}/articles/live-tides`).expect(200);
      await guest().get(`${PUBLIC}/articles/Not_A_Slug`).expect(404);

      // Signed-in visitors see exactly what guests see.
      expect((await writer.get(`${PUBLIC}/articles`).expect(200)).body.meta.total).toBe(1);

      const home = (await guest().get(`${PUBLIC}/home`).expect(200)).body.data;
      expect(home.lead.slug).toBe('live-tides');
      expect(home.latest).toEqual([]);
      expect(home.categories.map((item: { slug: string }) => item.slug)).toEqual(['science']);
      expect(home.authors.map((item: { username: string }) => item.username)).toEqual(['mira-stone']);

      const everything = await Promise.all(
        ['/home', '/articles', '/articles/live-tides', '/articles/live-tides/related', '/authors', '/authors/mira-stone', '/categories', '/topics', '/search?q=tides', '/sitemap'].map(
          (path) => guest().get(PUBLIC + path).expect(200),
        ),
      );
      const combined = JSON.stringify(everything.map((res) => res.body));
      expect(combined).not.toMatch(PRIVATE);
      expect(combined).not.toMatch(/A draft nobody|Rejected glacier|Still in review/);
    },
    LONG,
  );

  it(
    'keeps the live version while the draft changes and switches only when a new version is published',
    async () => {
      const fixture = await taxonomy();
      const writer = await author('living@example.com', 'living-writer');
      const desk = await staff('living-desk@example.com');
      const live = await publishNew(writer, desk, fixture, 'living-article', {
        title: 'How tides shape our coastlines',
        seoTitle: 'Original search title',
      });
      const read = async () => (await guest().get(`${PUBLIC}/articles/living-article`).expect(200)).body.data;

      const edited = readyBody(fixture, 'living-article', {
        title: 'Draft title nobody approved',
        subtitle: 'A subtitle that only exists in the draft workspace for now.',
        seoTitle: 'Draft search title',
      });
      expect((await save(writer, live.articleId, live.lockVersion, edited)).status).toBe(200);
      expect(await read()).toMatchObject({ title: 'How tides shape our coastlines', seo: { title: 'Original search title' } });
      const search = (await guest().get(`${PUBLIC}/search?q=nobody%20approved`).expect(200)).body;
      expect(search.meta.total).toBe(0);

      const submission = await submitExisting(writer, live.articleId, live.lockVersion + 1);
      await approve(desk, submission);
      expect((await read()).title).toBe('How tides shape our coastlines');

      await publishSubmission(desk, submission);
      expect(await read()).toMatchObject({ title: 'Draft title nobody approved', seo: { title: 'Draft search title' } });
      expect((await guest().get(`${PUBLIC}/search?q=nobody%20approved`).expect(200)).body.meta.total).toBe(1);
    },
    LONG,
  );

  it(
    'hides unpublished articles and authors who are suspended or have not published',
    async () => {
      const fixture = await taxonomy();
      const mira = await author('mira-a@example.com', 'mira-a');
      const dana = await author('dana-a@example.com', 'dana-a');
      const newcomer = await author('new-a@example.com', 'new-a');
      const desk = await staff('desk-a@example.com');
      const kept = await publishNew(mira, desk, fixture, 'kept-piece');
      const retracted = await publishNew(mira, desk, fixture, 'retracted-piece');
      await publishNew(dana, desk, fixture, 'dana-piece');
      await readyArticle(newcomer, fixture, 'newcomer-draft');
      const usernames = async () =>
        ((await guest().get(`${PUBLIC}/authors`).expect(200)).body.data as Array<{ username: string }>).map((item) => item.username).sort();

      expect(await usernames()).toEqual(['dana-a', 'mira-a']);
      await guest().get(`${PUBLIC}/authors/new-a`).expect(404);
      await guest().head(`${PUBLIC}/authors/new-a`).expect(404);

      await unpublish(desk, retracted.articleId);
      await guest().get(`${PUBLIC}/articles/retracted-piece`).expect(404);
      expect((await guest().get(`${PUBLIC}/articles?author=mira-a`).expect(200)).body.meta.total).toBe(1);

      // An active author whose only article was unpublished keeps a profile but leaves discovery.
      await unpublish(desk, kept.articleId);
      const empty = (await guest().get(`${PUBLIC}/authors/mira-a`).expect(200)).body.data;
      expect(empty).toMatchObject({ username: 'mira-a', articleCount: 0 });
      expect(Object.keys(empty).sort()).toEqual([
        'articleCount',
        'avatarUrl',
        'bio',
        'displayName',
        'followerCount',
        'id',
        'interests',
        'username',
      ]);
      expect(await usernames()).toEqual(['dana-a']);

      await prisma.client.authorProfile.update({ where: { username: 'dana-a' }, data: { status: 'SUSPENDED' } });
      await guest().get(`${PUBLIC}/authors/dana-a`).expect(404);
      await guest().head(`${PUBLIC}/authors/dana-a`).expect(404);
      await guest().get(`${PUBLIC}/articles/dana-piece`).expect(404);
      expect((await guest().get(`${PUBLIC}/articles`).expect(200)).body.meta.total).toBe(0);
      expect((await guest().get(`${PUBLIC}/search?q=tides`).expect(200)).body.meta.total).toBe(0);

      await prisma.client.authorProfile.update({ where: { username: 'dana-a' }, data: { status: 'ACTIVE' } });
      await guest().get(`${PUBLIC}/articles/dana-piece`).expect(200);
      // A suspended account hides the author even when the author profile is still active.
      await prisma.client.user.update({ where: { emailNormalized: 'dana-a@example.com' }, data: { status: 'SUSPENDED' } });
      await guest().get(`${PUBLIC}/articles/dana-piece`).expect(404);
      await guest().get(`${PUBLIC}/authors/dana-a`).expect(404);
      expect((await guest().get(`${PUBLIC}/home`).expect(200)).body.data).toMatchObject({ lead: null, latest: [], authors: [] });
    },
    LONG,
  );

  it(
    'serves media only while a live article, public author or active category uses it',
    async () => {
      const fixture = await taxonomy();
      const writer = await author('media@example.com', 'media-writer');
      const desk = await staff('media-desk@example.com');
      const shared = await uploadId(writer, 'ARTICLE_IMAGE');
      const withImage = (assetId: string, alt: string) => ({
        type: 'doc',
        content: [...words(220).content, { type: 'image', attrs: { assetId, alt, caption: '', credit: '' } }],
      });
      const first = await publishNew(writer, desk, fixture, 'first-media', { content: withImage(shared, 'A tide gauge') });
      const firstCover = covers.get('first-media') as string;
      const media = (id: string) => guest().get(`${PUBLIC}/media/${id}`);

      const served = await media(firstCover).expect(200);
      expect(served.headers).toMatchObject({
        'content-type': 'image/webp',
        'x-content-type-options': 'nosniff',
        'cache-control': 'public, no-cache',
        etag: `"${firstCover}"`,
      });
      expect(served.headers['content-disposition']).toMatch(/^inline/);
      await guest().get(`${PUBLIC}/media/${firstCover}`).set('If-None-Match', `"${firstCover}"`).expect(304);
      await media(shared).expect(200);
      const read = (await guest().get(`${PUBLIC}/articles/first-media`).expect(200)).body.data;
      expect(read.images[shared]).toMatchObject({ width: expect.any(Number), height: expect.any(Number) });

      // A new draft image and a new cover stay private until published; the old cover then retires.
      const draftImage = await uploadId(writer, 'ARTICLE_IMAGE');
      const newCover = await uploadId(writer, 'ARTICLE_COVER');
      const draft = readyBody(fixture, 'first-media', { content: withImage(draftImage, 'A new chart'), coverAssetId: newCover });
      expect((await save(writer, first.articleId, first.lockVersion, draft)).status).toBe(200);
      await media(draftImage).expect(404);
      await media(newCover).expect(404);
      const owned = await writer.get(`/api/v1/media/${draftImage}`).expect(200);
      expect(owned.headers['cache-control']).toBe('private, no-store');
      await guest().get(`/api/v1/media/${draftImage}`).expect(401);

      const v2 = await submitExisting(writer, first.articleId, first.lockVersion + 1);
      await approve(desk, v2);
      await publishSubmission(desk, v2);
      await media(newCover).expect(200);
      await media(draftImage).expect(200);
      await media(firstCover).expect(404);
      await guest().get(`${PUBLIC}/media/${firstCover}`).set('If-None-Match', `"${firstCover}"`).expect(404);

      // The same image in another live article survives the first one being unpublished.
      const second = await publishNew(writer, desk, fixture, 'second-media', { content: withImage(draftImage, 'A new chart') });
      await unpublish(desk, first.articleId);
      await media(newCover).expect(404);
      await media(draftImage).expect(200);
      await unpublish(desk, second.articleId);
      await media(draftImage).expect(404);
      await media(shared).expect(404);

      // Account photos stay private; author photos are public only while the author is.
      const third = await publishNew(writer, desk, fixture, 'third-media');
      const accountPhoto = await uploadId(writer, 'USER_AVATAR');
      const authorPhoto = await uploadId(writer, 'AUTHOR_AVATAR');
      await prisma.client.user.update({ where: { emailNormalized: 'media@example.com' }, data: { avatarAssetId: accountPhoto } });
      await prisma.client.authorProfile.update({ where: { username: 'media-writer' }, data: { avatarAssetId: authorPhoto } });
      await media(accountPhoto).expect(404);
      await media(authorPhoto).expect(200);
      const byline = (await guest().get(`${PUBLIC}/articles/third-media`).expect(200)).body.data.author;
      expect(byline.avatarUrl).toBe(`${PUBLIC}/media/${authorPhoto}`);
      const pages = await Promise.all(['/home', '/authors', '/authors/media-writer', '/articles/third-media'].map((path) => guest().get(PUBLIC + path)));
      expect(JSON.stringify(pages.map((res) => res.body))).not.toContain(accountPhoto);
      await writer.get(`/api/v1/media/${accountPhoto}`).expect(200);
      await guest().get(`/api/v1/media/${accountPhoto}`).expect(401);

      await prisma.client.authorProfile.update({ where: { username: 'media-writer' }, data: { status: 'SUSPENDED' } });
      await media(authorPhoto).expect(404);
      expect(third.articleId).toBeTruthy();

      const categoryImage = await uploadId(desk, 'CATEGORY_IMAGE');
      await prisma.client.category.update({ where: { id: fixture.categoryId }, data: { imageAssetId: categoryImage } });
      const category = (await guest().get(`${PUBLIC}/categories/science`).expect(200)).body.data;
      expect(category.image.url).toBe(`${PUBLIC}/media/${categoryImage}`);
      await media(categoryImage).expect(200);
      await prisma.client.category.update({ where: { id: fixture.categoryId }, data: { isActive: false } });
      await media(categoryImage).expect(404);

      await media(randomUUID()).expect(404);
      await media('not-a-uuid').expect(404);
    },
    LONG * 2,
  );

  it(
    'searches, filters, pages and relates live content only',
    async () => {
      const fixture = await taxonomy();
      const technology = await prisma.client.category.create({
        data: { slug: 'technology', translations: { create: { locale: 'en', name: 'Technology', description: '' } } },
      });
      const otherTopic = await topic('Weather');
      const writer = await author('search@example.com', 'search-writer');
      const desk = await staff('search-desk@example.com');
      await publishNew(writer, desk, fixture, 'alpha-tides', { title: 'Alpha tides and the moon', tagIds: [fixture.tagId] });
      await publishNew(writer, desk, fixture, 'beta-storms', { title: 'Beta storm surges explained', topicIds: [otherTopic] });
      await publishNew(writer, desk, fixture, 'gamma-sensors', { title: 'Gamma tide sensors at sea', categoryId: technology.id });
      await readyArticle(writer, fixture, 'zebracorn-draft', { title: 'Zebracorn migration secrets' });
      const rejected = await submitNew(writer, fixture, 'quokka-rejected', { title: 'Quokka coastline survey' });
      await mutate(desk, 'post', `${ADMIN}/submissions/${rejected.id}/reject`, { revisionId: rejected.revisionId, feedback: 'Not for us, thank you.' });
      const slugs = (body: { data: Array<{ slug: string }> }) => body.data.map((item) => item.slug).sort();
      const search = async (q: string, extra = '') =>
        (await guest().get(`${PUBLIC}/search?q=${encodeURIComponent(q)}${extra}`).expect(200)).body;

      expect((await search('zebracorn')).meta.total).toBe(0);
      expect((await search('quokka')).meta.total).toBe(0);
      expect((await search('Private note')).meta.total).toBe(0);
      expect((await search('example.com')).meta.total).toBe(0);
      // English stemming: "tides" also finds "tide"; the title match ranks first.
      const tides = await search('tides');
      expect(tides.data.articles.map((item: { slug: string }) => item.slug)).toEqual(['alpha-tides', 'gamma-sensors']);
      expect((await search('storm surge')).data.articles.map((item: { slug: string }) => item.slug)).toEqual(['beta-storms']);
      expect((await search('sens')).data.articles.map((item: { slug: string }) => item.slug)).toEqual(['gamma-sensors']);
      expect((await search('Mira Stone')).data.authors.map((item: { username: string }) => item.username)).toEqual(['search-writer']);
      expect((await search('%_%')).meta.total).toBe(0);
      expect((await search("'; DROP TABLE users; --")).meta.total).toBe(0);
      expect(await search('a')).toMatchObject({ data: { query: '', articles: [], authors: [] }, meta: { total: 0 } });
      expect((await search('x'.repeat(150))).data.query).toHaveLength(100);
      await guest().get(`${PUBLIC}/search?q=${'x'.repeat(201)}`).expect(400);
      const paged = await search('explained OR moon OR sensors', '&pageSize=1&page=2');
      expect(paged.meta).toMatchObject({ page: 2, pageSize: 1 });

      const list = async (query: string) => (await guest().get(`${PUBLIC}/articles?${query}`).expect(200)).body;
      expect(slugs(await list('category=science'))).toEqual(['alpha-tides', 'beta-storms']);
      expect(slugs(await list(`topic=${(await prisma.client.topic.findUniqueOrThrow({ where: { id: fixture.topicId } })).slug}`))).toEqual([
        'alpha-tides',
        'gamma-sensors',
      ]);
      expect(slugs(await list('tag=moon'))).toEqual(['alpha-tides']);
      expect(slugs(await list('category=technology&author=search-writer'))).toEqual(['gamma-sensors']);
      await guest().get(`${PUBLIC}/articles?category=unknown`).expect(404);
      await guest().get(`${PUBLIC}/articles?category=Bad%20Slug`).expect(400);

      const page1 = await list('pageSize=2');
      const page2 = await list('pageSize=2&page=2');
      expect(page1.meta).toMatchObject({ page: 1, pageSize: 2, total: 3 });
      expect(page1.data.map((item: { slug: string }) => item.slug)).toEqual(['gamma-sensors', 'beta-storms']);
      expect(page2.data.map((item: { slug: string }) => item.slug)).toEqual(['alpha-tides']);
      expect((await list('page=3&pageSize=2')).data).toEqual([]);
      expect((await list('pageSize=99')).meta.pageSize).toBe(24);
      for (const query of ['pageSize=100', 'pageSize=0', 'page=0', 'page=10000', 'page=-1', 'page=1.5']) {
        await guest().get(`${PUBLIC}/articles?${query}`).expect(400);
      }
      expect((await guest().get(`${PUBLIC}/authors?pageSize=99`).expect(200)).body.meta.pageSize).toBe(24);

      const related = (await guest().get(`${PUBLIC}/articles/alpha-tides/related`).expect(200)).body.data as Array<{ slug: string }>;
      expect(related.map((item) => item.slug)).toEqual(['beta-storms', 'gamma-sensors']);
    },
    LONG * 2,
  );

  it(
    'pages through search results with equal relevance without repeats, gaps or a shifting total',
    async () => {
      const fixture = await taxonomy();
      const writer = await author('ties@example.com', 'tie-writer');
      const desk = await staff('ties-desk@example.com');
      const slugs = ['tie-one', 'tie-two', 'tie-three', 'tie-four', 'tie-five'];
      for (const slug of slugs) {
        await publishNew(writer, desk, fixture, slug, { title: 'Identical lagoon survey' });
      }
      // Same text and the same publication time: only the unique ID can order them.
      await prisma.client.articleLocale.updateMany({
        where: { slug: { in: slugs } },
        data: { firstPublishedAt: new Date('2026-01-01T00:00:00Z') },
      });

      const seen: string[] = [];
      for (const page of [1, 2, 3]) {
        const body = (await guest().get(`${PUBLIC}/search?q=lagoon&pageSize=2&page=${page}`).expect(200)).body;
        expect(body.meta.total).toBe(5);
        seen.push(...body.data.articles.map((item: { slug: string }) => item.slug));
      }
      expect(seen).toHaveLength(5);
      expect([...seen].sort()).toEqual([...slugs].sort());
      // The same query returns the same order every time.
      const again = (await guest().get(`${PUBLIC}/search?q=lagoon&pageSize=5`).expect(200)).body.data.articles;
      expect(again.map((item: { slug: string }) => item.slug)).toEqual(seen);
      // Past the last page there are no results, but the total still describes the whole set.
      const beyond = (await guest().get(`${PUBLIC}/search?q=lagoon&pageSize=2&page=4`).expect(200)).body;
      expect(beyond.data.articles).toEqual([]);
      expect(beyond.meta.total).toBe(5);
      expect(typeof beyond.meta.searchReceipt).toBe('string');
    },
    LONG * 2,
  );

  it(
    'supports acronyms, typo tolerance and relevance ranking in search',
    async () => {
      const fixture = await taxonomy();
      const writer = await author('search-m1411@example.com', 'search-m1411-writer');
      const desk = await staff('search-m1411-desk@example.com');

      await publishNew(writer, desk, fixture, 'llm-predictions', {
        title: 'How Large Language Models Turn Text Into Predictions',
        subtitle: 'A practical guide to modern artificial intelligence systems.',
      });
      await publishNew(writer, desk, fixture, 'llm-abbrev-only', {
        title: 'Evaluating LLM Latency in Production',
        subtitle: 'Benchmarks for JavaScript and PostgreSQL services.',
      });
      await publishNew(writer, desk, fixture, 'tech-overview', {
        title: 'Modern Technology Stack Choices',
        subtitle: 'Comparing TypeScript tooling and database reliability.',
      });
      // Unpublished draft with matching acronym must remain excluded.
      await readyArticle(writer, fixture, 'draft-llm-secret', {
        title: 'Draft LLM Secret Architecture',
      });

      const searchSlugs = async (q: string) => {
        const body = (await guest().get(`${PUBLIC}/search?q=${encodeURIComponent(q)}`).expect(200)).body;
        return body.data.articles.map((item: { slug: string }) => item.slug as string);
      };

      // Acronym -> full phrase (uppercase and lowercase), excluding drafts.
      expect(await searchSlugs('LLM')).toEqual(expect.arrayContaining(['llm-abbrev-only', 'llm-predictions']));
      expect(await searchSlugs('LLM')).not.toContain('draft-llm-secret');
      expect(await searchSlugs('llm')).toEqual(expect.arrayContaining(['llm-abbrev-only', 'llm-predictions']));

      // Full phrase -> acronym (bidirectional).
      expect(await searchSlugs('large language models')).toEqual(
        expect.arrayContaining(['llm-predictions', 'llm-abbrev-only']),
      );

      // Multi-word query containing an abbreviation.
      expect(await searchSlugs('LLM predictions')).toContain('llm-predictions');

      // Exact title/phrase match ranks above alias/fuzzy matches.
      const exactFirst = await searchSlugs('Large Language Models');
      expect(exactFirst[0]).toBe('llm-predictions');

      // Common spelling mistakes (single-word and multi-word).
      expect(await searchSlugs('artifical intelligence')).toContain('llm-predictions');
      expect(await searchSlugs('langauge models')).toContain('llm-predictions');
      expect(await searchSlugs('javascrpt')).toContain('llm-abbrev-only');
      expect(await searchSlugs('postgress')).toContain('llm-abbrev-only');
      expect(await searchSlugs('tehcnology')).toContain('tech-overview');

      // Unrelated queries must not return arbitrary results.
      expect(await searchSlugs('zxqvbnm')).toEqual([]);
      expect(await searchSlugs('models zxqvbnm')).toEqual([]);
    },
    LONG * 2,
  );

  it(
    'lists only indexable pages in the sitemap and hides inactive taxonomy without unpublishing',
    async () => {
      const fixture = await taxonomy();
      const unused = await prisma.client.category.create({
        data: { slug: 'unused', translations: { create: { locale: 'en', name: 'Unused', description: '' } } },
      });
      const mira = await author('map-mira@example.com', 'map-mira');
      const dana = await author('map-dana@example.com', 'map-dana');
      await author('map-new@example.com', 'map-new');
      const desk = await staff('map-desk@example.com');
      await publishNew(mira, desk, fixture, 'mapped-article', { tagIds: [fixture.tagId] });
      const gone = await publishNew(dana, desk, fixture, 'unpublished-article');
      await unpublish(desk, gone.articleId);
      await readyArticle(mira, fixture, 'draft-article');
      const topicSlug = (await prisma.client.topic.findUniqueOrThrow({ where: { id: fixture.topicId } })).slug;

      const map = (await guest().get(`${PUBLIC}/sitemap`).expect(200)).body.data;
      expect(map.articles.map((item: { slug: string }) => item.slug)).toEqual(['mapped-article']);
      expect(map.authors.map((item: { username: string }) => item.username)).toEqual(['map-mira']);
      expect(map.categories.map((item: { slug: string }) => item.slug)).toEqual(['science']);
      expect(map.topics.map((item: { slug: string }) => item.slug)).toEqual([topicSlug]);
      expect(JSON.stringify(map)).not.toMatch(PRIVATE);
      expect(unused.slug).toBe('unused');

      await prisma.client.topic.update({ where: { id: fixture.topicId }, data: { isActive: false } });
      await prisma.client.tag.update({ where: { id: fixture.tagId }, data: { isActive: false } });
      await prisma.client.category.update({ where: { id: fixture.categoryId }, data: { isActive: false } });
      const article = (await guest().get(`${PUBLIC}/articles/mapped-article`).expect(200)).body.data;
      expect(article).toMatchObject({ category: null, topics: [], tags: [] });
      await guest().get(`${PUBLIC}/categories/science`).expect(404);
      await guest().head(`${PUBLIC}/categories/science`).expect(404);
      await guest().get(`${PUBLIC}/topics/${topicSlug}`).expect(404);
      await guest().get(`${PUBLIC}/articles?category=science`).expect(404);
      await guest().get(`${PUBLIC}/articles?tag=moon`).expect(404);
      const after = (await guest().get(`${PUBLIC}/sitemap`).expect(200)).body.data;
      expect(after).toMatchObject({ articles: [{ slug: 'mapped-article' }], categories: [], topics: [] });
      expect((await guest().get(`${PUBLIC}/categories`).expect(200)).body.data.map((item: { slug: string }) => item.slug)).toEqual(['unused']);
    },
    LONG,
  );

  it(
    'keeps creator and editorial workflows working alongside public reads',
    async () => {
      const fixture = await taxonomy();
      const writer = await author('flow@example.com', 'flow-writer');
      const desk = await staff('flow-desk@example.com');
      const live = await publishNew(writer, desk, fixture, 'workflow-piece');

      const mine = (await writer.get(`${ARTICLES}/${live.articleId}`).expect(200)).body.data;
      expect(mine.editorial.publication).toMatchObject({ status: 'PUBLISHED', slugLocked: true });
      const queue = await desk.get(`${ADMIN}/submissions?status=all`).expect(200);
      expect(queue.headers['cache-control']).toBe('private, no-store');
      await desk.get(`${ADMIN}/articles/${live.articleId}/published`).expect(200);
      await guest().get(`${ADMIN}/submissions`).expect(401);
      await guest().get(`${ARTICLES}`).expect(401);
      expect((await mutate(writer, 'post', `${ADMIN}/articles/${live.articleId}/unpublish`, { reason: 'Trying', confirm: true })).status).toBe(403);
      await guest().get(`${PUBLIC}/articles/workflow-piece`).expect(200);
      // Public routes are read-only.
      await guest().post(`${PUBLIC}/articles`).set('Origin', ORIGIN).send({}).expect(404);
      await guest().delete(`${PUBLIC}/articles/workflow-piece`).set('Origin', ORIGIN).expect(404);
    },
    LONG,
  );

  // ---------------------------------------------------------------------------------------------

  function words(count: number) {
    const text = Array.from({ length: count }, (_, index) => `word${index}`).join(' ');
    return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
  }

  /** Covers attached by readyArticle; saves keep the current cover unless overridden. */
  const covers = new Map<string, string>();

  function readyBody(fixture: Fixture, slug: string, overrides: Body = {}): Body {
    return {
      contentType: 'ARTICLE',
      title: 'How tides shape our coastlines',
      subtitle: 'A short tour of how the moon and the sun move the oceans every day.',
      slug,
      content: words(220),
      coverAssetId: covers.get(slug) ?? null,
      coverAlt: 'Waves on a rocky shore',
      coverCredit: '',
      categoryId: fixture.categoryId,
      topicIds: [fixture.topicId],
      tagIds: [],
      seoTitle: '',
      seoDescription: '',
      sources: [{ title: 'NOAA', url: 'https://oceanservice.noaa.gov/', notes: SOURCE_NOTE }],
      ...overrides,
    };
  }

  async function readyArticle(agent: Agent, fixture: Fixture, slug: string, overrides: Body = {}) {
    covers.set(slug, await uploadId(agent, 'ARTICLE_COVER'));
    const response = await mutate(agent, 'post', ARTICLES, {
      ...readyBody(fixture, slug, overrides),
      creationKey: randomUUID(),
      saveId: randomUUID(),
    });
    expect(response.status).toBe(201);
    return response.body.data as { id: string };
  }

  async function submitNew(agent: Agent, fixture: Fixture, slug: string, overrides: Body = {}) {
    const article = await readyArticle(agent, fixture, slug, overrides);
    return submitExisting(agent, article.id, 0);
  }

  async function submitExisting(agent: Agent, articleId: string, lockVersion: number) {
    const submitted = await mutate(agent, 'post', `${ARTICLES}/${articleId}/submit`, { lockVersion });
    expect(submitted.status).toBe(200);
    const submission = await prisma.client.editorialSubmission.findFirstOrThrow({
      where: { locale: { articleId } },
      orderBy: { number: 'desc' },
      select: { id: true, revisionId: true },
    });
    return { ...submission, articleId };
  }

  async function publishNew(agent: Agent, desk: Agent, fixture: Fixture, slug: string, overrides: Body = {}): Promise<Live> {
    const submission = await submitNew(agent, fixture, slug, overrides);
    await approve(desk, submission);
    await publishSubmission(desk, submission);
    return { articleId: submission.articleId, lockVersion: 0 };
  }

  async function approve(agent: Agent, submission: { id: string; revisionId: string }) {
    const res = await mutate(agent, 'post', `${ADMIN}/submissions/${submission.id}/approve`, { revisionId: submission.revisionId });
    expect(res.status).toBe(200);
  }

  async function publishSubmission(agent: Agent, submission: { id: string; revisionId: string }) {
    const res = await mutate(agent, 'post', `${ADMIN}/submissions/${submission.id}/publish`, { revisionId: submission.revisionId });
    expect(res.status).toBe(200);
  }

  async function unpublish(desk: Agent, articleId: string) {
    const locale = await prisma.client.articleLocale.findFirstOrThrow({ where: { articleId } });
    const res = await mutate(desk, 'post', `${ADMIN}/articles/${articleId}/unpublish`, {
      revisionId: locale.publishedRevisionId,
      reason: 'Retracted while testing public eligibility',
      confirm: true,
    });
    expect(res.status).toBe(200);
  }

  async function save(agent: Agent, id: string, lockVersion: number, body: Body) {
    return mutate(agent, 'put', `${ARTICLES}/${id}/draft`, { ...body, lockVersion, saveId: randomUUID() });
  }

  async function topic(name: string): Promise<string> {
    const created = await prisma.client.topic.create({
      data: {
        slug: `e2e-public-${randomUUID().slice(0, 8)}`,
        icon: 'waves',
        translations: { create: { locale: 'en', name, description: 'Test topic' } },
      },
    });
    return created.id;
  }

  async function taxonomy(): Promise<Fixture> {
    const category = await prisma.client.category.create({
      data: { slug: 'science', translations: { create: { locale: 'en', name: 'Science', description: 'Natural science' } } },
    });
    const tag = await prisma.client.tag.create({ data: { name: 'Moon', slug: 'moon' } });
    return { categoryId: category.id, topicId: await topic('E2E Oceans'), tagId: tag.id };
  }

  async function uploadId(agent: Agent, purpose: string): Promise<string> {
    const res = await agent
      .post(`/api/v1/media?purpose=${purpose}`)
      .set('Origin', ORIGIN)
      .set('x-csrf-token', await csrfOf(agent))
      .attach('file', png, { filename: 'upload.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    return res.body.data.id as string;
  }

  async function author(email: string, username: string): Promise<Agent> {
    const agent = await member(email);
    const onboarded = await mutate(agent, 'post', '/api/v1/authors/onboarding', {
      displayName: 'Mira Stone',
      username,
      dateOfBirth: '1990-02-28',
      topicIds: [],
      termsVersion: CREATOR_TERMS_VERSION,
      acceptTerms: true,
    });
    expect(onboarded.status).toBe(201);
    return agent;
  }

  async function staff(email: string): Promise<Agent> {
    const agent = await member(email);
    const user = await prisma.client.user.findFirstOrThrow({ where: { emailNormalized: email } });
    const role = await prisma.client.role.findUniqueOrThrow({ where: { key: 'OWNER' } });
    await prisma.client.userRole.create({ data: { userId: user.id, roleId: role.id } });
    const started = await mutate(agent, 'post', '/api/v1/auth/mfa/enroll', {});
    const totp = URI.parse(started.body.data.otpauthUrl as string);
    if (!(totp instanceof TOTP)) {
      throw new Error('Enrollment did not return a TOTP secret');
    }
    const confirmed = await mutate(agent, 'post', '/api/v1/auth/mfa/confirm', {
      challengeId: started.body.data.challengeId,
      code: totp.generate(),
    });
    expect(confirmed.status).toBe(200);
    return agent;
  }

  async function member(email: string): Promise<Agent> {
    const server = app.getHttpServer();
    await request(server).post('/api/v1/auth/register').set('Origin', ORIGIN).send({ fullName: 'Test User', email, password: PASSWORD }).expect(202);
    const message = [...mailer.captured].reverse().find((item) => item.template === 'email-verification' && item.to === email);
    const token = new URL(message?.text.match(/https?:\/\/\S+/)?.[0] ?? 'http://x').searchParams.get('token');
    await request(server).post('/api/v1/auth/verify-email').set('Origin', ORIGIN).send({ token }).expect(200);
    const agent = request.agent(server);
    await agent.post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }).expect(200);
    return agent;
  }

  async function csrfOf(agent: Agent): Promise<string> {
    return (await agent.get('/api/v1/auth/csrf').expect(200)).body.data.csrfToken as string;
  }

  async function mutate(agent: Agent, method: 'post' | 'put' | 'patch' | 'delete', path: string, body?: Body) {
    const csrf = await csrfOf(agent);
    return agent[method](path).set('Origin', ORIGIN).set('x-csrf-token', csrf).send(body ?? {});
  }
});
