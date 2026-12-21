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
import { findOrphans, releaseAsset } from '../src/media/media-lifecycle.js';
import { OBJECT_STORAGE } from '../src/storage/storage.module.js';
import { StorageUnavailableError, type ObjectStorage } from '../src/storage/storage.js';
import { resetTestStorage } from './support/test-storage.js';
import { truncateTables } from './support/truncate.js';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Correct-horse1!';

type Agent = ReturnType<typeof request.agent>;

describe('Media, profile photos and taxonomy', () => {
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
    png = await image(640, 480).png().toBuffer();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await truncateTables(prisma, 'TRUNCATE TABLE "users", "media_assets", "tags" CASCADE');
    mailer.captured.length = 0;
    app.get(RateLimitService).reset();
    vi.restoreAllMocks();
  });

  describe('uploads', () => {
    it('keeps CSRF, origin and content-type checks on the multipart route', async () => {
      const server = app.getHttpServer();
      await request(server).post('/api/v1/media?purpose=USER_AVATAR').set('Origin', ORIGIN).attach('file', png, 'a.png').expect(401);

      const agent = await member('csrf@example.com');
      await agent
        .post('/api/v1/media?purpose=USER_AVATAR')
        .set('Origin', ORIGIN)
        .attach('file', png, 'a.png')
        .expect(403);
      await agent
        .post('/api/v1/media?purpose=USER_AVATAR')
        .set('Origin', 'https://evil.example')
        .set('x-csrf-token', await csrfOf(agent))
        .attach('file', png, 'a.png')
        .expect(403);
      const json = await mutate(agent, 'post', '/api/v1/media?purpose=USER_AVATAR', {});
      expect(json.status).toBe(415);

      const multipartElsewhere = await agent
        .patch('/api/v1/auth/me')
        .set('Origin', ORIGIN)
        .set('x-csrf-token', await csrfOf(agent))
        .field('fullName', 'Sneaky Name');
      expect(multipartElsewhere.status).toBe(415);
    });

    it('validates files by content and size', async () => {
      const agent = await member('files@example.com');
      const svg = await upload(agent, 'USER_AVATAR', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/png');
      expect([svg.status, svg.body.error.code]).toEqual([415, 'IMAGE_UNSUPPORTED']);

      const broken = await upload(agent, 'USER_AVATAR', Buffer.concat([png.subarray(0, 60)]));
      expect(broken.body.error.code).toBe('IMAGE_MALFORMED');

      const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(3 * 1024 * 1024)]);
      const tooBigForAvatar = await upload(agent, 'USER_AVATAR', big, 'image/jpeg');
      expect([tooBigForAvatar.status, tooBigForAvatar.body.error.code]).toEqual([413, 'FILE_TOO_LARGE']);

      const overLimit = await upload(agent, 'USER_AVATAR', Buffer.alloc(6 * 1024 * 1024, 1), 'image/jpeg');
      expect(overLimit.status).toBe(413);

      const tiny = await upload(agent, 'USER_AVATAR', await image(20, 20).png().toBuffer());
      expect(tiny.body.error.code).toBe('IMAGE_TOO_SMALL');

      const missing = await agent
        .post('/api/v1/media?purpose=USER_AVATAR')
        .set('Origin', ORIGIN)
        .set('x-csrf-token', await csrfOf(agent))
        .field('note', 'no file');
      expect(missing.status).toBe(400);

      expect(await prisma.client.mediaAsset.count()).toBe(0);
    });

    it('serves private images only to people allowed to see them', async () => {
      const owner = await member('owner-photo@example.com');
      const other = await member('other@example.com');
      const uploaded = await upload(owner, 'USER_AVATAR', png);
      expect(uploaded.status).toBe(201);
      const { id, url, width, height } = uploaded.body.data;
      expect(url).toBe(`/api/v1/media/${id}`);
      expect([width, height]).toEqual([480, 480]);

      const asset = await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id } });
      expect(asset).toMatchObject({ status: 'READY', driver: 'LOCAL', mimeType: 'image/webp' });
      expect(JSON.stringify(uploaded.body)).not.toContain(asset.storageKey);

      const read = await owner.get(url).buffer(true).parse(binary).expect(200);
      expect(read.headers['content-type']).toBe('image/webp');
      expect(read.headers['cache-control']).toBe('private, no-store');
      expect((await sharp(read.body as Buffer).metadata()).format).toBe('webp');

      const otherRead = await other.get(url).expect(404);
      const anonymous = await request(app.getHttpServer()).get(url).expect(401);
      for (const denied of [otherRead, anonymous]) {
        expect(denied.headers['cache-control']).toBe('private, no-store');
      }
      await owner.get('/api/v1/media/not-a-uuid').expect(400);
    });

    it('stops serving a private image once its owner signs out', async () => {
      const owner = await member('signs-out@example.com');
      const { url } = (await upload(owner, 'USER_AVATAR', png)).body.data;
      await owner.get(url).expect(200);

      expect((await mutate(owner, 'post', '/api/v1/auth/logout', {})).status).toBe(200);
      const after = await owner.get(url).expect(401);
      expect(after.headers['cache-control']).toBe('private, no-store');
    });

    it('limits category images to category managers', async () => {
      const agent = await member('no-category@example.com');
      const denied = await upload(agent, 'CATEGORY_IMAGE', png);
      expect(denied.status).toBe(403);
    });

    it('enforces the per-user storage quota', async () => {
      const agent = await member('quota@example.com');
      const user = await prisma.client.user.findFirstOrThrow({ where: { emailNormalized: 'quota@example.com' } });
      await prisma.client.mediaAsset.create({
        data: {
          ownerId: user.id,
          driver: 'LOCAL',
          storageKey: 'avatars/users/quota-filler.webp',
          purpose: 'USER_AVATAR',
          mimeType: 'image/webp',
          originalBytes: 25 * 1024 * 1024,
          bytes: 25 * 1024 * 1024,
          width: 512,
          height: 512,
          status: 'READY',
        },
      });
      const blocked = await upload(agent, 'USER_AVATAR', png);
      expect([blocked.status, blocked.body.error.code]).toEqual([413, 'MEDIA_QUOTA_EXCEEDED']);
    });

    it('records a failed upload without exposing storage details', async () => {
      const agent = await member('storage-down@example.com');
      vi.spyOn(storage, 'put').mockRejectedValueOnce(new StorageUnavailableError(new Error('x')));
      const failed = await upload(agent, 'USER_AVATAR', png);
      expect([failed.status, failed.body.error.code]).toEqual([503, 'STORAGE_UNAVAILABLE']);
      expect(failed.body.error.message).not.toMatch(/r2|bucket|key|storage\//i);
      expect((await prisma.client.mediaAsset.findFirstOrThrow()).status).toBe('FAILED');
    });
  });

  describe('account photo', () => {
    it('sets, replaces and removes the photo without broken references', async () => {
      const agent = await member('avatar@example.com');
      const first = (await upload(agent, 'USER_AVATAR', png)).body.data;
      const set = await mutate(agent, 'put', '/api/v1/auth/me/avatar', { assetId: first.id });
      expect(set.status).toBe(200);
      expect(set.body.data.avatarUrl).toBe(first.url);
      expect((await agent.get('/api/v1/auth/me').expect(200)).body.data.avatarUrl).toBe(first.url);
      const firstKey = (await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id: first.id } })).storageKey;

      vi.spyOn(storage, 'put').mockRejectedValueOnce(new StorageUnavailableError());
      expect((await upload(agent, 'USER_AVATAR', png)).status).toBe(503);
      expect((await agent.get('/api/v1/auth/me')).body.data.avatarUrl).toBe(first.url);

      const second = (await upload(agent, 'USER_AVATAR', png)).body.data;
      await mutate(agent, 'put', '/api/v1/auth/me/avatar', { assetId: second.id });
      expect(await prisma.client.mediaAsset.findUnique({ where: { id: first.id } })).toBeNull();
      expect(await storage.exists(firstKey)).toBe(false);
      await agent.get(second.url).expect(200);

      const removed = await mutate(agent, 'delete', '/api/v1/auth/me/avatar');
      expect(removed.body.data.avatarUrl).toBeNull();
      expect(await prisma.client.mediaAsset.findUnique({ where: { id: second.id } })).toBeNull();
      expect(
        await prisma.client.auditEvent.count({ where: { action: { startsWith: 'auth.avatar.' } } }),
      ).toBe(3);
    });

    it('refuses another user\'s asset and the wrong purpose', async () => {
      const alice = await member('alice@example.com');
      const bob = await member('bob@example.com');
      const alicePhoto = (await upload(alice, 'USER_AVATAR', png)).body.data;
      const stolen = await mutate(bob, 'put', '/api/v1/auth/me/avatar', { assetId: alicePhoto.id });
      expect([stolen.status, stolen.body.error.code]).toEqual([400, 'MEDIA_UNAVAILABLE']);

      const authorPhoto = (await upload(bob, 'AUTHOR_AVATAR', png)).body.data;
      const wrong = await mutate(bob, 'put', '/api/v1/auth/me/avatar', { assetId: authorPhoto.id });
      expect(wrong.body.error.code).toBe('MEDIA_UNAVAILABLE');
    });

    it('keeps the replaced photo for cleanup when storage deletion fails', async () => {
      const agent = await member('retry@example.com');
      const first = (await upload(agent, 'USER_AVATAR', png)).body.data;
      await mutate(agent, 'put', '/api/v1/auth/me/avatar', { assetId: first.id });
      const second = (await upload(agent, 'USER_AVATAR', png)).body.data;

      vi.spyOn(storage, 'delete').mockRejectedValueOnce(new StorageUnavailableError());
      const replaced = await mutate(agent, 'put', '/api/v1/auth/me/avatar', { assetId: second.id });
      expect(replaced.body.data.avatarUrl).toBe(second.url);
      expect((await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id: first.id } })).status).toBe(
        'DELETING',
      );
      await agent.get(first.url).expect(404);

      const orphans = await findOrphans(prisma.client, new Date(0));
      expect(orphans.map((orphan) => orphan.id)).toEqual([first.id]);
      expect(await releaseAsset(prisma.client, storage, first.id)).toBe('deleted');
      expect(await releaseAsset(prisma.client, storage, first.id)).toBe('missing');
    });
  });

  describe('author photo', () => {
    it('onboards with a staged photo and still works without one', async () => {
      const withPhoto = await member('staged@example.com');
      const staged = (await upload(withPhoto, 'AUTHOR_AVATAR', png)).body.data;
      const created = await mutate(withPhoto, 'post', '/api/v1/authors/onboarding', onboarding({
        username: 'staged-writer',
        avatarAssetId: staged.id,
      }));
      expect(created.status).toBe(201);
      expect(created.body.data.avatarUrl).toBe(staged.url);

      const plain = await member('plain@example.com');
      const noPhoto = await mutate(plain, 'post', '/api/v1/authors/onboarding', onboarding({ username: 'plain-writer' }));
      expect(noPhoto.status).toBe(201);
      expect(noPhoto.body.data.avatarUrl).toBeNull();
    });

    it('replaces and removes the author photo, keeping the old one until a replacement succeeds', async () => {
      const writer = await member('author-replace@example.com');
      const stranger = await member('author-stranger@example.com');
      await mutate(writer, 'post', '/api/v1/authors/onboarding', onboarding({ username: 'replace-writer' }));
      const first = (await upload(writer, 'AUTHOR_AVATAR', png)).body.data;
      await mutate(writer, 'put', '/api/v1/authors/me/avatar', { assetId: first.id });
      const firstKey = (await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id: first.id } })).storageKey;

      vi.spyOn(storage, 'put').mockRejectedValueOnce(new StorageUnavailableError());
      expect((await upload(writer, 'AUTHOR_AVATAR', png)).status).toBe(503);
      const foreign = (await upload(stranger, 'AUTHOR_AVATAR', png)).body.data;
      const refused = await mutate(writer, 'put', '/api/v1/authors/me/avatar', { assetId: foreign.id });
      expect(refused.body.error.code).toBe('MEDIA_UNAVAILABLE');
      expect((await writer.get('/api/v1/authors/me')).body.data.avatarUrl).toBe(first.url);
      await writer.get(first.url).expect(200);

      const second = (await upload(writer, 'AUTHOR_AVATAR', png)).body.data;
      const replaced = await mutate(writer, 'put', '/api/v1/authors/me/avatar', { assetId: second.id });
      expect(replaced.body.data.avatarUrl).toBe(second.url);
      expect(await prisma.client.mediaAsset.findUnique({ where: { id: first.id } })).toBeNull();
      expect(await storage.exists(firstKey)).toBe(false);

      const removed = await mutate(writer, 'delete', '/api/v1/authors/me/avatar');
      expect(removed.body.data.avatarUrl).toBeNull();
      expect((await writer.get('/api/v1/authors/me')).body.data.avatarUrl).toBeNull();
      expect(await prisma.client.mediaAsset.findUnique({ where: { id: second.id } })).toBeNull();
    });

    it('discards replaced staged photos immediately, but only unused uploads of the caller', async () => {
      const writer = await member('discard@example.com');
      const other = await member('discard-other@example.com');
      const replacedStage = (await upload(writer, 'AUTHOR_AVATAR', png)).body.data;
      const finalStage = (await upload(writer, 'AUTHOR_AVATAR', png)).body.data;
      const replacedKey = (
        await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id: replacedStage.id } })
      ).storageKey;

      expect((await mutate(other, 'delete', `/api/v1/media/${finalStage.id}`)).status).toBe(404);
      expect((await mutate(writer, 'delete', `/api/v1/media/${replacedStage.id}`)).status).toBe(204);
      expect(await prisma.client.mediaAsset.findUnique({ where: { id: replacedStage.id } })).toBeNull();
      expect(await storage.exists(replacedKey)).toBe(false);
      expect((await mutate(writer, 'delete', `/api/v1/media/${replacedStage.id}`)).status).toBe(404);

      await mutate(writer, 'post', '/api/v1/authors/onboarding', onboarding({
        username: 'discard-writer',
        avatarAssetId: finalStage.id,
      }));
      const inUse = await mutate(writer, 'delete', `/api/v1/media/${finalStage.id}`);
      expect([inUse.status, inUse.body.error.code]).toEqual([409, 'MEDIA_IN_USE']);
      await writer.get(finalStage.url).expect(200);
      expect(await findOrphans(prisma.client, new Date(Date.now() + 60_000))).toHaveLength(0);
    });

    it('identifies photos staged during abandoned onboarding', async () => {
      const agent = await member('abandoned@example.com');
      const staged = (await upload(agent, 'AUTHOR_AVATAR', png)).body.data;
      expect(await findOrphans(prisma.client, new Date(Date.now() - 60_000))).toHaveLength(0);
      const later = await findOrphans(prisma.client, new Date(Date.now() + 60_000));
      expect(later).toEqual([expect.objectContaining({ id: staged.id, purpose: 'AUTHOR_AVATAR' })]);
    });

    it('reuses the account photo only when asked and never deletes a shared asset', async () => {
      const writer = await member('shared@example.com');
      const admin = await ownerAgent('admin-viewer@example.com');
      await mutate(writer, 'post', '/api/v1/authors/onboarding', onboarding({ username: 'shared-writer' }));

      const none = await mutate(writer, 'put', '/api/v1/authors/me/avatar', { useAccountPhoto: true });
      expect(none.body.error.code).toBe('NO_ACCOUNT_PHOTO');

      const account = (await upload(writer, 'USER_AVATAR', png)).body.data;
      await mutate(writer, 'put', '/api/v1/auth/me/avatar', { assetId: account.id });
      expect((await writer.get('/api/v1/authors/me')).body.data.avatarUrl).toBeNull();
      await admin.agent.get(account.url).expect(404);

      const reused = await mutate(writer, 'put', '/api/v1/authors/me/avatar', { useAccountPhoto: true });
      expect(reused.body.data.avatarUrl).toBe(account.url);
      expect(await prisma.client.mediaAsset.count()).toBe(1);
      await admin.agent.get(account.url).expect(200);

      const both = await mutate(writer, 'put', '/api/v1/authors/me/avatar', {
        useAccountPhoto: true,
        assetId: account.id,
      });
      expect(both.status).toBe(400);

      await mutate(writer, 'delete', '/api/v1/auth/me/avatar');
      expect(await prisma.client.mediaAsset.findUnique({ where: { id: account.id } })).not.toBeNull();
      expect(await releaseAsset(prisma.client, storage, account.id)).toBe('referenced');
      await writer.get(account.url).expect(200);

      const removed = await mutate(writer, 'delete', '/api/v1/authors/me/avatar');
      expect(removed.body.data.avatarUrl).toBeNull();
      expect(await prisma.client.mediaAsset.findUnique({ where: { id: account.id } })).toBeNull();
    });
  });

  describe('categories and tags', () => {
    it('manages categories with duplicate checks, ordering and history', async () => {
      const owner = await ownerAgent('categories@example.com');
      const reader = await member('category-reader@example.com');
      expect((await reader.get('/api/v1/admin/categories')).status).toBe(403);

      const created = await mutate(owner.agent, 'post', '/api/v1/admin/categories', {
        name: 'AI Tools',
        description: 'Practical reviews.',
        displayOrder: 20,
      });
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({ slug: 'ai-tools', isActive: true, imageUrl: null });
      const id = created.body.data.id as string;

      const sameName = await mutate(owner.agent, 'post', '/api/v1/admin/categories', {
        name: '  ai   TOOLS ',
        slug: 'other-slug',
      });
      expect([sameName.status, sameName.body.error.code]).toEqual([409, 'CATEGORY_NAME_TAKEN']);
      const sameSlug = await mutate(owner.agent, 'post', '/api/v1/admin/categories', { name: 'AI  tools!' });
      expect([sameSlug.status, sameSlug.body.error.code]).toEqual([409, 'CATEGORY_SLUG_TAKEN']);
      const slugClash = await mutate(owner.agent, 'post', '/api/v1/admin/categories', {
        name: 'Artificial Tools',
        slug: 'ai-tools',
      });
      expect(slugClash.body.error.code).toBe('CATEGORY_SLUG_TAKEN');
      const badSlug = await mutate(owner.agent, 'post', '/api/v1/admin/categories', { name: 'Bad', slug: 'Bad Slug' });
      expect(badSlug.status).toBe(400);
      const unknownField = await mutate(owner.agent, 'post', '/api/v1/admin/categories', { name: 'Extra', usage: 5 });
      expect(unknownField.status).toBe(400);

      await mutate(owner.agent, 'post', '/api/v1/admin/categories', { name: 'Guides', displayOrder: 10 });
      const listed = await owner.agent.get('/api/v1/admin/categories?pageSize=1').expect(200);
      expect(listed.body.meta).toEqual({ page: 1, pageSize: 1, total: 2 });
      expect(listed.body.data[0].slug).toBe('guides');
      const searched = await owner.agent.get('/api/v1/admin/categories?q=tools').expect(200);
      expect(searched.body.data.map((row: { slug: string }) => row.slug)).toEqual(['ai-tools']);

      const disabled = await mutate(owner.agent, 'patch', `/api/v1/admin/categories/${id}`, {
        isActive: false,
        name: 'AI Toolkit',
      });
      expect(disabled.body.data).toMatchObject({ isActive: false, name: 'AI Toolkit', slug: 'ai-tools' });
      const slugChange = await mutate(owner.agent, 'patch', `/api/v1/admin/categories/${id}`, { slug: 'new' });
      expect(slugChange.status).toBe(400);
      const inactive = await owner.agent.get('/api/v1/admin/categories?status=inactive').expect(200);
      expect(inactive.body.data).toHaveLength(1);

      const detail = await owner.agent.get(`/api/v1/admin/categories/${id}`).expect(200);
      expect(detail.body.data.history.map((event: { action: string }) => event.action)).toEqual([
        'category.updated',
        'category.created',
      ]);
      expect(detail.body.data.history[0].fields).toBe('isActive,name');
    });

    it('attaches, replaces and removes category images safely', async () => {
      const owner = await ownerAgent('category-images@example.com');
      const reader = await member('image-reader@example.com');
      const first = (await upload(owner.agent, 'CATEGORY_IMAGE', await image(1200, 600).jpeg().toBuffer())).body.data;
      expect([first.width, first.height]).toEqual([1200, 600]);
      const created = await mutate(owner.agent, 'post', '/api/v1/admin/categories', {
        name: 'Science',
        imageAssetId: first.id,
      });
      expect(created.body.data.imageUrl).toBe(first.url);
      await reader.get(first.url).expect(404);

      const readerPhoto = (await upload(reader, 'USER_AVATAR', png)).body.data;
      const wrong = await mutate(owner.agent, 'patch', `/api/v1/admin/categories/${created.body.data.id}`, {
        imageAssetId: readerPhoto.id,
      });
      expect(wrong.body.error.code).toBe('MEDIA_UNAVAILABLE');

      const second = (await upload(owner.agent, 'CATEGORY_IMAGE', png)).body.data;
      const { name, description, isActive, displayOrder } = created.body.data;
      const replaced = await mutate(owner.agent, 'patch', `/api/v1/admin/categories/${created.body.data.id}`, {
        name,
        description,
        isActive,
        displayOrder,
        imageAssetId: second.id,
      });
      expect(replaced.body.data.imageUrl).toBe(second.url);
      expect(await prisma.client.mediaAsset.findUnique({ where: { id: first.id } })).toBeNull();
      const history = await owner.agent.get(`/api/v1/admin/categories/${created.body.data.id}`).expect(200);
      expect(history.body.data.history[0].fields).toBe('imageAssetId');
      const served = await owner.agent.get(second.url).expect(200);
      expect(served.headers['cache-control']).toBe('private, no-store');

      const cleared = await mutate(owner.agent, 'patch', `/api/v1/admin/categories/${created.body.data.id}`, {
        imageAssetId: null,
      });
      expect(cleared.body.data.imageUrl).toBeNull();
      expect(await prisma.client.mediaAsset.findUnique({ where: { id: second.id } })).toBeNull();
    });

    it('manages tags with case-insensitive duplicate prevention', async () => {
      const owner = await ownerAgent('tags@example.com');
      const reader = await member('tag-reader@example.com');
      expect((await mutate(reader, 'post', '/api/v1/admin/tags', { name: 'React' })).status).toBe(403);

      const react = await mutate(owner.agent, 'post', '/api/v1/admin/tags', { name: 'React' });
      expect(react.body.data).toMatchObject({ name: 'React', slug: 'react', isActive: true });
      const duplicate = await mutate(owner.agent, 'post', '/api/v1/admin/tags', { name: '  REACT ' });
      expect([duplicate.status, duplicate.body.error.code]).toEqual([409, 'TAG_TAKEN']);
      const symbols = await mutate(owner.agent, 'post', '/api/v1/admin/tags', { name: '!!' });
      expect(symbols.body.error.code).toBe('TAG_NAME_INVALID');

      const vue = await mutate(owner.agent, 'post', '/api/v1/admin/tags', { name: 'Vue' });
      const clash = await mutate(owner.agent, 'patch', `/api/v1/admin/tags/${vue.body.data.id}`, { name: 'react' });
      expect(clash.status).toBe(409);
      const renamed = await mutate(owner.agent, 'patch', `/api/v1/admin/tags/${vue.body.data.id}`, {
        name: 'Vue.js',
        isActive: false,
      });
      expect(renamed.body.data).toMatchObject({ name: 'Vue.js', slug: 'vue-js', isActive: false });

      const page = await owner.agent.get('/api/v1/admin/tags?status=active&q=re').expect(200);
      expect(page.body.data.map((tag: { slug: string }) => tag.slug)).toEqual(['react']);
      expect(page.body.meta.total).toBe(1);
    });
  });

  function image(width: number, height: number) {
    return sharp({ create: { width, height, channels: 3, background: { r: 21, g: 94, b: 99 } } });
  }

  async function upload(agent: Agent, purpose: string, file: Buffer, contentType = 'image/png') {
    return agent
      .post(`/api/v1/media?purpose=${purpose}`)
      .set('Origin', ORIGIN)
      .set('x-csrf-token', await csrfOf(agent))
      .attach('file', file, { filename: 'upload.png', contentType });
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

  async function ownerAgent(email: string): Promise<{ agent: Agent; totp: TOTP }> {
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
    return { agent, totp };
  }

  async function csrfOf(agent: Agent): Promise<string> {
    const response = await agent.get('/api/v1/auth/csrf').expect(200);
    return response.body.data.csrfToken as string;
  }

  async function mutate(
    agent: Agent,
    method: 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: Record<string, unknown>,
  ) {
    const csrf = await csrfOf(agent);
    return agent[method](path).set('Origin', ORIGIN).set('x-csrf-token', csrf).send(body ?? {});
  }
});

function binary(
  response: { on(event: 'data', listener: (chunk: Buffer) => void): void; on(event: 'end', listener: () => void): void },
  done: (error: Error | null, body: Buffer) => void,
) {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.on('end', () => done(null, Buffer.concat(chunks)));
}

function onboarding(overrides: Record<string, unknown>) {
  return {
    displayName: 'Mira Stone',
    username: 'mira-stone',
    dateOfBirth: '1990-02-28',
    topicIds: [],
    termsVersion: CREATOR_TERMS_VERSION,
    acceptTerms: true,
    ...overrides,
  };
}
