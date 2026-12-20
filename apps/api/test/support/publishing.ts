import { randomUUID } from 'node:crypto';
import { TOTP, URI } from 'otpauth';
import sharp from 'sharp';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { MailerService } from '../../src/auth/mailer.service.js';
import { CREATOR_TERMS_VERSION } from '../../src/authors/terms.js';
import { PrismaService } from '../../src/database/prisma.service.js';

export const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Correct-horse1!';
const ARTICLES = '/api/v1/creator/articles';
const ADMIN = '/api/v1/admin/editorial';

export type Agent = ReturnType<typeof request.agent>;
type Body = Record<string, unknown>;
export type Fixture = { categoryId: string; topicId: string };

/**
 * Accounts and the publishing workflow through the real API, for suites that need live
 * articles. Test data only; nothing here touches real storage or mail.
 */
export function publishing(app: NestExpressApplication, topicPrefix: string) {
  const prisma = app.get(PrismaService);
  const mailer = app.get(MailerService);
  const server = () => app.getHttpServer();
  const covers = new Map<string, string>();
  let png: Buffer | null = null;

  async function csrfOf(agent: Agent): Promise<string> {
    return (await agent.get('/api/v1/auth/csrf').expect(200)).body.data.csrfToken as string;
  }

  async function mutate(agent: Agent, method: 'post' | 'put' | 'patch' | 'delete', path: string, body?: Body) {
    const csrf = await csrfOf(agent);
    return agent[method](path).set('Origin', ORIGIN).set('x-csrf-token', csrf).send(body ?? {});
  }

  async function member(email: string): Promise<Agent> {
    await request(server()).post('/api/v1/auth/register').set('Origin', ORIGIN).send({ fullName: 'Test Reader', email, password: PASSWORD }).expect(202);
    const message = [...mailer.captured].reverse().find((item) => item.template === 'email-verification' && item.to === email);
    const token = new URL(message?.text.match(/https?:\/\/\S+/)?.[0] ?? 'http://x').searchParams.get('token');
    await request(server()).post('/api/v1/auth/verify-email').set('Origin', ORIGIN).send({ token }).expect(200);
    const agent = request.agent(server());
    await agent.post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }).expect(200);
    return agent;
  }

  async function author(email: string, username: string): Promise<Agent> {
    const agent = await member(email);
    const onboarded = await mutate(agent, 'post', '/api/v1/authors/onboarding', {
      displayName: `Writer ${username}`,
      username,
      dateOfBirth: '1990-02-28',
      topicIds: [],
      termsVersion: CREATOR_TERMS_VERSION,
      acceptTerms: true,
    });
    if (onboarded.status !== 201) throw new Error(`Author onboarding failed: ${onboarded.status}`);
    return agent;
  }

  async function staff(email: string): Promise<Agent> {
    const agent = await member(email);
    const user = await prisma.client.user.findFirstOrThrow({ where: { emailNormalized: email } });
    const role = await prisma.client.role.findUniqueOrThrow({ where: { key: 'OWNER' } });
    await prisma.client.userRole.create({ data: { userId: user.id, roleId: role.id } });
    const started = await mutate(agent, 'post', '/api/v1/auth/mfa/enroll', {});
    const totp = URI.parse(started.body.data.otpauthUrl as string);
    if (!(totp instanceof TOTP)) throw new Error('Enrollment did not return a TOTP secret');
    const confirmed = await mutate(agent, 'post', '/api/v1/auth/mfa/confirm', { challengeId: started.body.data.challengeId, code: totp.generate() });
    if (confirmed.status !== 200) throw new Error(`MFA confirmation failed: ${confirmed.status}`);
    return agent;
  }

  async function taxonomy(): Promise<Fixture> {
    const category = await prisma.client.category.create({
      data: { slug: 'science', translations: { create: { locale: 'en', name: 'Science', description: 'Natural science' } } },
    });
    const topic = await prisma.client.topic.create({
      data: {
        slug: `${topicPrefix}${randomUUID().slice(0, 8)}`,
        icon: 'waves',
        translations: { create: { locale: 'en', name: 'Oceans', description: 'Test topic' } },
      },
    });
    return { categoryId: category.id, topicId: topic.id };
  }

  async function uploadCover(agent: Agent): Promise<string> {
    png ??= await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 21, g: 94, b: 99 } } }).png().toBuffer();
    const res = await agent
      .post('/api/v1/media?purpose=ARTICLE_COVER')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', await csrfOf(agent))
      .attach('file', png, { filename: 'cover.png', contentType: 'image/png' });
    if (res.status !== 201) throw new Error(`Upload failed: ${res.status}`);
    return res.body.data.id as string;
  }

  function articleBody(fixture: Fixture, slug: string, overrides: Body = {}): Body {
    const text = Array.from({ length: 220 }, (_, index) => `word${index}`).join(' ');
    return {
      contentType: 'ARTICLE',
      title: 'How tides shape our coastlines',
      subtitle: 'A short tour of how the moon and the sun move the oceans every day.',
      slug,
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
      coverAssetId: covers.get(slug) ?? null,
      coverAlt: 'Waves on a rocky shore',
      coverCredit: '',
      categoryId: fixture.categoryId,
      topicIds: [fixture.topicId],
      tagIds: [],
      seoTitle: '',
      seoDescription: '',
      sources: [{ title: 'NOAA', url: 'https://oceanservice.noaa.gov/', notes: 'Private source note' }],
      ...overrides,
    };
  }

  async function submit(agent: Agent, articleId: string, lockVersion: number) {
    const submitted = await mutate(agent, 'post', `${ARTICLES}/${articleId}/submit`, { lockVersion });
    if (submitted.status !== 200) throw new Error(`Submit failed: ${submitted.status} ${JSON.stringify(submitted.body)}`);
    return prisma.client.editorialSubmission.findFirstOrThrow({
      where: { locale: { articleId } },
      orderBy: { number: 'desc' },
      select: { id: true, revisionId: true },
    });
  }

  async function approveAndPublish(desk: Agent, submission: { id: string; revisionId: string }) {
    for (const step of ['approve', 'publish']) {
      const res = await mutate(desk, 'post', `${ADMIN}/submissions/${submission.id}/${step}`, { revisionId: submission.revisionId });
      if (res.status !== 200) throw new Error(`${step} failed: ${res.status} ${JSON.stringify(res.body)}`);
    }
  }

  /** Creates, submits, approves and publishes a new article; returns its stable article ID. */
  async function publishNew(writer: Agent, desk: Agent, fixture: Fixture, slug: string, overrides: Body = {}): Promise<string> {
    covers.set(slug, await uploadCover(writer));
    const created = await mutate(writer, 'post', ARTICLES, {
      ...articleBody(fixture, slug, overrides),
      creationKey: randomUUID(),
      saveId: randomUUID(),
    });
    if (created.status !== 201) throw new Error(`Create failed: ${created.status}`);
    const articleId = created.body.data.id as string;
    await approveAndPublish(desk, await submit(writer, articleId, 0));
    return articleId;
  }

  /** Saves a changed draft and takes it through review to a new live version. */
  async function publishUpdate(writer: Agent, desk: Agent, fixture: Fixture, articleId: string, slug: string, overrides: Body) {
    const draft = await prisma.client.draftWorkspace.findFirstOrThrow({ where: { locale: { articleId } }, select: { lockVersion: true } });
    const saved = await mutate(writer, 'put', `${ARTICLES}/${articleId}/draft`, {
      ...articleBody(fixture, slug, overrides),
      lockVersion: draft.lockVersion,
      saveId: randomUUID(),
    });
    if (saved.status !== 200) throw new Error(`Save failed: ${saved.status} ${JSON.stringify(saved.body)}`);
    await approveAndPublish(desk, await submit(writer, articleId, draft.lockVersion + 1));
  }

  async function unpublish(desk: Agent, articleId: string) {
    const locale = await prisma.client.articleLocale.findFirstOrThrow({ where: { articleId } });
    const res = await mutate(desk, 'post', `${ADMIN}/articles/${articleId}/unpublish`, {
      revisionId: locale.publishedRevisionId,
      reason: 'Retracted while testing reader engagement',
      confirm: true,
    });
    if (res.status !== 200) throw new Error(`Unpublish failed: ${res.status}`);
  }

  return { csrfOf, mutate, member, author, staff, taxonomy, publishNew, publishUpdate, unpublish };
}
