import { safeMailError } from '../mail/delivery.js';
import { createCliMailer, type CliMailer } from './cli-mail.js';

const HINTS: Record<string, string> = {
  EAUTH: 'The server rejected SMTP_USER/SMTP_PASSWORD. Providers such as Gmail require an app password.',
  ECONNECTION: 'Could not connect. Check SMTP_HOST, SMTP_PORT, and SMTP_SECURE.',
  ESOCKET: 'The connection failed. Port 465 needs SMTP_SECURE=true; port 587 needs SMTP_SECURE=false.',
  ETIMEDOUT: 'The server did not answer in time. Check SMTP_HOST, SMTP_PORT, and your network.',
  ETLS: 'TLS negotiation failed. Check SMTP_SECURE and SMTP_REQUIRE_TLS for this port.',
  EENVELOPE: 'The server rejected the sender or recipient. Check SMTP_FROM.',
};

const command = process.argv[2];
const recipient = process.argv[3];

let mailer: CliMailer | null = null;
try {
  mailer = createCliMailer();
  if (command === 'verify') {
    await verify(mailer);
  } else if (command === 'test') {
    await sendTest(mailer, recipient);
  } else {
    fail('Usage: mail-cli.js <verify|test> [recipient-email]');
  }
} catch (error) {
  fail(describe(error));
} finally {
  mailer?.delivery.close();
}

async function verify(current: CliMailer): Promise<void> {
  requireSmtp(current);
  await current.delivery.verify();
  const { smtpHost, smtpPort, smtpSecure } = current.env;
  console.log(
    `SMTP connection and sign-in succeeded (${smtpHost}:${smtpPort}, ${smtpSecure ? 'implicit TLS' : 'STARTTLS'}). No email was sent.`,
  );
}

async function sendTest(current: CliMailer, to: string | undefined): Promise<void> {
  requireSmtp(current);
  if (!to || to.startsWith('-') || !to.includes('@')) {
    throw new Error('A recipient email address is required: mail:test you@example.com');
  }
  if (!current.delivery.isAllowed(to)) {
    throw new Error(
      'That recipient is not in MAIL_DEV_ALLOWED_RECIPIENTS. Add it or its @domain to that list (comma-separated), or set MAIL_DEV_ALLOWED_RECIPIENTS=* to allow every recipient in development.',
    );
  }

  const result = await current.send({ email: to, fullName: null }, { kind: 'delivery-test' });
  if (result !== 'sent') {
    throw new Error('The test email was not sent. See the error code above.');
  }
  console.log('Test email sent. Check the inbox (and spam folder) for it.');
}

function requireSmtp(current: CliMailer): void {
  if (current.env.mailTransport !== 'smtp') {
    throw new Error(
      'MAIL_TRANSPORT is capture. Set MAIL_TRANSPORT=smtp to check real delivery.',
    );
  }
}

function describe(error: unknown): string {
  const { errorCode } = safeMailError(error);
  if (errorCode) {
    return `SMTP check failed (${errorCode}). ${HINTS[errorCode] ?? ''}`.trim();
  }
  const message = error instanceof Error ? error.message : 'Command failed';
  // Environment validation messages never include values; anything else is generic.
  return message.startsWith('Invalid environment configuration') ||
    /^(MAIL_TRANSPORT|A recipient|That recipient|The test email)/.test(message)
    ? message
    : 'Command failed';
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
