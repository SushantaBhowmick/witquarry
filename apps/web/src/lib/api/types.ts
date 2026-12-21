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

export type PageMeta = {
  page: number;
  pageSize: number;
  total: number;
  searchReceipt?: string | null;
  activeCount?: number;
  inactiveCount?: number;
  dictionaryTotal?: number;
};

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
  workflowState: WorkflowState;
  publication: PublicationStatus;
  publishedAt: string | null;
  hasUnpublishedChanges: boolean;
};

export const ARTICLE_BUCKETS = [
  'all',
  'draft',
  'in_review',
  'changes_requested',
  'approved',
  'rejected',
  'published',
  'unpublished',
  'archived',
] as const;
export type ArticleBucket = (typeof ARTICLE_BUCKETS)[number];

export type ArticleListMeta = PageMeta & { counts: Record<ArticleBucket, number> };

export type RevisionSummary = {
  id: string;
  version: number;
  title: string;
  wordCount: number;
  createdAt: string;
  /** Submitted or published versions are kept permanently. */
  kept?: boolean;
};

// ─── Editorial review & publishing ─────────────────────────────────────

export type WorkflowState = 'DRAFT' | 'IN_REVIEW' | 'CHANGES_REQUESTED' | 'APPROVED' | 'REJECTED';
export const SUBMISSION_STATUSES = [
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'REJECTED',
  'APPROVED',
  'PUBLISHED',
  'WITHDRAWN',
  'SUPERSEDED',
] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
export type DecisionKind = 'CHANGES_REQUESTED' | 'APPROVED' | 'REJECTED';
export type PublicationStatus = 'NOT_PUBLISHED' | 'PUBLISHED' | 'UNPUBLISHED';
export type FieldProblem = { field: string; codes: string[] };

export type EditorialSummary = {
  state: WorkflowState;
  submission: {
    id: string;
    number: number;
    status: SubmissionStatus;
    version: number;
    submittedAt: string;
    resolvedAt: string | null;
    decision: { kind: DecisionKind; feedback: string; createdAt: string } | null;
  } | null;
  publication: {
    status: PublicationStatus;
    firstPublishedAt: string | null;
    publishedAt: string | null;
    publishedVersion: number | null;
    slugLocked: boolean;
    hasUnpublishedChanges: boolean;
  };
};

export type SubmissionReadiness = {
  ready: boolean;
  problems: FieldProblem[];
  rules: { titleMin: number; subtitleMin: number; minWords: number; minTopics: number; minSources: number };
};

export type AuthorEditorialHistory = {
  submissions: Array<{
    id: string;
    number: number;
    status: SubmissionStatus;
    version: number;
    submittedAt: string;
    resolvedAt: string | null;
    decision: { kind: DecisionKind; feedback: string; createdAt: string } | null;
  }>;
  publications: Array<{ id: string; action: 'PUBLISHED' | 'UNPUBLISHED'; version: number; reason: string; createdAt: string }>;
};

export type QueueAuthor = { id: string; displayName: string; username: string; avatarUrl: string | null };

export type EditorialQueueRow = {
  id: string;
  number: number;
  status: SubmissionStatus;
  submittedAt: string;
  resolvedAt: string | null;
  articleId: string;
  revisionId: string;
  version: number;
  title: string;
  wordCount: number;
  category: string | null;
  author: QueueAuthor;
  publication: PublicationStatus;
  decidedAt: string | null;
};

export type QueueStatusFilter = 'active' | 'all' | SubmissionStatus;
export type EditorialQueueMeta = PageMeta & { counts: Record<QueueStatusFilter, number> };

export type StaffDecision = {
  kind: DecisionKind;
  feedback: string;
  internalNote: string;
  selfApproval: boolean;
  selfApprovalReason: string | null;
  reviewerName: string | null;
  createdAt: string;
};

export type TaxonomyItem = { id: string; slug: string; name: string; isActive: boolean };

export type SubmissionHistoryItem = {
  id: string;
  number: number;
  status: SubmissionStatus;
  version: number;
  submittedAt: string;
  resolvedAt: string | null;
  decision: StaffDecision | null;
};

export type PublicationHistoryItem = {
  id: string;
  action: 'PUBLISHED' | 'UNPUBLISHED';
  version: number;
  reason: string;
  actorName: string | null;
  createdAt: string;
};

export type SubmissionDetail = {
  id: string;
  number: number;
  status: SubmissionStatus;
  submittedAt: string;
  resolvedAt: string | null;
  ownArticle: boolean;
  article: {
    id: string;
    contentType: ArticleContentType;
    workflowState: WorkflowState;
    slug: string | null;
    publication: PublicationStatus;
    publishedVersion: number | null;
    publishedRevisionId: string | null;
    firstPublishedAt: string | null;
    publishedAt: string | null;
  };
  author: QueueAuthor & { status: string };
  revision: {
    id: string;
    version: number;
    createdAt: string;
    title: string;
    subtitle: string;
    slug: string | null;
    content: RichTextNode;
    cover: { url: string; alt: string; credit: string } | null;
    category: TaxonomyItem | null;
    topics: TaxonomyItem[];
    tags: TaxonomyItem[];
    seoTitle: string;
    seoDescription: string;
    sources: ArticleSource[];
    wordCount: number;
    readingMinutes: number;
  };
  publishProblems: FieldProblem[];
  decision: StaffDecision | null;
  submissions: SubmissionHistoryItem[];
  publications: PublicationHistoryItem[];
};

export type EditorialHistory = {
  articleId: string;
  submissions: SubmissionHistoryItem[];
  publications: PublicationHistoryItem[];
  events: Array<{ id: string; action: string; actorName: string | null; createdAt: string }>;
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
  editorial: EditorialSummary;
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
  coverAlt: string;
  coverCredit: string;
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
