import { randomUUID } from 'node:crypto';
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
import { ORIGIN, publishing, type Agent } from './support/publishing.js';

const PUBLIC = '/api/v1/public';
const LONG = 120_000;
/** Viewer-specific or private data that must never appear in a public response. */
const VIEWER_FIELDS = /"(reaction|bookmarked|following|own|self|followerId|userId)"|@example\.com/;

describe('Reader engagement', () => {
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
    flow = publishing(app, 'e2e-engage-');
    guest = () => request(app.getHttpServer());
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await prisma.client.$executeRawUnsafe('TRUNCATE TABLE "users", "media_assets", "tags", "categories" CASCADE');
    await prisma.client.topic.deleteMany({ where: { slug: { startsWith: 'e2e-engage-' } } });
    app.get(MailerService).captured.length = 0;
    app.get(RateLimitService).reset();
  });

  /** One writer with one live article, a desk to publish, and a reader. */
  async function scene(prefix: string) {
    const fixture = await flow.taxonomy();
    const writer = await flow.author(`${prefix}-writer@example.com`, `${prefix}-writer`);
    const desk = await flow.staff(`${prefix}-desk@example.com`);
    const reader = await flow.member(`${prefix}-reader@example.com`);
    const slug = `${prefix}-article`;
    const articleId = await flow.publishNew(writer, desk, fixture, slug);
    const authorId = (await guest().get(`${PUBLIC}/authors/${prefix}-writer`).expect(200)).body.data.id as string;
    return { fixture, writer, desk, reader, slug, articleId, authorId };
  }

  const react = (agent: Agent, articleId: string, type: string) => flow.mutate(agent, 'put', `/api/v1/articles/${articleId}/reaction`, { type });
  const unreact = (agent: Agent, articleId: string) => flow.mutate(agent, 'delete', `/api/v1/articles/${articleId}/reaction`);
  const counts = async (slug: string) => (await guest().get(`${PUBLIC}/articles/${slug}`).expect(200)).body.data.reactions;

  it(
    'lets readers like, switch, remove and repeat reactions with exact public counts',
    async () => {
      const { writer, desk, reader, slug, articleId } = await scene('react');
      const second = await flow.member('react-second@example.com');

      // Guests read counts but cannot react, and nothing is recorded for them.
      expect(await counts(slug)).toEqual({ likes: 0, dislikes: 0 });
      await guest().put(`/api/v1/articles/${articleId}/reaction`).set('Origin', ORIGIN).send({ type: 'LIKE' }).expect(401);
      await guest().delete(`/api/v1/articles/${articleId}/reaction`).set('Origin', ORIGIN).expect(401);

      const liked = await react(reader, articleId, 'LIKE');
      expect(liked.status).toBe(200);
      expect(liked.headers['cache-control']).toBe('private, no-store');
      expect(liked.body.data).toEqual({ articleId, reaction: 'LIKE', likes: 1, dislikes: 0 });
      // Repeating the same desired state changes nothing.
      expect((await react(reader, articleId, 'LIKE')).body.data).toMatchObject({ reaction: 'LIKE', likes: 1 });
      expect(await prisma.client.articleReaction.count()).toBe(1);

      expect((await react(reader, articleId, 'DISLIKE')).body.data).toEqual({ articleId, reaction: 'DISLIKE', likes: 0, dislikes: 1 });
      expect((await react(reader, articleId, 'LIKE')).body.data).toMatchObject({ reaction: 'LIKE', likes: 1, dislikes: 0 });
      expect((await react(second, articleId, 'DISLIKE')).body.data).toMatchObject({ reaction: 'DISLIKE', likes: 1, dislikes: 1 });
      expect(await counts(slug)).toEqual({ likes: 1, dislikes: 1 });

      expect((await unreact(reader, articleId)).body.data).toEqual({ articleId, reaction: null, likes: 0, dislikes: 1 });
      expect((await unreact(reader, articleId)).body.data).toMatchObject({ reaction: null, likes: 0 });
      expect(await counts(slug)).toEqual({ likes: 0, dislikes: 1 });

      // Authors cannot react to their own writing; staff get no exception either way.
      expect((await react(writer, articleId, 'LIKE')).status).toBe(403);
      expect((await react(writer, articleId, 'LIKE')).body.error.code).toBe('OWN_ARTICLE');
      expect((await react(desk, articleId, 'LIKE')).status).toBe(200);

      // Suspended accounts drop out of public counts without losing their rows.
      await prisma.client.user.update({ where: { emailNormalized: 'react-second@example.com' }, data: { status: 'SUSPENDED' } });
      expect(await counts(slug)).toEqual({ likes: 1, dislikes: 0 });
      expect(await prisma.client.articleReaction.count()).toBe(2);
    },
    LONG,
  );

  it(
    'keeps one reaction per reader under concurrent requests',
    async () => {
      const { reader, articleId, slug } = await scene('race');
      const csrf = await flow.csrfOf(reader);
      const send = (type: string) =>
        reader.put(`/api/v1/articles/${articleId}/reaction`).set('Origin', ORIGIN).set('x-csrf-token', csrf).send({ type });
      const results = await Promise.all(['LIKE', 'DISLIKE', 'LIKE', 'DISLIKE', 'LIKE', 'LIKE', 'DISLIKE', 'LIKE'].map(send));
      expect(results.every((res) => res.status === 200)).toBe(true);
      expect(await prisma.client.articleReaction.count({ where: { articleId } })).toBe(1);
      const total = await counts(slug);
      expect(total.likes + total.dislikes).toBe(1);

      const saves = await Promise.all(
        Array.from({ length: 6 }, () => reader.put(`/api/v1/articles/${articleId}/bookmark`).set('Origin', ORIGIN).set('x-csrf-token', csrf).send({})),
      );
      expect(saves.every((res) => res.status === 200)).toBe(true);
      expect(await prisma.client.articleBookmark.count({ where: { articleId } })).toBe(1);
    },
    LONG,
  );

  it(
    'rejects reactions and bookmarks for articles that are not live, and invalid or forged requests',
    async () => {
      const { fixture, writer, desk, reader, articleId } = await scene('gate');
      const retracted = await flow.publishNew(writer, desk, fixture, 'gate-retracted');
      await flow.unpublish(desk, retracted);

      for (const id of [retracted, randomUUID()]) {
        expect((await react(reader, id, 'LIKE')).status).toBe(404);
        expect((await flow.mutate(reader, 'put', `/api/v1/articles/${id}/bookmark`)).status).toBe(404);
      }
      expect((await react(reader, articleId, 'LOVE')).status).toBe(400);
      expect((await react(reader, articleId, '')).status).toBe(400);
      expect((await flow.mutate(reader, 'put', '/api/v1/articles/not-a-uuid/reaction', { type: 'LIKE' })).status).toBe(400);
      expect((await flow.mutate(reader, 'put', '/api/v1/authors/not-a-uuid/follow')).status).toBe(400);

      // Mutations need the CSRF token and a trusted origin, like every other write.
      await reader.put(`/api/v1/articles/${articleId}/reaction`).set('Origin', ORIGIN).send({ type: 'LIKE' }).expect(403);
      const csrf = await flow.csrfOf(reader);
      await reader.put(`/api/v1/articles/${articleId}/reaction`).set('Origin', 'https://evil.example').set('x-csrf-token', csrf).send({ type: 'LIKE' }).expect(403);
      await reader.put(`/api/v1/articles/${articleId}/bookmark`).set('Origin', ORIGIN).set('x-csrf-token', 'forged').send({}).expect(403);
      await reader.put(`/api/v1/articles/${articleId}/reaction`).set('Origin', ORIGIN).set('x-csrf-token', csrf).set('Content-Type', 'text/plain').send('type=LIKE').expect(415);
      expect(await prisma.client.articleReaction.count()).toBe(0);
      expect(await prisma.client.articleBookmark.count()).toBe(0);

      // A client cannot set counts: extra fields are rejected, and counts come from rows.
      expect((await flow.mutate(reader, 'put', `/api/v1/articles/${articleId}/reaction`, { type: 'LIKE', likes: 9000 })).status).toBe(400);

      // Engagement writes have their own per-account limit (120 a minute). The bucket is filled
      // directly so the HTTP request that goes over the limit is the only one sent.
      const limits = app.get(RateLimitService);
      limits.reset();
      const readerId = (await reader.get('/api/v1/auth/me').expect(200)).body.data.id as string;
      for (let used = 0; used < 120; used += 1) limits.consume('engagement-write', readerId, 120, 60);
      const limited = await reader.put(`/api/v1/articles/${articleId}/bookmark`).set('Origin', ORIGIN).set('x-csrf-token', csrf).send({});
      expect(limited.status).toBe(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');
      expect(await prisma.client.articleBookmark.count()).toBe(0);
      // The limit is per account: another reader is unaffected.
      expect((await flow.mutate(writer, 'put', `/api/v1/articles/${articleId}/bookmark`)).status).toBe(200);
      limits.reset();
    },
    LONG,
  );

  it(
    'keeps bookmarks private, idempotent and safe when the article becomes unavailable',
    async () => {
      const { fixture, writer, desk, reader, articleId, slug } = await scene('save');
      const other = await flow.member('save-other@example.com');
      const second = await flow.publishNew(writer, desk, fixture, 'save-second', { title: 'A second saved article' });

      await guest().put(`/api/v1/articles/${articleId}/bookmark`).set('Origin', ORIGIN).send({}).expect(401);
      await guest().get('/api/v1/me/bookmarks').expect(401);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        expect((await flow.mutate(reader, 'put', `/api/v1/articles/${articleId}/bookmark`)).body.data).toEqual({ articleId, bookmarked: true });
      }
      await flow.mutate(reader, 'put', `/api/v1/articles/${second}/bookmark`);
      // Authors may save their own articles; saving is not a reaction.
      expect((await flow.mutate(writer, 'put', `/api/v1/articles/${articleId}/bookmark`)).status).toBe(200);
      expect(await counts(slug)).toEqual({ likes: 0, dislikes: 0 });

      const list = await reader.get('/api/v1/me/bookmarks').expect(200);
      expect(list.headers['cache-control']).toBe('private, no-store');
      expect(list.body.meta).toMatchObject({ page: 1, total: 2 });
      expect(list.body.data.map((item: { articleId: string }) => item.articleId)).toEqual([second, articleId]);
      expect(list.body.data[1].article).toMatchObject({ id: articleId, slug, title: 'How tides shape our coastlines' });
      // Each account sees only its own list.
      expect((await other.get('/api/v1/me/bookmarks').expect(200)).body.meta.total).toBe(0);
      expect((await writer.get('/api/v1/me/bookmarks').expect(200)).body.data.map((item: { articleId: string }) => item.articleId)).toEqual([articleId]);

      // Unpublishing keeps the bookmark but hides everything about the article.
      await flow.unpublish(desk, articleId);
      const hidden = (await reader.get('/api/v1/me/bookmarks').expect(200)).body;
      expect(hidden.meta.total).toBe(2);
      const gone = hidden.data.find((item: { articleId: string }) => item.articleId === articleId);
      expect(gone).toEqual({ articleId, at: expect.any(String), article: null });
      expect(JSON.stringify(hidden)).not.toMatch(/How tides shape|Private source note|save-article/);
      expect((await flow.mutate(reader, 'put', `/api/v1/articles/${articleId}/bookmark`)).status).toBe(404);

      // The reader can still remove it; removal is idempotent.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        expect((await flow.mutate(reader, 'delete', `/api/v1/articles/${articleId}/bookmark`)).body.data).toEqual({ articleId, bookmarked: false });
      }
      expect((await reader.get('/api/v1/me/bookmarks').expect(200)).body.meta.total).toBe(1);
      expect(await prisma.client.articleBookmark.count({ where: { articleId } })).toBe(1);
    },
    LONG,
  );

  it(
    'follows public authors only, never yourself, with accurate counts',
    async () => {
      const { writer, desk, reader, authorId } = await scene('follow');
      const second = await flow.member('follow-second@example.com');
      const follow = (agent: Agent, id: string) => flow.mutate(agent, 'put', `/api/v1/authors/${id}/follow`);
      const followers = async () => (await guest().get(`${PUBLIC}/authors/follow-writer`).expect(200)).body.data.followerCount;

      await guest().put(`/api/v1/authors/${authorId}/follow`).set('Origin', ORIGIN).send({}).expect(401);
      expect(await followers()).toBe(0);
      expect((await follow(reader, authorId)).body.data).toEqual({ authorId, following: true, followerCount: 1 });
      expect((await follow(reader, authorId)).body.data).toEqual({ authorId, following: true, followerCount: 1 });
      expect(await prisma.client.authorFollow.count()).toBe(1);
      expect((await follow(second, authorId)).body.data.followerCount).toBe(2);
      expect((await follow(desk, authorId)).body.data.followerCount).toBe(3);
      expect(await followers()).toBe(3);
      // The article page shows the same number.
      expect((await guest().get(`${PUBLIC}/articles/follow-article`).expect(200)).body.data.author).toMatchObject({ id: authorId, followerCount: 3 });

      const self = await follow(writer, authorId);
      expect(self.status).toBe(403);
      expect(self.body.error.code).toBe('SELF_FOLLOW');

      expect((await flow.mutate(second, 'delete', `/api/v1/authors/${authorId}/follow`)).body.data).toEqual({ authorId, following: false, followerCount: 2 });
      expect((await flow.mutate(second, 'delete', `/api/v1/authors/${authorId}/follow`)).body.data.following).toBe(false);
      expect(await followers()).toBe(2);

      // Authors who are not public cannot gain followers.
      await flow.author('follow-draft@example.com', 'follow-draft');
      const draftOnly = await prisma.client.authorProfile.findUniqueOrThrow({ where: { username: 'follow-draft' } });
      expect(draftOnly.status).toBe('DRAFT_ONLY');
      expect((await follow(reader, draftOnly.id)).status).toBe(404);
      expect((await follow(reader, randomUUID())).status).toBe(404);
      // An active author without published articles can be followed.
      await prisma.client.authorProfile.update({ where: { id: draftOnly.id }, data: { status: 'ACTIVE' } });
      expect((await follow(reader, draftOnly.id)).status).toBe(200);

      await prisma.client.authorProfile.update({ where: { id: authorId }, data: { status: 'SUSPENDED' } });
      expect((await follow(second, authorId)).status).toBe(404);
      await guest().get(`${PUBLIC}/authors/follow-writer`).expect(404);
      // Existing follows stay, but the suspended author is not shown in the reader's list.
      const following = (await reader.get('/api/v1/me/following').expect(200)).body;
      expect(following.meta.total).toBe(2);
      const hidden = following.data.find((item: { authorId: string }) => item.authorId === authorId);
      expect(hidden).toEqual({ authorId, followedAt: expect.any(String), author: null });
      expect(JSON.stringify(following)).not.toMatch(/follow-writer|Writer follow-writer/);
      // Unfollowing an unavailable author still works.
      expect((await flow.mutate(reader, 'delete', `/api/v1/authors/${authorId}/follow`)).body.data.following).toBe(false);

      await prisma.client.authorProfile.update({ where: { id: authorId }, data: { status: 'ACTIVE' } });
      expect(await followers()).toBe(1);
    },
    LONG,
  );

  it(
    'scopes personal activity and viewer state to the signed-in account',
    async () => {
      const { fixture, writer, desk, reader, articleId, authorId, slug } = await scene('mine');
      const other = await flow.member('mine-other@example.com');
      const disliked = await flow.publishNew(writer, desk, fixture, 'mine-second');
      await react(reader, articleId, 'LIKE');
      await react(reader, disliked, 'DISLIKE');
      await flow.mutate(reader, 'put', `/api/v1/articles/${articleId}/bookmark`);
      await flow.mutate(reader, 'put', `/api/v1/authors/${authorId}/follow`);

      const activity = (await reader.get('/api/v1/me/activity').expect(200)).body.data;
      expect(activity.liked).toMatchObject({ total: 1, items: [{ articleId, article: { slug } }] });
      expect(activity.disliked).toMatchObject({ total: 1, items: [{ articleId: disliked }] });
      expect(activity.saved).toMatchObject({ total: 1, items: [{ articleId }] });
      expect(activity.following).toMatchObject({ total: 1, items: [{ authorId, author: { username: 'mine-writer' } }] });
      const likes = (await reader.get('/api/v1/me/reactions?type=LIKE').expect(200)).body;
      expect(likes.meta.total).toBe(1);
      await reader.get('/api/v1/me/reactions?type=LOVE').expect(400);

      const empty = (await other.get('/api/v1/me/activity').expect(200)).body.data;
      expect(empty).toMatchObject({ liked: { total: 0 }, disliked: { total: 0 }, saved: { total: 0 }, following: { total: 0 } });
      await guest().get('/api/v1/me/activity').expect(401);

      const ids = `articles=${articleId},${disliked}&authors=${authorId}`;
      const state = (await reader.get(`/api/v1/me/engagement?${ids}`).expect(200)).body.data;
      expect(state).toEqual({
        articles: {
          [articleId]: { reaction: 'LIKE', bookmarked: true, own: false },
          [disliked]: { reaction: 'DISLIKE', bookmarked: false, own: false },
        },
        authors: { [authorId]: { following: true, self: false } },
      });
      const writerView = (await writer.get(`/api/v1/me/engagement?${ids}`).expect(200)).body.data;
      expect(writerView.articles[articleId]).toEqual({ reaction: null, bookmarked: false, own: true });
      expect(writerView.authors[authorId]).toEqual({ following: false, self: true });
      expect((await other.get(`/api/v1/me/engagement?${ids}`).expect(200)).body.data.articles[articleId].reaction).toBeNull();
      await guest().get(`/api/v1/me/engagement?${ids}`).expect(401);
      await reader.get('/api/v1/me/engagement?articles=nope').expect(400);
      const tooMany = Array.from({ length: 51 }, () => randomUUID()).join(',');
      await reader.get(`/api/v1/me/engagement?articles=${tooMany}`).expect(400);

      // Public responses are the same for everyone and carry no viewer state.
      const asGuest = (await guest().get(`${PUBLIC}/articles/${slug}`).expect(200)).body;
      const asReader = (await reader.get(`${PUBLIC}/articles/${slug}`).expect(200)).body;
      expect(asReader).toEqual(asGuest);
      const publicBodies = await Promise.all(
        [`/articles/${slug}`, '/articles', '/authors/mine-writer', '/authors', '/home', `/search?q=tides`].map(
          async (path) => (await reader.get(PUBLIC + path).expect(200)).body,
        ),
      );
      expect(JSON.stringify(publicBodies)).not.toMatch(VIEWER_FIELDS);
    },
    LONG,
  );

  it(
    'keeps engagement through new versions, unpublishing and republishing',
    async () => {
      const { fixture, writer, desk, reader, articleId, slug } = await scene('life');
      await react(reader, articleId, 'LIKE');
      await flow.mutate(reader, 'put', `/api/v1/articles/${articleId}/bookmark`);

      await flow.publishUpdate(writer, desk, fixture, articleId, slug, { title: 'Tides, revised and expanded' });
      const updated = (await guest().get(`${PUBLIC}/articles/${slug}`).expect(200)).body.data;
      expect(updated).toMatchObject({ title: 'Tides, revised and expanded', reactions: { likes: 1, dislikes: 0 } });
      expect((await reader.get('/api/v1/me/bookmarks').expect(200)).body.data[0].article.title).toBe('Tides, revised and expanded');

      await flow.unpublish(desk, articleId);
      await guest().get(`${PUBLIC}/articles/${slug}`).expect(404);
      expect(await prisma.client.articleReaction.count({ where: { articleId } })).toBe(1);
      const activity = (await reader.get('/api/v1/me/activity').expect(200)).body;
      expect(activity.data.liked.items).toEqual([{ articleId, at: expect.any(String), article: null }]);
      expect(JSON.stringify(activity)).not.toMatch(/Tides, revised|life-article/);
      expect((await react(reader, articleId, 'DISLIKE')).status).toBe(404);

      // Republishing restores everything without creating second rows.
      await flow.publishUpdate(writer, desk, fixture, articleId, slug, { title: 'Tides, back again' });
      const back = (await guest().get(`${PUBLIC}/articles/${slug}`).expect(200)).body.data;
      expect(back).toMatchObject({ title: 'Tides, back again', reactions: { likes: 1, dislikes: 0 } });
      expect((await reader.get('/api/v1/me/bookmarks').expect(200)).body.data).toMatchObject([{ articleId, article: { title: 'Tides, back again' } }]);
      expect(await prisma.client.articleReaction.count({ where: { articleId } })).toBe(1);
      expect(await prisma.client.articleBookmark.count({ where: { articleId } })).toBe(1);
    },
    LONG,
  );
});
