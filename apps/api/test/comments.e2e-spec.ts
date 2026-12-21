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
const API = '/api/v1';
const LONG = 120_000;

describe('Comments, replies and moderation', () => {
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
    flow = publishing(app, 'e2e-comments-');
    guest = () => request(app.getHttpServer());
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await prisma.client.$executeRawUnsafe('TRUNCATE TABLE "users", "media_assets", "tags", "categories" CASCADE');
    await prisma.client.topic.deleteMany({ where: { slug: { startsWith: 'e2e-comments-' } } });
    app.get(MailerService).captured.length = 0;
    app.get(RateLimitService).reset();
  });

  it(
    'supports guest reading, member display-name identity, two-level replies, edit/delete, placeholders and reporting',
    async () => {
      const fixture = await flow.taxonomy();
      const writer = await flow.author('comment-author@example.com', 'comment-author');
      const desk = await flow.staff('comment-desk@example.com');
      const readerA = await flow.member('reader-a@example.com');
      const readerB = await flow.member('reader-b@example.com');

      const publishedId = await flow.publishNew(writer, desk, fixture, 'discussion-article', {
        title: 'Discussion Article',
      });
      const secondId = await flow.publishNew(writer, desk, fixture, 'other-article', {
        title: 'Other Article',
      });

      // Guest can read empty discussion; unauthorized posting is rejected.
      const empty = (await guest().get(`${PUBLIC}/articles/discussion-article/comments`).expect(200)).body;
      expect(empty.data).toMatchObject({ commentsEnabled: true, visibleCount: 0, items: [] });
      await guest().post(`${API}/articles/${publishedId}/comments`).send({ body: 'Hello' }).expect(401);

      // Member without public display name must choose one before first comment.
      expect(
        (await flow.mutate(readerA, 'post', `${API}/articles/${publishedId}/comments`, { body: 'First thought' }))
          .status,
      ).toBe(400);

      // Posting with explicit public display name succeeds and never leaks email.
      const rootRes = await flow.mutate(readerA, 'post', `${API}/articles/${publishedId}/comments`, {
        body: 'First <script>alert(1)</script> thought',
        displayName: 'Ada Reader',
      });
      expect(rootRes.status).toBe(201);
      const rootId = rootRes.body.data.id as string;
      expect(rootRes.body.data.author).toEqual({
        displayName: 'Ada Reader',
        username: null,
        avatarUrl: null,
        isArticleAuthor: false,
      });

      // Duplicate submission within window is rejected.
      expect(
        (
          await flow.mutate(readerA, 'post', `${API}/articles/${publishedId}/comments`, {
            body: 'First <script>alert(1)</script> thought',
          })
        ).status,
      ).toBe(409);

      // Empty and oversized comments are rejected.
      expect(
        (await flow.mutate(readerA, 'post', `${API}/articles/${publishedId}/comments`, { body: '   ' })).status,
      ).toBe(400);
      expect(
        (await flow.mutate(readerA, 'post', `${API}/articles/${publishedId}/comments`, { body: 'a'.repeat(2001) }))
          .status,
      ).toBe(400);

      // Article author reply gets Author badge automatically without needing commentDisplayName.
      const replyRes = await flow.mutate(writer, 'post', `${API}/articles/${publishedId}/comments`, {
        parentId: rootId,
        body: 'Thanks for reading!',
      });
      expect(replyRes.status).toBe(201);
      const replyId = replyRes.body.data.id as string;
      expect(replyRes.body.data.author.isArticleAuthor).toBe(true);

      // Maximum nesting depth (2 levels) and cross-article replies are rejected.
      expect(
        (
          await flow.mutate(readerB, 'post', `${API}/articles/${publishedId}/comments`, {
            parentId: replyId,
            body: 'Nested too deep',
            displayName: 'Bob Reader',
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await flow.mutate(readerB, 'post', `${API}/articles/${secondId}/comments`, {
            parentId: rootId,
            body: 'Cross article reply',
            displayName: 'Bob Reader',
          })
        ).status,
      ).toBe(400);

      // Cross-user edit/delete is forbidden; owner can edit and sees editedAt.
      expect((await flow.mutate(readerB, 'patch', `${API}/comments/${rootId}`, { body: 'Hacked' })).status).toBe(403);
      expect((await flow.mutate(readerB, 'delete', `${API}/comments/${rootId}`)).status).toBe(403);
      const edited = await flow.mutate(readerA, 'patch', `${API}/comments/${rootId}`, { body: 'Updated thought' });
      expect(edited.status).toBe(200);
      expect(edited.body.data.editedAt).toBeTruthy();

      // Reporting: cannot report own comment; readerB can report once; duplicate open report rejected.
      expect((await flow.mutate(readerA, 'post', `${API}/comments/${rootId}/report`, { reason: 'SPAM' })).status).toBe(
        400,
      );
      expect(
        (
          await flow.mutate(readerB, 'post', `${API}/comments/${rootId}/report`, {
            reason: 'SPAM',
            description: 'Looks promotional',
          })
        ).status,
      ).toBe(201);
      expect((await flow.mutate(readerB, 'post', `${API}/comments/${rootId}/report`, { reason: 'SPAM' })).status).toBe(
        409,
      );

      // Deleting a root comment that has a visible reply preserves thread as a neutral placeholder.
      expect((await flow.mutate(readerA, 'delete', `${API}/comments/${rootId}`)).status).toBe(200);
      const afterDelete = (await guest().get(`${PUBLIC}/articles/discussion-article/comments`).expect(200)).body;
      expect(afterDelete.data.visibleCount).toBe(1);
      expect(afterDelete.data.items).toHaveLength(1);
      expect(afterDelete.data.items[0]).toMatchObject({
        id: rootId,
        status: 'DELETED',
        body: null,
        author: null,
        replyCount: 1,
      });

      // Replies endpoint still returns the visible reply.
      const replies = (
        await guest().get(`${PUBLIC}/articles/discussion-article/comments/${rootId}/replies`).expect(200)
      ).body;
      expect(replies.data).toHaveLength(1);
      expect(replies.data[0].id).toBe(replyId);
    },
    LONG,
  );

  it(
    'enforces moderator permissions, hide/restore rules, article comment toggle and publication lifecycle',
    async () => {
      const fixture = await flow.taxonomy();
      const writer = await flow.author('mod-author@example.com', 'mod-author');
      const owner = await flow.staff('mod-owner@example.com');
      const reader = await flow.member('mod-reader@example.com');
      const reporter = await flow.member('mod-reporter@example.com');

      const publishedId = await flow.publishNew(writer, owner, fixture, 'moderated-article', {
        title: 'Moderated Article',
      });

      const created = await flow.mutate(reader, 'post', `${API}/articles/${publishedId}/comments`, {
        body: 'Questionable comment text',
        displayName: 'Reader One',
      });
      expect(created.status).toBe(201);
      const commentId = created.body.data.id as string;

      const reportRes = await flow.mutate(reporter, 'post', `${API}/comments/${commentId}/report`, {
        reason: 'HARASSMENT',
        description: 'Abusive language',
      });
      expect(reportRes.status).toBe(201);
      const reportId = reportRes.body.data.id as string;

      // Author and ordinary member cannot access moderation queue or hide comments.
      await writer.get(`${API}/admin/moderation/reports`).expect(403);
      await reader.get(`${API}/admin/moderation/reports`).expect(403);
      expect(
        (
          await flow.mutate(writer, 'post', `${API}/admin/moderation/comments/${commentId}/hide`, {
            reason: 'No permission',
          })
        ).status,
      ).toBe(403);

      // Authorized staff (owner/moderator) can list reports, hide, restore, and resolve with audit history.
      const queue = (await owner.get(`${API}/admin/moderation/reports?status=OPEN`).expect(200)).body;
      expect(queue.data.openCount).toBe(1);
      expect(queue.data.items[0].reportedBody).toBe('Questionable comment text');

      expect(
        (
          await flow.mutate(owner, 'post', `${API}/admin/moderation/comments/${commentId}/hide`, {
            reason: 'Violates community guidelines',
          })
        ).status,
      ).toBe(201);

      // Hidden comment is not visible publicly.
      const hiddenPublic = (await guest().get(`${PUBLIC}/articles/moderated-article/comments`).expect(200)).body;
      expect(hiddenPublic.data.visibleCount).toBe(0);
      expect(hiddenPublic.data.items).toHaveLength(0);

      // Restore brings it back.
      expect(
        (
          await flow.mutate(owner, 'post', `${API}/admin/moderation/comments/${commentId}/restore`, {
            reason: 'Reviewed and cleared',
          })
        ).status,
      ).toBe(201);
      const restoredPublic = (await guest().get(`${PUBLIC}/articles/moderated-article/comments`).expect(200)).body;
      expect(restoredPublic.data.visibleCount).toBe(1);

      // Resolve report and inspect audit history.
      expect(
        (
          await flow.mutate(owner, 'post', `${API}/admin/moderation/reports/${reportId}/resolve`, {
            note: 'Handled after review',
          })
        ).status,
      ).toBe(201);
      const detail = (await owner.get(`${API}/admin/moderation/reports/${reportId}`).expect(200)).body;
      expect(detail.data.status).toBe('RESOLVED');
      expect(detail.data.history.length).toBeGreaterThanOrEqual(3);

      // Disable comments on article: existing comments stay readable, new comments blocked, owner can still delete.
      expect(
        (
          await flow.mutate(owner, 'patch', `${API}/admin/moderation/articles/${publishedId}/comments`, {
            enabled: false,
            reason: 'Discussion closed',
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await flow.mutate(reporter, 'post', `${API}/articles/${publishedId}/comments`, {
            body: 'Should be blocked',
            displayName: 'Reporter',
          })
        ).status,
      ).toBe(403);
      const closedPublic = (await guest().get(`${PUBLIC}/articles/moderated-article/comments`).expect(200)).body;
      expect(closedPublic.data.commentsEnabled).toBe(false);
      expect(closedPublic.data.visibleCount).toBe(1);

      // Owner deletes own comment even while closed; moderator cannot restore a user-deleted comment.
      expect((await flow.mutate(reader, 'delete', `${API}/comments/${commentId}`)).status).toBe(200);
      expect(
        (
          await flow.mutate(owner, 'post', `${API}/admin/moderation/comments/${commentId}/restore`, {
            reason: 'Cannot restore deleted',
          })
        ).status,
      ).toBe(409);

      // Unpublishing hides public comments endpoint (404).
      await flow.unpublish(owner, publishedId);
      await guest().get(`${PUBLIC}/articles/moderated-article/comments`).expect(404);
    },
    LONG,
  );
});
