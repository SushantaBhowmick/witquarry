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
  avatarUrl: string | null;
};

export type MediaPurpose =
  | 'USER_AVATAR'
  | 'AUTHOR_AVATAR'
  | 'CATEGORY_IMAGE'
  | 'ARTICLE_COVER'
  | 'ARTICLE_IMAGE';

export type UploadedMedia = {
  id: string;
  url: string;
  purpose: MediaPurpose;
  width: number;
  height: number;
};

export type Category = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  isActive: boolean;
  displayOrder: number;
  imageUrl: string | null;
  updatedAt: string;
};

export type CategoryDetail = {
  category: Category;
  history: Array<{
    id: string;
    action: string;
    createdAt: string;
    actorName: string | null;
    /** Comma-separated field names. */
    fields: string | null;
  }>;
};

export type Tag = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  updatedAt: string;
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
  avatarUrl: string | null;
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
  avatarUrl: string | null;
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

export const ARTICLE_CONTENT_TYPES = ['ARTICLE', 'TUTORIAL', 'GUIDE', 'EXPLAINER', 'REVIEW'] as const;
export type ArticleContentType = (typeof ARTICLE_CONTENT_TYPES)[number];

/** Structured rich-text JSON as stored by the API (a validated Tiptap document). */
export type RichTextNode = {
  type: string;
  attrs?: Record<string, string | number>;
  content?: RichTextNode[];
  text?: string;
  marks?: Array<{ type: string; attrs?: Record<string, string> }>;
};

export type TaxonomyRef = { id: string; name: string; isActive: boolean };
export type TaxonomyOption = { id: string; name: string };
export type ArticleSource = { title: string; url: string; notes: string };

export type ArticleSummary = {
  id: string;
  title: string;
  subtitle: string;
  contentType: ArticleContentType;
  coverUrl: string | null;
  wordCount: number;
  readingMinutes: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ArticleListMeta = PageMeta & { drafts: number; archived: number };

export type RevisionSummary = {
  id: string;
  version: number;
  title: string;
  wordCount: number;
  createdAt: string;
};

export type RevisionCheckpoint = {
  created: boolean;
  revision: RevisionSummary;
  pruned: number[];
  limit: number;
};

export type ArticleDetail = {
  id: string;
  contentType: ArticleContentType;
  locale: string;
  archivedAt: string | null;
  createdAt: string;
  draft: {
    title: string;
    subtitle: string;
    slug: string | null;
    content: RichTextNode;
    coverAssetId: string | null;
    coverUrl: string | null;
    coverAlt: string;
    coverCredit: string;
    categoryId: string | null;
    topicIds: string[];
    tagIds: string[];
    seoTitle: string;
    seoDescription: string;
    sources: ArticleSource[];
    wordCount: number;
    readingMinutes: number;
    lockVersion: number;
    lastSaveId: string | null;
    updatedAt: string;
  };
  taxonomy: { category: TaxonomyRef | null; topics: TaxonomyRef[]; tags: TaxonomyRef[] };
  latestRevision: { id: string; version: number; createdAt: string } | null;
  changedSinceRevision: boolean;
};

export type DraftSaveResult = {
  id: string;
  lockVersion: number;
  lastSaveId: string | null;
  slug: string | null;
  wordCount: number;
  readingMinutes: number;
  updatedAt: string;
  changedSinceRevision: boolean;
};

export type RevisionDetail = RevisionSummary & {
  contentType: ArticleContentType;
  subtitle: string;
  slug: string | null;
  content: RichTextNode;
  coverUrl: string | null;
  readingMinutes: number;
  seoTitle: string;
  seoDescription: string;
  sources: ArticleSource[];
  category: string | null;
  topics: string[];
  tags: string[];
};

export type ArticlePreview = {
  id: string;
  contentType: ArticleContentType;
  title: string;
  subtitle: string;
  authorName: string;
  cover: { url: string; alt: string; credit: string } | null;
  content: RichTextNode;
  wordCount: number;
  readingMinutes: number;
  sources: Array<{ title: string; url: string }>;
  lockVersion: number;
  updatedAt: string;
  archived: boolean;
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
