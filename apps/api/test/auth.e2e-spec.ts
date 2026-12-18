import { SignJWT } from 'jose';
import { TOTP, URI } from 'otpauth';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { MailerService } from '../src/auth/mailer.service.js';
import { RateLimitService } from '../src/auth/rate-limit.service.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Correct-horse1!';
const jwtSecret = process.env.JWT_SECRET ?? '';

type Agent = ReturnType<typeof request.agent>;

describe('Authentication', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let mailer: MailerService;
  let limits: RateLimitService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    mailer = app.get(MailerService);
    limits = app.get(RateLimitService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await prisma.client.$executeRawUnsafe('TRUNCATE TABLE "users" CASCADE');
    mailer.captured.length = 0;
    limits.reset();
  });

  it('registers only a member and does not reveal duplicate emails', async () => {
    const server = app.getHttpServer();
    await post(server, '/api/v1/auth/register', {
      fullName: 'Reader Example',
      email: 'Reader@Example.com',
      password: PASSWORD,
      role: 'OWNER',
    }).expect(400);

    const created = await post(server, '/api/v1/auth/register', {
      fullName: 'Reader Example',
      email: 'Reader@Example.com',
      password: PASSWORD,
    }).expect(202);
    expect(created.headers['cache-control']).toContain('no-store');
    expect(JSON.stringify(created.body)).not.toContain('passwordHash');

    const duplicate = await post(server, '/api/v1/auth/register', {
      fullName: 'Reader Example',
      email: 'reader@example.com',
      password: PASSWORD,
    }).expect(202);
    expect(duplicate.body).toEqual(created.body);
    expect(await prisma.client.user.count()).toBe(1);
    const user = await prisma.client.user.findFirst({
      include: { roleGrants: { include: { role: true } } },
    });
    expect(user?.status).toBe('PENDING');
    expect(user?.fullName).toBe('Reader Example');
    expect(user?.roleGrants.map((grant) => grant.role.key)).toEqual(['MEMBER']);
  });

  it('requires a valid full name and accepts any script', async () => {
    const server = app.getHttpServer();
    const base = { email: 'names@example.com', password: PASSWORD };
    const missing = await post(server, '/api/v1/auth/register', base).expect(400);
    expect(missing.body.error.fields).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'fullName' })]),
    );
    for (const fullName of ['   ', 'Ada\u0000', 'Ada\u202Eecalevol', 'a'.repeat(121)]) {
      await post(server, '/api/v1/auth/register', { ...base, fullName }).expect(400);
    }

    await post(server, '/api/v1/auth/register', {
      ...base,
      fullName: '  José   Ñúñez  李  ',
    }).expect(202);
    const user = await prisma.client.user.findFirstOrThrow();
    expect(user.fullName).toBe('José Ñúñez 李');
  });

  it('sends locale-prefixed links and exactly one welcome email', async () => {
    const server = app.getHttpServer();
    await register(server, 'welcome@example.com');
    const verification = mailer.captured.find((item) => item.template === 'email-verification');
    expect(verification?.text).toMatch(/http:\/\/localhost:3000\/en\/verify-email\?token=/);
    expect(verification?.html).toContain('Hi Test User,');

    const token = tokenFrom('email-verification');
    await post(server, '/api/v1/auth/verify-email', { token }).expect(200);
    await post(server, '/api/v1/auth/verify-email', { token }).expect(400);
    await post(server, '/api/v1/auth/resend-verification', {
      email: 'welcome@example.com',
    }).expect(202);
    expect(mailer.captured.filter((item) => item.template === 'welcome')).toHaveLength(1);
    expect(
      mailer.captured.filter((item) => item.template === 'email-verification'),
    ).toHaveLength(1);

    await post(server, '/api/v1/auth/forgot-password', {
      email: 'welcome@example.com',
    }).expect(202);
    expect(
      mailer.captured.find((item) => item.template === 'password-reset')?.text,
    ).toMatch(/http:\/\/localhost:3000\/en\/reset-password\?token=/);
  });

  it('lets a user without a name complete and edit only their own profile', async () => {
    const server = app.getHttpServer();
    const agent = request.agent(server);
    await verifiedLogin(agent, 'profile@example.com');
    await prisma.client.user.updateMany({ data: { fullName: null } });
    const before = await agent.get('/api/v1/auth/me').expect(200);
    expect(before.body.data.fullName).toBeNull();

    await request(server)
      .patch('/api/v1/auth/me')
      .set('Origin', ORIGIN)
      .send({ fullName: 'Someone Else' })
      .expect((response) => {
        expect([401, 403]).toContain(response.status);
      });
    const noCsrf = await agent
      .patch('/api/v1/auth/me')
      .set('Origin', ORIGIN)
      .send({ fullName: 'Ada Lovelace' })
      .expect(403);
    expect(noCsrf.body.error.code).toBe('CSRF_INVALID');

    const csrf = await csrfOf(agent);
    await agent
      .patch('/api/v1/auth/me')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ fullName: 'Ada\nLovelace' })
      .expect(400);
    await agent
      .patch('/api/v1/auth/me')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ fullName: 'Ada', email: 'other@example.com' })
      .expect(400);
    const updated = await agent
      .patch('/api/v1/auth/me')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ fullName: '  Ada   Lovelace ' })
      .expect(200);
    expect(updated.body.data.fullName).toBe('Ada Lovelace');
    expect((await agent.get('/api/v1/auth/me').expect(200)).body.data.fullName).toBe(
      'Ada Lovelace',
    );
    const user = await prisma.client.user.findFirstOrThrow();
    expect(user.email).toBe('profile@example.com');
  });

  it('verifies email once and rejects an expired or reused token', async () => {
    const server = app.getHttpServer();
    await register(server, 'verify@example.com');
    const token = tokenFrom('email-verification');
    await prisma.client.emailVerificationToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await post(server, '/api/v1/auth/verify-email', { token }).expect(400);
    await post(server, '/api/v1/auth/resend-verification', {
      email: 'verify@example.com',
    }).expect(202);
    const fresh = tokenFrom('email-verification');
    await post(server, '/api/v1/auth/verify-email', { token: fresh }).expect(200);
    await post(server, '/api/v1/auth/verify-email', { token: fresh }).expect(400);
    const user = await prisma.client.user.findFirstOrThrow();
    expect(user.status).toBe('ACTIVE');
    expect(user.emailVerifiedAt).not.toBeNull();
  });

  it('hides unknown accounts and blocks unverified or suspended sign-in', async () => {
    const server = app.getHttpServer();
    const unknown = await post(server, '/api/v1/auth/login', {
      email: 'missing@example.com',
      password: PASSWORD,
    }).expect(401);
    await register(server, 'member@example.com');
    const unverified = await post(server, '/api/v1/auth/login', {
      email: 'member@example.com',
      password: 'wrong-password-123',
    }).expect(401);
    expect(unverified.body.error.message).toBe(unknown.body.error.message);
    expect(unverified.body.error.code).toBe('INVALID_CREDENTIALS');

    const pending = await post(server, '/api/v1/auth/login', {
      email: 'member@example.com',
      password: PASSWORD,
    }).expect(403);
    expect(pending.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    await verifyLatest();
    const agent = request.agent(server);
    await login(agent, 'member@example.com');
    await prisma.client.user.updateMany({ data: { status: 'SUSPENDED' } });
    await agent.get('/api/v1/auth/me').expect(401);
    const suspended = await post(server, '/api/v1/auth/login', {
      email: 'member@example.com',
      password: PASSWORD,
    }).expect(403);
    expect(suspended.body.error.code).toBe('ACCOUNT_UNAVAILABLE');
  });

  it('resets a password, revokes sessions, and refuses token reuse', async () => {
    const server = app.getHttpServer();
    const agent = request.agent(server);
    await verifiedLogin(agent, 'reset@example.com');
    await post(server, '/api/v1/auth/forgot-password', {
      email: 'nobody@example.com',
    }).expect(202);
    await post(server, '/api/v1/auth/forgot-password', {
      email: 'reset@example.com',
    }).expect(202);
    const token = tokenFrom('password-reset');
    await post(server, '/api/v1/auth/reset-password', {
      token,
      password: 'A-new-password-456!',
    }).expect(200);
    await agent.get('/api/v1/auth/me').expect(401);
    await post(server, '/api/v1/auth/reset-password', {
      token,
      password: 'Another-password-456!',
    }).expect(400);
    const user = await prisma.client.user.findFirstOrThrow();
    expect(user.authVersion).toBe(1);
    expect(user.passwordHash).not.toContain('A-new-password-456!');
  });

  it('sets host-only cookies and rejects cross-site auth requests', async () => {
    const server = app.getHttpServer();
    const missingOrigin = await request(server)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: 'member@example.com', password: PASSWORD });
    expect(missingOrigin.status).toBe(403);
    expect(missingOrigin.body.error.code).toBe('ORIGIN_REJECTED');

    await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'member@example.com', password: PASSWORD })
      .expect(403);

    await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .set('Content-Type', 'text/plain')
      .send('email=member@example.com')
      .expect(415);

    const agent = request.agent(server);
    const signedIn = await verifiedLogin(agent, 'cookie@example.com');
    const cookies = headerList(signedIn.headers['set-cookie']);
    const access = cookies.find((cookie) => cookie.startsWith('wq_access='));
    const refresh = cookies.find((cookie) => cookie.startsWith('wq_refresh='));
    expect(access).toContain('HttpOnly');
    expect(access).toContain('SameSite=Lax');
    expect(access).toContain('Path=/');
    expect(access?.toLowerCase()).not.toContain('domain=');
    expect(access).not.toContain('Secure');
    expect(refresh).toContain('Path=/api/v1/auth');
    expect(refresh).toContain('HttpOnly');
    expect(JSON.stringify(signedIn.body)).not.toContain(cookiePair(cookies, 'wq_refresh').split('=')[1]);
  });

  it('rotates refresh tokens and revokes the family on replay', async () => {
    const server = app.getHttpServer();
    const agent = request.agent(server);
    const signedIn = await verifiedLogin(agent, 'refresh@example.com');
    const csrf = await csrfOf(agent);
    const refreshCookie = cookiePair(
      headerList(signedIn.headers['set-cookie']),
      'wq_refresh',
    );

    await request(server)
      .post('/api/v1/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', refreshCookie)
      .send({})
      .expect(403);

    const first = await agent
      .post('/api/v1/auth/refresh')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({})
      .expect(200);
    expect(JSON.stringify(first.body)).not.toContain('wq_refresh');
    const rotated = cookiePair(first.headers['set-cookie'], 'wq_refresh');
    const replay = await request(server)
      .post('/api/v1/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', refreshCookie)
      .set('x-csrf-token', csrf)
      .send({});
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_REPLAYED');
    const afterReplay = await request(server)
      .post('/api/v1/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', rotated)
      .set('x-csrf-token', csrf)
      .send({});
    expect(afterReplay.status).toBe(401);
    expect(
      await prisma.client.auditEvent.count({
        where: { action: 'auth.refresh.replayed' },
      }),
    ).toBeGreaterThan(0);
  });

  it('treats concurrent refresh as a single winner and a revoked family', async () => {
    const server = app.getHttpServer();
    const agent = request.agent(server);
    const signedIn = await verifiedLogin(agent, 'race@example.com');
    const csrf = await csrfOf(agent);
    const refreshCookie = cookiePair(
      headerList(signedIn.headers['set-cookie']),
      'wq_refresh',
    );
    const call = () =>
      request(server)
        .post('/api/v1/auth/refresh')
        .set('Origin', ORIGIN)
        .set('Cookie', refreshCookie)
        .set('x-csrf-token', csrf)
        .send({});
    const [left, right] = await Promise.all([call(), call()]);
    const statuses = [left.status, right.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);
    expect(
      [left.body, right.body].some(
        (body) => body?.error?.code === 'REFRESH_REPLAYED',
      ),
    ).toBe(true);
    const winner = left.status === 200 ? left : right;
    const next = cookiePair(winner.headers['set-cookie'], 'wq_refresh');
    await request(server)
      .post('/api/v1/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', next)
      .set('x-csrf-token', csrf)
      .send({})
      .expect(401);
  });

  it('logs out with an expired access token when refresh and CSRF are valid', async () => {
    const server = app.getHttpServer();
    const agent = request.agent(server);
    const signedIn = await verifiedLogin(agent, 'logout@example.com');
    const csrf = await csrfOf(agent);
    const listed = await agent.get('/api/v1/auth/sessions').expect(200);
    const current = listed.body.data.sessions.find(
      (session: { current: boolean; id: string }) => session.current,
    );
    const me = await agent.get('/api/v1/auth/me').expect(200);
    const expired = await new SignJWT({ sid: current.id })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(me.body.data.id)
      .setIssuer('witquarry')
      .setAudience('witquarry-api')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 120)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 30)
      .sign(new TextEncoder().encode(jwtSecret));
    const refreshCookie = cookiePair(
      headerList(signedIn.headers['set-cookie']),
      'wq_refresh',
    );
    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', `wq_access=${expired}; ${refreshCookie}`)
      .expect(401);
    const csrfResponse = await request(server)
      .get('/api/v1/auth/csrf')
      .set('Cookie', refreshCookie)
      .expect(200);
    await request(server)
      .post('/api/v1/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', `wq_access=${expired}; ${refreshCookie}`)
      .set('x-csrf-token', csrfResponse.body.data.csrfToken)
      .send({})
      .expect(200);
    await request(server)
      .post('/api/v1/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', refreshCookie)
      .set('x-csrf-token', csrf)
      .send({})
      .expect(401);
  });

  it('revokes only an owned session', async () => {
    const server = app.getHttpServer();
    const owner = request.agent(server);
    const other = request.agent(server);
    await verifiedLogin(owner, 'owner-session@example.com');
    await verifiedLogin(other, 'other-session@example.com');
    const foreign = await other.get('/api/v1/auth/sessions').expect(200);
    const csrf = await csrfOf(owner);
    await owner
      .delete(`/api/v1/auth/sessions/${foreign.body.data.sessions[0].id}`)
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .expect(404);
    await other.get('/api/v1/auth/me').expect(200);
  });

  it('changes effective permissions on the next request and protects the last owner', async () => {
    const server = app.getHttpServer();
    const owner = request.agent(server);
    const member = request.agent(server);
    await verifiedLogin(owner, 'founder@example.com');
    await verifiedLogin(member, 'writer@example.com');
    await grantOwner(owner, 'founder@example.com');
    const memberId = (await member.get('/api/v1/auth/me')).body.data.id;
    let csrf = await csrfOf(member);
    await member
      .post('/api/v1/auth/roles/grant')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ userId: memberId, role: 'AUTHOR' })
      .expect(403);

    csrf = await csrfOf(owner);
    await owner
      .post('/api/v1/auth/roles/grant')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ userId: memberId, role: 'AUTHOR' })
      .expect(200);
    const granted = await member.get('/api/v1/auth/me').expect(200);
    expect(granted.body.data.permissions).toContain('article.create');
    expect(granted.body.data.permissions).not.toContain('article.publish');

    await owner
      .post('/api/v1/auth/roles/grant')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ userId: memberId, role: 'EDITOR' })
      .expect(200);
    await member.get('/api/v1/auth/me').expect(401);
    await login(member, 'writer@example.com');
    const enrolled = await enroll(member);
    const editor = await member.get('/api/v1/auth/me').expect(200);
    expect(editor.body.data.roles).toEqual(
      expect.arrayContaining(['MEMBER', 'AUTHOR', 'EDITOR']),
    );
    expect(editor.body.data.permissions).toContain('article.publish');

    csrf = await csrfOf(owner);
    await owner
      .post('/api/v1/auth/roles/revoke')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ userId: memberId, role: 'EDITOR' })
      .expect(200);
    const revoked = await member.get('/api/v1/auth/me').expect(200);
    expect(revoked.body.data.permissions).not.toContain('article.publish');

    const founder = await prisma.client.user.findFirstOrThrow({
      where: { emailNormalized: 'founder@example.com' },
    });
    await owner
      .post('/api/v1/auth/roles/revoke')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ userId: founder.id, role: 'OWNER' })
      .expect(409);

    await owner
      .post('/api/v1/auth/roles/grant')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ userId: memberId, role: 'OWNER' })
      .expect(200);
    const second = request.agent(server);
    const challenge = await login(second, 'writer@example.com');
    expect(challenge.body.data.status).toBe('mfa_required');
    await second
      .post('/api/v1/auth/mfa/verify')
      .set('Origin', ORIGIN)
      .send({
        challengeId: challenge.body.data.challengeId,
        code: enrolled.totp.generate({ timestamp: Date.now() + 30_000 }),
      })
      .expect(200);
    const secondCsrf = await csrfOf(second);
    await second
      .post('/api/v1/auth/roles/grant')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', secondCsrf)
      .send({ userId: founder.id, role: 'EDITOR' })
      .expect(200);
    await owner
      .post('/api/v1/auth/roles/revoke')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ userId: memberId, role: 'OWNER' })
      .expect(200);
    await second
      .post('/api/v1/auth/roles/grant')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', secondCsrf)
      .send({ userId: founder.id, role: 'AUTHOR' })
      .expect(403);
    await second.get('/api/v1/auth/me').expect(200);
  });

  it('requires staff MFA and consumes a recovery code once', async () => {
    const server = app.getHttpServer();
    const agent = request.agent(server);
    await verifiedLogin(agent, 'staff@example.com');
    const staff = await prisma.client.user.findFirstOrThrow({
      where: { emailNormalized: 'staff@example.com' },
    });
    const ownerRole = await prisma.client.role.findUniqueOrThrow({
      where: { key: 'OWNER' },
    });
    await prisma.client.userRole.create({
      data: { userId: staff.id, roleId: ownerRole.id },
    });
    await agent
      .post('/api/v1/auth/logout')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', await csrfOf(agent))
      .send({})
      .expect(200);
    const limited = await login(agent, 'staff@example.com');
    expect(limited.body.data.status).toBe('mfa_enrollment_required');
    expect(cookieHeader(limited)).toContain('wq_access=ey');
    const enrolled = await enroll(agent);
    const privileged = await agent.get('/api/v1/auth/me').expect(200);
    expect(privileged.body.data.mfaVerified).toBe(true);

    await agent
      .post('/api/v1/auth/logout')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', await csrfOf(agent))
      .send({})
      .expect(200);
    const challenge = await login(agent, 'staff@example.com');
    expect(challenge.body.data.status).toBe('mfa_required');
    expect(cookieHeader(challenge)).not.toContain('wq_access=ey');
    expect(cookieHeader(challenge)).toContain('wq_mfa=');
    const code = enrolled.totp.generate({ timestamp: Date.now() + 30_000 });
    await post(server, '/api/v1/auth/mfa/verify', {
      challengeId: challenge.body.data.challengeId,
      code,
    }).expect(200);
    const replay = await login(request.agent(server), 'staff@example.com');
    await post(server, '/api/v1/auth/mfa/verify', {
      challengeId: replay.body.data.challengeId,
      code,
    }).expect(401);

    const recoveryLogin = await login(request.agent(server), 'staff@example.com');
    await post(server, '/api/v1/auth/mfa/recover', {
      challengeId: recoveryLogin.body.data.challengeId,
      recoveryCode: enrolled.recoveryCodes[0],
    }).expect(200);
    const reused = await login(request.agent(server), 'staff@example.com');
    await post(server, '/api/v1/auth/mfa/recover', {
      challengeId: reused.body.data.challengeId,
      recoveryCode: enrolled.recoveryCodes[0],
    }).expect(401);

    await post(server, '/api/v1/auth/forgot-password', {
      email: 'staff@example.com',
    }).expect(202);
    await post(server, '/api/v1/auth/reset-password', {
      token: tokenFrom('password-reset'),
      password: 'Staff-password-789!',
    }).expect(200);
    expect(await prisma.client.mfaCredential.count()).toBe(1);
    const afterReset = await post(server, '/api/v1/auth/login', {
      email: 'staff@example.com',
      password: 'Staff-password-789!',
    }).expect(200);
    expect(afterReset.body.data.status).toBe('mfa_required');
  });

  it('rate-limits repeated login attempts', async () => {
    const server = app.getHttpServer();
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await post(server, '/api/v1/auth/login', {
        email: 'missing@example.com',
        password: PASSWORD,
      }).expect(401);
    }
    const limited = await post(server, '/api/v1/auth/login', {
      email: 'missing@example.com',
      password: PASSWORD,
    }).expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('rejects Google sign-in while the feature is disabled', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/auth/google/start')
      .expect(404)
      .expect((response) => {
        expect(response.body.error.code).toBe('FEATURE_DISABLED');
      });
  });

  it('reissues the same CSRF token across tabs until rotated', async () => {
    const agent = request.agent(app.getHttpServer());
    await verifiedLogin(agent, 'csrf-stable@example.com');
    const first = await csrfOf(agent);
    const second = await csrfOf(agent);
    expect(second).toBe(first);
    await agent
      .post('/api/v1/auth/logout')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', first)
      .send({})
      .expect(200);
  });

  it('revokes sessions when a member is elevated to staff', async () => {
    const server = app.getHttpServer();
    const owner = request.agent(server);
    const member = request.agent(server);
    await verifiedLogin(owner, 'elevate-owner@example.com');
    await verifiedLogin(member, 'elevate-member@example.com');
    await grantOwner(owner, 'elevate-owner@example.com');
    const memberId = (await member.get('/api/v1/auth/me')).body.data.id;
    await owner
      .post('/api/v1/auth/roles/grant')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', await csrfOf(owner))
      .send({ userId: memberId, role: 'SUPPORT' })
      .expect(200);
    await member.get('/api/v1/auth/me').expect(401);
    const notice = mailer.captured.find((item) => item.template === 'role-changed');
    expect(notice?.to).toBe('elevate-member@example.com');
    expect(notice?.subject).toContain('Support');
  });

  function tokenFrom(template: string): string {
    const message = [...mailer.captured]
      .reverse()
      .find((item) => item.template === template);
    const match = message?.text.match(/https?:\/\/\S+/);
    if (!match) {
      throw new Error(`Missing ${template} email`);
    }
    return new URL(match[0]).searchParams.get('token') ?? '';
  }

  async function register(server: ReturnType<NestExpressApplication['getHttpServer']>, email: string) {
    await post(server, '/api/v1/auth/register', {
      fullName: 'Test User',
      email,
      password: PASSWORD,
    }).expect(202);
  }

  async function verifyLatest() {
    await post(app.getHttpServer(), '/api/v1/auth/verify-email', {
      token: tokenFrom('email-verification'),
    }).expect(200);
  }

  async function verifiedLogin(agent: Agent, email: string) {
    await register(app.getHttpServer(), email);
    await verifyLatest();
    return login(agent, email);
  }

  async function login(agent: Agent, email: string, password = PASSWORD) {
    const response = await agent
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ email, password });
    expect(response.status).toBe(200);
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    return response;
  }

  async function csrfOf(agent: Agent): Promise<string> {
    const response = await agent.get('/api/v1/auth/csrf').expect(200);
    return response.body.data.csrfToken as string;
  }

  async function enroll(agent: Agent): Promise<{
    totp: TOTP;
    recoveryCodes: string[];
  }> {
    const csrf = await csrfOf(agent);
    const started = await agent
      .post('/api/v1/auth/mfa/enroll')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({})
      .expect(200);
    const totp = URI.parse(started.body.data.otpauthUrl as string);
    if (!(totp instanceof TOTP)) {
      throw new Error('Enrollment did not return a TOTP secret');
    }
    const confirmed = await agent
      .post('/api/v1/auth/mfa/confirm')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .send({
        challengeId: started.body.data.challengeId,
        code: totp.generate(),
      })
      .expect(200);
    return {
      totp,
      recoveryCodes: confirmed.body.data.recoveryCodes as string[],
    };
  }

  async function grantOwner(agent: Agent, email: string) {
    const user = await prisma.client.user.findFirstOrThrow({
      where: { emailNormalized: email },
    });
    const role = await prisma.client.role.findUniqueOrThrow({
      where: { key: 'OWNER' },
    });
    await prisma.client.userRole.create({
      data: { userId: user.id, roleId: role.id },
    });
    await enroll(agent);
  }
});

function post(
  server: ReturnType<NestExpressApplication['getHttpServer']>,
  path: string,
  body: Record<string, unknown>,
) {
  return request(server).post(path).set('Origin', ORIGIN).send(body);
}

function cookieHeader(response: { headers: Record<string, unknown> }): string {
  return headerList(response.headers['set-cookie']).join('\n');
}

function headerList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String);
  }
  if (typeof value === 'string') {
    return [value];
  }
  return [];
}

function cookiePair(cookies: unknown, name: string): string {
  const found = headerList(cookies).find((cookie) =>
    cookie.startsWith(`${name}=`),
  );
  if (!found) {
    throw new Error(`Missing ${name} cookie`);
  }
  return found.split(';')[0] ?? '';
}

