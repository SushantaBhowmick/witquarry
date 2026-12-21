import { TOTP, URI } from 'otpauth';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { MailerService } from '../src/auth/mailer.service.js';
import { RateLimitService } from '../src/auth/rate-limit.service.js';
import { CREATOR_TERMS_VERSION } from '../src/authors/terms.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { truncateTables } from './support/truncate.js';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Correct-horse1!';

type Agent = ReturnType<typeof request.agent>;
type Topic = { id: string; slug: string; isDefault: boolean };

describe('Reader preferences and author onboarding', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let mailer: MailerService;
  let topics: Topic[];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    mailer = app.get(MailerService);
    app.get(RateLimitService).reset();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await truncateTables(prisma, 'TRUNCATE TABLE "users" CASCADE');
    await prisma.client.topic.deleteMany({ where: { slug: { startsWith: 'e2e-' } } });
    mailer.captured.length = 0;
    app.get(RateLimitService).reset();
    const response = await request(app.getHttpServer()).get('/api/v1/topics').expect(200);
    topics = response.body.data as Topic[];
  });

  it('serves the seeded topic catalog without authentication', () => {
    const slugs = topics.map((topic) => topic.slug);
    expect(slugs).toEqual(
      expect.arrayContaining([
        'technology',
        'artificial-intelligence',
        'programming',
        'business',
        'science',
        'career-education',
        'finance',
        'health-wellness',
        'travel',
        'productivity',
        'culture',
        'lifestyle',
      ]),
    );
    const defaults = topics.filter((topic) => topic.isDefault);
    expect(defaults.length).toBeGreaterThanOrEqual(3);
    expect(defaults.length).toBeLessThanOrEqual(5);
  });

  it('records reader onboarding once and falls back to defaults when skipped', async () => {
    const reader = await member('reader@example.com');
    const skipper = await member('skipper@example.com');
    const server = app.getHttpServer();

    await request(server).get('/api/v1/me/preferences').expect(401);
    const initial = await reader.get('/api/v1/me/preferences').expect(200);
    expect(initial.body.data.onboardingStatus).toBe('PENDING');
    expect(initial.body.data.usingDefaults).toBe(true);

    await reader
      .post('/api/v1/me/preferences/onboarding')
      .set('Origin', ORIGIN)
      .send({ topicIds: [topics[0]?.id] })
      .expect(403);
    const tooMany = await mutate(reader, 'post', '/api/v1/me/preferences/onboarding', {
      topicIds: topics.slice(0, 6).map((topic) => topic.id),
    });
    expect(tooMany.status).toBe(400);

    const chosen = topics.slice(3, 6).map((topic) => topic.id);
    const done = await mutate(reader, 'post', '/api/v1/me/preferences/onboarding', {
      topicIds: chosen,
    });
    expect(done.status).toBe(200);
    expect(done.body.data.onboardingStatus).toBe('COMPLETED');
    expect(done.body.data.interests.map((topic: Topic) => topic.id).sort()).toEqual(
      [...chosen].sort(),
    );

    const skipped = await mutate(skipper, 'post', '/api/v1/me/preferences/onboarding', {
      topicIds: [],
    });
    expect(skipped.body.data.onboardingStatus).toBe('SKIPPED');
    expect(skipped.body.data.usingDefaults).toBe(true);
    expect(skipped.body.data.effectiveTopics.length).toBeGreaterThan(0);
    expect(
      await prisma.client.readingInterest.count({
        where: { user: { emailNormalized: 'skipper@example.com' } },
      }),
    ).toBe(0);
  });

  it('lets readers manage interests, reset them and toggle personalization', async () => {
    const reader = await member('settings@example.com');
    const ids = topics.slice(0, 2).map((topic) => topic.id);
    const saved = await mutate(reader, 'put', '/api/v1/me/preferences/interests', {
      topicIds: ids,
    });
    expect(saved.status).toBe(200);
    expect(saved.body.data.interests).toHaveLength(2);
    expect(saved.body.data.onboardingStatus).toBe('COMPLETED');

    const reset = await mutate(reader, 'delete', '/api/v1/me/preferences/interests');
    expect(reset.body.data.interests).toHaveLength(0);
    expect(reset.body.data.usingDefaults).toBe(true);

    const off = await mutate(reader, 'patch', '/api/v1/me/preferences', {
      personalizationEnabled: false,
    });
    expect(off.body.data.personalizationEnabled).toBe(false);
  });

  it('preserves references to a topic after it is disabled', async () => {
    const owner = await ownerAgent('topics-owner@example.com');
    const reader = await member('topics-reader@example.com');
    const created = await mutate(owner.agent, 'post', '/api/v1/admin/topics', {
      slug: 'e2e-astronomy',
      name: 'Astronomy',
      description: 'Stars and planets.',
      icon: 'globe',
    });
    expect(created.status).toBe(201);
    const topicId = created.body.data.id as string;

    await mutate(reader, 'put', '/api/v1/me/preferences/interests', {
      topicIds: [topicId, topics[0]?.id],
    });
    const disabled = await mutate(owner.agent, 'patch', `/api/v1/admin/topics/${topicId}`, {
      isActive: false,
    });
    expect(disabled.body.data.isActive).toBe(false);

    const view = await reader.get('/api/v1/me/preferences').expect(200);
    expect(view.body.data.interests.map((topic: Topic) => topic.id)).not.toContain(topicId);
    const rejected = await mutate(reader, 'put', '/api/v1/me/preferences/interests', {
      topicIds: [topicId],
    });
    expect(rejected.body.error.code).toBe('TOPIC_UNAVAILABLE');
    await mutate(reader, 'put', '/api/v1/me/preferences/interests', {
      topicIds: [topics[1]?.id],
    });
    expect(await prisma.client.readingInterest.count({ where: { topicId } })).toBe(1);

    const listed = await owner.agent.get('/api/v1/admin/topics').expect(200);
    const row = listed.body.data.find((topic: Topic) => topic.id === topicId);
    expect(row.usage).toEqual({ readers: 1, authors: 0 });
    const duplicate = await mutate(owner.agent, 'post', '/api/v1/admin/topics', {
      slug: 'e2e-astronomy',
      name: 'Again',
      icon: 'globe',
    });
    expect(duplicate.status).toBe(409);
    await mutate(reader, 'get', '/api/v1/admin/topics').then((response) =>
      expect(response.status).toBe(403),
    );
  });

  it('validates usernames with one normalization and reserved names', async () => {
    const agent = await member('names@example.com');
    const check = async (username: string) =>
      (
        await agent
          .get('/api/v1/authors/username-availability')
          .query({ username })
          .expect(200)
      ).body.data;
    expect(await check('  @Mira-Stone ')).toEqual({
      username: 'mira-stone',
      available: true,
      reason: null,
    });
    expect((await check('admin')).reason).toBe('reserved');
    expect((await check('Bad Name')).reason).toBe('invalid');
    expect((await check('ab')).reason).toBe('invalid');
  });

  it('activates an author atomically without exposing the date of birth', async () => {
    const agent = await member('writer@example.com');
    const context = await agent.get('/api/v1/authors/onboarding').expect(200);
    expect(context.body.data).toMatchObject({
      hasProfile: false,
      termsVersion: CREATOR_TERMS_VERSION,
      displayName: 'Test User',
      username: 'test-user',
      suggestionSource: 'default',
    });

    const base = onboarding({ username: 'Mira-Stone', topicIds: [topics[0]?.id] });
    const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    for (const [body, code] of [
      [{ ...base, dateOfBirth: future }, 'DATE_OF_BIRTH_INVALID'],
      [{ ...base, dateOfBirth: '1990-02-30' }, 'DATE_OF_BIRTH_INVALID'],
      [{ ...base, acceptTerms: false }, 'TERMS_NOT_ACCEPTED'],
      [{ ...base, termsVersion: '2000-01-01' }, 'TERMS_OUTDATED'],
      [{ ...base, username: 'settings' }, 'USERNAME_RESERVED'],
    ] as const) {
      const rejected = await mutate(agent, 'post', '/api/v1/authors/onboarding', body);
      expect(rejected.body.error.code).toBe(code);
    }
    expect(await prisma.client.authorProfile.count()).toBe(0);

    const created = await mutate(agent, 'post', '/api/v1/authors/onboarding', base);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      username: 'mira-stone',
      displayName: 'Mira Stone',
      status: 'DRAFT_ONLY',
    });
    expect(JSON.stringify(created.body)).not.toMatch(/dateOfBirth|1990-02-28/);

    const me = await agent.get('/api/v1/auth/me').expect(200);
    expect(me.body.data.roles).toEqual(expect.arrayContaining(['MEMBER', 'AUTHOR']));
    expect(me.body.data.permissions).toContain('article.create');
    for (const forbidden of ['article.publish', 'ai.generate', 'social.publish', 'finance.payout.approve', 'author.read']) {
      expect(me.body.data.permissions).not.toContain(forbidden);
    }
    expect(JSON.stringify(me.body)).not.toMatch(/dateOfBirth|1990-02-28/);

    const user = await prisma.client.user.findFirstOrThrow({
      where: { emailNormalized: 'writer@example.com' },
    });
    expect(user.dateOfBirth?.toISOString().slice(0, 10)).toBe('1990-02-28');
    expect(
      await prisma.client.creatorTermsAcceptance.count({
        where: { userId: user.id, version: CREATOR_TERMS_VERSION },
      }),
    ).toBe(1);
    expect(
      await prisma.client.auditEvent.count({ where: { action: 'author.onboarded' } }),
    ).toBe(1);
    const emails = mailer.captured.filter((item) => item.template === 'author-onboarded');
    expect(emails).toHaveLength(1);
    expect(emails[0]?.text).toContain('/en/creator');
    expect(emails[0]?.text).not.toContain('1990');

    const again = await mutate(agent, 'post', '/api/v1/authors/onboarding', base);
    expect(again.body.error.code).toBe('AUTHOR_PROFILE_EXISTS');
    const rival = await member('rival@example.com');
    const taken = await mutate(rival, 'post', '/api/v1/authors/onboarding', base);
    expect(taken.body.error.code).toBe('USERNAME_TAKEN');
  });

  it('allows only one profile and one grant under concurrent submissions', async () => {
    const agent = await member('race@example.com');
    const csrf = await csrfOf(agent);
    const body = onboarding({ username: 'race-writer', topicIds: [] });
    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        agent
          .post('/api/v1/authors/onboarding')
          .set('Origin', ORIGIN)
          .set('x-csrf-token', csrf)
          .send(body),
      ),
    );
    expect(results.filter((result) => result.status === 201)).toHaveLength(1);
    expect(results.filter((result) => result.status === 409)).toHaveLength(3);
    expect(await prisma.client.authorProfile.count()).toBe(1);
    expect(
      await prisma.client.userRole.count({
        where: { revokedAt: null, role: { key: 'AUTHOR' } },
      }),
    ).toBe(1);
  });

  it('lets authors manage their profile and voluntarily deactivate', async () => {
    const agent = await author('self@example.com', 'self-writer');
    const updated = await mutate(agent, 'patch', '/api/v1/authors/me', {
      displayName: '  Self   Writer ',
      bio: 'Writes about tools.',
    });
    expect(updated.body.data).toMatchObject({ displayName: 'Self Writer', bio: 'Writes about tools.' });
    const protectedField = await mutate(agent, 'patch', '/api/v1/authors/me', {
      username: 'other',
    });
    expect(protectedField.status).toBe(400);
    const interests = await mutate(agent, 'put', '/api/v1/authors/me/interests', {
      topicIds: topics.slice(0, 3).map((topic) => topic.id),
    });
    expect(interests.body.data.interests).toHaveLength(3);

    const off = await mutate(agent, 'post', '/api/v1/authors/me/deactivate');
    expect(off.body.data.status).toBe('INACTIVE');
    expect((await agent.get('/api/v1/auth/me')).body.data.roles).not.toContain('AUTHOR');
    const on = await mutate(agent, 'post', '/api/v1/authors/me/reactivate');
    expect(on.body.data.status).toBe('DRAFT_ONLY');
    expect((await agent.get('/api/v1/auth/me')).body.data.roles).toContain('AUTHOR');
  });

  it('suspends and restores authors through owner-only, reauthenticated operations', async () => {
    const writer = await author('suspend-me@example.com', 'suspend-me');
    const owner = await ownerAgent('author-admin@example.com');
    const profile = await prisma.client.authorProfile.findUniqueOrThrow({
      where: { username: 'suspend-me' },
    });

    const denied = await mutate(writer, 'get', '/api/v1/admin/authors');
    expect(denied.status).toBe(403);

    const list = await owner.agent
      .get('/api/v1/admin/authors')
      .query({ q: 'Suspend', status: 'DRAFT_ONLY' })
      .expect(200);
    expect(list.body.meta).toMatchObject({ page: 1, total: 1 });
    expect(list.body.data[0].username).toBe('suspend-me');
    expect(JSON.stringify(list.body)).not.toMatch(/dateOfBirth|1990|email/);
    const none = await owner.agent
      .get('/api/v1/admin/authors')
      .query({ status: 'SUSPENDED' })
      .expect(200);
    expect(none.body.meta.total).toBe(0);

    await prisma.client.session.updateMany({
      where: { user: { emailNormalized: 'author-admin@example.com' } },
      data: { reauthenticatedAt: new Date(Date.now() - 60 * 60 * 1000) },
    });
    const stale = await mutate(owner.agent, 'post', `/api/v1/admin/authors/${profile.id}/suspension`, {
      suspended: true,
      reason: 'Repeated guideline violations',
    });
    expect(stale.body.error.code).toBe('REAUTHENTICATION_REQUIRED');
    await mutate(owner.agent, 'post', '/api/v1/auth/reauthenticate', {
      password: PASSWORD,
      code: owner.totp.generate({ timestamp: Date.now() + 30_000 }),
    }).then((response) => expect(response.status).toBe(200));

    const suspended = await mutate(owner.agent, 'post', `/api/v1/admin/authors/${profile.id}/suspension`, {
      suspended: true,
      reason: 'Repeated guideline violations',
    });
    expect(suspended.body.data.status).toBe('SUSPENDED');
    const account = await writer.get('/api/v1/auth/me').expect(200);
    expect(account.body.data.status).toBe('ACTIVE');
    expect(account.body.data.roles).toEqual(['MEMBER']);
    expect(mailer.captured.filter((item) => item.template === 'author-suspended')).toHaveLength(1);

    const bypass = await mutate(writer, 'post', '/api/v1/authors/onboarding', onboarding({ username: 'fresh-start', topicIds: [] }));
    expect(bypass.body.error.code).toBe('AUTHOR_PROFILE_EXISTS');
    for (const [method, path] of [
      ['patch', '/api/v1/authors/me'],
      ['post', '/api/v1/authors/me/reactivate'],
    ] as const) {
      const blocked = await mutate(writer, method, path, method === 'patch' ? { bio: 'x' } : undefined);
      expect(blocked.body.error.code).toBe('AUTHOR_SUSPENDED');
    }

    const detail = await owner.agent.get(`/api/v1/admin/authors/${profile.id}`).expect(200);
    expect(detail.body.data.author.status).toBe('SUSPENDED');
    expect(detail.body.data.history[0]).toMatchObject({
      action: 'author.suspended',
      reason: 'Repeated guideline violations',
    });
    expect(JSON.stringify(detail.body)).not.toMatch(/dateOfBirth|1990-02-28|passwordHash/);

    const restored = await mutate(owner.agent, 'post', `/api/v1/admin/authors/${profile.id}/suspension`, {
      suspended: false,
      reason: 'Appeal accepted',
    });
    expect(restored.body.data.status).toBe('DRAFT_ONLY');
    expect((await writer.get('/api/v1/auth/me')).body.data.roles).toContain('AUTHOR');
    expect(mailer.captured.filter((item) => item.template === 'author-restored')).toHaveLength(1);
  });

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
    await request(server)
      .post('/api/v1/auth/verify-email')
      .set('Origin', ORIGIN)
      .send({ token })
      .expect(200);
    const agent = request.agent(server);
    await agent
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD })
      .expect(200);
    return agent;
  }

  async function author(email: string, username: string): Promise<Agent> {
    const agent = await member(email);
    const created = await mutate(
      agent,
      'post',
      '/api/v1/authors/onboarding',
      onboarding({ username, displayName: 'Suspend Me', topicIds: [] }),
    );
    expect(created.status).toBe(201);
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
    await mutate(agent, 'post', '/api/v1/auth/mfa/confirm', {
      challengeId: started.body.data.challengeId,
      code: totp.generate(),
    }).then((response) => expect(response.status).toBe(200));
    return { agent, totp };
  }

  async function csrfOf(agent: Agent): Promise<string> {
    const response = await agent.get('/api/v1/auth/csrf').expect(200);
    return response.body.data.csrfToken as string;
  }

  async function mutate(
    agent: Agent,
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: Record<string, unknown>,
  ) {
    const csrf = await csrfOf(agent);
    const call = agent[method](path).set('Origin', ORIGIN).set('x-csrf-token', csrf);
    return method === 'get' ? call : call.send(body ?? {});
  }
});

function onboarding(overrides: Record<string, unknown>) {
  return {
    displayName: 'Mira Stone',
    username: 'mira-stone',
    dateOfBirth: '1990-02-28',
    bio: 'Writes careful guides.',
    topicIds: [],
    termsVersion: CREATOR_TERMS_VERSION,
    acceptTerms: true,
    ...overrides,
  };
}
