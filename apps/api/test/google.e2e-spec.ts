import { TOTP, URI } from 'otpauth';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { GoogleIdentityService } from '../src/auth/google-identity.service.js';
import { MailerService } from '../src/auth/mailer.service.js';
import { RateLimitService } from '../src/auth/rate-limit.service.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { truncateTables } from './support/truncate.js';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Correct-horse1!';

describe('Google sign-in', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const profile = { sub: 'google-subject', email: 'google.user@example.com' };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GoogleIdentityService)
      .useValue({
        exchange: () => Promise.resolve('fake-id-token'),
        verify: () => Promise.resolve({ ...profile }),
      })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    profile.sub = 'google-subject';
    profile.email = 'google.user@example.com';
    await truncateTables(prisma, 'TRUNCATE TABLE "users" CASCADE');
    app.get(MailerService).captured.length = 0;
    app.get(RateLimitService).reset();
  });

  it('creates a member from a mocked callback and does not merge an existing email', async () => {
    const server = app.getHttpServer();
    const created = await callback(server);
    expect(created.headers.location).toContain('status=authenticated');
    expect(cookieHeader(created)).toContain('wq_access=');
    const cookie = headerList(created.headers['set-cookie'])
      .map((item) => item.split(';')[0])
      .join('; ');
    const me = await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', cookie)
      .expect(200);
    expect(me.body.data.roles).toEqual(['MEMBER']);
    expect(me.body.data.email).toBe('google.user@example.com');

    profile.sub = 'other-subject';
    profile.email = 'google.user@example.com';
    const collision = await callback(server);
    expect(collision.headers.location).toContain('error=ACCOUNT_EXISTS');
    expect(cookieHeader(collision)).not.toContain('wq_access=ey');
    expect(await prisma.client.externalIdentity.count()).toBe(1);

    await prisma.client.session.updateMany({
      data: { reauthenticatedAt: new Date() },
    });
    const csrf = await request(server)
      .get('/api/v1/auth/csrf')
      .set('Cookie', cookie)
      .expect(200);
    const blocked = await request(server)
      .delete('/api/v1/auth/google')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .set('x-csrf-token', csrf.body.data.csrfToken)
      .expect(409);
    expect(blocked.body.error.code).toBe('LAST_LOGIN_METHOD');
  });

  it('rejects a callback that is not bound to the initiating browser', async () => {
    const server = app.getHttpServer();
    const start = await request(server)
      .get('/api/v1/auth/google/start')
      .expect(302);
    const state = new URL(start.headers.location ?? '').searchParams.get('state');
    const unbound = await request(server)
      .get('/api/v1/auth/google/callback')
      .query({ code: 'fake-code', state })
      .expect(302);
    expect(unbound.headers.location).toContain('error=OAUTH_FAILED');
    expect(cookieHeader(unbound)).not.toContain('wq_access=ey');
    expect(await prisma.client.user.count()).toBe(0);
  });

  it('does not issue a privileged session from Google before MFA', async () => {
    const server = app.getHttpServer();
    const agent = request.agent(server);
    await request(server)
      .post('/api/v1/auth/register')
      .set('Origin', ORIGIN)
      .send({
        fullName: 'Staff Google',
        email: 'staff.google@example.com',
        password: PASSWORD,
      })
      .expect(202);
    const mailer = app.get(MailerService);
    const message = [...mailer.captured]
      .reverse()
      .find((item) => item.template === 'email-verification');
    const token = new URL(
      message?.text.match(/https?:\/\/\S+/)?.[0] ?? '',
    ).searchParams.get('token');
    await request(server)
      .post('/api/v1/auth/verify-email')
      .set('Origin', ORIGIN)
      .send({ token })
      .expect(200);
    await agent
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: 'staff.google@example.com', password: PASSWORD })
      .expect(200);
    const user = await prisma.client.user.findFirstOrThrow();
    const role = await prisma.client.role.findUniqueOrThrow({
      where: { key: 'OWNER' },
    });
    await prisma.client.userRole.create({
      data: { userId: user.id, roleId: role.id },
    });
    const csrf = await agent.get('/api/v1/auth/csrf').expect(200);
    const started = await agent
      .post('/api/v1/auth/mfa/enroll')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf.body.data.csrfToken)
      .send({})
      .expect(200);
    const totp = URI.parse(started.body.data.otpauthUrl as string);
    if (!(totp instanceof TOTP)) {
      throw new Error('Expected a TOTP enrollment');
    }
    await agent
      .post('/api/v1/auth/mfa/confirm')
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf.body.data.csrfToken)
      .send({
        challengeId: started.body.data.challengeId,
        code: totp.generate(),
      })
      .expect(200);
    profile.sub = 'staff-google-subject';
    profile.email = 'staff.google@example.com';
    await prisma.client.externalIdentity.create({
      data: {
        userId: user.id,
        provider: 'google',
        subject: profile.sub,
        email: profile.email,
      },
    });
    const result = await callback(server);
    expect(result.headers.location).toContain('status=mfa_required');
    expect(cookieHeader(result)).not.toContain('wq_access=ey');
  });

  async function callback(
    server: ReturnType<NestExpressApplication['getHttpServer']>,
  ) {
    const start = await request(server)
      .get('/api/v1/auth/google/start')
      .expect(302);
    const state = new URL(start.headers.location ?? '').searchParams.get(
      'state',
    );
    return request(server)
      .get('/api/v1/auth/google/callback')
      .set('Cookie', cookieHeader(start).split('\n').map((item) => item.split(';')[0]).join('; '))
      .query({ code: 'fake-code', state })
      .expect(302);
  }
});

function headerList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String);
  }
  if (typeof value === 'string') {
    return [value];
  }
  return [];
}

function cookieHeader(response: { headers: Record<string, unknown> }): string {
  return headerList(response.headers['set-cookie']).join('\n');
}
