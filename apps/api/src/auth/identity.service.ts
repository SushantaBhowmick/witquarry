import { Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from './audit.service.js';
import type { AuthState } from './auth-state.js';
import { clearAuthCookies } from './cookies.js';
import { normalizeEmail, randomToken, sha256 } from './crypto.js';
import { authError } from './http.js';
import { MailerService } from './mailer.service.js';
import { MfaService } from './mfa.service.js';
import { PasswordService } from './password.service.js';
import { RateLimitService } from './rate-limit.service.js';

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;

@Injectable()
export class IdentityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly passwords: PasswordService,
    private readonly mailer: MailerService,
    private readonly audit: AuditService,
    private readonly mfa: MfaService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async register(input: {
    email: string;
    password: string;
    locale?: string;
    requestId?: string | null;
    ip: string;
  }): Promise<{ status: 'accepted' }> {
    this.limit('register', input.ip);
    const emailNormalized = normalizeEmail(input.email);
    const passwordHash = await this.passwords.hash(input.password);
    const existing = await this.prisma.client.user.findUnique({
      where: { emailNormalized },
    });

    if (existing) {
      if (existing.status === 'PENDING' && !existing.emailVerifiedAt) {
        await this.issueVerification(existing.id, existing.email);
      } else {
        await this.mailer.sendAlreadyRegistered(existing.email);
      }
      await this.audit.record({
        action: 'auth.register.duplicate',
        targetType: 'user',
        actorId: existing.id,
        targetId: existing.id,
        requestId: input.requestId,
      });
      return { status: 'accepted' };
    }

    const member = await this.prisma.client.role.findUnique({
      where: { key: 'MEMBER' },
    });
    if (!member) {
      throw authError(503, 'SERVICE_UNAVAILABLE', 'Service unavailable');
    }

    try {
      const user = await this.prisma.client.user.create({
        data: {
          email: input.email.trim(),
          emailNormalized,
          passwordHash,
          status: 'PENDING',
          locale: input.locale ?? 'en',
          roleGrants: { create: { roleId: member.id } },
        },
      });
      await this.issueVerification(user.id, user.email);
      await this.audit.record({
        action: 'auth.register',
        targetType: 'user',
        actorId: user.id,
        targetId: user.id,
        requestId: input.requestId,
      });
    } catch (error) {
      if (!isUniqueConflict(error)) {
        throw error;
      }
    }

    return { status: 'accepted' };
  }

  async verifyEmail(
    token: string,
    ip: string,
    requestId?: string | null,
  ): Promise<{
    status: 'verified';
  }> {
    this.limit('recovery', ip);
    const consumed = await this.consumeVerification(token);
    if (!consumed) {
      throw authError(400, 'TOKEN_INVALID', 'This link is invalid or expired');
    }

    const user = await this.prisma.client.user.findUnique({
      where: { id: consumed.userId },
    });
    if (!user || user.status === 'SUSPENDED' || user.status === 'DELETED') {
      throw authError(400, 'TOKEN_INVALID', 'This link is invalid or expired');
    }

    await this.prisma.client.user.update({
      where: { id: user.id },
      data: {
        emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
        status: user.status === 'PENDING' ? 'ACTIVE' : user.status,
      },
    });
    await this.audit.record({
      action: 'auth.email.verified',
      targetType: 'user',
      actorId: user.id,
      targetId: user.id,
      requestId,
    });
    return { status: 'verified' };
  }

  async resendVerification(
    email: string,
    ip: string,
    requestId?: string | null,
  ): Promise<{ status: 'accepted' }> {
    this.limit('recovery', ip);
    const user = await this.prisma.client.user.findUnique({
      where: { emailNormalized: normalizeEmail(email) },
    });
    if (user && user.status === 'PENDING' && !user.emailVerifiedAt) {
      await this.issueVerification(user.id, user.email);
      await this.audit.record({
        action: 'auth.email.resent',
        targetType: 'user',
        actorId: user.id,
        targetId: user.id,
        requestId,
      });
    }

    return { status: 'accepted' };
  }

  async forgotPassword(
    email: string,
    ip: string,
    requestId?: string | null,
  ): Promise<{ status: 'accepted' }> {
    this.limit('recovery', ip);
    const user = await this.prisma.client.user.findUnique({
      where: { emailNormalized: normalizeEmail(email) },
    });
    if (
      user &&
      user.emailVerifiedAt &&
      user.status !== 'SUSPENDED' &&
      user.status !== 'DELETED'
    ) {
      await this.issueReset(user.id, user.email);
      await this.audit.record({
        action: 'auth.password.reset_requested',
        targetType: 'user',
        actorId: user.id,
        targetId: user.id,
        requestId,
      });
    }

    return { status: 'accepted' };
  }

  async resetPassword(input: {
    token: string;
    password: string;
    ip: string;
    requestId?: string | null;
  }): Promise<{ status: 'reset' }> {
    this.limit('recovery', input.ip);
    const consumed = await this.consumeReset(input.token);
    if (!consumed) {
      throw authError(400, 'TOKEN_INVALID', 'This link is invalid or expired');
    }

    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.prisma.client.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: consumed.userId } });
      if (
        !current ||
        current.status === 'SUSPENDED' ||
        current.status === 'DELETED'
      ) {
        return null;
      }

      const updated = await tx.user.update({
        where: { id: current.id },
        data: { passwordHash, authVersion: { increment: 1 } },
      });
      const now = new Date();
      await tx.session.updateMany({
        where: { userId: current.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.refreshToken.updateMany({
        where: { session: { userId: current.id }, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.audit.record(
        {
          action: 'auth.password.reset',
          targetType: 'user',
          actorId: current.id,
          targetId: current.id,
          requestId: input.requestId,
        },
        tx,
      );
      return updated;
    });

    if (!user) {
      throw authError(400, 'TOKEN_INVALID', 'This link is invalid or expired');
    }

    await this.mailer.sendPasswordChanged(user.email);
    return { status: 'reset' };
  }

  clearCredentials(response: Response): void {
    clearAuthCookies(response, this.config.cookie.secure);
  }

  async changePassword(input: {
    auth: AuthState;
    currentPassword: string;
    password: string;
    code?: string;
    response: Response;
    requestId?: string | null;
  }): Promise<{ status: 'changed' }> {
    const user = await this.prisma.client.user.findUnique({
      where: { id: input.auth.userId },
      include: { mfaCredential: true },
    });
    const matches = await this.passwords.verify(
      user?.passwordHash ?? null,
      input.currentPassword,
    );
    if (!user || !matches) {
      throw authError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    }

    if (user.mfaCredential) {
      if (!input.code) {
        throw authError(403, 'MFA_REQUIRED', 'MFA is required');
      }
      await this.mfa.acceptTotp(user.id, input.code);
    } else if (input.auth.privileged) {
      throw authError(
        403,
        'MFA_ENROLLMENT_REQUIRED',
        'Enroll MFA before changing security settings',
      );
    }

    const passwordHash = await this.passwords.hash(input.password);
    await this.prisma.client.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, authVersion: { increment: 1 } },
      });
      const now = new Date();
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.refreshToken.updateMany({
        where: { session: { userId: user.id }, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.audit.record(
        {
          action: 'auth.password.changed',
          targetType: 'user',
          actorId: user.id,
          targetId: user.id,
          requestId: input.requestId,
        },
        tx,
      );
    });
    await this.mailer.sendPasswordChanged(user.email);
    clearAuthCookies(input.response, this.config.cookie.secure);
    return { status: 'changed' };
  }

  async profile(auth: AuthState): Promise<PublicUser> {
    return toPublicUser(auth);
  }

  private async issueVerification(userId: string, email: string): Promise<void> {
    const token = randomToken(32);
    const now = new Date();
    await this.prisma.client.$transaction([
      this.prisma.client.emailVerificationToken.updateMany({
        where: { userId, consumedAt: null },
        data: { consumedAt: now },
      }),
      this.prisma.client.emailVerificationToken.create({
        data: {
          userId,
          tokenHash: sha256(token),
          expiresAt: new Date(now.getTime() + VERIFY_TTL_MS),
        },
      }),
    ]);
    const link = `${this.config.emailLinkOrigin}/verify-email?token=${encodeURIComponent(token)}`;
    await this.mailer.sendVerification(email, link);
  }

  private async issueReset(userId: string, email: string): Promise<void> {
    const token = randomToken(32);
    const now = new Date();
    await this.prisma.client.$transaction([
      this.prisma.client.passwordResetToken.updateMany({
        where: { userId, consumedAt: null },
        data: { consumedAt: now },
      }),
      this.prisma.client.passwordResetToken.create({
        data: {
          userId,
          tokenHash: sha256(token),
          expiresAt: new Date(now.getTime() + RESET_TTL_MS),
        },
      }),
    ]);
    const link = `${this.config.emailLinkOrigin}/reset-password?token=${encodeURIComponent(token)}`;
    await this.mailer.sendPasswordReset(email, link);
  }

  private async consumeVerification(token: string): Promise<{ userId: string } | null> {
    return this.consume(
      token,
      (hash) => this.prisma.client.emailVerificationToken.findUnique({ where: { tokenHash: hash } }),
      (id, now) =>
        this.prisma.client.emailVerificationToken.updateMany({
          where: { id, consumedAt: null, expiresAt: { gt: now } },
          data: { consumedAt: now },
        }),
    );
  }

  private async consumeReset(token: string): Promise<{ userId: string } | null> {
    return this.consume(
      token,
      (hash) => this.prisma.client.passwordResetToken.findUnique({ where: { tokenHash: hash } }),
      (id, now) =>
        this.prisma.client.passwordResetToken.updateMany({
          where: { id, consumedAt: null, expiresAt: { gt: now } },
          data: { consumedAt: now },
        }),
    );
  }

  private async consume(
    token: string,
    find: (hash: string) => Promise<{ id: string; userId: string; consumedAt: Date | null; expiresAt: Date } | null>,
    take: (id: string, now: Date) => Promise<{ count: number }>,
  ): Promise<{ userId: string } | null> {
    const row = await find(sha256(token));
    const now = new Date();
    if (!row || row.consumedAt || row.expiresAt <= now) {
      return null;
    }

    const taken = await take(row.id, now);
    return taken.count === 1 ? { userId: row.userId } : null;
  }

  private limit(bucket: 'register' | 'recovery', identity: string): void {
    if (bucket === 'register') {
      this.rateLimit.consume(
        'register',
        identity,
        this.config.authRegisterLimit,
        this.config.authRegisterWindowSeconds,
      );
      return;
    }

    this.rateLimit.consume(
      'recovery',
      identity,
      this.config.authRecoveryLimit,
      this.config.authRecoveryWindowSeconds,
    );
  }
}

export type PublicUser = {
  id: string;
  email: string;
  status: string;
  locale: string;
  emailVerifiedAt: string | null;
  roles: string[];
  permissions: string[];
  mfaEnrolled: boolean;
  mfaVerified: boolean;
};

export function toPublicUser(auth: AuthState): PublicUser {
  return {
    id: auth.userId,
    email: auth.email,
    status: auth.status,
    locale: auth.locale,
    emailVerifiedAt: auth.emailVerifiedAt?.toISOString() ?? null,
    roles: auth.roles,
    permissions: [...auth.permissions].sort(),
    mfaEnrolled: auth.mfaEnrolled,
    mfaVerified: auth.mfaVerified,
  };
}

function isUniqueConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

