import { createPrismaClient } from '@witquarry/database';
import { seedAccessCatalog } from '../auth/catalog.js';
import { normalizeEmail } from '../auth/crypto.js';
import { createCliMailer } from './cli-mail.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  fail('DATABASE_URL is required');
}

const prisma = createPrismaClient(databaseUrl);
const command = process.argv[2];
const email = process.argv[3];

try {
  if (command === 'seed') {
    await seedAccessCatalog(prisma);
    console.log('Role and permission catalog is ready.');
  } else if (command === 'bootstrap') {
    await bootstrap(email);
  } else if (command === 'reset-mfa') {
    await resetMfa(email);
  } else {
    fail('Usage: auth-cli.js <seed|bootstrap|reset-mfa> [email]');
  }
} catch (error) {
  fail(safeMessage(error));
} finally {
  await prisma.$disconnect();
}

async function bootstrap(rawEmail: string | undefined): Promise<void> {
  const emailNormalized = requiredEmail(rawEmail);
  await seedAccessCatalog(prisma);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(18420011::bigint)`;
    const owners = await tx.userRole.count({
      where: { revokedAt: null, role: { key: 'OWNER' } },
    });
    if (owners > 0) {
      throw new Error('An owner already exists');
    }

    const user = await tx.user.findUnique({ where: { emailNormalized } });
    if (!user) {
      throw new Error('No account exists for that email');
    }
    if (user.status !== 'ACTIVE' || !user.emailVerifiedAt) {
      throw new Error('The account must be verified and active');
    }

    const role = await tx.role.findUnique({ where: { key: 'OWNER' } });
    if (!role) {
      throw new Error('The owner role is not seeded');
    }

    await tx.userRole.create({
      data: { userId: user.id, roleId: role.id },
    });
    await tx.auditEvent.create({
      data: {
        actorId: user.id,
        action: 'auth.owner.bootstrapped',
        targetType: 'user',
        targetId: user.id,
        metadata: { source: 'cli' },
      },
    });
  });
  console.log('Owner role granted. Enroll MFA before using privileged access.');
}

async function resetMfa(rawEmail: string | undefined): Promise<void> {
  const emailNormalized = requiredEmail(rawEmail);
  const user = await prisma.user.findUnique({ where: { emailNormalized } });
  if (!user) {
    throw new Error('No account exists for that email');
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.mfaCredential.deleteMany({ where: { userId: user.id } });
    await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
    await tx.mfaChallenge.deleteMany({ where: { userId: user.id } });
    await tx.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.refreshToken.updateMany({
      where: { session: { userId: user.id }, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.auditEvent.create({
      data: {
        actorId: user.id,
        action: 'auth.mfa.reset',
        targetType: 'user',
        targetId: user.id,
        metadata: { source: 'cli' },
      },
    });
  });
  console.log('MFA was reset. The account must enroll again before privileged access.');
  await notifyMfaReset(user);
}

async function notifyMfaReset(user: {
  email: string;
  fullName: string | null;
  locale: string;
}): Promise<void> {
  let mailer: ReturnType<typeof createCliMailer> | null = null;
  try {
    mailer = createCliMailer();
    const result = await mailer.send(user, {
      kind: 'mfa-reset',
      link: mailer.url(user.locale, '/login'),
    });
    console.log(
      result === 'failed' || result === 'suppressed'
        ? `The account holder was not notified (${result}).`
        : `The account holder was notified (${result}).`,
    );
  } catch {
    console.log('The account holder was not notified: mail is not configured.');
  } finally {
    mailer?.delivery.close();
  }
}

function requiredEmail(value: string | undefined): string {
  if (!value || value.startsWith('-')) {
    throw new Error('An email address is required');
  }

  return normalizeEmail(value);
}

function safeMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Command failed';
  if (/postgres(ql)?:\/\//i.test(message) || /password|secret|token/i.test(message)) {
    return 'Command failed';
  }

  return message;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
