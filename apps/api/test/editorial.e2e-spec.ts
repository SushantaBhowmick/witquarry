import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { TOTP, URI } from 'otpauth';
import sharp from 'sharp';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { seedAccessCatalog } from '../src/auth/catalog.js';
import { MailerService } from '../src/auth/mailer.service.js';
import { RateLimitService } from '../src/auth/rate-limit.service.js';
import { CREATOR_TERMS_VERSION } from '../src/authors/terms.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { findOrphans } from '../src/media/media-lifecycle.js';
import { localStorageRoot } from '../src/storage/storage.js';
import { ensureTestStorage, resetTestStorage } from './support/test-storage.js';
import { truncateTables } from './support/truncate.js';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Correct-horse1!';
const ARTICLES = '/api/v1/creator/articles';
const ADMIN = '/api/v1/admin/editorial';
const FEEDBACK = 'Please cite a primary source for the tide tables.';

type Agent = ReturnType<typeof request.agent>;
type Body = Record<string, unknown>;
type Fixture = { categoryId: string; topicId: string };

describe('Editorial review and publishing', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let mailer: MailerService;
  let png: Buffer;

  beforeAll(async () => {
    await resetTestStorage();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    mailer = app.get(MailerService);
    png = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 21, g: 94, b: 99 } } })
      .png()
      .toBuffer();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await truncateTables(prisma, 'TRUNCATE TABLE "users", "media_assets", "tags", "categories" CASCADE');
    await prisma.client.topic.deleteMany({ where: { slug: { startsWith: 'e2e-editorial-' } } });
    mailer.captured.length = 0;
    app.get(RateLimitService).reset();
  });

  it('submits the exact saved draft once and locks it for editing while in review', async () => {
    const fixture = await taxonomy();
    const writer = await author('submit@example.com', 'submit-writer');
    const editor = await staff('editor@example.com', 'EDITOR');
    const article = await readyArticle(writer, fixture, 'how-tides-work');
    const path = `${ARTICLES}/${article.id}`;

    const stale = await mutate(writer, 'post', `${path}/submit`, { lockVersion: 7 });
    expect([stale.status, stale.body.error.code]).toEqual([409, 'DRAFT_VERSION_CONFLICT']);

    const submitted = await mutate(writer, 'post', `${path}/submit`, { lockVersion: 0 });
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.editorial).toMatchObject({
      state: 'IN_REVIEW',
      submission: { number: 1, status: 'IN_REVIEW', version: 1, decision: null },
      publication: { status: 'NOT_PUBLISHED', slugLocked: false },
    });

    const again = await mutate(writer, 'post', `${path}/submit`, { lockVersion: 0 });
    expect([again.status, again.body.error.code]).toEqual([409, 'ALREADY_SUBMITTED']);
    const racing = await Promise.all([0, 1].map(() => mutate(writer, 'post', `${path}/submit`, { lockVersion: 0 })));
    expect(racing.map((res) => res.status)).toEqual([409, 409]);
    expect(await prisma.client.editorialSubmission.count()).toBe(1);

    const edit = await save(writer, article.id, 0, { title: 'Changed while in review' });
    expect([edit.status, edit.body.error.code]).toEqual([409, 'ARTICLE_IN_REVIEW']);
    const revisionId = submitted.body.data.latestRevision.id as string;
    const restore = await mutate(writer, 'post', `${path}/revisions/${revisionId}/restore`, { lockVersion: 0 });
    expect(restore.body.error.code).toBe('ARTICLE_IN_REVIEW');
    expect((await mutate(writer, 'post', `${path}/archive`)).body.error.code).toBe('ARTICLE_IN_REVIEW');

    const queue = await editor.get(ADMIN + '/submissions').expect(200);
    expect(queue.headers['cache-control']).toBe('private, no-store');
    expect(queue.body.meta).toMatchObject({ total: 1, counts: { IN_REVIEW: 1, active: 1 } });
    expect(queue.body.data[0]).toMatchObject({
      number: 1,
      status: 'IN_REVIEW',
      title: 'How tides shape our coastlines',
      category: 'Science',
      author: { displayName: 'Mira Stone', username: 'submit-writer' },
    });
    expect(JSON.stringify(queue.body)).not.toContain('submit@example.com');

    const detail = await editor.get(`${ADMIN}/submissions/${queue.body.data[0].id}`).expect(200);
    expect(detail.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(detail.body.data.revision).toMatchObject({
      id: revisionId,
      version: 1,
      title: 'How tides shape our coastlines',
      slug: 'how-tides-work',
      category: { name: 'Science' },
      topics: [{ name: 'E2E Oceans' }],
      sources: [{ title: 'NOAA', url: 'https://oceanservice.noaa.gov/', notes: 'Checked the tide tables' }],
    });
    expect(detail.body.data.publishProblems).toEqual([]);
    expect(JSON.stringify(detail.body)).not.toMatch(/submit@example\.com|1990-02-28/);

    const audit = await prisma.client.auditEvent.findFirstOrThrow({ where: { action: 'article.submitted' } });
    expect(audit.metadata).toMatchObject({ submission: 1, version: 1 });
    expect(JSON.stringify(audit)).not.toContain('word42');
  });

  it('lists every readiness problem instead of submitting an incomplete article', async () => {
    const fixture = await taxonomy();
    const writer = await author('incomplete@example.com', 'incomplete-writer');
    const article = await create(writer, { title: 'Short', content: doc('Too short') });

    const readiness = (await writer.get(`${ARTICLES}/${article.id}/readiness`).expect(200)).body.data;
    expect(readiness.ready).toBe(false);
    const fields = Object.fromEntries(
      (readiness.problems as Array<{ field: string; codes: string[] }>).map((item) => [item.field, item.codes]),
    );
    expect(fields).toMatchObject({
      title: ['TOO_SHORT'],
      subtitle: ['REQUIRED'],
      slug: ['REQUIRED'],
      content: ['TOO_SHORT'],
      sources: ['REQUIRED'],
      topicIds: ['REQUIRED'],
      categoryId: ['REQUIRED'],
      coverAssetId: ['REQUIRED'],
    });

    const refused = await mutate(writer, 'post', `${ARTICLES}/${article.id}/submit`, { lockVersion: 0 });
    expect([refused.status, refused.body.error.code]).toEqual([422, 'ARTICLE_NOT_READY']);
    expect(refused.body.error.fields).toEqual(readiness.problems);
    expect(await prisma.client.editorialSubmission.count()).toBe(0);

    // Images without alt text and disabled taxonomy are caught too.
    const image = (await upload(writer, 'ARTICLE_IMAGE')).body.data;
    const ready = await readyArticle(writer, fixture, 'alt-text-check', {
      content: { type: 'doc', content: [...words(220).content, { type: 'image', attrs: { assetId: image.id, alt: '' } }] },
    });
    await prisma.client.category.update({ where: { id: fixture.categoryId }, data: { isActive: false } });
    const blocked = await mutate(writer, 'post', `${ARTICLES}/${ready.id}/submit`, { lockVersion: 0 });
    expect(blocked.body.error.fields).toEqual([
      { field: 'content', codes: ['IMAGE_ALT_MISSING'] },
      { field: 'categoryId', codes: ['UNAVAILABLE'] },
    ]);
  });

  it('keeps editorial actions behind separate permissions', async () => {
    const fixture = await taxonomy();
    const writer = await author('perm-writer@example.com', 'perm-writer');
    const reader = await member('perm-reader@example.com');
    const publisher = await staff('publisher@example.com', 'PUBLISHER');
    const support = await staff('support@example.com', 'SUPPORT');
    const submission = await submitReady(writer, fixture, 'permission-check');
    const decision = { revisionId: submission.revisionId, feedback: FEEDBACK };

    await reader.get(`${ADMIN}/submissions`).expect(403);
    await writer.get(`${ADMIN}/submissions`).expect(403);
    await support.get(`${ADMIN}/submissions`).expect(403);
    await request(app.getHttpServer()).get(`${ADMIN}/submissions`).expect(401);
    await writer.get(`${ADMIN}/submissions/${submission.id}`).expect(403);
    expect((await mutate(writer, 'post', `${ADMIN}/submissions/${submission.id}/approve`, decision)).status).toBe(403);
    expect((await mutate(reader, 'post', `${ADMIN}/submissions/${submission.id}/publish`, decision)).status).toBe(403);

    // Publishing rights never include review decisions.
    await publisher.get(`${ADMIN}/submissions/${submission.id}`).expect(200);
    for (const action of ['approve', 'reject', 'request-changes']) {
      expect((await mutate(publisher, 'post', `${ADMIN}/submissions/${submission.id}/${action}`, decision)).status).toBe(
        403,
      );
    }
    expect((await mutate(reader, 'post', `${ARTICLES}/${submission.articleId}/submit`, { lockVersion: 0 })).status).toBe(
      403,
    );
    expect(await prisma.client.editorialDecision.count()).toBe(0);
  });

  it('separates reviewing from publishing, combines both roles, and keeps owner control', async () => {
    const fixture = await taxonomy();
    const writer = await author('roles-writer@example.com', 'roles-writer');
    const editor = await staff('roles-editor@example.com', 'EDITOR');
    const publisher = await staff('roles-publisher@example.com', 'PUBLISHER');
    const desk = await staff('roles-desk@example.com', 'EDITOR', 'PUBLISHER');
    const owner = await staff('roles-owner@example.com', 'OWNER');
    const unpublish = (agent: Agent, item: { articleId: string; revisionId: string }) =>
      mutate(agent, 'post', `${ADMIN}/articles/${item.articleId}/unpublish`, {
        revisionId: item.revisionId,
        reason: 'Checking role separation',
        confirm: true,
      });

    const first = await submitReady(writer, fixture, 'roles-first');
    await approve(editor, first);
    const refused = await mutate(editor, 'post', `${ADMIN}/submissions/${first.id}/publish`, { revisionId: first.revisionId });
    expect(refused.status).toBe(403);
    await publishSubmission(publisher, first);
    expect((await unpublish(editor, first)).status).toBe(403);
    await editor.get(`${ADMIN}/articles/${first.articleId}/history`).expect(200);
    expect((await unpublish(publisher, first)).status).toBe(200);

    const second = await submitReady(writer, fixture, 'roles-second');
    await approve(desk, second);
    await publishSubmission(desk, second);
    expect((await unpublish(desk, second)).status).toBe(200);

    const third = await submitReady(writer, fixture, 'roles-third');
    await approve(owner, third);
    await publishSubmission(owner, third);
    expect((await unpublish(owner, third)).status).toBe(200);

    const editorPermissions = (await editor.get('/api/v1/auth/me').expect(200)).body.data.permissions as string[];
    expect(editorPermissions).toEqual(expect.arrayContaining(['article.review', 'article.approve', 'article.changes.request']));
    expect(editorPermissions).not.toContain('article.publish');
    expect(editorPermissions).not.toContain('article.unpublish');
  });

  it('applies default role permissions on startup without dropping permissions added by hand', async () => {
    const role = await prisma.client.role.findUniqueOrThrow({ where: { key: 'EDITOR' } });
    const publish = await prisma.client.permission.findUniqueOrThrow({ where: { key: 'article.publish' } });
    const custom = await prisma.client.permission.create({
      data: { key: 'e2e.custom.permission', description: 'Added by hand' },
    });
    try {
      await prisma.client.rolePermission.createMany({
        data: [
          { roleId: role.id, permissionId: publish.id },
          { roleId: role.id, permissionId: custom.id },
        ],
      });
      await seedAccessCatalog(prisma.client);
      const keys = (
        await prisma.client.rolePermission.findMany({ where: { roleId: role.id }, include: { permission: true } })
      ).map((link) => link.permission.key);
      expect(keys).toContain('e2e.custom.permission');
      expect(keys).toContain('article.approve');
      expect(keys).not.toContain('article.publish');
    } finally {
      await prisma.client.rolePermission.deleteMany({ where: { permissionId: custom.id } });
      await prisma.client.permission.delete({ where: { id: custom.id } });
    }
  });

  it('keeps cover text with each version instead of on the shared image', async () => {
    const fixture = await taxonomy();
    const writer = await author('cover@example.com', 'cover-writer');
    const desk = await staff('cover-desk@example.com', 'EDITOR', 'PUBLISHER');
    const original = { coverAlt: 'Waves on a rocky shore', coverCredit: 'Photo: Coastal Survey' };
    const article = await readyArticle(writer, fixture, 'cover-text', original);
    const path = `${ARTICLES}/${article.id}`;
    const live = async () => (await desk.get(`${ADMIN}/articles/${article.id}/published`).expect(200)).body.data;

    expect((await mutate(writer, 'post', `${path}/submit`, { lockVersion: 0 })).status).toBe(200);
    const v1 = await latestSubmission(article.id);
    await approve(desk, v1);
    await publishSubmission(desk, v1);
    expect((await live()).cover).toMatchObject({ alt: original.coverAlt, credit: original.coverCredit });

    const coverId = covers.get('cover-text') as string;
    const assetBefore = await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id: coverId } });
    const assetCount = await prisma.client.mediaAsset.count();
    const files = await storedFiles();

    // Changing only the cover text is a real change, but never touches the live version or the image.
    const edited = { coverAlt: 'Low tide at dawn', coverCredit: 'Photo: Mira Stone' };
    expect((await save(writer, article.id, 0, readyBody(fixture, 'cover-text', edited))).status).toBe(200);
    const mine = (await writer.get(path)).body.data;
    expect(mine.draft).toMatchObject(edited);
    expect(mine.changedSinceRevision).toBe(true);
    expect(mine.editorial.publication.hasUnpublishedChanges).toBe(true);
    expect((await live()).cover).toMatchObject({ alt: original.coverAlt, credit: original.coverCredit });
    expect(await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id: coverId } })).toEqual(assetBefore);
    expect(await prisma.client.mediaAsset.count()).toBe(assetCount);
    expect(await storedFiles()).toEqual(files);

    expect((await mutate(writer, 'post', `${path}/submit`, { lockVersion: 1 })).status).toBe(200);
    const v2 = await latestSubmission(article.id);
    const review = (await desk.get(`${ADMIN}/submissions/${v2.id}`).expect(200)).body.data;
    expect(review.revision.cover).toMatchObject({ alt: edited.coverAlt, credit: edited.coverCredit });
    await approve(desk, v2);

    // Editing only the cover text of an approved draft withdraws the approval.
    const final = { coverAlt: 'Low tide at dawn on the north coast', coverCredit: 'Photo: Mira Stone' };
    expect((await save(writer, article.id, 1, readyBody(fixture, 'cover-text', final))).status).toBe(200);
    expect((await prisma.client.editorialSubmission.findUniqueOrThrow({ where: { id: v2.id } })).status).toBe('SUPERSEDED');

    expect((await mutate(writer, 'post', `${path}/submit`, { lockVersion: 2 })).status).toBe(200);
    const v3 = await latestSubmission(article.id);
    await approve(desk, v3);
    await publishSubmission(desk, v3);
    expect(await live()).toMatchObject({ version: 3, cover: { alt: final.coverAlt, credit: final.coverCredit } });
    const unchanged = await mutate(writer, 'post', `${path}/submit`, { lockVersion: 2 });
    expect(unchanged.body.error.code).toBe('NO_CHANGES');

    const first = (await writer.get(`${path}/revisions/${v1.revisionId}`).expect(200)).body.data;
    expect(first).toMatchObject({ version: 1, ...original });
    const orphans = (await findOrphans(prisma.client, new Date(Date.now() + 60 * 86_400_000))).map((asset) => asset.id);
    expect(orphans).not.toContain(coverId);
    expect(await storedFiles()).toEqual(files);
  });

  it('restores a version with its own cover text and keeps inline image text per version', async () => {
    const fixture = await taxonomy();
    const writer = await author('restore-cover@example.com', 'restore-cover');
    const desk = await staff('restore-desk@example.com', 'EDITOR', 'PUBLISHER');
    const image = (await upload(writer, 'ARTICLE_IMAGE')).body.data as { id: string };
    const withImage = (alt: string, credit: string) => ({
      type: 'doc',
      content: [...words(220).content, { type: 'image', attrs: { assetId: image.id, alt, caption: 'Tide gauge', credit } }],
    });
    const imageAttrs = (content: { content: Array<{ type: string; attrs?: Body }> }) =>
      content.content.find((node) => node.type === 'image')?.attrs;
    const article = await readyArticle(writer, fixture, 'restore-cover', { content: withImage('A tide gauge at noon', 'NOAA') });
    const path = `${ARTICLES}/${article.id}`;
    expect((await mutate(writer, 'post', `${path}/submit`, { lockVersion: 0 })).status).toBe(200);
    const v1 = await latestSubmission(article.id);
    await approve(desk, v1);
    await publishSubmission(desk, v1);

    const changed = {
      coverAlt: 'Harbour at high tide',
      coverCredit: 'Photo: Dana Reed',
      content: withImage('The same gauge at dusk', 'Dana Reed'),
    };
    expect((await save(writer, article.id, 0, readyBody(fixture, 'restore-cover', changed))).status).toBe(200);
    const live = (await desk.get(`${ADMIN}/articles/${article.id}/published`).expect(200)).body.data;
    expect(imageAttrs(live.content)).toMatchObject({ alt: 'A tide gauge at noon', credit: 'NOAA' });
    expect(live.cover.alt).toBe('Waves on a rocky shore');

    const restored = await mutate(writer, 'post', `${path}/revisions/${v1.revisionId}/restore`, { lockVersion: 1 });
    expect(restored.status).toBe(200);
    expect(restored.body.data.draft).toMatchObject({ coverAlt: 'Waves on a rocky shore', coverCredit: '' });
    expect(imageAttrs(restored.body.data.draft.content)).toMatchObject({ alt: 'A tide gauge at noon', credit: 'NOAA' });

    // The edited text was kept as its own version before restoring.
    const saved = (await writer.get(`${path}/revisions`)).body.data as Array<{ id: string; version: number }>;
    const v2 = saved.find((item) => item.version === 2) as { id: string };
    const version2 = (await writer.get(`${path}/revisions/${v2.id}`).expect(200)).body.data;
    expect(version2).toMatchObject({ coverAlt: 'Harbour at high tide', coverCredit: 'Photo: Dana Reed' });
    expect(imageAttrs(version2.content)).toMatchObject({ alt: 'The same gauge at dusk', credit: 'Dana Reed' });
  });

  it('pages and filters the editorial queue', async () => {
    const fixture = await taxonomy();
    const technology = await prisma.client.category.create({
      data: { slug: 'technology', translations: { create: { locale: 'en', name: 'Technology', description: '' } } },
    });
    const mira = await author('queue-mira@example.com', 'queue-mira');
    const dana = await author('queue-dana@example.com', 'queue-dana');
    const editor = await staff('queue-editor@example.com', 'EDITOR');
    const first = await submitReady(mira, fixture, 'queue-one');
    const rejected = await submitReady(mira, fixture, 'queue-two');
    const energy = await readyArticle(dana, fixture, 'queue-three', { title: 'Tidal energy in practice', categoryId: technology.id });
    expect((await mutate(dana, 'post', `${ARTICLES}/${energy.id}/submit`, { lockVersion: 0 })).status).toBe(200);
    const third = await latestSubmission(energy.id);
    await mutate(editor, 'post', `${ADMIN}/submissions/${rejected.id}/reject`, { revisionId: rejected.revisionId, feedback: FEEDBACK });
    const list = async (query: string) => (await editor.get(`${ADMIN}/submissions?${query}`).expect(200)).body;
    const ids = (body: { data: Array<{ id: string }> }) => body.data.map((item) => item.id);

    const page1 = await list('status=all&pageSize=2');
    const page2 = await list('status=all&pageSize=2&page=2');
    expect(page1.meta).toMatchObject({ page: 1, pageSize: 2, total: 3, counts: { IN_REVIEW: 2, REJECTED: 1, all: 3 } });
    expect(ids(page2)).toHaveLength(1);
    expect(new Set([...ids(page1), ...ids(page2)])).toEqual(new Set([first.id, rejected.id, third.id]));
    expect(ids(await list('status=all&pageSize=2&page=3'))).toEqual([]);

    expect(ids(await list('status=REJECTED'))).toEqual([rejected.id]);
    expect(ids(await list(`categoryId=${technology.id}`))).toEqual([third.id]);
    expect(ids(await list('status=all&q=queue-dana'))).toEqual([third.id]);
    expect(ids(await list('status=all&q=Tidal%20energy'))).toEqual([third.id]);
    const danaProfile = await prisma.client.authorProfile.findUniqueOrThrow({ where: { username: 'queue-dana' } });
    expect(ids(await list(`status=all&authorId=${danaProfile.id}`))).toEqual([third.id]);
    expect(ids(await list('status=all&sort=newest'))[0]).toBe(third.id);
    expect(ids(await list('status=all&sort=oldest'))[0]).toBe(first.id);
    const today = new Date().toISOString().slice(0, 10);
    expect((await list(`status=all&from=${today}&to=${today}`)).meta.total).toBe(3);
    expect((await list('status=all&to=2000-01-01')).meta.total).toBe(0);

    const combined = await list(`status=IN_REVIEW&categoryId=${fixture.categoryId}&q=queue-mira&pageSize=1`);
    expect([combined.meta.total, ids(combined)]).toEqual([1, [first.id]]);
    await editor.get(`${ADMIN}/submissions?pageSize=0`).expect(400);
    await editor.get(`${ADMIN}/submissions?status=LIVE`).expect(400);
  });

  it('returns feedback, accepts a revised resubmission, approves without publishing, then publishes', async () => {
    const fixture = await taxonomy();
    const writer = await author('flow@example.com', 'flow-writer');
    const editor = await staff('flow-editor@example.com', 'EDITOR');
    const publisher = await staff('flow-publisher@example.com', 'PUBLISHER');
    const first = await submitReady(writer, fixture, 'tides-flow');
    const path = `${ARTICLES}/${first.articleId}`;

    const missing = await mutate(editor, 'post', `${ADMIN}/submissions/${first.id}/request-changes`, {
      revisionId: first.revisionId,
      feedback: ' ',
    });
    expect([missing.status, missing.body.error.fields]).toEqual([400, [{ field: 'feedback', codes: ['REQUIRED'] }]]);

    const changes = await mutate(editor, 'post', `${ADMIN}/submissions/${first.id}/request-changes`, {
      revisionId: first.revisionId,
      feedback: FEEDBACK,
      internalNote: 'Staff only: second opinion from Dana',
    });
    expect(changes.status).toBe(200);
    expect(changes.body.data.decision).toMatchObject({ kind: 'CHANGES_REQUESTED', internalNote: 'Staff only: second opinion from Dana' });
    const repeat = await mutate(editor, 'post', `${ADMIN}/submissions/${first.id}/request-changes`, {
      revisionId: first.revisionId,
      feedback: FEEDBACK,
    });
    expect([repeat.status, repeat.body.error.code]).toEqual([409, 'EDITORIAL_STATE_CHANGED']);
    expect(mailer.captured.filter((mail) => mail.template === 'article-changes-requested')).toHaveLength(1);

    const authorView = (await writer.get(path).expect(200)).body.data;
    expect(authorView.editorial).toMatchObject({
      state: 'CHANGES_REQUESTED',
      submission: { status: 'CHANGES_REQUESTED', decision: { kind: 'CHANGES_REQUESTED', feedback: FEEDBACK } },
    });
    const history = await writer.get(`${path}/editorial-history`).expect(200);
    expect(history.body.data.submissions[0].decision.feedback).toBe(FEEDBACK);
    expect(JSON.stringify(authorView) + JSON.stringify(history.body)).not.toContain('Staff only');

    expect((await save(writer, first.articleId, 0, readyBody(fixture, 'tides-flow', { title: 'How tides shape coastlines, revised' }))).status).toBe(200);
    const resubmitted = await mutate(writer, 'post', `${path}/submit`, { lockVersion: 1 });
    expect(resubmitted.body.data.editorial.submission).toMatchObject({ number: 2, status: 'IN_REVIEW', version: 2 });
    const second = await latestSubmission(first.articleId);

    const approved = await mutate(editor, 'post', `${ADMIN}/submissions/${second.id}/approve`, {
      revisionId: second.revisionId,
    });
    expect(approved.status).toBe(200);
    expect(approved.body.data).toMatchObject({ status: 'APPROVED', article: { publication: 'NOT_PUBLISHED' } });
    await editor.get(`${ADMIN}/articles/${first.articleId}/published`).expect(404);
    expect((await prisma.client.authorProfile.findFirstOrThrow()).status).toBe('DRAFT_ONLY');

    const published = await mutate(publisher, 'post', `${ADMIN}/submissions/${second.id}/publish`, {
      revisionId: second.revisionId,
    });
    expect(published.status).toBe(200);
    expect(published.body.data).toMatchObject({ status: 'PUBLISHED', article: { publication: 'PUBLISHED', publishedVersion: 2 } });
    const again = await mutate(publisher, 'post', `${ADMIN}/submissions/${second.id}/publish`, {
      revisionId: second.revisionId,
    });
    expect([again.status, again.body.error.code]).toEqual([409, 'ALREADY_PUBLISHED']);
    expect(await prisma.client.articlePublication.count()).toBe(1);
    expect(mailer.captured.filter((mail) => mail.template === 'article-published')).toHaveLength(1);
    expect(mailer.captured.filter((mail) => mail.template === 'article-approved')).toHaveLength(1);

    const profile = await prisma.client.authorProfile.findFirstOrThrow();
    expect(profile.status).toBe('ACTIVE');
    expect(await prisma.client.auditEvent.count({ where: { action: 'author.activated', targetId: profile.id } })).toBe(1);
    expect(await prisma.client.auditEvent.count({ where: { action: 'article.published' } })).toBe(1);

    const live = (await editor.get(`${ADMIN}/articles/${first.articleId}/published`).expect(200)).body.data;
    expect(live).toMatchObject({
      slug: 'tides-flow',
      version: 2,
      title: 'How tides shape coastlines, revised',
      author: { displayName: 'Mira Stone', username: 'flow-writer' },
      sources: [{ title: 'NOAA', url: 'https://oceanservice.noaa.gov/' }],
    });
    expect(JSON.stringify(live)).not.toMatch(/flow@example\.com|1990-02-28|Checked the tide tables|Staff only|lockVersion/);

    const mine = (await writer.get(path)).body.data.editorial;
    expect(mine.publication).toMatchObject({ status: 'PUBLISHED', publishedVersion: 2, slugLocked: true, hasUnpublishedChanges: false });
  });

  it('keeps history after a rejection and lets the author resubmit', async () => {
    const fixture = await taxonomy();
    const writer = await author('reject@example.com', 'reject-writer');
    const editor = await staff('reject-editor@example.com', 'EDITOR');
    const submission = await submitReady(writer, fixture, 'rejected-piece');

    const bare = await mutate(editor, 'post', `${ADMIN}/submissions/${submission.id}/reject`, {
      revisionId: submission.revisionId,
    });
    expect(bare.status).toBe(400);
    const rejected = await mutate(editor, 'post', `${ADMIN}/submissions/${submission.id}/reject`, {
      revisionId: submission.revisionId,
      feedback: 'This topic is outside what Witquarry publishes.',
    });
    expect(rejected.body.data.status).toBe('REJECTED');
    expect((await prisma.client.authorProfile.findFirstOrThrow()).status).toBe('DRAFT_ONLY');
    expect(mailer.captured.filter((mail) => mail.template === 'article-rejected')).toHaveLength(1);

    const resubmitted = await mutate(writer, 'post', `${ARTICLES}/${submission.articleId}/submit`, { lockVersion: 0 });
    expect(resubmitted.status).toBe(200);
    const history = (await writer.get(`${ARTICLES}/${submission.articleId}/editorial-history`)).body.data;
    expect(history.submissions.map((item: { number: number; status: string }) => [item.number, item.status])).toEqual([
      [2, 'IN_REVIEW'],
      [1, 'REJECTED'],
    ]);
  });

  it('blocks decisions on a withdrawn submission', async () => {
    const fixture = await taxonomy();
    const writer = await author('withdraw@example.com', 'withdraw-writer');
    const editor = await staff('withdraw-editor@example.com', 'EDITOR');
    const submission = await submitReady(writer, fixture, 'withdrawn-piece');
    const path = `${ARTICLES}/${submission.articleId}`;

    const withdrawn = await mutate(writer, 'post', `${path}/withdraw`, { submissionId: submission.id });
    expect(withdrawn.body.data.editorial).toMatchObject({ state: 'DRAFT', submission: { status: 'WITHDRAWN' } });
    const twice = await mutate(writer, 'post', `${path}/withdraw`, { submissionId: submission.id });
    expect([twice.status, twice.body.error.code]).toEqual([409, 'EDITORIAL_STATE_CHANGED']);

    const approve = await mutate(editor, 'post', `${ADMIN}/submissions/${submission.id}/approve`, {
      revisionId: submission.revisionId,
    });
    expect([approve.status, approve.body.error.code]).toEqual([409, 'EDITORIAL_STATE_CHANGED']);
    expect((await save(writer, submission.articleId, 0, { ...readyBody(fixture, 'withdrawn-piece'), title: 'Editable again' })).status).toBe(200);
    expect(await prisma.client.auditEvent.count({ where: { action: 'article.submission.withdrawn' } })).toBe(1);
  });

  it('never lets editors decide on their own articles, and audits owner self-approval', async () => {
    const fixture = await taxonomy();
    const editorAuthor = await author('editor-author@example.com', 'editor-author');
    await grantRole('editor-author@example.com', 'EDITOR');
    await enrollMfa(editorAuthor);
    const own = await submitReady(editorAuthor, fixture, 'editor-own');
    for (const action of ['approve', 'reject', 'request-changes']) {
      const res = await mutate(editorAuthor, 'post', `${ADMIN}/submissions/${own.id}/${action}`, {
        revisionId: own.revisionId,
        feedback: FEEDBACK,
      });
      expect([action, res.status, res.body.error.code]).toEqual([action, 403, 'SELF_REVIEW_FORBIDDEN']);
    }

    const owner = await author('owner-author@example.com', 'owner-author');
    await grantRole('owner-author@example.com', 'OWNER');
    await enrollMfa(owner);
    const mine = await submitReady(owner, fixture, 'owner-own');
    const url = `${ADMIN}/submissions/${mine.id}/approve`;
    const implicit = await mutate(owner, 'post', url, { revisionId: mine.revisionId });
    expect([implicit.status, implicit.body.error.code]).toEqual([400, 'SELF_APPROVAL_REASON_REQUIRED']);
    const thin = await mutate(owner, 'post', url, { revisionId: mine.revisionId, selfApproval: true, selfApprovalReason: 'ok' });
    expect(thin.body.error.code).toBe('SELF_APPROVAL_REASON_REQUIRED');
    const reason = 'Launch article; no second editor has joined yet.';
    const approved = await mutate(owner, 'post', url, { revisionId: mine.revisionId, selfApproval: true, selfApprovalReason: reason });
    expect(approved.status).toBe(200);
    expect(approved.body.data.decision).toMatchObject({ kind: 'APPROVED', selfApproval: true, selfApprovalReason: reason });
    const audit = await prisma.client.auditEvent.findFirstOrThrow({ where: { action: 'article.self_approved' } });
    expect(audit.metadata).toMatchObject({ reason });
    // Approval still does not publish.
    expect((await prisma.client.articleLocale.findFirstOrThrow({ where: { articleId: mine.articleId } })).publishedRevisionId).toBeNull();
  });

  it('publishes only approved versions of authors who may publish, and never reactivates a suspended author', async () => {
    const fixture = await taxonomy();
    const writer = await author('suspend@example.com', 'suspend-writer');
    const editor = await staff('suspend-editor@example.com', 'EDITOR', 'PUBLISHER');
    const submission = await submitReady(writer, fixture, 'suspended-piece');
    const publish = () =>
      mutate(editor, 'post', `${ADMIN}/submissions/${submission.id}/publish`, { revisionId: submission.revisionId });

    const early = await publish();
    expect([early.status, early.body.error.code]).toEqual([409, 'NOT_APPROVED']);
    await approve(editor, submission);
    await prisma.client.authorProfile.updateMany({ data: { status: 'SUSPENDED' } });
    const blocked = await publish();
    expect([blocked.status, blocked.body.error.code]).toEqual([409, 'AUTHOR_NOT_PUBLISHABLE']);
    expect((await prisma.client.authorProfile.findFirstOrThrow()).status).toBe('SUSPENDED');
    expect(await prisma.client.articlePublication.count()).toBe(0);
    const stale = await mutate(editor, 'post', `${ADMIN}/submissions/${submission.id}/publish`, { revisionId: randomUUID() });
    expect(stale.body.error.code).toBe('EDITORIAL_STATE_CHANGED');
  });

  it('keeps the live version while a published article is edited, and invalidates approvals on edit', async () => {
    const fixture = await taxonomy();
    const writer = await author('update@example.com', 'update-writer');
    const editor = await staff('update-editor@example.com', 'EDITOR', 'PUBLISHER');
    const v1 = await submitReady(writer, fixture, 'living-article');
    await approve(editor, v1);
    await publishSubmission(editor, v1);
    const path = `${ARTICLES}/${v1.articleId}`;
    const live = () => editor.get(`${ADMIN}/articles/${v1.articleId}/published`);

    const slugChange = await save(writer, v1.articleId, 0, readyBody(fixture, 'renamed-article'));
    expect([slugChange.status, slugChange.body.error.code]).toEqual([409, 'ARTICLE_SLUG_LOCKED']);
    expect((await save(writer, v1.articleId, 0, readyBody(fixture, 'living-article', { title: 'A better title for tides' }))).status).toBe(200);
    expect((await live()).body.data).toMatchObject({ title: 'How tides shape our coastlines', version: 1 });
    expect((await writer.get(path)).body.data.editorial.publication.hasUnpublishedChanges).toBe(true);
    const listed = (await writer.get(`${ARTICLES}?status=published`)).body;
    expect(listed.data[0]).toMatchObject({ publication: 'PUBLISHED', hasUnpublishedChanges: true });
    expect((await mutate(writer, 'post', `${path}/archive`)).body.error.code).toBe('ARTICLE_PUBLISHED');

    expect((await mutate(writer, 'post', `${path}/submit`, { lockVersion: 1 })).status).toBe(200);
    const v2 = await latestSubmission(v1.articleId);
    await approve(editor, v2);
    // Editing the approved draft withdraws the approval.
    expect((await save(writer, v1.articleId, 1, readyBody(fixture, 'living-article', { title: 'An even better tides title' }))).status).toBe(200);
    expect((await prisma.client.editorialSubmission.findUniqueOrThrow({ where: { id: v2.id } })).status).toBe('SUPERSEDED');
    expect((await writer.get(path)).body.data.editorial.state).toBe('DRAFT');
    expect(await prisma.client.auditEvent.count({ where: { action: 'article.approval.invalidated' } })).toBe(1);
    const superseded = await mutate(editor, 'post', `${ADMIN}/submissions/${v2.id}/publish`, { revisionId: v2.revisionId });
    expect(superseded.body.error.code).toBe('NOT_APPROVED');
    expect((await live()).body.data.version).toBe(1);

    expect((await mutate(writer, 'post', `${path}/submit`, { lockVersion: 2 })).status).toBe(200);
    const v3 = await latestSubmission(v1.articleId);
    await approve(editor, v3);
    await publishSubmission(editor, v3);
    expect((await live()).body.data).toMatchObject({ title: 'An even better tides title', slug: 'living-article' });
    expect(await prisma.client.auditEvent.count({ where: { action: 'article.publication.updated' } })).toBe(1);
    const updatedMail = mailer.captured.filter((mail) => mail.template === 'article-published');
    expect(updatedMail).toHaveLength(2);
    expect(updatedMail[1].subject).toContain('Update published');
  });

  it('lets only one of two concurrent decisions or publications succeed', async () => {
    const fixture = await taxonomy();
    const writer = await author('race@example.com', 'race-writer');
    const editor = await staff('race-editor@example.com', 'EDITOR', 'PUBLISHER');
    const second = await staff('race-editor2@example.com', 'EDITOR', 'PUBLISHER');
    const submission = await submitReady(writer, fixture, 'race-piece');

    const decisions = await Promise.all([
      mutate(editor, 'post', `${ADMIN}/submissions/${submission.id}/approve`, { revisionId: submission.revisionId }),
      mutate(second, 'post', `${ADMIN}/submissions/${submission.id}/reject`, { revisionId: submission.revisionId, feedback: FEEDBACK }),
    ]);
    expect(decisions.map((res) => res.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(await prisma.client.editorialDecision.count()).toBe(1);

    const status = (await prisma.client.editorialSubmission.findUniqueOrThrow({ where: { id: submission.id } })).status;
    if (status !== 'APPROVED') {
      expect((await mutate(writer, 'post', `${ARTICLES}/${submission.articleId}/submit`, { lockVersion: 0 })).status).toBe(200);
      await approve(editor, await latestSubmission(submission.articleId));
    }
    const target = await latestSubmission(submission.articleId);
    const publications = await Promise.all(
      [editor, second].map((agent) =>
        mutate(agent, 'post', `${ADMIN}/submissions/${target.id}/publish`, { revisionId: target.revisionId }),
      ),
    );
    expect(publications.map((res) => res.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(await prisma.client.articlePublication.count()).toBe(1);
    expect(mailer.captured.filter((mail) => mail.template === 'article-published')).toHaveLength(1);
  });

  it('unpublishes with a confirmed reason and keeps history', async () => {
    const fixture = await taxonomy();
    const writer = await author('unpublish@example.com', 'unpublish-writer');
    const editor = await staff('unpublish-editor@example.com', 'EDITOR', 'PUBLISHER');
    const submission = await submitReady(writer, fixture, 'retracted-piece');
    await approve(editor, submission);
    await publishSubmission(editor, submission);
    const url = `${ADMIN}/articles/${submission.articleId}/unpublish`;

    expect((await mutate(editor, 'post', url, { revisionId: submission.revisionId, reason: 'Source retracted', confirm: false })).status).toBe(400);
    expect((await mutate(editor, 'post', url, { revisionId: submission.revisionId, reason: ' ', confirm: true })).status).toBe(400);
    const stale = await mutate(editor, 'post', url, { revisionId: randomUUID(), reason: 'Source was retracted', confirm: true });
    expect(stale.body.error.code).toBe('EDITORIAL_STATE_CHANGED');

    const done = await mutate(editor, 'post', url, { revisionId: submission.revisionId, reason: 'Source was retracted', confirm: true });
    expect(done.status).toBe(200);
    expect(done.body.data.publications.map((item: { action: string }) => item.action)).toEqual(['UNPUBLISHED', 'PUBLISHED']);
    await editor.get(`${ADMIN}/articles/${submission.articleId}/published`).expect(404);
    const again = await mutate(editor, 'post', url, { revisionId: submission.revisionId, reason: 'Source was retracted', confirm: true });
    expect(again.body.error.code).toBe('NOT_PUBLISHED');
    expect(mailer.captured.filter((mail) => mail.template === 'article-unpublished')).toHaveLength(1);

    const mine = (await writer.get(`${ARTICLES}/${submission.articleId}`)).body.data.editorial;
    expect(mine.publication).toMatchObject({ status: 'UNPUBLISHED', slugLocked: true });
    expect((await writer.get(`${ARTICLES}?status=unpublished`)).body.meta.total).toBe(1);
    expect((await mutate(writer, 'post', `${ARTICLES}/${submission.articleId}/archive`)).status).toBe(200);
    expect((await prisma.client.authorProfile.findFirstOrThrow()).status).toBe('ACTIVE');
  });

  it('never prunes submitted or published versions, or the images they use', async () => {
    // Retention is 5 in tests.
    const fixture = await taxonomy();
    const writer = await author('retention@example.com', 'retention-writer');
    const editor = await staff('retention-editor@example.com', 'EDITOR', 'PUBLISHER');
    const submission = await submitReady(writer, fixture, 'kept-version');
    await approve(editor, submission);
    await publishSubmission(editor, submission);
    const cover = (await prisma.client.articleRevision.findUniqueOrThrow({ where: { id: submission.revisionId } })).coverAssetId as string;

    const replacement = (await upload(writer, 'ARTICLE_COVER')).body.data;
    let lockVersion = 0;
    for (let index = 0; index < 7; index += 1) {
      const body = readyBody(fixture, 'kept-version', { title: `Checkpoint number ${index}`, coverAssetId: replacement.id });
      expect((await save(writer, submission.articleId, lockVersion, body)).status).toBe(200);
      lockVersion += 1;
      expect((await mutate(writer, 'post', `${ARTICLES}/${submission.articleId}/revisions`, { lockVersion })).status).toBe(201);
    }
    const revisions = (await writer.get(`${ARTICLES}/${submission.articleId}/revisions`)).body.data as Array<{
      id: string;
      kept: boolean;
    }>;
    expect(revisions).toHaveLength(6);
    expect(revisions.find((item) => item.id === submission.revisionId)).toMatchObject({ kept: true });
    expect(revisions.filter((item) => !item.kept)).toHaveLength(5);

    const orphans = (await findOrphans(prisma.client, new Date(Date.now() + 60 * 86_400_000))).map((asset) => asset.id);
    expect(orphans).not.toContain(cover);
    await editor.get(`/api/v1/media/${cover}`).expect(200);
  });

  it('scopes reviewer media access to submitted versions', async () => {
    const fixture = await taxonomy();
    const writer = await author('media-scope@example.com', 'media-scope');
    const editor = await staff('media-editor@example.com', 'EDITOR');
    const support = await staff('media-support@example.com', 'SUPPORT');
    const reader = await member('media-reader@example.com');
    const privateDraft = await readyArticle(writer, fixture, 'never-submitted');
    const privateCover = (await writer.get(`${ARTICLES}/${privateDraft.id}`)).body.data.draft.coverUrl as string;
    await editor.get(privateCover).expect(404);

    const submission = await submitReady(writer, fixture, 'submitted-one');
    const submittedCover = (await editor.get(`${ADMIN}/submissions/${submission.id}`)).body.data.revision.cover.url as string;
    const served = await editor.get(submittedCover).expect(200);
    expect(served.headers['cache-control']).toBe('private, no-store');
    await support.get(submittedCover).expect(404);
    await reader.get(submittedCover).expect(404);
    await editor.get(privateCover).expect(404);
  });

  function words(count: number) {
    const text = Array.from({ length: count }, (_, index) => `word${index}`).join(' ');
    return doc(text);
  }

  function doc(...paragraphs: string[]) {
    return {
      type: 'doc',
      content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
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

  /** Covers are attached by readyArticle; saves keep the current cover unless overridden. */
  const covers = new Map<string, string>();

  function readyBody(fixture: Fixture, slug: string, overrides: Body = {}): Body {
    return draft({
      title: 'How tides shape our coastlines',
      subtitle: 'A short tour of how the moon and the sun move the oceans every day.',
      slug,
      content: words(220),
      coverAssetId: covers.get(slug) ?? null,
      coverAlt: 'Waves on a rocky shore',
      categoryId: fixture.categoryId,
      topicIds: [fixture.topicId],
      sources: [{ title: 'NOAA', url: 'https://oceanservice.noaa.gov/', notes: 'Checked the tide tables' }],
      ...overrides,
    });
  }

  async function readyArticle(agent: Agent, fixture: Fixture, slug: string, overrides: Body = {}) {
    const cover = (await upload(agent, 'ARTICLE_COVER')).body.data as { id: string };
    covers.set(slug, cover.id);
    const response = await mutate(agent, 'post', ARTICLES, {
      ...readyBody(fixture, slug, overrides),
      creationKey: randomUUID(),
      saveId: randomUUID(),
    });
    expect(response.status).toBe(201);
    return response.body.data as { id: string };
  }

  async function submitReady(agent: Agent, fixture: Fixture, slug: string) {
    const article = await readyArticle(agent, fixture, slug);
    const submitted = await mutate(agent, 'post', `${ARTICLES}/${article.id}/submit`, { lockVersion: 0 });
    expect(submitted.status).toBe(200);
    return latestSubmission(article.id);
  }

  async function latestSubmission(articleId: string) {
    const submission = await prisma.client.editorialSubmission.findFirstOrThrow({
      where: { locale: { articleId } },
      orderBy: { number: 'desc' },
      select: { id: true, revisionId: true },
    });
    return { ...submission, articleId };
  }

  async function approve(agent: Agent, submission: { id: string; revisionId: string }) {
    const res = await mutate(agent, 'post', `${ADMIN}/submissions/${submission.id}/approve`, {
      revisionId: submission.revisionId,
    });
    expect(res.status).toBe(200);
  }

  async function publishSubmission(agent: Agent, submission: { id: string; revisionId: string }) {
    const res = await mutate(agent, 'post', `${ADMIN}/submissions/${submission.id}/publish`, {
      revisionId: submission.revisionId,
    });
    expect(res.status).toBe(200);
  }

  async function create(agent: Agent, overrides: Body = {}) {
    const response = await mutate(agent, 'post', ARTICLES, { ...draft(overrides), creationKey: randomUUID(), saveId: randomUUID() });
    expect(response.status).toBe(201);
    return response.body.data as { id: string };
  }

  async function save(agent: Agent, id: string, lockVersion: number, overrides: Body = {}) {
    return mutate(agent, 'put', `${ARTICLES}/${id}/draft`, { ...draft(overrides), lockVersion, saveId: randomUUID() });
  }

  async function taxonomy(): Promise<Fixture> {
    const category = await prisma.client.category.create({
      data: { slug: 'science', translations: { create: { locale: 'en', name: 'Science', description: '' } } },
    });
    const topic = await prisma.client.topic.create({
      data: {
        slug: `e2e-editorial-${randomUUID().slice(0, 8)}`,
        icon: 'waves',
        translations: { create: { locale: 'en', name: 'E2E Oceans', description: 'Test topic' } },
      },
    });
    return { categoryId: category.id, topicId: topic.id };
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

  async function staff(email: string, ...roles: string[]): Promise<Agent> {
    const agent = await member(email);
    for (const role of roles) {
      await grantRole(email, role);
    }
    await enrollMfa(agent);
    return agent;
  }

  async function grantRole(email: string, key: string) {
    const user = await prisma.client.user.findFirstOrThrow({ where: { emailNormalized: email } });
    const role = await prisma.client.role.findUniqueOrThrow({ where: { key } });
    await prisma.client.userRole.create({ data: { userId: user.id, roleId: role.id } });
  }

  async function enrollMfa(agent: Agent) {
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

  /** Every object in the isolated test storage, to prove metadata edits upload nothing. */
  async function storedFiles(): Promise<string[]> {
    await ensureTestStorage();
    return (await readdir(localStorageRoot('test'), { recursive: true })).sort();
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
