import { validateEnv, type AppEnv } from '../config/env.js';
import { MailDelivery, type DeliveryResult } from '../mail/delivery.js';
import { mailSettings } from '../mail/settings.js';
import {
  emailUrl,
  renderEmail,
  type EmailRecipient,
  type EmailTemplate,
} from '../mail/templates.js';

export type CliMailer = {
  env: AppEnv;
  delivery: MailDelivery;
  url: (locale: string | null | undefined, pathname: string) => string;
  send: (recipient: EmailRecipient, template: EmailTemplate) => Promise<DeliveryResult>;
};

/** Builds a mailer from the same validated configuration the API uses. */
export function createCliMailer(): CliMailer {
  const env = validateEnv(process.env);
  const delivery = new MailDelivery(mailSettings(env), {
    info: (message, fields) => console.log(message, JSON.stringify(fields)),
    warn: (message, fields) => console.warn(message, JSON.stringify(fields)),
    error: (message, fields) => console.error(message, JSON.stringify(fields)),
  });

  return {
    env,
    delivery,
    url: (locale, pathname) => emailUrl(env.emailLinkOrigin, locale, pathname),
    send: (recipient, template) =>
      delivery.send({
        template: template.kind,
        to: recipient.email,
        ...renderEmail(template, recipient),
      }),
  };
}
