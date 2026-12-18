import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { AppLogger } from '../common/logging.js';
import { AppConfigService } from '../config/app-config.service.js';
import {
  MailDelivery,
  type CapturedMail,
  type DeliveryResult,
} from '../mail/delivery.js';
import { mailSettings } from '../mail/settings.js';
import {
  emailUrl,
  renderEmail,
  type EmailRecipient,
  type EmailTemplate,
} from '../mail/templates.js';

export type { CapturedMail } from '../mail/delivery.js';

@Injectable()
export class MailerService implements OnModuleDestroy {
  private readonly delivery: MailDelivery;

  constructor(
    private readonly config: AppConfigService,
    logger: AppLogger,
  ) {
    this.delivery = new MailDelivery(mailSettings(config), {
      info: (message, fields) => logger.log(message, fields),
      warn: (message, fields) => logger.warn(message, fields),
      error: (message, fields) => logger.error(message, fields),
    });
  }

  get captured(): CapturedMail[] {
    return this.delivery.captured;
  }

  /** Locale-prefixed link on the trusted frontend origin. */
  url(
    locale: string | null | undefined,
    pathname: string,
    query?: Record<string, string>,
  ): string {
    return emailUrl(this.config.emailLinkOrigin, locale, pathname, query);
  }

  send(recipient: EmailRecipient, template: EmailTemplate): Promise<DeliveryResult> {
    return this.delivery.send({
      template: template.kind,
      to: recipient.email,
      ...renderEmail(template, recipient),
    });
  }

  onModuleDestroy(): void {
    this.delivery.close();
  }
}
