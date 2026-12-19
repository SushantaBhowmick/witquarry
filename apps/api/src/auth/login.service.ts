import { Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from './audit.service.js';
import type { AuthRequest, AuthState } from './auth-state.js';
import { loadAccessProfile } from './catalog.js';
import { MFA_COOKIE, readCookie, REFRESH_COOKIE } from './cookies.js';
import { authError, invalidCredentials } from './http.js';
import { toPublicUser, type PublicUser } from './identity.service.js';
import { MfaService } from './mfa.service.js';
import { PasswordService } from './password.service.js';
import { RateLimitService } from './rate-limit.service.js';
import { SessionService } from './session.service.js';
import { normalizeEmail } from './crypto.js';

@Injectable()
export class LoginService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async login(
    input: { email: string; password: string },
    request: AuthRequest,
    response: Response,
  ): Promise<
    | { status: 'authenticated' | 'mfa_enrollment_required'; user: PublicUser }
    | { status: 'mfa_required'; challengeId: string }
  > {
    this.rateLimit.consume(
      'login-ip',
      request.ip || 'local',
      this.config.authLoginLimit,
      this.config.authLoginWindowSeconds,
    );
    const emailNormalized = normalizeEmail(input.email);
    this.rateLimit.consume(
      'login-email',
      emailNormalized,
      this.config.authLoginLimit,
      this.config.authLoginWindowSeconds,
    );

    const user = await this.prisma.client.user.findUnique({
      where: { emailNormalized },
      include: { mfaCredential: { select: { id: true } } },
    });
    const matches = await this.passwords.verify(
      user?.passwordHash ?? null,
      input.password,
    );
    if (!user || !user.passwordHash || !matches) {
      await this.audit.record({
        action: 'auth.login.failed',
        targetType: 'user',
        actorId: user?.id ?? null,
        targetId: user?.id ?? null,
        requestId: request.requestId,
        metadata: { reason: 'invalid_credentials' },
      });
      throw invalidCredentials();
    }

    if (user.status === 'SUSPENDED' || user.status === 'DELETED') {
      await this.audit.record({
        action: 'auth.login.denied',
        targetType: 'user',
        actorId: user.id,
        targetId: user.id,
        requestId: request.requestId,
        metadata: { reason: 'account_unavailable' },
      });
      throw authError(403, 'ACCOUNT_UNAVAILABLE', 'This account cannot sign in');
    }

    if (user.status !== 'ACTIVE' || !user.emailVerifiedAt) {
      await this.audit.record({
        action: 'auth.login.denied',
        targetType: 'user',
        actorId: user.id,
        targetId: user.id,
        requestId: request.requestId,
        metadata: { reason: 'email_unverified' },
      });
      throw authError(
        403,
        'EMAIL_NOT_VERIFIED',
        'Verify the email address before signing in',
      );
    }

    const profile = await loadAccessProfile(this.prisma.client, user.id);
    if (profile.privileged && user.mfaCredential) {
      const challengeId = await this.mfa.beginLogin(user.id);
      this.sessions.holdForMfa(response, challengeId);
      await this.audit.record({
        action: 'auth.login.mfa_required',
        targetType: 'user',
        actorId: user.id,
        targetId: user.id,
        requestId: request.requestId,
      });
      return { status: 'mfa_required', challengeId };
    }

    const issued = await this.sessions.issue({
      userId: user.id,
      authVersion: user.authVersion,
      privileged: profile.privileged,
      mfaVerified: false,
      response,
      userAgent: request.header('user-agent'),
      requestId: request.requestId,
    });
    await this.audit.record({
      action: 'auth.login.succeeded',
      targetType: 'session',
      actorId: user.id,
      targetId: issued.sessionId,
      requestId: request.requestId,
    });

    const auth: AuthState = {
      userId: user.id,
      sessionId: issued.sessionId,
      authVersion: user.authVersion,
      email: user.email,
      fullName: user.fullName,
      status: user.status,
      locale: user.locale,
      emailVerifiedAt: user.emailVerifiedAt,
      avatarAssetId: user.avatarAssetId,
      roles: profile.roles,
      permissions: profile.permissions,
      mfaEnrolled: user.mfaCredential !== null,
      mfaVerified: false,
      privileged: profile.privileged,
      reauthenticatedAt: null,
    };
    return {
      status: profile.privileged ? 'mfa_enrollment_required' : 'authenticated',
      user: toPublicUser(auth),
    };
  }

  async logout(
    request: AuthRequest,
    response: Response,
  ): Promise<{ status: 'signed_out' }> {
    const live = await this.sessions.requireLiveRefresh(
      readCookie(request, REFRESH_COOKIE),
    );
    await this.sessions.revokeOne({
      actorId: live.userId,
      sessionId: live.sessionId,
      currentSessionId: live.sessionId,
      response,
      requestId: request.requestId,
    });
    return { status: 'signed_out' };
  }

  async logoutAll(
    auth: AuthState,
    response: Response,
    requestId?: string | null,
  ): Promise<{ status: 'signed_out' }> {
    await this.sessions.revokeAll({
      userId: auth.userId,
      response,
      requestId,
      reason: 'logout_all',
    });
    return { status: 'signed_out' };
  }

  async csrf(request: AuthRequest): Promise<{ csrfToken: string }> {
    if (request.auth) {
      return {
        csrfToken: await this.sessions.readOrReplaceCsrf(request.auth.sessionId),
      };
    }

    const live = await this.sessions.requireLiveRefresh(
      readCookie(request, REFRESH_COOKIE),
    );
    return { csrfToken: await this.sessions.readOrReplaceCsrf(live.sessionId) };
  }

  async listSessions(auth: AuthState): Promise<{
    sessions: Array<{
      id: string;
      current: boolean;
      createdAt: string;
      lastActivityAt: string;
      absoluteExpiresAt: string;
      deviceLabel: string;
      mfaVerified: boolean;
    }>;
  }> {
    const rows = await this.prisma.client.session.findMany({
      where: {
        userId: auth.userId,
        revokedAt: null,
        absoluteExpiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        createdAt: true,
        lastActivityAt: true,
        absoluteExpiresAt: true,
        deviceLabel: true,
        mfaVerifiedAt: true,
      },
    });

    return {
      sessions: rows.map((row) => ({
        id: row.id,
        current: row.id === auth.sessionId,
        createdAt: row.createdAt.toISOString(),
        lastActivityAt: row.lastActivityAt.toISOString(),
        absoluteExpiresAt: row.absoluteExpiresAt.toISOString(),
        deviceLabel: row.deviceLabel,
        mfaVerified: row.mfaVerifiedAt !== null,
      })),
    };
  }

  async reauthenticate(
    auth: AuthState,
    input: { password: string; code?: string },
    requestId?: string | null,
  ): Promise<{ status: 'reauthenticated' }> {
    const user = await this.prisma.client.user.findUnique({
      where: { id: auth.userId },
    });
    const matches = await this.passwords.verify(
      user?.passwordHash ?? null,
      input.password,
    );
    if (!user || !matches) {
      throw invalidCredentials();
    }

    if (auth.mfaEnrolled) {
      if (!input.code) {
        throw authError(403, 'MFA_REQUIRED', 'MFA is required');
      }
      await this.mfa.acceptTotp(auth.userId, input.code);
    } else if (auth.privileged) {
      throw authError(
        403,
        'MFA_ENROLLMENT_REQUIRED',
        'Enroll MFA before changing security settings',
      );
    }

    await this.sessions.markReauthenticated(auth.sessionId, auth.mfaEnrolled);
    await this.audit.record({
      action: 'auth.reauthenticated',
      targetType: 'session',
      actorId: auth.userId,
      targetId: auth.sessionId,
      requestId,
    });
    return { status: 'reauthenticated' };
  }

  challengeId(request: AuthRequest, provided?: string): string {
    return provided || readCookie(request, MFA_COOKIE) || '';
  }
}
