import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from './audit.service.js';
import type { AuthState } from './auth-state.js';
import { loadAccessProfile } from './catalog.js';
import { clearMfaCookie } from './cookies.js';
import { decryptString, encryptString, randomToken, sha256 } from './crypto.js';
import { authError } from './http.js';
import { MailerService } from './mailer.service.js';
import { RateLimitService } from './rate-limit.service.js';
import { SessionService } from './session.service.js';

const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;

/**
 * Recovery: each recovery code works once at the MFA step. Password reset
 * does not remove an authenticator. When every code has been used, an
 * operator with shell access can run the MFA reset CLI. That deletes the
 * credential, revokes sessions, writes an audit event, and still requires
 * enrollment before privileged access returns. There is no HTTP bypass.
 */
@Injectable()
export class MfaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async beginEnrollment(auth: AuthState): Promise<{
    challengeId: string;
    otpauthUrl: string;
  }> {
    if (auth.mfaEnrolled) {
      throw authError(409, 'MFA_ALREADY_ENROLLED', 'MFA is already enrolled');
    }

    const secret = new Secret({ size: 20 });
    const totp = authenticator(secret, auth.email);
    const challengeId = randomToken(32);
    const now = new Date();
    await this.prisma.client.mfaChallenge.updateMany({
      where: { userId: auth.userId, consumedAt: null },
      data: { consumedAt: now },
    });
    await this.prisma.client.mfaChallenge.create({
      data: {
        userId: auth.userId,
        purpose: 'ENROLL',
        secretCiphertext: encryptString(secret.base32, this.key()),
        tokenHash: sha256(challengeId),
        expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS),
      },
    });
    return { challengeId, otpauthUrl: totp.toString() };
  }

  async confirmEnrollment(input: {
    auth: AuthState;
    challengeId: string;
    code: string;
    requestId?: string | null;
  }): Promise<{ recoveryCodes: string[] }> {
    this.limit(input.auth.userId);
    const challenge = await this.findChallenge(
      input.challengeId,
      input.auth.userId,
      'ENROLL',
    );
    if (!challenge?.secretCiphertext) {
      throw authError(401, 'MFA_INVALID', 'The authenticator code was not accepted');
    }

    const secret = decryptString(challenge.secretCiphertext, this.key());
    const totp = authenticator(Secret.fromBase32(secret), input.auth.email);
    const step = acceptedStep(totp, input.code, null);
    if (step === null) {
      await this.failAttempt(challenge.id, challenge.attempts);
      throw authError(401, 'MFA_INVALID', 'The authenticator code was not accepted');
    }

    const recoveryCodes = Array.from({ length: 8 }, () => formatRecoveryCode());
    const now = new Date();
    await this.prisma.client.$transaction(async (tx) => {
      const consumed = await tx.mfaChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        throw authError(401, 'MFA_INVALID', 'The authenticator code was not accepted');
      }

      await tx.mfaCredential.create({
        data: {
          userId: input.auth.userId,
          secretCiphertext: encryptString(secret, this.key()),
          lastAcceptedStep: step,
        },
      });
      await tx.mfaRecoveryCode.createMany({
        data: recoveryCodes.map((code) => ({
          userId: input.auth.userId,
          codeHash: sha256(normalizeRecoveryCode(code)),
        })),
      });
      await tx.session.update({
        where: { id: input.auth.sessionId },
        data: { mfaVerifiedAt: now, reauthenticatedAt: now },
      });
      await this.audit.record(
        {
          action: 'auth.mfa.enrolled',
          targetType: 'user',
          actorId: input.auth.userId,
          targetId: input.auth.userId,
          requestId: input.requestId,
        },
        tx,
      );
    });
    await this.mailer.send(input.auth, {
      kind: 'mfa-enrolled',
      link: this.mailer.url(input.auth.locale, '/me/settings'),
    });
    return { recoveryCodes };
  }

  async beginLogin(userId: string): Promise<string> {
    const challengeId = randomToken(32);
    const now = new Date();
    await this.prisma.client.mfaChallenge.updateMany({
      where: { userId, purpose: 'LOGIN', consumedAt: null },
      data: { consumedAt: now },
    });
    await this.prisma.client.mfaChallenge.create({
      data: {
        userId,
        purpose: 'LOGIN',
        tokenHash: sha256(challengeId),
        expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS),
      },
    });
    return challengeId;
  }

  async verifyLogin(input: {
    challengeId: string;
    code: string;
    response: Parameters<SessionService['issue']>[0]['response'];
    userAgent: string | undefined;
    requestId?: string | null;
  }): Promise<{ status: 'authenticated' }> {
    await this.finishLogin(input, async (userId) => {
      await this.acceptTotp(userId, input.code);
    }, 'auth.mfa.verified');
    return { status: 'authenticated' };
  }

  async recoverLogin(input: {
    challengeId: string;
    recoveryCode: string;
    response: Parameters<SessionService['issue']>[0]['response'];
    userAgent: string | undefined;
    requestId?: string | null;
  }): Promise<{ status: 'authenticated' }> {
    await this.finishLogin(input, async (userId) => {
      const codeHash = sha256(normalizeRecoveryCode(input.recoveryCode));
      const consumed = await this.prisma.client.mfaRecoveryCode.updateMany({
        where: { userId, codeHash, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw authError(401, 'MFA_INVALID', 'The recovery code was not accepted');
      }
    }, 'auth.mfa.recovered');
    return { status: 'authenticated' };
  }

  async acceptTotp(userId: string, code: string): Promise<void> {
    this.limit(userId);
    const credential = await this.prisma.client.mfaCredential.findUnique({
      where: { userId },
    });
    if (!credential) {
      throw authError(403, 'MFA_ENROLLMENT_REQUIRED', 'Enroll MFA first');
    }

    const secret = decryptString(credential.secretCiphertext, this.key());
    const totp = authenticator(Secret.fromBase32(secret));
    const step = acceptedStep(totp, code, credential.lastAcceptedStep);
    if (step === null) {
      throw authError(401, 'MFA_INVALID', 'The authenticator code was not accepted');
    }

    const saved = await this.prisma.client.mfaCredential.updateMany({
      where: {
        id: credential.id,
        OR: [
          { lastAcceptedStep: null },
          { lastAcceptedStep: { lt: step } },
        ],
      },
      data: { lastAcceptedStep: step },
    });
    if (saved.count !== 1) {
      throw authError(401, 'MFA_INVALID', 'The authenticator code was not accepted');
    }
  }

  private async finishLogin(
    input: {
      challengeId: string;
      response: Parameters<SessionService['issue']>[0]['response'];
      userAgent: string | undefined;
      requestId?: string | null;
    },
    proof: (userId: string) => Promise<void>,
    action: string,
  ): Promise<void> {
    const challenge = await this.prisma.client.mfaChallenge.findUnique({
      where: { tokenHash: sha256(input.challengeId) },
    });
    const now = new Date();
    if (
      !challenge ||
      challenge.purpose !== 'LOGIN' ||
      challenge.consumedAt ||
      challenge.expiresAt <= now
    ) {
      throw authError(401, 'MFA_INVALID', 'The sign-in challenge was not accepted');
    }

    const user = await this.prisma.client.user.findUnique({
      where: { id: challenge.userId },
    });
    if (!user || user.status !== 'ACTIVE' || !user.emailVerifiedAt) {
      throw authError(403, 'ACCOUNT_UNAVAILABLE', 'This account cannot sign in');
    }

    this.limit(challenge.userId);
    try {
      await proof(challenge.userId);
    } catch (error) {
      await this.failAttempt(challenge.id, challenge.attempts);
      throw error;
    }

    const consumed = await this.prisma.client.mfaChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) {
      throw authError(401, 'MFA_INVALID', 'The sign-in challenge was not accepted');
    }

    const profile = await loadAccessProfile(this.prisma.client, user.id);
    await this.sessions.issue({
      userId: user.id,
      authVersion: user.authVersion,
      privileged: profile.privileged,
      mfaVerified: true,
      response: input.response,
      userAgent: input.userAgent,
      requestId: input.requestId,
    });
    clearMfaCookie(input.response, this.config.cookie.secure);
    await this.audit.record({
      action,
      targetType: 'user',
      actorId: user.id,
      targetId: user.id,
      requestId: input.requestId,
    });
  }

  private async findChallenge(
    challengeId: string,
    userId: string,
    purpose: 'ENROLL' | 'LOGIN',
  ): Promise<{
    id: string;
    attempts: number;
    secretCiphertext: string | null;
  } | null> {
    const challenge = await this.prisma.client.mfaChallenge.findUnique({
      where: { tokenHash: sha256(challengeId) },
    });
    const now = new Date();
    if (
      !challenge ||
      challenge.userId !== userId ||
      challenge.purpose !== purpose ||
      challenge.consumedAt ||
      challenge.expiresAt <= now ||
      challenge.attempts >= MAX_ATTEMPTS
    ) {
      return null;
    }

    return challenge;
  }

  private async failAttempt(id: string, attempts: number): Promise<void> {
    const next = attempts + 1;
    await this.prisma.client.mfaChallenge.update({
      where: { id },
      data: {
        attempts: next,
        consumedAt: next >= MAX_ATTEMPTS ? new Date() : null,
      },
    });
  }

  private limit(identity: string): void {
    this.rateLimit.consume(
      'mfa',
      identity,
      this.config.authMfaLimit,
      this.config.authMfaWindowSeconds,
    );
  }

  private key(): Buffer {
    return Buffer.from(this.config.mfaEncryptionKey, 'base64');
  }
}

function authenticator(secret: Secret, label = 'account'): TOTP {
  return new TOTP({
    issuer: 'Witquarry',
    label,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret,
  });
}

function acceptedStep(
  totp: TOTP,
  code: string,
  lastAcceptedStep: number | null,
): number | null {
  const delta = totp.validate({
    token: code,
    window: 1,
    afterCounter: lastAcceptedStep,
  });
  if (delta === null) {
    return null;
  }

  return totp.counter() + delta;
}

function formatRecoveryCode(): string {
  return randomBytes(16).toString('hex').match(/.{4}/g)?.join('-') ?? '';
}

export function normalizeRecoveryCode(code: string): string {
  return code.toLowerCase().replace(/[\s-]/g, '');
}
