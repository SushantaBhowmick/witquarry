import { Injectable } from '@nestjs/common';
import type { Prisma } from '@witquarry/database';
import type { Response } from 'express';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { signAccessToken } from './access-token.js';
import { AuditService } from './audit.service.js';
import type { AuthState } from './auth-state.js';
import { loadAccessProfile } from './catalog.js';
import {
  clearAuthCookies,
  writeAuthCookies,
  writeMfaCookie,
} from './cookies.js';
import {
  decryptString,
  deviceContext,
  encryptString,
  hashesEqual,
  randomToken,
  sha256,
} from './crypto.js';
import { authError, unauthorized } from './http.js';

const ACTIVITY_WRITE_INTERVAL_MS = 60_000;

type RefreshOutcome =
  | { kind: 'invalid' }
  | { kind: 'replay' }
  | {
      kind: 'ok';
      accessToken: string;
      refreshToken: string;
      refreshTtlSeconds: number;
      userId: string;
      sessionId: string;
    };

/**
 * Future frontend contract: refresh is single-flight across tabs.
 * Concurrent callers must share one in-flight refresh. This API does not
 * accept a second use of a rotated token. A replay revokes the session
 * family, the audit row commits, and the browser must sign in again.
 * The client must not retry the old token and must not loop on that 401.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
  ) {}

  async issue(input: {
    userId: string;
    authVersion: number;
    privileged: boolean;
    mfaVerified: boolean;
    response: Response;
    userAgent: string | undefined;
    requestId?: string | null;
  }): Promise<{ sessionId: string }> {
    const now = new Date();
    const lifetime = this.lifetime(input.privileged, now);
    const refreshToken = randomToken(32);
    const csrfToken = randomToken(32);
    const device = deviceContext(input.userAgent);
    const session = await this.prisma.client.session.create({
      data: {
        userId: input.userId,
        authVersion: input.authVersion,
        idleExpiresAt: lifetime.idle,
        absoluteExpiresAt: lifetime.absolute,
        mfaVerifiedAt: input.mfaVerified ? now : null,
        reauthenticatedAt: input.mfaVerified ? now : null,
        csrfTokenHash: sha256(csrfToken),
        csrfTokenCipher: encryptString(csrfToken, this.encryptionKey()),
        deviceLabel: device.label,
        userAgent: device.agent,
        refreshTokens: {
          create: {
            tokenHash: sha256(refreshToken),
            expiresAt: lifetime.idle,
          },
        },
      },
    });
    const accessToken = await this.sign(input.userId, session.id, lifetime.absolute);
    writeAuthCookies(input.response, {
      accessToken,
      refreshToken,
      accessTtlSeconds: this.accessTtl(lifetime.absolute),
      refreshTtlSeconds: secondsUntil(lifetime.idle),
      secure: this.config.cookie.secure,
    });
    await this.audit.record({
      action: 'auth.session.created',
      targetType: 'session',
      actorId: input.userId,
      targetId: session.id,
      requestId: input.requestId,
      metadata: { mfaVerified: input.mfaVerified },
    });
    return { sessionId: session.id };
  }

  holdForMfa(response: Response, challengeToken: string): void {
    writeMfaCookie(response, challengeToken, {
      secure: this.config.cookie.secure,
    });
  }

  async authenticate(input: {
    userId: string;
    sessionId: string;
  }): Promise<AuthState | null> {
    const session = await this.prisma.client.session.findUnique({
      where: { id: input.sessionId },
      include: {
        user: { include: { mfaCredential: { select: { id: true } } } },
      },
    });
    const now = new Date();
    if (
      !session ||
      session.userId !== input.userId ||
      session.revokedAt ||
      session.absoluteExpiresAt <= now ||
      session.idleExpiresAt <= now ||
      session.authVersion !== session.user.authVersion ||
      session.user.status !== 'ACTIVE' ||
      !session.user.emailVerifiedAt
    ) {
      return null;
    }

    if (now.getTime() - session.lastActivityAt.getTime() > ACTIVITY_WRITE_INTERVAL_MS) {
      await this.prisma.client.session.update({
        where: { id: session.id },
        data: { lastActivityAt: now },
      });
    }

    const profile = await loadAccessProfile(this.prisma.client, session.userId);
    return {
      userId: session.userId,
      sessionId: session.id,
      authVersion: session.authVersion,
      email: session.user.email,
      fullName: session.user.fullName,
      status: session.user.status,
      locale: session.user.locale,
      emailVerifiedAt: session.user.emailVerifiedAt,
      avatarAssetId: session.user.avatarAssetId,
      roles: profile.roles,
      permissions: profile.permissions,
      mfaEnrolled: session.user.mfaCredential !== null,
      mfaVerified: session.mfaVerifiedAt !== null,
      privileged: profile.privileged,
      reauthenticatedAt: session.reauthenticatedAt,
    };
  }

  /**
   * Returns the existing session CSRF token when possible so parallel tabs
   * do not invalidate each other. Rotates only when the cipher is missing
   * or cannot be decrypted (legacy sessions).
   */
  async readOrReplaceCsrf(sessionId: string): Promise<string> {
    const session = await this.prisma.client.session.findUnique({
      where: { id: sessionId },
      select: { csrfTokenCipher: true, revokedAt: true },
    });
    if (!session || session.revokedAt) {
      throw unauthorized();
    }

    if (session.csrfTokenCipher) {
      try {
        return decryptString(session.csrfTokenCipher, this.encryptionKey());
      } catch {
        // Fall through and rotate a fresh token.
      }
    }

    return this.replaceCsrf(sessionId);
  }

  async replaceCsrf(sessionId: string): Promise<string> {
    const token = randomToken(32);
    await this.prisma.client.session.update({
      where: { id: sessionId },
      data: {
        csrfTokenHash: sha256(token),
        csrfTokenCipher: encryptString(token, this.encryptionKey()),
      },
    });
    return token;
  }

  private encryptionKey(): Buffer {
    return Buffer.from(this.config.mfaEncryptionKey, 'base64');
  }

  async assertCsrf(sessionId: string, token: string): Promise<void> {
    const session = await this.prisma.client.session.findUnique({
      where: { id: sessionId },
      select: { csrfTokenHash: true, revokedAt: true },
    });
    if (
      !session ||
      session.revokedAt ||
      !hashesEqual(session.csrfTokenHash, sha256(token))
    ) {
      throw authError(403, 'CSRF_INVALID', 'CSRF token was rejected');
    }
  }

  async requireLiveRefresh(rawToken: string | undefined): Promise<{
    sessionId: string;
    userId: string;
  }> {
    if (!rawToken) {
      throw unauthorized();
    }

    const outcome = await this.prisma.client.$transaction(async (tx) => {
      const token = await tx.refreshToken.findUnique({
        where: { tokenHash: sha256(rawToken) },
        include: { session: true },
      });
      if (!token) {
        return { kind: 'invalid' as const };
      }

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${token.sessionId}, 0))`;
      const current = await tx.refreshToken.findUnique({
        where: { id: token.id },
        include: { session: { include: { user: true } } },
      });
      if (!current) {
        return { kind: 'invalid' as const };
      }

      if (current.consumedAt || current.revokedAt) {
        await revokeSession(tx, current.sessionId);
        await this.audit.record(
          {
            action: 'auth.refresh.replayed',
            targetType: 'session',
            actorId: current.session.userId,
            targetId: current.sessionId,
            metadata: { reason: 'consumed_refresh_token' },
          },
          tx,
        );
        return { kind: 'replay' as const };
      }

      const now = new Date();
      const session = current.session;
      if (
        current.expiresAt <= now ||
        session.revokedAt ||
        session.absoluteExpiresAt <= now ||
        session.idleExpiresAt <= now ||
        session.authVersion !== session.user.authVersion ||
        session.user.status !== 'ACTIVE' ||
        !session.user.emailVerifiedAt
      ) {
        return { kind: 'invalid' as const };
      }

      return {
        kind: 'live' as const,
        sessionId: session.id,
        userId: session.userId,
      };
    });

    if (outcome.kind === 'replay') {
      throw authError(
        401,
        'REFRESH_REPLAYED',
        'The session was revoked because a refresh token was reused',
      );
    }
    if (outcome.kind !== 'live') {
      throw unauthorized();
    }

    return { sessionId: outcome.sessionId, userId: outcome.userId };
  }

  async refresh(input: {
    rawToken: string | undefined;
    response: Response;
    userAgent: string | undefined;
    requestId?: string | null;
  }): Promise<void> {
    if (!input.rawToken) {
      clearAuthCookies(input.response, this.config.cookie.secure);
      throw unauthorized();
    }

    const outcome = await this.rotate(input.rawToken, input.userAgent);
    if (outcome.kind === 'replay') {
      clearAuthCookies(input.response, this.config.cookie.secure);
      throw authError(
        401,
        'REFRESH_REPLAYED',
        'The session was revoked because a refresh token was reused',
      );
    }
    if (outcome.kind !== 'ok') {
      clearAuthCookies(input.response, this.config.cookie.secure);
      throw unauthorized();
    }

    writeAuthCookies(input.response, {
      accessToken: outcome.accessToken,
      refreshToken: outcome.refreshToken,
      accessTtlSeconds: this.config.accessTtlSeconds,
      refreshTtlSeconds: outcome.refreshTtlSeconds,
      secure: this.config.cookie.secure,
    });
    await this.audit.record({
      action: 'auth.session.refreshed',
      targetType: 'session',
      actorId: outcome.userId,
      targetId: outcome.sessionId,
      requestId: input.requestId,
    });
  }

  async revokeOne(input: {
    actorId: string;
    sessionId: string;
    currentSessionId: string;
    response: Response;
    requestId?: string | null;
  }): Promise<void> {
    const session = await this.prisma.client.session.findFirst({
      where: { id: input.sessionId, userId: input.actorId, revokedAt: null },
    });
    if (!session) {
      throw authError(404, 'NOT_FOUND', 'The requested resource was not found');
    }

    await this.prisma.client.$transaction(async (tx) => {
      await revokeSession(tx, session.id);
      await this.audit.record(
        {
          action: 'auth.session.revoked',
          targetType: 'session',
          actorId: input.actorId,
          targetId: session.id,
          requestId: input.requestId,
        },
        tx,
      );
    });

    if (session.id === input.currentSessionId) {
      clearAuthCookies(input.response, this.config.cookie.secure);
    }
  }

  async revokeAll(input: {
    userId: string;
    response?: Response;
    requestId?: string | null;
    reason: string;
  }): Promise<void> {
    await this.prisma.client.$transaction(async (tx) => {
      const sessions = await tx.session.findMany({
        where: { userId: input.userId, revokedAt: null },
        select: { id: true },
      });
      if (sessions.length === 0) {
        return;
      }

      const now = new Date();
      await tx.session.updateMany({
        where: { userId: input.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.refreshToken.updateMany({
        where: { session: { userId: input.userId }, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.audit.record(
        {
          action: 'auth.session.revoked',
          targetType: 'user',
          actorId: input.userId,
          targetId: input.userId,
          requestId: input.requestId,
          metadata: { reason: input.reason, sessions: sessions.length },
        },
        tx,
      );
    });

    if (input.response) {
      clearAuthCookies(input.response, this.config.cookie.secure);
    }
  }

  async markReauthenticated(sessionId: string, mfaVerified: boolean): Promise<void> {
    const now = new Date();
    await this.prisma.client.session.update({
      where: { id: sessionId },
      data: {
        reauthenticatedAt: now,
        ...(mfaVerified ? { mfaVerifiedAt: now } : {}),
      },
    });
  }

  private async rotate(
    rawToken: string,
    userAgent: string | undefined,
  ): Promise<RefreshOutcome> {
    const tokenHash = sha256(rawToken);
    return this.prisma.client.$transaction(async (tx) => {
      const existing = await tx.refreshToken.findUnique({
        where: { tokenHash },
      });
      if (!existing) {
        return { kind: 'invalid' };
      }

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${existing.sessionId}, 0))`;
      const current = await tx.refreshToken.findUnique({
        where: { id: existing.id },
        include: { session: { include: { user: true } } },
      });
      if (!current) {
        return { kind: 'invalid' };
      }

      if (current.consumedAt || current.revokedAt) {
        await revokeSession(tx, current.sessionId);
        await this.audit.record(
          {
            action: 'auth.refresh.replayed',
            targetType: 'session',
            actorId: current.session.userId,
            targetId: current.sessionId,
            metadata: { reason: 'consumed_refresh_token' },
          },
          tx,
        );
        return { kind: 'replay' };
      }

      const now = new Date();
      const session = current.session;
      if (
        current.expiresAt <= now ||
        session.revokedAt ||
        session.absoluteExpiresAt <= now ||
        session.idleExpiresAt <= now ||
        session.authVersion !== session.user.authVersion ||
        session.user.status !== 'ACTIVE' ||
        !session.user.emailVerifiedAt
      ) {
        return { kind: 'invalid' };
      }

      const consumed = await tx.refreshToken.updateMany({
        where: { id: current.id, consumedAt: null, revokedAt: null },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        await revokeSession(tx, session.id);
        await this.audit.record(
          {
            action: 'auth.refresh.replayed',
            targetType: 'session',
            actorId: session.userId,
            targetId: session.id,
            metadata: { reason: 'rotation_race' },
          },
          tx,
        );
        return { kind: 'replay' };
      }

      const profile = await loadAccessProfile(tx, session.userId);
      const idle = this.nextIdle(profile.privileged, now, session.absoluteExpiresAt);
      if (idle <= now) {
        return { kind: 'invalid' };
      }

      const refreshToken = randomToken(32);
      const device = deviceContext(userAgent);
      await tx.refreshToken.create({
        data: {
          sessionId: session.id,
          parentId: current.id,
          tokenHash: sha256(refreshToken),
          expiresAt: idle,
        },
      });
      await tx.session.update({
        where: { id: session.id },
        data: {
          idleExpiresAt: idle,
          lastActivityAt: now,
          deviceLabel: device.label,
          userAgent: device.agent,
        },
      });
      const accessToken = await this.sign(
        session.userId,
        session.id,
        session.absoluteExpiresAt,
      );
      return {
        kind: 'ok',
        accessToken,
        refreshToken,
        refreshTtlSeconds: secondsUntil(idle),
        userId: session.userId,
        sessionId: session.id,
      };
    });
  }

  private async sign(
    userId: string,
    sessionId: string,
    absoluteExpiresAt: Date,
  ): Promise<string> {
    return signAccessToken({
      secret: this.config.jwtSecret,
      issuer: this.config.jwtIssuer,
      audience: this.config.jwtAudience,
      subject: userId,
      sessionId,
      ttlSeconds: this.accessTtl(absoluteExpiresAt),
    });
  }

  private accessTtl(absoluteExpiresAt: Date): number {
    const remaining = secondsUntil(absoluteExpiresAt);
    return Math.max(1, Math.min(this.config.accessTtlSeconds, remaining));
  }

  private lifetime(
    privileged: boolean,
    now: Date,
  ): { idle: Date; absolute: Date } {
    const absoluteSeconds = privileged
      ? this.config.staffAbsoluteSeconds
      : this.config.memberAbsoluteSeconds;
    const absolute = new Date(now.getTime() + absoluteSeconds * 1000);
    return { idle: this.nextIdle(privileged, now, absolute), absolute };
  }

  private nextIdle(privileged: boolean, now: Date, absolute: Date): Date {
    const idleSeconds = privileged
      ? this.config.staffIdleSeconds
      : this.config.memberIdleSeconds;
    const idle = new Date(now.getTime() + idleSeconds * 1000);
    return idle < absolute ? idle : absolute;
  }
}

async function revokeSession(
  tx: Prisma.TransactionClient,
  sessionId: string,
): Promise<void> {
  const now = new Date();
  await tx.session.update({
    where: { id: sessionId },
    data: { revokedAt: now },
  });
  await tx.refreshToken.updateMany({
    where: { sessionId, revokedAt: null },
    data: { revokedAt: now },
  });
}

function secondsUntil(date: Date): number {
  return Math.max(1, Math.floor((date.getTime() - Date.now()) / 1000));
}
