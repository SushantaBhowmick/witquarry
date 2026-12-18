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

export type PageMeta = { page: number; pageSize: number; total: number };

export type Topic = {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  isActive: boolean;
  showInOnboarding: boolean;
  isDefault: boolean;
  displayOrder: number;
};

export type AdminTopic = Topic & {
  usage: { readers: number; authors: number };
  createdAt: string;
  updatedAt: string;
};

export type ReaderPreferences = {
  onboardingStatus: 'PENDING' | 'COMPLETED' | 'SKIPPED';
  personalizationEnabled: boolean;
  interests: Topic[];
  usingDefaults: boolean;
  effectiveTopics: Topic[];
  maxInterests: number;
};

export type AuthorStatus = 'DRAFT_ONLY' | 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';

export type AuthorProfile = {
  id: string;
  displayName: string;
  username: string;
  bio: string | null;
  status: AuthorStatus;
  onboardedAt: string;
  updatedAt: string;
  interests: Topic[];
};

export type AuthorOnboardingContext = {
  hasProfile: boolean;
  termsVersion: string;
  displayName: string;
  username: string;
  suggestedTopicIds: string[];
  suggestionSource: 'reading' | 'default';
};

export type UsernameCheck = {
  username: string;
  available: boolean;
  reason: 'invalid' | 'reserved' | 'taken' | null;
};

export type AdminAuthorRow = {
  id: string;
  displayName: string;
  username: string;
  status: AuthorStatus;
  onboardedAt: string;
  topicCount: number;
};

export type AdminAuthorDetail = {
  author: AuthorProfile;
  account: {
    id: string;
    email: string;
    fullName: string | null;
    status: string;
    roles: string[];
  };
  history: Array<{
    id: string;
    action: string;
    createdAt: string;
    actorName: string | null;
    bySelf: boolean;
    reason: string | null;
  }>;
};

export type SessionRow = {
  id: string;
  current: boolean;
  deviceLabel: string;
  createdAt: string;
  lastActivityAt: string;
  absoluteExpiresAt: string;
  mfaVerified: boolean;
};
