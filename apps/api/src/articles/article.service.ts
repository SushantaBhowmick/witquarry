import { Injectable } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import { AuditService } from '../auth/audit.service.js';
import type { AuthState } from '../auth/auth-state.js';
import { authError } from '../auth/http.js';
import { ResponseEnvelope } from '../common/response.js';
import { PrismaService } from '../database/prisma.service.js';
import { MediaService } from '../media/media.service.js';
import { mediaUrl } from '../media/media-url.js';
import { listPage } from '../taxonomy/taxonomy-query.js';
import {
  beforeDraftEdit,
  lockArticleLocale,
  publicationStatus,
  type PublicationStatus,
  type WorkflowState,
} from '../editorial/editorial-state.js';
import {
  ARTICLE_LOCALE,
  ARTICLE_MEDIA_PURPOSES,
  draftSnapshot,
  findOwnDraft,
  latestRevision,
  loadArticleDetail,
  lockOwnDraft,
  mediaIdsOf,
  notFound,
  requireSelectableTaxonomy,
  requireWritingAuthor,
  versionConflict,
  writeDraftAssociations,
  type ArticleDetail,
} from './article-access.js';
import { normalizeDraft, snapshotHash, type NormalizedDraft } from './article-draft.js';
import {
  ARTICLE_LIST_STATUSES,
  type ArticleContentType,
  type ArticleListQueryDto,
  type ArticleListStatus,
  type CreateArticleDto,
  type SaveDraftDto,
} from './dto.js';
import { readingMinutes, type RichTextDoc } from './rich-text.js';

export type ArticleSummary = {
  id: string;
  title: string;
  subtitle: string;
  contentType: ArticleContentType;
  coverUrl: string | null;
  wordCount: number;
  readingMinutes: number;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  workflowState: WorkflowState;
  publication: PublicationStatus;
  publishedAt: Date | null;
  hasUnpublishedChanges: boolean;
};

export type DraftSaveResult = {
  id: string;
  lockVersion: number;
  lastSaveId: string | null;
  slug: string | null;
  wordCount: number;
  readingMinutes: number;
  updatedAt: Date;
  changedSinceRevision: boolean;
};

export type ArticlePreview = {
  id: string;
  contentType: ArticleContentType;
  title: string;
  subtitle: string;
  authorName: string;
  cover: { url: string; alt: string; credit: string } | null;
  content: RichTextDoc;
  wordCount: number;
  readingMinutes: number;
  /** Public citation fields only; private notes are never part of a reading view. */
  sources: Array<{ title: string; url: string }>;
  lockVersion: number;
  updatedAt: Date;
  archived: boolean;
};

const LIST_ORDER: Record<string, Prisma.DraftWorkspaceOrderByWithRelationInput[]> = {
  updated: [{ updatedAt: 'desc' }, { localeId: 'asc' }],
  created: [{ locale: { article: { createdAt: 'desc' } } }, { localeId: 'asc' }],
  title: [{ title: 'asc' }, { localeId: 'asc' }],
};

@Injectable()
export class ArticleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
  ) {}

  async list(auth: AuthState, query: ArticleListQueryDto): Promise<ResponseEnvelope<ArticleSummary[]>> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    const { page, pageSize, search } = listPage({ q: query.q, page: query.page, pageSize: query.pageSize });
    const mine = (bucket: ArticleListStatus): Prisma.DraftWorkspaceWhereInput => ({
      locale: { AND: [{ locale: ARTICLE_LOCALE, article: { authorId: author.id } }, bucketFilter(bucket)] },
    });
    const where: Prisma.DraftWorkspaceWhereInput = {
      ...mine(query.status ?? 'all'),
      ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
    };
    const [total, counts, rows] = await Promise.all([
      this.prisma.client.draftWorkspace.count({ where }),
      Promise.all(ARTICLE_LIST_STATUSES.map((bucket) => this.prisma.client.draftWorkspace.count({ where: mine(bucket) }))),
      this.prisma.client.draftWorkspace.findMany({
        where,
        orderBy: LIST_ORDER[query.sort ?? 'updated'],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          title: true,
          subtitle: true,
          coverAssetId: true,
          wordCount: true,
          updatedAt: true,
          locale: {
            select: {
              workflowState: true,
              publishedRevisionId: true,
              firstPublishedAt: true,
              publishedAt: true,
              article: { select: { id: true, contentType: true, archivedAt: true, createdAt: true } },
            },
          },
        },
      }),
    ]);
    return new ResponseEnvelope(
      rows.map((row) => ({
        id: row.locale.article.id,
        title: row.title,
        subtitle: row.subtitle,
        contentType: row.locale.article.contentType,
        coverUrl: mediaUrl(row.coverAssetId),
        wordCount: row.wordCount,
        readingMinutes: readingMinutes(row.wordCount),
        archivedAt: row.locale.article.archivedAt,
        createdAt: row.locale.article.createdAt,
        updatedAt: row.updatedAt,
        workflowState: row.locale.workflowState,
        publication: publicationStatus(row.locale),
        publishedAt: row.locale.publishedAt,
        // Publishing never touches the draft, so a later draft save means the draft moved on.
        hasUnpublishedChanges:
          row.locale.publishedRevisionId !== null &&
          row.locale.publishedAt !== null &&
          row.updatedAt > row.locale.publishedAt,
      })),
      { page, pageSize, total, counts: Object.fromEntries(ARTICLE_LIST_STATUSES.map((bucket, i) => [bucket, counts[i]])) },
    );
  }

  async detail(auth: AuthState, id: string): Promise<ArticleDetail> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    const draft = await findOwnDraft(this.prisma.client, author.id, id);
    return loadArticleDetail(this.prisma.client, draft);
  }

  /** Creates the article with its first draft. Repeating a creation key returns the same article. */
  async create(auth: AuthState, input: CreateArticleDto, requestId?: string | null): Promise<ArticleDetail> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    const existing = await this.findByCreationKey(author.id, input.creationKey);
    if (existing) {
      return this.detail(auth, existing);
    }
    const next = normalizeDraft(input);
    const mediaIds = mediaIdsOf(next.coverAssetId, next.imageIds);

    let articleId: string;
    try {
      articleId = await this.prisma.client.$transaction(async (tx) => {
        await requireSelectableTaxonomy(tx, next, { categoryId: null, topicIds: [], tagIds: [] });
        await this.requireOwnMedia(tx, auth, mediaIds);
        const article = await tx.article.create({
          data: {
            authorId: author.id,
            contentType: next.contentType,
            primaryLocale: ARTICLE_LOCALE,
            creationKey: input.creationKey,
            locales: {
              create: {
                locale: ARTICLE_LOCALE,
                slug: next.slug,
                draft: { create: { ...draftColumns(next), lastSaveId: input.saveId } },
              },
            },
          },
          select: { id: true, locales: { select: { id: true } } },
        });
        await writeDraftAssociations(tx, article.locales[0].id, { ...next, mediaIds }, []);
        await this.updateCoverDetails(tx, auth, next);
        await this.audit.record(
          { action: 'article.created', targetType: 'article', actorId: auth.userId, targetId: article.id, requestId },
          tx,
        );
        return article.id;
      });
    } catch (error) {
      if (isUniqueViolation(error, 'creationKey')) {
        const raced = await this.findByCreationKey(author.id, input.creationKey);
        if (raced) {
          return this.detail(auth, raced);
        }
      }
      throw mapSlugConflict(error);
    }
    return this.detail(auth, articleId);
  }

  /**
   * Replaces the draft only when `lockVersion` still matches (compare-and-swap), so a
   * stale tab can never overwrite newer work. Autosaves never create revisions.
   */
  async save(auth: AuthState, id: string, input: SaveDraftDto, requestId?: string | null): Promise<DraftSaveResult> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    const next = normalizeDraft(input);
    const mediaIds = mediaIdsOf(next.coverAssetId, next.imageIds);

    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const current = await lockOwnDraft(tx, author.id, id, input.lockVersion);
        const snapshot = draftSnapshot(current);
        if (current.locale.firstPublishedAt && next.slug !== snapshot.slug) {
          throw authError(409, 'ARTICLE_SLUG_LOCKED', 'The URL slug cannot change after publication');
        }
        await beforeDraftEdit(tx, this.audit, current.locale, { actorId: auth.userId, articleId: id, requestId });
        await requireSelectableTaxonomy(tx, next, snapshot);
        const previousMediaIds = current.media.map((item) => item.assetId);
        await this.requireOwnMedia(tx, auth, mediaIds.filter((assetId) => !previousMediaIds.includes(assetId)));

        const swapped = await tx.draftWorkspace.updateMany({
          where: { localeId: current.localeId, lockVersion: input.lockVersion },
          data: { ...draftColumns(next), lockVersion: { increment: 1 }, lastSaveId: input.saveId },
        });
        if (swapped.count === 0) {
          throw versionConflict();
        }
        if (next.slug !== snapshot.slug) {
          await tx.articleLocale.update({ where: { id: current.localeId }, data: { slug: next.slug } });
        }
        // Always touched so the article's updatedAt tracks the latest draft change.
        await tx.article.update({ where: { id }, data: { contentType: next.contentType } });
        await writeDraftAssociations(tx, current.localeId, { ...next, mediaIds }, previousMediaIds);
        await this.updateCoverDetails(tx, auth, next);

        const saved = await tx.draftWorkspace.findUniqueOrThrow({
          where: { localeId: current.localeId },
          select: { lockVersion: true, lastSaveId: true, updatedAt: true },
        });
        const latest = await latestRevision(tx, current.localeId);
        return {
          id,
          ...saved,
          slug: next.slug,
          wordCount: next.wordCount,
          readingMinutes: readingMinutes(next.wordCount),
          changedSinceRevision: !latest || latest.contentHash !== snapshotHash(next),
        };
      });
    } catch (error) {
      throw mapSlugConflict(error);
    }
  }

  async setArchived(
    auth: AuthState,
    id: string,
    archived: boolean,
    requestId?: string | null,
  ): Promise<{ id: string; archivedAt: Date | null }> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    return this.prisma.client.$transaction(async (tx) => {
      const article = await tx.article.findFirst({
        where: { id, authorId: author.id },
        select: { archivedAt: true, locales: { where: { locale: ARTICLE_LOCALE }, select: { id: true } } },
      });
      if (!article || article.locales.length === 0) {
        throw notFound();
      }
      const localeId = article.locales[0].id;
      await lockArticleLocale(tx, localeId);
      if ((article.archivedAt !== null) === archived) {
        return { id, archivedAt: article.archivedAt };
      }
      if (archived) {
        const locale = await tx.articleLocale.findUniqueOrThrow({
          where: { id: localeId },
          select: { workflowState: true, publishedRevisionId: true },
        });
        if (locale.workflowState === 'IN_REVIEW' || locale.workflowState === 'APPROVED') {
          throw authError(409, 'ARTICLE_IN_REVIEW', 'Withdraw this article from review before archiving it');
        }
        if (locale.publishedRevisionId) {
          throw authError(409, 'ARTICLE_PUBLISHED', 'A published article must be unpublished before it can be archived');
        }
      }
      const updated = await tx.article.update({
        where: { id },
        data: { archivedAt: archived ? new Date() : null },
        select: { archivedAt: true },
      });
      await this.audit.record(
        {
          action: archived ? 'article.archived' : 'article.restored',
          targetType: 'article',
          actorId: auth.userId,
          targetId: id,
          requestId,
        },
        tx,
      );
      return { id, archivedAt: updated.archivedAt };
    });
  }

  /** The last saved draft in reading form, for the author only. */
  async preview(auth: AuthState, id: string): Promise<ArticlePreview> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    const draft = await findOwnDraft(this.prisma.client, author.id, id);
    return {
      id,
      contentType: draft.locale.article.contentType,
      title: draft.title,
      subtitle: draft.subtitle,
      authorName: author.displayName,
      cover: draft.coverAssetId
        ? {
            url: mediaUrl(draft.coverAssetId) as string,
            alt: draft.cover?.altText ?? '',
            credit: draft.cover?.credit ?? '',
          }
        : null,
      content: draft.content as unknown as RichTextDoc,
      wordCount: draft.wordCount,
      readingMinutes: readingMinutes(draft.wordCount),
      sources: draft.sources.map(({ title, url }) => ({ title, url })),
      lockVersion: draft.lockVersion,
      updatedAt: draft.updatedAt,
      archived: draft.locale.article.archivedAt !== null,
    };
  }

  private async findByCreationKey(authorId: string, creationKey: string): Promise<string | null> {
    const article = await this.prisma.client.article.findUnique({
      where: { authorId_creationKey: { authorId, creationKey } },
      select: { id: true },
    });
    return article?.id ?? null;
  }

  /** Newly referenced images must be the author's own, ready, article uploads. */
  private async requireOwnMedia(tx: Prisma.TransactionClient, auth: AuthState, ids: string[]): Promise<void> {
    // Sorted so concurrent saves lock assets in the same order.
    for (const id of [...ids].sort()) {
      await this.media.requireAttachable(tx, id, ARTICLE_MEDIA_PURPOSES, auth.userId);
    }
  }

  /** Alt text and credit describe the cover image itself, so they live on the asset. */
  private async updateCoverDetails(tx: Prisma.TransactionClient, auth: AuthState, next: NormalizedDraft): Promise<void> {
    if (next.coverAssetId) {
      await tx.mediaAsset.updateMany({
        where: { id: next.coverAssetId, ownerId: auth.userId },
        data: { altText: next.coverAlt || null, credit: next.coverCredit || null },
      });
    }
  }
}

/** Dashboard buckets. A published article with a new version in review appears in both. */
function bucketFilter(bucket: ArticleListStatus): Prisma.ArticleLocaleWhereInput {
  const active = { article: { archivedAt: null } };
  switch (bucket) {
    case 'all':
      return active;
    case 'archived':
      return { article: { archivedAt: { not: null } } };
    case 'draft':
      return { ...active, workflowState: 'DRAFT', firstPublishedAt: null };
    case 'in_review':
      return { ...active, workflowState: 'IN_REVIEW' };
    case 'changes_requested':
      return { ...active, workflowState: 'CHANGES_REQUESTED' };
    case 'approved':
      return { ...active, workflowState: 'APPROVED' };
    case 'rejected':
      return { ...active, workflowState: 'REJECTED' };
    case 'published':
      return { ...active, publishedRevisionId: { not: null } };
    case 'unpublished':
      return { ...active, publishedRevisionId: null, firstPublishedAt: { not: null } };
  }
}

function draftColumns(next: NormalizedDraft) {
  return {
    title: next.title,
    subtitle: next.subtitle,
    content: next.content as unknown as Prisma.InputJsonValue,
    coverAssetId: next.coverAssetId,
    categoryId: next.categoryId,
    seoTitle: next.seoTitle,
    seoDescription: next.seoDescription,
    wordCount: next.wordCount,
  };
}

function isUniqueViolation(error: unknown, field: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes(field)
  );
}

function mapSlugConflict(error: unknown): unknown {
  if (isUniqueViolation(error, 'slug')) {
    return authError(409, 'ARTICLE_SLUG_TAKEN', 'Another article already uses this URL slug');
  }
  return error;
}
