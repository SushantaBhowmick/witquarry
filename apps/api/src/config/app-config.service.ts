import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AppEnv,
  LogLevel,
  MailTransportMode,
  NodeEnvironment,
  R2Settings,
  StorageDriverName,
} from './env.js';

export type SessionCookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
};

@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  get nodeEnv(): NodeEnvironment {
    return this.config.get('nodeEnv', { infer: true });
  }

  get port(): number {
    return this.config.get('port', { infer: true });
  }

  get webOrigin(): string {
    return this.config.get('webOrigin', { infer: true });
  }

  get databaseUrl(): string {
    return this.config.get('databaseUrl', { infer: true });
  }

  get logLevel(): LogLevel {
    return this.config.get('logLevel', { infer: true });
  }

  get jwtSecret(): string {
    return this.config.get('jwtSecret', { infer: true });
  }

  get jwtIssuer(): string {
    return this.config.get('jwtIssuer', { infer: true });
  }

  get jwtAudience(): string {
    return this.config.get('jwtAudience', { infer: true });
  }

  get accessTtlSeconds(): number {
    return this.config.get('accessTtlSeconds', { infer: true });
  }

  get memberIdleSeconds(): number {
    return this.config.get('memberIdleSeconds', { infer: true });
  }

  get memberAbsoluteSeconds(): number {
    return this.config.get('memberAbsoluteSeconds', { infer: true });
  }

  get staffIdleSeconds(): number {
    return this.config.get('staffIdleSeconds', { infer: true });
  }

  get staffAbsoluteSeconds(): number {
    return this.config.get('staffAbsoluteSeconds', { infer: true });
  }

  get mfaEncryptionKey(): string {
    return this.config.get('mfaEncryptionKey', { infer: true });
  }

  get googleAuthEnabled(): boolean {
    return this.config.get('googleAuthEnabled', { infer: true });
  }

  get googleClientId(): string | null {
    return this.config.get('googleClientId', { infer: true });
  }

  get googleClientSecret(): string | null {
    return this.config.get('googleClientSecret', { infer: true });
  }

  get googleRedirectUri(): string | null {
    return this.config.get('googleRedirectUri', { infer: true });
  }

  get mailTransport(): MailTransportMode {
    return this.config.get('mailTransport', { infer: true });
  }

  get smtpHost(): string | null {
    return this.config.get('smtpHost', { infer: true });
  }

  get smtpPort(): number {
    return this.config.get('smtpPort', { infer: true });
  }

  get smtpSecure(): boolean {
    return this.config.get('smtpSecure', { infer: true });
  }

  get smtpRequireTls(): boolean {
    return this.config.get('smtpRequireTls', { infer: true });
  }

  get mailDevAllowedRecipients(): string[] {
    return this.config.get('mailDevAllowedRecipients', { infer: true });
  }

  get mailCaptureFiles(): boolean {
    return this.config.get('mailCaptureFiles', { infer: true });
  }

  get smtpUser(): string | null {
    return this.config.get('smtpUser', { infer: true });
  }

  get smtpPassword(): string | null {
    return this.config.get('smtpPassword', { infer: true });
  }

  get smtpFrom(): string | null {
    return this.config.get('smtpFrom', { infer: true });
  }

  get emailLinkOrigin(): string {
    return this.config.get('emailLinkOrigin', { infer: true });
  }

  get authLoginLimit(): number {
    return this.config.get('authLoginLimit', { infer: true });
  }

  get authLoginWindowSeconds(): number {
    return this.config.get('authLoginWindowSeconds', { infer: true });
  }

  get authRegisterLimit(): number {
    return this.config.get('authRegisterLimit', { infer: true });
  }

  get authRegisterWindowSeconds(): number {
    return this.config.get('authRegisterWindowSeconds', { infer: true });
  }

  get authRecoveryLimit(): number {
    return this.config.get('authRecoveryLimit', { infer: true });
  }

  get authRecoveryWindowSeconds(): number {
    return this.config.get('authRecoveryWindowSeconds', { infer: true });
  }

  get authMfaLimit(): number {
    return this.config.get('authMfaLimit', { infer: true });
  }

  get authMfaWindowSeconds(): number {
    return this.config.get('authMfaWindowSeconds', { infer: true });
  }

  get storageDriver(): StorageDriverName {
    return this.config.get('storageDriver', { infer: true });
  }

  get r2(): R2Settings | null {
    return this.config.get('r2', { infer: true });
  }

  get mediaMaxUploadBytes(): number {
    return this.config.get('mediaMaxUploadBytes', { infer: true });
  }

  get mediaUploadLimit(): number {
    return this.config.get('mediaUploadLimit', { infer: true });
  }

  get mediaUploadWindowSeconds(): number {
    return this.config.get('mediaUploadWindowSeconds', { infer: true });
  }

  get mediaUserQuotaBytes(): number {
    return this.config.get('mediaUserQuotaBytes', { infer: true });
  }

  get mediaTotalQuotaBytes(): number {
    return this.config.get('mediaTotalQuotaBytes', { infer: true });
  }

  get mediaOrphanGraceHours(): number {
    return this.config.get('mediaOrphanGraceHours', { infer: true });
  }

  get articleRevisionLimit(): number {
    return this.config.get('articleRevisionLimit', { infer: true });
  }

  get swaggerEnabled(): boolean {
    return this.nodeEnv === 'development';
  }

  /**
   * Host-only access cookie. The refresh cookie uses a narrower auth path.
   */
  get cookie(): SessionCookieOptions {
    return {
      httpOnly: true,
      secure: this.nodeEnv === 'production',
      sameSite: 'lax',
      path: '/',
    };
  }
}
