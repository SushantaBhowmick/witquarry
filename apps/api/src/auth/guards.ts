import { CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AppConfigService } from '../config/app-config.service.js';
import { verifyAccessToken } from './access-token.js';
import {
  IS_PUBLIC,
  MFA_ENROLLMENT_ROUTE,
  MULTIPART_UPLOAD,
  ORIGIN_ONLY,
  REQUIRED_PERMISSIONS,
  type AuthRequest,
} from './auth-state.js';
import { SENSITIVE_PERMISSIONS, hasRecentReauth } from './catalog.js';
import { ACCESS_COOKIE, readCookie, REFRESH_COOKIE } from './cookies.js';
import { authError, unauthorized } from './http.js';
import { CatalogService } from './catalog.service.js';
import { SessionService } from './session.service.js';

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: AppConfigService,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const token = readCookie(request, ACCESS_COOKIE);

    if (token) {
      let claims: { sub: string; sid: string };
      try {
        claims = await verifyAccessToken({
          token,
          secret: this.config.jwtSecret,
          issuer: this.config.jwtIssuer,
          audience: this.config.jwtAudience,
        });
      } catch {
        if (isPublic) {
          return true;
        }
        throw unauthorized();
      }

      const auth = await this.sessions.authenticate({
        userId: claims.sub,
        sessionId: claims.sid,
      });
      if (!auth) {
        if (isPublic) {
          return true;
        }
        throw unauthorized();
      }
      request.auth = auth;
    } else if (!isPublic) {
      throw unauthorized();
    }

    if (
      !isPublic &&
      request.auth?.privileged &&
      !request.auth.mfaVerified &&
      !this.reflector.getAllAndOverride<boolean>(MFA_ENROLLMENT_ROUTE, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      throw authError(
        403,
        request.auth.mfaEnrolled ? 'MFA_REQUIRED' : 'MFA_ENROLLMENT_REQUIRED',
        request.auth.mfaEnrolled
          ? 'MFA is required'
          : 'Enroll MFA before using privileged access',
      );
    }

    return true;
  }
}

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly catalog: CatalogService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required =
      this.reflector.getAllAndOverride<string[]>(REQUIRED_PERMISSIONS, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    if (required.length === 0) {
      return true;
    }

    await this.catalog.ensureReady();

    const request = context.switchToHttp().getRequest<AuthRequest>();
    if (!request.auth) {
      throw unauthorized();
    }

    if (request.auth.privileged && !request.auth.mfaVerified) {
      throw authError(403, 'MFA_REQUIRED', 'MFA is required');
    }

    if (required.some((permission) => !request.auth?.permissions.has(permission))) {
      throw authError(403, 'FORBIDDEN', 'You do not have permission to do that');
    }

    if (
      required.some((permission) => SENSITIVE_PERMISSIONS.has(permission)) &&
      !hasRecentReauth(request.auth.reauthenticatedAt)
    ) {
      throw authError(
        403,
        'REAUTHENTICATION_REQUIRED',
        'Sign in again before this change',
      );
    }

    return true;
  }
}

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: AppConfigService,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const method = request.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }

    assertTrustedOrigin(request, this.config.webOrigin);
    const multipart = this.reflector.getAllAndOverride<boolean>(MULTIPART_UPLOAD, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (multipart) {
      assertMultipart(request);
    } else {
      assertJson(request);
    }
    const originOnly = this.reflector.getAllAndOverride<boolean>(ORIGIN_ONLY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (originOnly) {
      return true;
    }

    const token = request.header('x-csrf-token');
    if (!token) {
      throw authError(403, 'CSRF_INVALID', 'CSRF token was rejected');
    }

    if (request.auth) {
      await this.sessions.assertCsrf(request.auth.sessionId, token);
      return true;
    }

    await this.sessions.assertCsrf(
      (
        await this.sessions.requireLiveRefresh(readCookie(request, REFRESH_COOKIE))
      ).sessionId,
      token,
    );
    return true;
  }
}

function assertTrustedOrigin(request: Request, webOrigin: string): void {
  const origin = request.header('origin');
  if (origin) {
    if (origin !== webOrigin) {
      throw authError(403, 'ORIGIN_REJECTED', 'Request origin is not allowed');
    }
    return;
  }

  const referer = request.header('referer');
  if (referer) {
    try {
      if (new URL(referer).origin === webOrigin) {
        return;
      }
    } catch {
      // The referrer is not a URL.
    }
  }

  throw authError(403, 'ORIGIN_REJECTED', 'Request origin is not allowed');
}

function assertMultipart(request: Request): void {
  const type = request.header('content-type')?.toLowerCase() ?? '';
  if (!type.startsWith('multipart/form-data')) {
    throw authError(415, 'UNSUPPORTED_MEDIA', 'Content-Type must be multipart/form-data');
  }
}

function assertJson(request: Request): void {
  const type = request.header('content-type');
  const method = request.method.toUpperCase();
  if (!type) {
    if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
      throw authError(
        415,
        'UNSUPPORTED_MEDIA',
        'Content-Type must be application/json',
      );
    }
    return;
  }

  if (!type.toLowerCase().startsWith('application/json')) {
    throw authError(
      415,
      'UNSUPPORTED_MEDIA',
      'Content-Type must be application/json',
    );
  }
}
