import { randomUUID } from 'node:crypto';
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
import { findOrphans, releaseAsset } from '../src/media/media-lifecycle.js';
import { OBJECT_STORAGE } from '../src/storage/storage.module.js';
import { type ObjectStorage } from '../src/storage/storage.js';
import { resetTestStorage } from './support/test-storage.js';
import { truncateTables } from './support/truncate.js';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Correct-horse1!';
const ARTICLES = '/api/v1/creator/articles';

type Agent = ReturnType<typeof request.agent>;
type Body = Record<string, unknown>;

describe('Creator articles', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let mailer: MailerService;
  let storage: ObjectStorage;
  let png: Buffer;

  beforeAll(async () => {
    await resetTestStorage();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    mailer = app.get(MailerService);
    storage = app.get<ObjectStorage>(OBJECT_STORAGE);
    png = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 21, g: 94, b: 99 } } })
      .png()
      .toBuffer();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await truncateTables(prisma, 'TRUNCATE TABLE "users", "media_assets", "tags", "categories" CASCADE');
    await prisma.client.topic.deleteMany({ where: { slug: { startsWith: 'e2e-article-' } } });
    mailer.captured.length = 0;
    app.get(RateLimitService).reset();
  });

  it('lets only authors create drafts, once per creation key, without trusting client identity', async () => {
    const reader = await member('reader@example.com');
    await reader.get(ARTICLES).expect(403);
    expect((await mutate(reader, 'post', ARTICLES, createBody())).status).toBe(403);
    await request(app.getHttpServer()).get(ARTICLES).expect(401);

    const writer = await author('writer@example.com', 'first-writer');
    const creationKey = randomUUID();
    const first = await mutate(writer, 'post', ARTICLES, createBody({ title: 'First' }, creationKey));
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({ contentType: 'ARTICLE', locale: 'en', archivedAt: null });
    expect(first.body.data.draft).toMatchObject({ title: 'First', lockVersion: 0, wordCount: 2 });

    const retried = await mutate(writer, 'post', ARTICLES, createBody({ title: 'Retried' }, creationKey));
    expect(retried.body.data.id).toBe(first.body.data.id);
    expect(retried.body.data.draft.title).toBe('First');
    expect(await prisma.client.article.count()).toBe(1);

    const forged = await mutate(writer, 'post', ARTICLES, { ...createBody(), authorId: randomUUID() });
    expect(forged.status).toBe(400);
    const noCsrf = await writer.post(ARTICLES).set('Origin', ORIGIN).send(createBody());
    expect(noCsrf.status).toBe(403);

    const listed = await writer.get(ARTICLES).expect(200);
    expect(listed.headers['cache-control']).toBe('private, no-store');
    expect(listed.body.meta).toMatchObject({ total: 1, counts: { all: 1, draft: 1, archived: 0 } });
    expect(listed.body.data[0]).toMatchObject({ id: first.body.data.id, title: 'First', readingMinutes: 1 });

    const audit = await prisma.client.auditEvent.findMany({ where: { action: 'article.created' } });
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain('Hello world');
  });

  it('keeps drafts private to their author', async () => {
    const alice = await author('alice@example.com', 'alice-writer');
    const bob = await author('bob@example.com', 'bob-writer');
    const article = await create(alice, { title: 'Secret plan' });
    const path = `${ARTICLES}/${article.id}`;

    await bob.get(path).expect(404);
    await bob.get(`${path}/preview`).expect(404);
    await bob.get(`${path}/revisions`).expect(404);
    expect((await save(bob, article.id, 0, { title: 'Hijacked' })).res.status).toBe(404);
    expect((await mutate(bob, 'post', `${path}/archive`)).status).toBe(404);
    expect((await mutate(bob, 'post', `${path}/revisions`, { lockVersion: 0 })).status).toBe(404);
    expect((await bob.get(ARTICLES).expect(200)).body.meta.total).toBe(0);
    await alice.get(`${ARTICLES}/not-a-uuid`).expect(400);
    expect((await alice.get(path).expect(200)).body.data.draft.title).toBe('Secret plan');
  });

  it('saves incomplete drafts with compare-and-swap versions and reconcilable save IDs', async () => {
    const writer = await author('cas@example.com', 'cas-writer');
    const article = await create(writer, { title: '', content: emptyDoc() });
    expect(article.draft.wordCount).toBe(0);

    const first = await save(writer, article.id, 0, {
      title: 'Draft',
      slug: 'My First Slug',
      content: doc('One two three'),
    });
    expect(first.res.status).toBe(200);
    expect(first.res.body.data).toMatchObject({ lockVersion: 1, slug: 'my-first-slug', wordCount: 3 });
    const detail = (await writer.get(`${ARTICLES}/${article.id}`).expect(200)).body.data;
    expect(detail.draft).toMatchObject({ title: 'Draft', lockVersion: 1, lastSaveId: first.saveId });

    const otherTab = await save(writer, article.id, 0, { title: 'Other tab' });
    expect([otherTab.res.status, otherTab.res.body.error.code]).toEqual([409, 'DRAFT_VERSION_CONFLICT']);
    // Replaying a write whose result was uncertain never overwrites blindly.
    const replay = await mutate(writer, 'put', `${ARTICLES}/${article.id}/draft`, first.body);
    expect(replay.status).toBe(409);
    expect((await writer.get(`${ARTICLES}/${article.id}`)).body.data.draft.title).toBe('Draft');

    const other = await create(writer);
    const taken = await save(writer, other.id, 0, { slug: 'my-first-slug' });
    expect([taken.res.status, taken.res.body.error.code]).toEqual([409, 'ARTICLE_SLUG_TAKEN']);
    const invalid = await save(writer, other.id, 0, { slug: '!!!' });
    expect(invalid.res.body.error.code).toBe('ARTICLE_SLUG_INVALID');
    expect(await prisma.client.articleRevision.count()).toBe(0);
  });

  it('rejects malformed rich text and unsafe links, and stores safe content without extras', async () => {
    const writer = await author('content@example.com', 'content-writer');
    const article = await create(writer);
    const nested = Array.from({ length: 14 }).reduce<Body>(
      (inner) => ({ type: 'blockquote', content: [inner] }),
      { type: 'paragraph', content: [{ type: 'text', text: 'deep' }] },
    );
    const invalid: Array<[string, Body, string]> = [
      ['unknown node', { content: { type: 'doc', content: [{ type: 'script', content: [] }] } }, 'ARTICLE_CONTENT_INVALID'],
      ['heading 1', { content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 } }] } }, 'ARTICLE_CONTENT_INVALID'],
      ['javascript link', { content: linkDoc('javascript:alert(1)') }, 'ARTICLE_CONTENT_INVALID'],
      ['data link', { content: linkDoc('data:text/html,<script>1</script>') }, 'ARTICLE_CONTENT_INVALID'],
      ['style attribute', { content: { type: 'doc', content: [{ type: 'paragraph', attrs: { style: 'x' } }] } }, 'ARTICLE_CONTENT_INVALID'],
      ['image url', { content: { type: 'doc', content: [{ type: 'image', attrs: { assetId: 'https://evil.example/x.png' } }] } }, 'ARTICLE_CONTENT_INVALID'],
      ['too deep', { content: { type: 'doc', content: [nested] } }, 'ARTICLE_CONTENT_INVALID'],
      ['control character', { content: doc('bad\u0000text') }, 'ARTICLE_CONTENT_INVALID'],
      ['javascript source', { sources: [{ title: 'x', url: 'javascript:alert(1)' }] }, 'SOURCE_URL_INVALID'],
      ['ftp source', { sources: [{ title: 'x', url: 'ftp://example.com/file' }] }, 'SOURCE_URL_INVALID'],
      ['too many tags', { tagIds: Array.from({ length: 11 }, () => randomUUID()) }, 'TOO_MANY_TAGS'],
      ['long title', { title: 'x'.repeat(170) }, 'VALIDATION_ERROR'],
    ];
    for (const [name, overrides, code] of invalid) {
      const { res } = await save(writer, article.id, 0, overrides);
      expect([name, res.status, res.body.error?.code]).toEqual([name, 400, code]);
    }

    const huge = { type: 'doc', content: Array.from({ length: 60 }, () => doc('y'.repeat(19_000)).content[0]) };
    expect((await save(writer, article.id, 0, { content: huge })).res.status).toBe(413);

    const safe = await save(writer, article.id, 0, {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '<script>alert(1)</script> ' },
              {
                type: 'text',
                text: 'docs',
                marks: [{ type: 'link', attrs: { href: 'https://example.com/a', target: '_blank', rel: 'noopener', class: null } }],
              },
            ],
          },
        ],
      },
    });
    expect(safe.res.status).toBe(200);
    const stored = (await writer.get(`${ARTICLES}/${article.id}`)).body.data.draft.content;
    expect(stored.content[0].content[0].text).toBe('<script>alert(1)</script> ');
    expect(stored.content[0].content[1].marks).toEqual([{ type: 'link', attrs: { href: 'https://example.com/a' } }]);
  });

  it('validates taxonomy selections and keeps existing ones after they are disabled', async () => {
    const writer = await author('taxonomy@example.com', 'taxonomy-writer');
    const science = await category('science', 'Science', true);
    const retired = await category('retired', 'Retired', false);
    const topic = await prisma.client.topic.create({
      data: {
        slug: 'e2e-article-physics',
        icon: 'atom',
        translations: { create: { locale: 'en', name: 'E2E Physics', description: 'Test topic' } },
      },
    });
    const react = await prisma.client.tag.create({ data: { name: 'React', slug: 'react' } });
    const old = await prisma.client.tag.create({ data: { name: 'Old', slug: 'old', isActive: false } });

    const options = (await writer.get('/api/v1/creator/taxonomy').expect(200)).body.data;
    expect(options.categories).toEqual([{ id: science.id, name: 'Science' }]);
    expect(options.topics).toContainEqual({ id: topic.id, name: 'E2E Physics' });
    const tags = (await writer.get('/api/v1/creator/tags?q=e').expect(200)).body.data;
    expect(tags).toEqual([{ id: react.id, name: 'React' }]);

    const article = await create(writer);
    const cases: Array<[Body, string]> = [
      [{ categoryId: retired.id }, 'CATEGORY_UNAVAILABLE'],
      [{ topicIds: [randomUUID()] }, 'TOPIC_UNAVAILABLE'],
      [{ tagIds: [old.id] }, 'TAG_UNAVAILABLE'],
      [{ topicIds: Array.from({ length: 6 }, () => randomUUID()) }, 'TOO_MANY_TOPICS'],
    ];
    for (const [overrides, code] of cases) {
      expect((await save(writer, article.id, 0, overrides)).res.body.error.code).toBe(code);
    }

    const selection = { categoryId: science.id, topicIds: [topic.id], tagIds: [react.id] };
    expect((await save(writer, article.id, 0, selection)).res.status).toBe(200);
    await prisma.client.category.update({ where: { id: science.id }, data: { isActive: false } });
    await prisma.client.tag.update({ where: { id: react.id }, data: { isActive: false } });

    const kept = await save(writer, article.id, 1, { ...selection, title: 'Still here' });
    expect(kept.res.status).toBe(200);
    const detail = (await writer.get(`${ARTICLES}/${article.id}`)).body.data;
    expect(detail.taxonomy.category).toEqual({ id: science.id, name: 'Science', isActive: false });
    expect(detail.taxonomy.tags).toEqual([{ id: react.id, name: 'React', isActive: false }]);
    expect(detail.taxonomy.topics).toEqual([{ id: topic.id, name: 'E2E Physics', isActive: true }]);
  });

  it('attaches only the author\'s own images and never releases one a revision still uses', async () => {
    const writer = await author('media@example.com', 'media-writer');
    const other = await author('media-other@example.com', 'media-other');
    const reader = await member('media-reader@example.com');
    expect((await upload(reader, 'ARTICLE_IMAGE')).status).toBe(403);

    const cover = (await upload(writer, 'ARTICLE_COVER')).body.data;
    const inline = (await upload(writer, 'ARTICLE_IMAGE')).body.data;
    const foreign = (await upload(other, 'ARTICLE_IMAGE')).body.data;
    const avatar = (await upload(writer, 'USER_AVATAR')).body.data;
    const article = await create(writer);

    const stolen = await save(writer, article.id, 0, { content: imageDoc(foreign.id) });
    expect(stolen.res.body.error.code).toBe('MEDIA_UNAVAILABLE');
    const wrongPurpose = await save(writer, article.id, 0, { coverAssetId: avatar.id });
    expect(wrongPurpose.res.body.error.code).toBe('MEDIA_UNAVAILABLE');

    const saved = await save(writer, article.id, 0, {
      coverAssetId: cover.id,
      coverAlt: 'A teal field',
      coverCredit: 'Studio',
      content: imageDoc(inline.id),
    });
    expect(saved.res.status).toBe(200);
    const detail = (await writer.get(`${ARTICLES}/${article.id}`)).body.data;
    expect(detail.draft).toMatchObject({ coverUrl: cover.url, coverAlt: 'A teal field', coverCredit: 'Studio' });
    await writer.get(inline.url).expect(200);
    await other.get(inline.url).expect(404);

    const checkpoint = await mutate(writer, 'post', `${ARTICLES}/${article.id}/revisions`, { lockVersion: 1 });
    expect(checkpoint.body.data).toMatchObject({ created: true, revision: { version: 1 } });
    expect((await save(writer, article.id, 1, { content: doc('No images now') })).res.status).toBe(200);

    const later = new Date(Date.now() + 60_000);
    const orphanIds = async () => (await findOrphans(prisma.client, later)).map((asset) => asset.id);
    expect(await orphanIds()).not.toEqual(expect.arrayContaining([inline.id]));
    expect(await orphanIds()).not.toEqual(expect.arrayContaining([cover.id]));
    expect(await releaseAsset(prisma.client, storage, inline.id)).toBe('referenced');
    await writer.get(inline.url).expect(200);

    // Retention is 5 in tests: five newer checkpoints prune version 1 and free its images.
    let lockVersion = 2;
    for (let index = 0; index < 5; index += 1) {
      await save(writer, article.id, lockVersion, { title: `Pass ${index}` });
      lockVersion += 1;
      const next = await mutate(writer, 'post', `${ARTICLES}/${article.id}/revisions`, { lockVersion });
      expect(next.body.data.created).toBe(true);
    }
    const versions = (await writer.get(`${ARTICLES}/${article.id}/revisions`)).body.data.map(
      (revision: { version: number }) => revision.version,
    );
    expect(versions).toEqual([6, 5, 4, 3, 2]);
    expect(await orphanIds()).toEqual(expect.arrayContaining([inline.id, cover.id]));
  });

  it('creates checkpoints only on change and restores one as a new draft version', async () => {
    const writer = await author('revisions@example.com', 'revision-writer');
    const article = await create(writer, {
      title: 'V1',
      sources: [{ title: 'Paper', url: 'https://example.com/paper', notes: 'check figure 2' }],
    });
    const path = `${ARTICLES}/${article.id}`;

    const first = await mutate(writer, 'post', `${path}/revisions`, { lockVersion: 0 });
    expect(first.body.data).toMatchObject({ created: true, revision: { version: 1, title: 'V1' } });
    const again = await mutate(writer, 'post', `${path}/revisions`, { lockVersion: 0 });
    expect(again.body.data).toMatchObject({ created: false, revision: { version: 1 } });

    await save(writer, article.id, 0, { title: 'V2', content: doc('Second take') });
    expect((await writer.get(path)).body.data.changedSinceRevision).toBe(true);

    const revisionId = first.body.data.revision.id as string;
    const stale = await mutate(writer, 'post', `${path}/revisions/${revisionId}/restore`, { lockVersion: 0 });
    expect([stale.status, stale.body.error.code]).toEqual([409, 'DRAFT_VERSION_CONFLICT']);

    const restored = await mutate(writer, 'post', `${path}/revisions/${revisionId}/restore`, { lockVersion: 1 });
    expect(restored.status).toBe(200);
    expect(restored.body.data.draft).toMatchObject({ title: 'V1', lockVersion: 2, lastSaveId: null });
    expect(restored.body.data.draft.sources).toEqual([
      { title: 'Paper', url: 'https://example.com/paper', notes: 'check figure 2' },
    ]);

    const list = (await writer.get(`${path}/revisions`)).body.data;
    expect(list.map((revision: { version: number; title: string }) => [revision.version, revision.title])).toEqual([
      [2, 'V2'],
      [1, 'V1'],
    ]);
    const v2 = (await writer.get(`${path}/revisions/${list[0].id}`)).body.data;
    expect(v2).toMatchObject({ title: 'V2', wordCount: 2 });
    expect(await prisma.client.auditEvent.count({ where: { action: 'article.revision.restored' } })).toBe(1);
  });

  it('rejects a kept local copy based on a version a third tab has since replaced', async () => {
    const writer = await author('tabs@example.com', 'tabs-writer');
    const article = await create(writer, { title: 'Start' });
    const path = `${ARTICLES}/${article.id}`;

    expect((await save(writer, article.id, 0, { title: 'Tab A' })).res.status).toBe(200);
    const tabB = await save(writer, article.id, 0, { title: 'Tab B' });
    expect(tabB.res.status).toBe(409);
    expect((await save(writer, article.id, 1, { title: 'Tab C' })).res.status).toBe(200);

    // Tab B chooses "Keep mine" against the version it saw at conflict time (1), not the latest.
    const keepMine = await save(writer, article.id, 1, { title: 'Tab B' });
    expect([keepMine.res.status, keepMine.res.body.error.code]).toEqual([409, 'DRAFT_VERSION_CONFLICT']);
    expect((await writer.get(path)).body.data.draft).toMatchObject({ title: 'Tab C', lockVersion: 2 });

    expect((await save(writer, article.id, 2, { title: 'Tab B' })).res.status).toBe(200);
    expect((await writer.get(path)).body.data.draft).toMatchObject({ title: 'Tab B', lockVersion: 3 });
  });

  it('keeps the newest versions at the retention limit and reports what it removes', async () => {
    // Retention is 5 in tests.
    const writer = await author('limit@example.com', 'limit-writer');
    const article = await create(writer, { title: 'V0' });
    const path = `${ARTICLES}/${article.id}`;
    let lockVersion = 0;
    const checkpoint = async (title: string) => {
      expect((await save(writer, article.id, lockVersion, { title })).res.status).toBe(200);
      lockVersion += 1;
      return (await mutate(writer, 'post', `${path}/revisions`, { lockVersion })).body.data;
    };

    for (let version = 1; version <= 4; version += 1) {
      expect(await checkpoint(`V${version}`)).toMatchObject({ created: true, pruned: [], limit: 5 });
    }
    expect(await checkpoint('V5')).toMatchObject({ created: true, revision: { version: 5 }, pruned: [] });
    expect(await checkpoint('V6')).toMatchObject({ created: true, revision: { version: 6 }, pruned: [1] });
    const duplicate = await mutate(writer, 'post', `${path}/revisions`, { lockVersion });
    expect(duplicate.body.data).toMatchObject({ created: false, revision: { version: 6 }, pruned: [] });

    const listed = (await writer.get(`${path}/revisions`)).body;
    expect(listed.meta).toEqual({ limit: 5 });
    expect(listed.data.map((row: { version: number }) => row.version)).toEqual([6, 5, 4, 3, 2]);

    // Restoring the oldest kept version with unsaved changes saves those changes first, and the
    // version being restored survives the pruning that save causes.
    expect((await save(writer, article.id, lockVersion, { title: 'Unsaved' })).res.status).toBe(200);
    lockVersion += 1;
    const oldest = listed.data[4] as { id: string };
    const restored = await mutate(writer, 'post', `${path}/revisions/${oldest.id}/restore`, { lockVersion });
    expect(restored.status).toBe(200);
    expect(restored.body.data.draft.title).toBe('V2');
    const after = (await writer.get(`${path}/revisions`)).body.data;
    expect(after.map((row: { version: number; title: string }) => [row.version, row.title])).toEqual([
      [7, 'Unsaved'],
      [6, 'V6'],
      [5, 'V5'],
      [4, 'V4'],
      [2, 'V2'],
    ]);
    const audits = await prisma.client.auditEvent.findMany({
      where: { action: { in: ['article.revision.created', 'article.revision.restored'] } },
      orderBy: { createdAt: 'asc' },
      select: { action: true, metadata: true },
    });
    expect(audits.find((event) => (event.metadata as { version: number }).version === 6)?.metadata).toMatchObject({
      prunedVersions: '1',
    });
    expect(audits.at(-1)).toMatchObject({
      action: 'article.revision.restored',
      metadata: { version: 2, savedVersion: 7, prunedVersions: '3' },
    });

    // Concurrent requests for the same draft create one version, never two with the same number.
    lockVersion += 1;
    expect((await save(writer, article.id, lockVersion, { title: 'Parallel' })).res.status).toBe(200);
    lockVersion += 1;
    const results = await Promise.all(
      [0, 1].map(() => mutate(writer, 'post', `${path}/revisions`, { lockVersion })),
    );
    expect(results.map((res) => res.status)).toEqual([201, 201]);
    expect(results.filter((res) => res.body.data.created)).toHaveLength(1);
    const final = await prisma.client.articleRevision.findMany({ select: { version: true } });
    expect(final).toHaveLength(5);
    expect(new Set(final.map((row) => row.version)).size).toBe(5);
  });

  it('serves the private preview only to its author, without private notes', async () => {
    const writer = await author('preview@example.com', 'preview-writer');
    const other = await author('preview-other@example.com', 'preview-other');
    const reader = await member('preview-reader@example.com');
    const article = await create(writer, {
      title: 'Previewed',
      sources: [{ title: 'Source', url: 'https://example.com/s', notes: 'secret note' }],
    });
    const path = `${ARTICLES}/${article.id}/preview`;

    const preview = await writer.get(path).expect(200);
    expect(preview.headers['cache-control']).toBe('private, no-store');
    expect(preview.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(preview.body.data).toMatchObject({
      title: 'Previewed',
      authorName: 'Mira Stone',
      lockVersion: 0,
      sources: [{ title: 'Source', url: 'https://example.com/s' }],
    });
    expect(JSON.stringify(preview.body)).not.toContain('secret note');

    await other.get(path).expect(404);
    await reader.get(path).expect(403);
    await request(app.getHttpServer()).get(path).expect(401);
  });

  it('blocks suspended and deactivated authors', async () => {
    const writer = await author('suspended@example.com', 'suspended-writer');
    const article = await create(writer);
    await prisma.client.authorProfile.updateMany({ data: { status: 'SUSPENDED' } });
    const blocked = await writer.get(ARTICLES);
    expect([blocked.status, blocked.body.error.code]).toEqual([403, 'AUTHOR_SUSPENDED']);
    expect((await save(writer, article.id, 0, { title: 'No' })).res.body.error.code).toBe('AUTHOR_SUSPENDED');

    await prisma.client.authorProfile.updateMany({ data: { status: 'DRAFT_ONLY' } });
    expect((await mutate(writer, 'post', '/api/v1/authors/me/deactivate')).status).toBe(200);
    expect((await writer.get(ARTICLES)).status).toBe(403);
    expect((await mutate(writer, 'post', ARTICLES, createBody())).status).toBe(403);
  });

  it('archives and restores articles', async () => {
    const writer = await author('archive@example.com', 'archive-writer');
    const article = await create(writer, { title: 'Old idea' });
    const path = `${ARTICLES}/${article.id}`;

    const archived = await mutate(writer, 'post', `${path}/archive`);
    expect(archived.body.data.archivedAt).not.toBeNull();
    const list = (await writer.get(`${ARTICLES}?status=archived`)).body;
    expect(list.data.map((row: { id: string }) => row.id)).toEqual([article.id]);
    expect(list.meta).toMatchObject({ counts: { all: 0, draft: 0, archived: 1 } });
    expect((await save(writer, article.id, 0, { title: 'Edit' })).res.body.error.code).toBe('ARTICLE_ARCHIVED');
    expect((await mutate(writer, 'post', `${path}/revisions`, { lockVersion: 0 })).body.error.code).toBe(
      'ARTICLE_ARCHIVED',
    );
    expect((await writer.get(`${path}/preview`)).body.data.archived).toBe(true);

    const restored = await mutate(writer, 'post', `${path}/restore`);
    expect(restored.body.data.archivedAt).toBeNull();
    expect((await save(writer, article.id, 0, { title: 'Revived' })).res.status).toBe(200);
    expect(
      await prisma.client.auditEvent.count({ where: { action: { in: ['article.archived', 'article.restored'] } } }),
    ).toBe(2);
  });

  function doc(...paragraphs: string[]) {
    return {
      type: 'doc',
      content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
    };
  }

  function emptyDoc() {
    return { type: 'doc', content: [{ type: 'paragraph' }] };
  }

  function linkDoc(href: string) {
    return {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href } }] }] }],
    };
  }

  function imageDoc(assetId: string) {
    return {
      type: 'doc',
      content: [doc('Intro').content[0], { type: 'image', attrs: { assetId, alt: 'Chart', caption: '', credit: null } }],
    };
  }

  function draft(overrides: Body = {}): Body {
    return {
      contentType: 'ARTICLE',
      title: '',
      subtitle: '',
      slug: null,
      content: doc('Hello world'),
      coverAssetId: null,
      coverAlt: '',
      coverCredit: '',
      categoryId: null,
      topicIds: [],
      tagIds: [],
      seoTitle: '',
      seoDescription: '',
      sources: [],
      ...overrides,
    };
  }

  function createBody(overrides: Body = {}, creationKey = randomUUID()): Body {
    return { ...draft(overrides), creationKey, saveId: randomUUID() };
  }

  async function create(agent: Agent, overrides: Body = {}) {
    const response = await mutate(agent, 'post', ARTICLES, createBody(overrides));
    expect(response.status).toBe(201);
    return response.body.data as { id: string; draft: { wordCount: number } };
  }

  async function save(agent: Agent, id: string, lockVersion: number, overrides: Body = {}) {
    const saveId = randomUUID();
    const body = { ...draft(overrides), lockVersion, saveId };
    const res = await mutate(agent, 'put', `${ARTICLES}/${id}/draft`, body);
    return { res, saveId, body };
  }

  async function category(slug: string, name: string, isActive: boolean) {
    return prisma.client.category.create({
      data: { slug, isActive, translations: { create: { locale: 'en', name, description: '' } } },
    });
  }

  async function upload(agent: Agent, purpose: string) {
    return agent
      .post(`/api/v1/media?purpose=${purpose}`)
      .set('Origin', ORIGIN)
      .set('x-csrf-token', await csrfOf(agent))
      .attach('file', png, { filename: 'upload.png', contentType: 'image/png' });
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

  async function member(email: string): Promise<Agent> {
    const server = app.getHttpServer();
    await request(server)
      .post('/api/v1/auth/register')
      .set('Origin', ORIGIN)
      .send({ fullName: 'Test User', email, password: PASSWORD })
      .expect(202);
    const message = [...mailer.captured]
      .reverse()
      .find((item) => item.template === 'email-verification' && item.to === email);
    const token = new URL(message?.text.match(/https?:\/\/\S+/)?.[0] ?? 'http://x').searchParams.get('token');
    await request(server).post('/api/v1/auth/verify-email').set('Origin', ORIGIN).send({ token }).expect(200);
    const agent = request.agent(server);
    await agent.post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }).expect(200);
    return agent;
  }

  async function csrfOf(agent: Agent): Promise<string> {
    const response = await agent.get('/api/v1/auth/csrf').expect(200);
    return response.body.data.csrfToken as string;
  }

  async function mutate(agent: Agent, method: 'post' | 'put' | 'patch' | 'delete', path: string, body?: Body) {
    const csrf = await csrfOf(agent);
    return agent[method](path).set('Origin', ORIGIN).set('x-csrf-token', csrf).send(body ?? {});
  }
});
