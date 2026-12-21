import type { Prisma } from '@witquarry/database';
import type { AuthState } from '../auth/auth-state.js';
import type { DbClient } from '../auth/catalog.js';
import { authError } from '../auth/http.js';
import { mediaUrl } from '../media/media-url.js';
import { loadEditorialSummary, lockArticleLocale, type EditorialSummary } from '../editorial/editorial-state.js';
import { DEFAULT_CONTENT_LOCALE } from '../topics/catalog.js';
import { toTopicView } from '../topics/topic.service.js';
import {
  sameSnapshot,
  snapshotFingerprint,
  type DraftSnapshot,
  type DraftSource,
  type SnapshotFingerprint,
} from './article-draft.js';
import type { ArticleContentType } from './dto.js';
import { readingMinutes, type RichTextDoc } from './rich-text.js';

/** English is the only enabled content language for now. */
export const ARTICLE_LOCALE = DEFAULT_CONTENT_LOCALE;
export const ARTICLE_MEDIA_PURPOSES = ['ARTICLE_COVER', 'ARTICLE_IMAGE'] as const;

const WRITING_STATUSES = new Set(['DRAFT_ONLY', 'ACTIVE']);

export type WritingAuthor = { id: string; displayName: string };

/** The caller's own author profile when it may write. Identity always comes from the session. */
export async function requireWritingAuthor(db: DbClient, auth: AuthState): Promise<WritingAuthor> {
  const author = await db.authorProfile.findUnique({
    where: { userId: auth.userId },
    select: { id: true, displayName: true, status: true },
  });
  if (!author) {
    throw authError(403, 'AUTHOR_PROFILE_REQUIRED', 'Create your author profile first');
  }
  if (!WRITING_STATUSES.has(author.status)) {
    throw authError(
      403,
      author.status === 'SUSPENDED' ? 'AUTHOR_SUSPENDED' : 'AUTHOR_NOT_EDITABLE',
      'This author profile cannot write right now',
    );
  }
  return { id: author.id, displayName: author.displayName };
}

export const DRAFT_INCLUDE = {
  locale: {
    select: {
      id: true,
      slug: true,
      locale: true,
      workflowState: true,
      publishedRevisionId: true,
      firstPublishedAt: true,
      publishedAt: true,
      article: {
        select: { id: true, contentType: true, archivedAt: true, createdAt: true },
      },
    },
  },
  category: { include: { translations: { where: { locale: ARTICLE_LOCALE } } } },
  topics: { select: { topic: { include: { translations: true } } } },
  tags: { select: { tag: { select: { id: true, name: true, isActive: true } } } },
  sources: { orderBy: { position: 'asc' }, select: { title: true, url: true, notes: true } },
  media: { select: { assetId: true } },
} as const satisfies Prisma.DraftWorkspaceInclude;

export type DraftRow = Prisma.DraftWorkspaceGetPayload<{ include: typeof DRAFT_INCLUDE }>;

/** Another author's draft is indistinguishable from a missing one. */
export async function findOwnDraft(db: DbClient, authorId: string, articleId: string): Promise<DraftRow> {
  const draft = await db.draftWorkspace.findFirst({
    where: { locale: { locale: ARTICLE_LOCALE, articleId, article: { authorId } } },
  });
  if (!draft) {
    throw notFound();
  }
  // Load relations one at a time so a transaction client never runs overlapping queries.
  const locale = await db.articleLocale.findUniqueOrThrow({
    where: { id: draft.localeId },
    select: DRAFT_INCLUDE.locale.select,
  });
  const category = draft.categoryId
    ? await db.category.findUnique({
        where: { id: draft.categoryId },
        include: DRAFT_INCLUDE.category.include,
      })
    : null;
  const topics = await db.articleDraftTopic.findMany({
    where: { localeId: draft.localeId },
    select: DRAFT_INCLUDE.topics.select,
  });
  const tags = await db.articleDraftTag.findMany({
    where: { localeId: draft.localeId },
    select: DRAFT_INCLUDE.tags.select,
  });
  const sources = await db.articleSource.findMany({
    where: { draftId: draft.localeId },
    orderBy: DRAFT_INCLUDE.sources.orderBy,
    select: DRAFT_INCLUDE.sources.select,
  });
  const media = await db.articleDraftMedia.findMany({
    where: { localeId: draft.localeId },
    select: DRAFT_INCLUDE.media.select,
  });
  return { ...draft, locale, category, topics, tags, sources, media };
}

/** Row-locks the draft so saves, checkpoints, restores and editorial actions see a stable state. */
export async function lockOwnDraft(
  tx: Prisma.TransactionClient,
  authorId: string,
  articleId: string,
  expectedVersion: number,
): Promise<DraftRow> {
  const locale = await tx.articleLocale.findFirst({
    where: { articleId, locale: ARTICLE_LOCALE, article: { authorId } },
    select: { id: true },
  });
  if (!locale) {
    throw notFound();
  }
  await lockArticleLocale(tx, locale.id);
  const draft = await findOwnDraft(tx, authorId, articleId);
  assertWritable(draft);
  if (draft.lockVersion !== expectedVersion) {
    throw versionConflict();
  }
  return draft;
}

export function assertWritable(draft: DraftRow): void {
  if (draft.locale.article.archivedAt) {
    throw authError(409, 'ARTICLE_ARCHIVED', 'Restore this article before editing it');
  }
}

export function versionConflict() {
  return authError(409, 'DRAFT_VERSION_CONFLICT', 'This draft was changed in another tab or device');
}

export function notFound() {
  return authError(404, 'NOT_FOUND', 'The requested resource was not found');
}

export function draftSnapshot(draft: DraftRow): DraftSnapshot {
  return {
    contentType: draft.locale.article.contentType,
    title: draft.title,
    subtitle: draft.subtitle,
    slug: draft.locale.slug,
    content: draft.content as unknown as RichTextDoc,
    coverAssetId: draft.coverAssetId,
    coverAlt: draft.coverAlt,
    coverCredit: draft.coverCredit,
    categoryId: draft.categoryId,
    topicIds: draft.topics.map((item) => item.topic.id),
    tagIds: draft.tags.map((item) => item.tag.id),
    seoTitle: draft.seoTitle,
    seoDescription: draft.seoDescription,
    sources: draft.sources,
  };
}

export const FINGERPRINT_SELECT = { contentHash: true, coverAlt: true, coverCredit: true } as const;

export type LatestRevision = { id: string; version: number; createdAt: Date } & SnapshotFingerprint;

export function latestRevision(db: DbClient, localeId: string): Promise<LatestRevision | null> {
  return db.articleRevision.findFirst({
    where: { localeId },
    orderBy: { version: 'desc' },
    select: { id: true, version: true, createdAt: true, ...FINGERPRINT_SELECT },
  });
}

/** A taxonomy item as attached to a draft; inactive ones are kept but flagged. */
export type TaxonomyRef = { id: string; name: string; isActive: boolean };

export type ArticleDetail = {
  id: string;
  contentType: ArticleContentType;
  locale: string;
  archivedAt: Date | null;
  createdAt: Date;
  draft: {
    title: string;
    subtitle: string;
    slug: string | null;
    content: RichTextDoc;
    coverAssetId: string | null;
    coverUrl: string | null;
    coverAlt: string;
    coverCredit: string;
    categoryId: string | null;
    topicIds: string[];
    tagIds: string[];
    seoTitle: string;
    seoDescription: string;
    sources: DraftSource[];
    wordCount: number;
    readingMinutes: number;
    lockVersion: number;
    lastSaveId: string | null;
    updatedAt: Date;
  };
  taxonomy: { category: TaxonomyRef | null; topics: TaxonomyRef[]; tags: TaxonomyRef[] };
  latestRevision: { id: string; version: number; createdAt: Date } | null;
  /** True when the saved draft differs from the newest saved version. */
  changedSinceRevision: boolean;
  editorial: EditorialSummary;
};

export async function loadArticleDetail(db: DbClient, draft: DraftRow): Promise<ArticleDetail> {
  // Sequential: this helper is also safe if a caller ever passes a transaction client.
  const latest = await latestRevision(db, draft.localeId);
  const editorial = await loadEditorialSummary(db, draft.locale, snapshotFingerprint(draftSnapshot(draft)));
  return toArticleDetail(draft, latest, editorial);
}

function toArticleDetail(draft: DraftRow, latest: LatestRevision | null, editorial: EditorialSummary): ArticleDetail {
  const snapshot = draftSnapshot(draft);
  const { contentType, ...fields } = snapshot;
  const category = draft.category;
  return {
    id: draft.locale.article.id,
    contentType,
    locale: draft.locale.locale,
    archivedAt: draft.locale.article.archivedAt,
    createdAt: draft.locale.article.createdAt,
    draft: {
      ...fields,
      coverUrl: mediaUrl(draft.coverAssetId),
      wordCount: draft.wordCount,
      readingMinutes: readingMinutes(draft.wordCount),
      lockVersion: draft.lockVersion,
      lastSaveId: draft.lastSaveId,
      updatedAt: draft.updatedAt,
    },
    taxonomy: {
      category: category
        ? { id: category.id, name: category.translations[0]?.name ?? category.slug, isActive: category.isActive }
        : null,
      topics: draft.topics.map(({ topic }) => {
        const view = toTopicView(topic, ARTICLE_LOCALE);
        return { id: view.id, name: view.name, isActive: view.isActive };
      }),
      tags: draft.tags.map(({ tag }) => tag),
    },
    latestRevision: latest ? { id: latest.id, version: latest.version, createdAt: latest.createdAt } : null,
    changedSinceRevision: !latest || !sameSnapshot(latest, snapshotFingerprint(snapshot)),
    editorial,
  };
}

/** Selections already on the draft stay valid after an item is disabled; new ones must be active. */
export async function requireSelectableTaxonomy(
  tx: Prisma.TransactionClient,
  next: { categoryId: string | null; topicIds: string[]; tagIds: string[] },
  current: { categoryId: string | null; topicIds: string[]; tagIds: string[] },
): Promise<void> {
  if (next.categoryId && next.categoryId !== current.categoryId) {
    const found = await tx.category.count({ where: { id: next.categoryId, isActive: true } });
    if (found === 0) {
      throw authError(400, 'CATEGORY_UNAVAILABLE', 'This category is not available');
    }
  }
  const topics = next.topicIds.filter((id) => !current.topicIds.includes(id));
  if (topics.length > 0 && (await tx.topic.count({ where: { id: { in: topics }, isActive: true } })) !== topics.length) {
    throw authError(400, 'TOPIC_UNAVAILABLE', 'One or more topics are not available');
  }
  const tags = next.tagIds.filter((id) => !current.tagIds.includes(id));
  if (tags.length > 0 && (await tx.tag.count({ where: { id: { in: tags }, isActive: true } })) !== tags.length) {
    throw authError(400, 'TAG_UNAVAILABLE', 'One or more tags are not available');
  }
}

/**
 * Replaces the draft's taxonomy, sources and media references. Images no longer used get a
 * fresh timestamp so orphan cleanup waits a full grace period (undo stays possible).
 */
export async function writeDraftAssociations(
  tx: Prisma.TransactionClient,
  localeId: string,
  next: { topicIds: string[]; tagIds: string[]; sources: DraftSource[]; mediaIds: string[] },
  previousMediaIds: string[],
): Promise<void> {
  await tx.articleDraftTopic.deleteMany({ where: { localeId, topicId: { notIn: next.topicIds } } });
  await tx.articleDraftTopic.createMany({
    data: next.topicIds.map((topicId) => ({ localeId, topicId })),
    skipDuplicates: true,
  });
  await tx.articleDraftTag.deleteMany({ where: { localeId, tagId: { notIn: next.tagIds } } });
  await tx.articleDraftTag.createMany({
    data: next.tagIds.map((tagId) => ({ localeId, tagId })),
    skipDuplicates: true,
  });
  await tx.articleSource.deleteMany({ where: { draftId: localeId } });
  await tx.articleSource.createMany({
    data: next.sources.map((source, position) => ({ ...source, draftId: localeId, position })),
  });

  const removed = previousMediaIds.filter((id) => !next.mediaIds.includes(id));
  await tx.articleDraftMedia.deleteMany({ where: { localeId, assetId: { notIn: next.mediaIds } } });
  await tx.articleDraftMedia.createMany({
    data: next.mediaIds.map((assetId) => ({ localeId, assetId })),
    skipDuplicates: true,
  });
  await touchAssets(tx, removed);
}

export async function touchAssets(tx: Prisma.TransactionClient, ids: string[]): Promise<void> {
  if (ids.length > 0) {
    await tx.mediaAsset.updateMany({ where: { id: { in: ids } }, data: { updatedAt: new Date() } });
  }
}

/** Cover first, then inline images, without duplicates. */
export function mediaIdsOf(coverAssetId: string | null, imageIds: string[]): string[] {
  return [...new Set([...(coverAssetId ? [coverAssetId] : []), ...imageIds])];
}
