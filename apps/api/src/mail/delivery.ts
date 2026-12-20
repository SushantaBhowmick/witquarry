import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import {
  ALLOW_ALL_RECIPIENTS,
  type MailTransportMode,
  type NodeEnvironment,
} from '../config/env.js';
import type { EmailKind, RenderedEmail } from './templates.js';

export type MailSettings = {
  nodeEnv: NodeEnvironment;
  mode: MailTransportMode;
  host: string | null;
  port: number;
  secure: boolean;
  requireTls: boolean;
  user: string | null;
  password: string | null;
  from: string | null;
  allowedRecipients: string[];
  /** Opt-in directory for capture-mode files; null keeps captures in memory only. Unused in smtp mode. */
  captureDir: string | null;
};

export type MailLog = {
  info(message: string, fields: Record<string, unknown>): void;
  warn(message: string, fields: Record<string, unknown>): void;
  error(message: string, fields: Record<string, unknown>): void;
};

export type OutboundEmail = RenderedEmail & {
  template: EmailKind;
  to: string;
};

export type CapturedMail = OutboundEmail;

export type DeliveryResult = 'sent' | 'captured' | 'suppressed' | 'failed';

type SmtpTransport = {
  sendMail(message: Record<string, unknown>): Promise<unknown>;
  verify(): Promise<unknown>;
  close(): void;
};

const CAPTURE_LIMIT = 100;
const FALLBACK_FROM = 'Witquarry <no-reply@localhost>';
/** Reserved for documentation and testing (RFC 2606, RFC 6761); these never receive mail. */
const RESERVED_TEST_DOMAIN = /@(?:[^@]+\.)?(?:example\.(?:com|net|org)|example|test|invalid|localhost)$/;

export class MailDelivery {
  readonly captured: CapturedMail[] = [];
  private readonly transport: SmtpTransport | null;

  constructor(
    private readonly settings: MailSettings,
    private readonly log: MailLog,
  ) {
    this.transport = settings.mode === 'smtp' ? createSmtpTransport(settings) : null;
    if (!this.transport && settings.nodeEnv === 'development') {
      log.warn('MAIL_TRANSPORT=capture: account emails are not delivered', {
        captureFiles: settings.captureDir !== null,
        context: 'MailDelivery',
      });
    }
  }

  get mode(): MailTransportMode {
    return this.settings.mode;
  }

  /**
   * Delivers one message. Never throws: callers have already committed state.
   * In smtp mode a failed send is reported as 'failed'; it never falls back to capture.
   */
  async send(message: OutboundEmail): Promise<DeliveryResult> {
    if (!this.transport) {
      await this.capture(message);
      return 'captured';
    }

    if (!this.isAllowed(message.to)) {
      this.log.warn(
        RESERVED_TEST_DOMAIN.test(message.to.trim().toLowerCase())
          ? 'Account email NOT sent: test-domain recipients (example.com, .test, .example, .invalid, .localhost) are not covered by MAIL_DEV_ALLOWED_RECIPIENTS=* in development. List the address explicitly if you really need it.'
          : 'Account email NOT sent: recipient is not in MAIL_DEV_ALLOWED_RECIPIENTS. Add the address or its @domain (comma-separated), or set MAIL_DEV_ALLOWED_RECIPIENTS=* to allow every recipient in development, then restart the API.',
        { template: message.template, context: 'MailDelivery' },
      );
      return 'suppressed';
    }

    try {
      await this.transport.sendMail({
        from: this.settings.from ?? FALLBACK_FROM,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      this.log.info('Sent account email', {
        template: message.template,
        context: 'MailDelivery',
      });
      return 'sent';
    } catch (error) {
      this.log.error('Account email was not sent', {
        template: message.template,
        ...safeMailError(error),
        context: 'MailDelivery',
      });
      return 'failed';
    }
  }

  /** Opens an SMTP session and authenticates without sending anything. */
  async verify(): Promise<void> {
    if (!this.transport) {
      throw new Error('MAIL_TRANSPORT is capture; there is no SMTP server to verify');
    }
    await this.transport.verify();
  }

  isAllowed(recipient: string): boolean {
    if (this.settings.nodeEnv === 'production') {
      return true;
    }

    const address = recipient.trim().toLowerCase();
    const domain = address.slice(address.lastIndexOf('@'));
    // Test accounts use reserved domains; the wildcard must not hand them to a real relay.
    const wildcard = !RESERVED_TEST_DOMAIN.test(address);
    return this.settings.allowedRecipients.some(
      (entry) => (entry === ALLOW_ALL_RECIPIENTS && wildcard) || entry === address || entry === domain,
    );
  }

  close(): void {
    this.transport?.close();
  }

  private async capture(message: CapturedMail): Promise<void> {
    this.captured.push(message);
    if (this.captured.length > CAPTURE_LIMIT) {
      this.captured.shift();
    }

    if (!this.settings.captureDir) {
      return;
    }

    try {
      await mkdir(this.settings.captureDir, { recursive: true });
      const base = path.join(this.settings.captureDir, `${Date.now()}-${message.template}`);
      await writeFile(
        `${base}.json`,
        JSON.stringify(
          {
            template: message.template,
            to: message.to,
            subject: message.subject,
            text: message.text,
          },
          null,
          2,
        ),
      );
      await writeFile(`${base}.html`, message.html);
      this.log.info('Captured account email', {
        template: message.template,
        context: 'MailDelivery',
      });
    } catch (error) {
      this.log.error('Account email capture was not written', {
        template: message.template,
        errorName: error instanceof Error ? error.name : 'Error',
        context: 'MailDelivery',
      });
    }
  }
}

function createSmtpTransport(settings: MailSettings): SmtpTransport {
  const factory = nodemailer as unknown as {
    createTransport(options: Record<string, unknown>): SmtpTransport;
  };

  return factory.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    requireTLS: !settings.secure && settings.requireTls,
    auth:
      settings.user && settings.password
        ? { user: settings.user, pass: settings.password }
        : undefined,
    tls: { minVersion: 'TLSv1.2' },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

/**
 * SMTP errors can echo addresses, credentials, or message content, so only
 * the error class and the transport's stable code are logged.
 */
export function safeMailError(error: unknown): { errorName: string; errorCode?: string } {
  const errorName = error instanceof Error ? error.name : 'Error';
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code: unknown }).code
      : undefined;
  return typeof code === 'string' && /^[A-Z_]{2,40}$/.test(code)
    ? { errorName, errorCode: code }
    : { errorName };
}
