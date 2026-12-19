import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import { unauthorized } from './http.js';

export const IS_PUBLIC = 'auth:public';
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const REQUIRED_PERMISSIONS = 'auth:permissions';
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);

export const MFA_ENROLLMENT_ROUTE = 'auth:mfa-enrollment';
export const MfaEnrollmentRoute = () => SetMetadata(MFA_ENROLLMENT_ROUTE, true);

export const ORIGIN_ONLY = 'auth:origin-only';
export const OriginOnly = () => SetMetadata(ORIGIN_ONLY, true);

/** Accepts multipart/form-data instead of JSON. Origin and CSRF checks still apply. */
export const MULTIPART_UPLOAD = 'auth:multipart-upload';
export const MultipartUpload = () => SetMetadata(MULTIPART_UPLOAD, true);

export type AuthState = {
  userId: string;
  sessionId: string;
  authVersion: number;
  email: string;
  fullName: string | null;
  status: string;
  locale: string;
  emailVerifiedAt: Date | null;
  avatarAssetId: string | null;
  roles: string[];
  permissions: Set<string>;
  mfaEnrolled: boolean;
  mfaVerified: boolean;
  privileged: boolean;
  reauthenticatedAt: Date | null;
};

export type AuthRequest = Request & {
  requestId?: string;
  auth?: AuthState;
};

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthState => {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    if (!request.auth) {
      throw unauthorized();
    }

    return request.auth;
  },
);
