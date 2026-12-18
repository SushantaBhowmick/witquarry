export type ApiErrorBody = {
  code: string;
  message: string;
  requestId: string;
  fields?: Array<{ field: string; codes: string[] }>;
};

export type ApiSuccess<T> = {
  data: T;
  meta?: Record<string, string | number | boolean | null>;
};

export type ApiFailure = {
  error: ApiErrorBody;
};

export type PublicUser = {
  id: string;
  email: string;
  fullName: string | null;
  status: string;
  locale: string;
  emailVerifiedAt: string | null;
  roles: string[];
  permissions: string[];
  mfaEnrolled: boolean;
  mfaVerified: boolean;
};

export type LoginResult =
  | { status: 'authenticated' | 'mfa_enrollment_required'; user: PublicUser }
  | { status: 'mfa_required'; challengeId: string };

export type SessionRow = {
  id: string;
  current: boolean;
  deviceLabel: string;
  createdAt: string;
  lastActivityAt: string;
  absoluteExpiresAt: string;
  mfaVerified: boolean;
};
