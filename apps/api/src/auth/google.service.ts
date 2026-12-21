import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { HttpException } from '@nestjs/common';
import type { Response } from 'express';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from './audit.service.js';
import type { AuthState } from './auth-state.js';
import { hasRecentReauth, loadAccessProfile } from './catalog.js';
import { decryptString, encryptString, normalizeEmail, randomToken, sha256 } from './crypto.js';
import { normalizeFullName } from './full-name.js';
import { authError } from './http.js';
import { GoogleIdentityService } from './google-identity.service.js';
import { MfaService } from './mfa.service.js';
import { SessionService } from './session.service.js';

const GOOGLE_AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';
const TRANSACTION_TTL_MS = 10 * 60 * 1000;
const SAFE_ERRORS = new Set([
  'ACCOUNT_EXISTS',
  'ACCOUNT_UNAVAILABLE',
  'OAUTH_FAILED',
  'EMAIL_NOT_VERIFIED',
]);

type GoogleConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

@Injectable()
export class GoogleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly identity: GoogleIdentityService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
    private readonly audit: AuditService,
  ) {}

  cookieSecure(): boolean {
    return this.config.nodeEnv === 'production';
  }

  async start(): Promise<{ url: string; state: string }> {
    const google = this.requireEnabled();
    return this.begin(google, null);
  }

  async beginLink(auth: AuthState): Promise<{ url: string; state: string }> {
    if (!hasRecentReauth(auth.reauthenticatedAt)) {
      throw authError(
        403,
        'REAUTHENTICATION_REQUIRED',
        'Sign in again before this change',
      );
    }

    const google = this.requireEnabled();
    return this.begin(google, auth.userId);
  }

  async callback(input: {
    code: string | undefined;
    state: string | undefined;
    boundState: string | undefined;
    response: Response;
    userAgent: string | undefined;
    requestId?: string | null;
  }): Promise<string> {
    this.requireEnabled();
    try {
      return await this.complete(input);
    } catch (error) {
      if (isDisabled(error)) {
        throw error;
      }
      return this.failure(errorCode(error));
    }
  }

  async unlink(
    auth: AuthState,
    requestId?: string | null,
  ): Promise<{ status: 'unlinked' }> {
    this.requireEnabled();
    if (!hasRecentReauth(auth.reauthenticatedAt) || (auth.privileged && !auth.mfaVerified)) {
      throw authError(
        403,
        'REAUTHENTICATION_REQUIRED',
        'Sign in again before this change',
      );
    }

    const user = await this.prisma.client.user.findUnique({
      where: { id: auth.userId },
      include: { externalIdentities: true },
    });
    const google = user?.externalIdentities.find(
      (identity) => identity.provider === 'google',
    );
    if (!user || !google) {
      throw authError(404, 'NOT_FOUND', 'The requested resource was not found');
    }

    const methods = (user.passwordHash ? 1 : 0) + user.externalIdentities.length;
    if (methods <= 1) {
      throw authError(
        409,
        'LAST_LOGIN_METHOD',
        'Add another sign-in method before unlinking Google',
      );
    }

    await this.prisma.client.externalIdentity.delete({ where: { id: google.id } });
    await this.audit.record({
      action: 'auth.identity.unlinked',
      targetType: 'user',
      actorId: auth.userId,
      targetId: auth.userId,
      requestId,
      metadata: { provider: 'google' },
    });
    return { status: 'unlinked' };
  }

  private async begin(
    google: GoogleConfig,
    userId: string | null,
  ): Promise<{ url: string; state: string }> {
    const state = randomToken(32);
    const verifier = randomToken(32);
    const nonce = randomToken(32);
    const expiresAt = new Date(Date.now() + TRANSACTION_TTL_MS);
    await this.prisma.client.oAuthTransaction.create({
      data: {
        userId,
        stateHash: sha256(state),
        codeVerifierCiphertext: encryptString(verifier, this.key()),
        nonceHash: sha256(nonce),
        expiresAt,
      },
    });

    const url = new URL(GOOGLE_AUTHORIZE);
    url.searchParams.set('client_id', google.clientId);
    url.searchParams.set('redirect_uri', google.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('code_challenge', pkceChallenge(verifier));
    url.searchParams.set('code_challenge_method', 'S256');
    return { url: url.toString(), state };
  }

  private async complete(input: {
    code: string | undefined;
    state: string | undefined;
    boundState: string | undefined;
    response: Response;
    userAgent: string | undefined;
    requestId?: string | null;
  }): Promise<string> {
    const google = this.requireEnabled();
    if (!input.code || !input.state || !input.boundState || input.boundState !== input.state) {
      throw authError(401, 'OAUTH_FAILED', 'Google sign-in could not be completed');
    }

    const transaction = await this.prisma.client.oAuthTransaction.findUnique({
      where: { stateHash: sha256(input.state) },
    });
    const now = new Date();
    if (!transaction || transaction.consumedAt || transaction.expiresAt <= now) {
      throw authError(401, 'OAUTH_FAILED', 'Google sign-in could not be completed');
    }

    const consumed = await this.prisma.client.oAuthTransaction.updateMany({
      where: { id: transaction.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) {
      throw authError(401, 'OAUTH_FAILED', 'Google sign-in could not be completed');
    }

    const verifier = decryptString(transaction.codeVerifierCiphertext, this.key());
    const idToken = await this.identity.exchange({
      code: input.code,
      verifier,
      clientId: google.clientId,
      clientSecret: google.clientSecret,
      redirectUri: google.redirectUri,
    });
    const profile = await this.identity.verify(
      idToken,
      google.clientId,
      transaction.nonceHash,
    );
    const email = profile.email.trim();
    const emailNormalized = normalizeEmail(email);
    if (email.length > 320 || emailNormalized.length === 0) {
      throw authError(401, 'OAUTH_FAILED', 'Google sign-in could not be completed');
    }

    if (transaction.userId) {
      await this.link(transaction.userId, profile.sub, email, input.requestId);
      return this.success('linked');
    }

    return this.signIn(
      profile.sub,
      email,
      emailNormalized,
      normalizeFullName(profile.name),
      input,
    );
  }

  private async link(
    userId: string,
    subject: string,
    email: string,
    requestId?: string | null,
  ): Promise<void> {
    const existing = await this.prisma.client.externalIdentity.findUnique({
      where: { provider_subject: { provider: 'google', subject } },
    });
    if (existing && existing.userId !== userId) {
      throw authError(409, 'ACCOUNT_EXISTS', 'This Google account is already linked');
    }
    if (existing) {
      return;
    }

    const current = await this.prisma.client.externalIdentity.findUnique({
      where: { userId_provider: { userId, provider: 'google' } },
    });
    if (current) {
      throw authError(409, 'ACCOUNT_EXISTS', 'Google is already linked to this account');
    }

    await this.prisma.client.externalIdentity.create({
      data: { userId, provider: 'google', subject, email },
    });
    await this.audit.record({
      action: 'auth.identity.linked',
      targetType: 'user',
      actorId: userId,
      targetId: userId,
      requestId,
      metadata: { provider: 'google' },
    });
  }

  private async signIn(
    subject: string,
    email: string,
    emailNormalized: string,
    fullName: string | null,
    input: {
      response: Response;
      userAgent: string | undefined;
      requestId?: string | null;
    },
  ): Promise<string> {
    const linked = await this.prisma.client.externalIdentity.findUnique({
      where: { provider_subject: { provider: 'google', subject } },
      include: { user: true },
    });
    if (linked) {
      return this.openSession(linked.user, input, 'authenticated');
    }

    const collision = await this.prisma.client.user.findUnique({
      where: { emailNormalized },
    });
    if (collision) {
      throw authError(
        409,
        'ACCOUNT_EXISTS',
        'Sign in and link Google from the existing account',
      );
    }

    const member = await this.prisma.client.role.findUnique({
      where: { key: 'MEMBER' },
    });
    if (!member) {
      throw authError(503, 'SERVICE_UNAVAILABLE', 'Service unavailable');
    }

    const user = await this.prisma.client.user.create({
      data: {
        email,
        emailNormalized,
        fullName,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        locale: 'en',
        roleGrants: { create: { roleId: member.id } },
        externalIdentities: {
          create: { provider: 'google', subject, email },
        },
      },
    });
    await this.audit.record({
      action: 'auth.identity.linked',
      targetType: 'user',
      actorId: user.id,
      targetId: user.id,
      requestId: input.requestId,
      metadata: { provider: 'google', created: true },
    });
    return this.openSession(user, input, 'authenticated');
  }

  private async openSession(
    user: {
      id: string;
      status: string;
      emailVerifiedAt: Date | null;
      authVersion: number;
      mfaCredential?: { id: string } | null;
    },
    input: {
      response: Response;
      userAgent: string | undefined;
      requestId?: string | null;
    },
    status: string,
  ): Promise<string> {
    if (user.status === 'SUSPENDED' || user.status === 'DELETED') {
      throw authError(403, 'ACCOUNT_UNAVAILABLE', 'This account cannot sign in');
    }
    if (user.status !== 'ACTIVE' || !user.emailVerifiedAt) {
      throw authError(403, 'EMAIL_NOT_VERIFIED', 'Verify the email address before signing in');
    }

    const full = await this.prisma.client.user.findUnique({
      where: { id: user.id },
      include: { mfaCredential: { select: { id: true } } },
    });
    if (!full) {
      throw authError(401, 'OAUTH_FAILED', 'Google sign-in could not be completed');
    }

    const profile = await loadAccessProfile(this.prisma.client, full.id);
    if (profile.privileged && full.mfaCredential) {
      const challengeId = await this.mfa.beginLogin(full.id);
      this.sessions.holdForMfa(input.response, challengeId);
      return this.success('mfa_required');
    }

    await this.sessions.issue({
      userId: full.id,
      authVersion: full.authVersion,
      privileged: profile.privileged,
      mfaVerified: false,
      response: input.response,
      userAgent: input.userAgent,
      requestId: input.requestId,
    });
    return this.success(
      profile.privileged ? 'mfa_enrollment_required' : status,
    );
  }

  private requireEnabled(): GoogleConfig {
    if (
      !this.config.googleAuthEnabled ||
      !this.config.googleClientId ||
      !this.config.googleClientSecret ||
      !this.config.googleRedirectUri
    ) {
      throw authError(404, 'FEATURE_DISABLED', 'Google sign-in is not enabled');
    }

    return {
      clientId: this.config.googleClientId,
      clientSecret: this.config.googleClientSecret,
      redirectUri: this.config.googleRedirectUri,
    };
  }

  private success(status: string): string {
    const url = new URL('/', this.config.webOrigin);
    url.searchParams.set('status', status);
    return url.toString();
  }

  private failure(code: string): string {
    const url = new URL('/', this.config.webOrigin);
    url.searchParams.set('error', SAFE_ERRORS.has(code) ? code : 'OAUTH_FAILED');
    return url.toString();
  }

  private key(): Buffer {
    return Buffer.from(this.config.mfaEncryptionKey, 'base64');
  }
}

function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

function isDisabled(error: unknown): boolean {
  return errorCode(error) === 'FEATURE_DISABLED';
}

function errorCode(error: unknown): string {
  if (error instanceof HttpException) {
    const body = error.getResponse();
    if (typeof body === 'object' && body && 'code' in body && typeof body.code === 'string') {
      return body.code;
    }
  }

  return 'OAUTH_FAILED';
}
