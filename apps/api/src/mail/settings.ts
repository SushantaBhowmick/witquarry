import path from 'node:path';
import { findRepoRoot, type AppEnv } from '../config/env.js';
import type { MailSettings } from './delivery.js';

export type MailConfigSource = Pick<
  AppEnv,
  | 'nodeEnv'
  | 'mailTransport'
  | 'smtpHost'
  | 'smtpPort'
  | 'smtpSecure'
  | 'smtpRequireTls'
  | 'smtpUser'
  | 'smtpPassword'
  | 'smtpFrom'
  | 'mailDevAllowedRecipients'
>;

export function mailSettings(config: MailConfigSource): MailSettings {
  return {
    nodeEnv: config.nodeEnv,
    mode: config.mailTransport,
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure,
    requireTls: config.smtpRequireTls,
    user: config.smtpUser,
    password: config.smtpPassword,
    from: config.smtpFrom,
    allowedRecipients: config.mailDevAllowedRecipients,
    captureDir:
      config.nodeEnv === 'development'
        ? path.join(findRepoRoot(), 'apps', 'api', 'tmp', 'mail')
        : null,
  };
}
