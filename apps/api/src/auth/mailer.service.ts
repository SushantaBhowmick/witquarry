import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { AppLogger } from '../common/logging.js';
import { AppConfigService } from '../config/app-config.service.js';
import { findRepoRoot } from '../config/env.js';

export type CapturedMail = {
  template: string;
  to: string;
  subject: string;
  text: string;
};

type OutboundMail = {
  from: string;
  to: string;
  subject: string;
  text: string;
};

type MailTransport = {
  sendMail(message: OutboundMail): Promise<unknown>;
};

@Injectable()
export class MailerService {
  readonly captured: CapturedMail[] = [];
  private readonly transport: MailTransport;

  constructor(
    private readonly config: AppConfigService,
    private readonly logger: AppLogger,
  ) {
    this.transport = createTransport(this.config);
  }

  async sendVerification(to: string, link: string): Promise<void> {
    await this.send(to, 'email-verification', {
      subject: 'Verify your Witquarry email',
      text: [
        'Confirm your email address by opening this link:',
        link,
        '',
        'The link expires in 24 hours. If you did not create an account, you can ignore this message.',
      ].join('\n'),
    });
  }

  async sendPasswordReset(to: string, link: string): Promise<void> {
    await this.send(to, 'password-reset', {
      subject: 'Reset your Witquarry password',
      text: [
        'Reset your password by opening this link:',
        link,
        '',
        'The link expires in 1 hour and can be used once. If you did not ask for this, you can ignore this message.',
      ].join('\n'),
    });
  }

  async sendAlreadyRegistered(to: string): Promise<void> {
    await this.send(to, 'registration-notice', {
      subject: 'Witquarry account notice',
      text: 'Someone tried to create a Witquarry account with this email address. If that was you, sign in instead. If it was not, you can ignore this message.',
    });
  }

  async sendPasswordChanged(to: string): Promise<void> {
    await this.send(to, 'password-changed', {
      subject: 'Your Witquarry password changed',
      text: 'The password for your Witquarry account was changed and existing sessions were signed out. If you did not do this, reset the password from the sign-in page.',
    });
  }

  async sendMfaEnrolled(to: string): Promise<void> {
    await this.send(to, 'mfa-enrolled', {
      subject: 'Witquarry MFA is now enabled',
      text: 'An authenticator was enrolled for your Witquarry account. Store the recovery codes somewhere safe. Password reset does not turn MFA off.',
    });
  }

  private async send(
    to: string,
    template: string,
    message: { subject: string; text: string },
  ): Promise<void> {
    const from = this.config.smtpFrom ?? 'Witquarry <no-reply@localhost>';
    const outbound = { from, to, subject: message.subject, text: message.text };

    if (this.config.nodeEnv !== 'production') {
      this.remember({ template, to, subject: message.subject, text: message.text });
      if (this.config.nodeEnv === 'development') {
        await this.writeCapture(template, outbound);
      }
      this.logger.log('Captured account email', 'MailerService');
      return;
    }

    try {
      await this.transport.sendMail(outbound);
      this.logger.log('Sent account email', 'MailerService');
    } catch (error) {
      this.logger.error('Account email was not sent', {
        errorName: error instanceof Error ? error.name : 'Error',
        context: 'MailerService',
      });
      throw error;
    }
  }

  private remember(message: CapturedMail): void {
    this.captured.push(message);
    if (this.captured.length > 100) {
      this.captured.shift();
    }
  }

  private async writeCapture(
    template: string,
    message: OutboundMail,
  ): Promise<void> {
    try {
      const directory = path.join(findRepoRoot(), 'apps', 'api', 'tmp', 'mail');
      await mkdir(directory, { recursive: true });
      await writeFile(
        path.join(directory, `${Date.now()}-${template}.json`),
        JSON.stringify({
          template,
          to: message.to,
          subject: message.subject,
          text: message.text,
        }),
      );
    } catch (error) {
      this.logger.error('Account email capture was not written', {
        errorName: error instanceof Error ? error.name : 'Error',
        context: 'MailerService',
      });
    }
  }
}

function createTransport(config: AppConfigService): MailTransport {
  const factory = nodemailer as unknown as {
    createTransport(options: Record<string, unknown>): MailTransport;
  };

  if (config.nodeEnv === 'production') {
    return factory.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpPort === 465,
      auth:
        config.smtpUser && config.smtpPassword
          ? { user: config.smtpUser, pass: config.smtpPassword }
          : undefined,
    });
  }

  return factory.createTransport({ jsonTransport: true });
}
