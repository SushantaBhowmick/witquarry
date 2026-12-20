import { Injectable } from '@nestjs/common';
import type { Prisma } from '@witquarry/database';
import { AuditService } from '../auth/audit.service.js';
import type { AuthState } from '../auth/auth-state.js';
import { ResponseEnvelope } from '../common/response.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { mediaUrl } from '../media/media-url.js';
import { toTopicView } from '../topics/topic.service.js';
import { beforeDraftEdit } from '../editorial/editorial-state.js';
import {
  ARTICLE_LOCALE,
  draftSnapshot,
  FINGERPRINT_SELECT,
  findOwnDraft,
  loadArticleDetail,
  lockOwnDraft,
  notFound,
  requireWritingAuthor,
  touchAssets,
  writeDraftAssociations,
  type ArticleDetail,
  type DraftRow,
} from './article-access.js';
import { sameSnapshot, snapshotFingerprint, type DraftSource } from './article-draft.js';
import type { ArticleContentType } from './dto.js';
import { readingMinutes, type RichTextDoc } from './rich-text.js';

export type RevisionSummary = {
  id: string;
  version: number;
  title: string;
  wordCount: number;
  createdAt: Date;
};

export type RevisionDetail = RevisionSummary & {
  contentType: ArticleContentType;
  subtitle: string;
  slug: string | null;
  content: RichTextDoc;
  coverUrl: string | null;
  coverAlt: string;
  coverCredit: string;
  readingMinutes: number;
  seoTitle: string;
  seoDescription: string;
  sources: DraftSource[];
  category: string | null;
  topics: string[];
  tags: string[];
};

const SUMMARY = { id: true, version: true, title: true, wordCount: true, createdAt: true } as const;

export type Checkpoint = { created: boolean; revision: RevisionSummary; pruned: number[] };

/** Revisions that editorial history or the live article depend on are never pruned. */
const UNREFERENCED = {
  submissions: { none: {} },
  publications: { none: {} },
  publishedLocale: { is: null },
} as const satisfies Prisma.ArticleRevisionWhereInput;

/**
 * Immutable checkpoints of a draft. Retention counts only checkpoints that no submission or
 * publication references, so editorial history never pushes out an author's save points.
 */
@Injectable()
export class ArticleRevisionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  async list(auth: AuthState, articleId: string): Promise<ResponseEnvelope<Array<RevisionSummary & { kept: boolean }>>> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    const draft = await findOwnDraft(this.prisma.client, author.id, articleId);
    const revisions = await this.prisma.client.articleRevision.findMany({
      where: { localeId: draft.localeId },
      orderBy: { version: 'desc' },
      select: {
        ...SUMMARY,
        _count: { select: { submissions: true, publications: true } },
        publishedLocale: { select: { id: true } },
      },
    });
    return new ResponseEnvelope(
      revisions.map(({ _count, publishedLocale, ...revision }) => ({
        ...revision,
        // Submitted or published versions are kept permanently and do not count toward the limit.
        kept: _count.submissions + _count.publications > 0 || publishedLocale !== null,
      })),
      { limit: this.config.articleRevisionLimit },
    );
  }

  async detail(auth: AuthState, articleId: string, revisionId: string): Promise<RevisionDetail> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    const draft = await findOwnDraft(this.prisma.client, author.id, articleId);
    const revision = await this.prisma.client.articleRevision.findFirst({
      where: { id: revisionId, localeId: draft.localeId },
      include: { sources: { orderBy: { position: 'asc' } } },
    });
    if (!revision) {
      throw notFound();
    }
    const [category, topics, tags] = await Promise.all([
      revision.categoryId
        ? this.prisma.client.categoryTranslation.findFirst({
            where: { categoryId: revision.categoryId, locale: ARTICLE_LOCALE },
            select: { name: true },
          })
        : null,
      this.prisma.client.topic.findMany({
        where: { id: { in: revision.topicIds } },
        include: { translations: true },
        orderBy: { displayOrder: 'asc' },
      }),
      this.prisma.client.tag.findMany({
        where: { id: { in: revision.tagIds } },
        select: { name: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      id: revision.id,
      version: revision.version,
      title: revision.title,
      wordCount: revision.wordCount,
      createdAt: revision.createdAt,
      contentType: revision.contentType,
      subtitle: revision.subtitle,
      slug: revision.slug,
      content: revision.content as unknown as RichTextDoc,
      coverUrl: mediaUrl(revision.coverAssetId),
      coverAlt: revision.coverAlt,
      coverCredit: revision.coverCredit,
      readingMinutes: readingMinutes(revision.wordCount),
      seoTitle: revision.seoTitle,
      seoDescription: revision.seoDescription,
      sources: revision.sources.map(({ title, url, notes }) => ({ title, url, notes })),
      category: category?.name ?? null,
      topics: topics.map((topic) => toTopicView(topic, ARTICLE_LOCALE).name),
      tags: tags.map((tag) => tag.name),
    };
  }

  /** Saves the current server draft as a version, unless it matches the newest one. */
  async create(
    auth: AuthState,
    articleId: string,
    lockVersion: number,
    requestId?: string | null,
  ): Promise<Checkpoint & { limit: number }> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    return this.prisma.client.$transaction(async (tx) => {
      const draft = await lockOwnDraft(tx, author.id, articleId, lockVersion);
      const result = await this.checkpoint(tx, draft, auth.userId);
      if (result.created) {
        await this.audit.record(
          {
            action: 'article.revision.created',
            targetType: 'article',
            actorId: auth.userId,
            targetId: articleId,
            requestId,
            metadata: { version: result.revision.version, prunedVersions: result.pruned.join(',') || null },
          },
          tx,
        );
      }
      return { ...result, limit: this.config.articleRevisionLimit };
    });
  }

  /**
   * Copies a revision into the draft as a new working version. The current draft is saved
   * as a version first when it has unsaved changes, so restoring never loses work, and the
   * restored version itself is never pruned by that save.
   * The URL slug is left as it is: restoring content must not change an article's address.
   */
  async restore(
    auth: AuthState,
    articleId: string,
    revisionId: string,
    lockVersion: number,
    requestId?: string | null,
  ): Promise<ArticleDetail> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    await this.prisma.client.$transaction(async (tx) => {
      const draft = await lockOwnDraft(tx, author.id, articleId, lockVersion);
      const revision = await tx.articleRevision.findFirst({
        where: { id: revisionId, localeId: draft.localeId },
        include: {
          sources: { orderBy: { position: 'asc' } },
          media: { select: { assetId: true } },
        },
      });
      if (!revision) {
        throw notFound();
      }
      await beforeDraftEdit(tx, this.audit, draft.locale, { actorId: auth.userId, articleId, requestId });
      const saved = await this.checkpoint(tx, draft, auth.userId, revision.id);

      await tx.draftWorkspace.update({
        where: { localeId: draft.localeId },
        data: {
          title: revision.title,
          subtitle: revision.subtitle,
          content: revision.content as Prisma.InputJsonValue,
          coverAssetId: revision.coverAssetId,
          coverAlt: revision.coverAlt,
          coverCredit: revision.coverCredit,
          categoryId: revision.categoryId,
          seoTitle: revision.seoTitle,
          seoDescription: revision.seoDescription,
          wordCount: revision.wordCount,
          lockVersion: { increment: 1 },
          lastSaveId: null,
        },
      });
      await tx.article.update({ where: { id: articleId }, data: { contentType: revision.contentType } });
      await writeDraftAssociations(
        tx,
        draft.localeId,
        {
          topicIds: revision.topicIds,
          tagIds: revision.tagIds,
          sources: revision.sources.map(({ title, url, notes }) => ({ title, url, notes })),
          mediaIds: revision.media.map((item) => item.assetId),
        },
        draft.media.map((item) => item.assetId),
      );
      await this.audit.record(
        {
          action: 'article.revision.restored',
          targetType: 'article',
          actorId: auth.userId,
          targetId: articleId,
          requestId,
          metadata: {
            version: revision.version,
            savedVersion: saved.created ? saved.revision.version : null,
            prunedVersions: saved.pruned.join(',') || null,
          },
        },
        tx,
      );
    });
    const draft = await findOwnDraft(this.prisma.client, author.id, articleId);
    return loadArticleDetail(this.prisma.client, draft);
  }

  async checkpoint(
    tx: Prisma.TransactionClient,
    draft: DraftRow,
    userId: string,
    keepId?: string,
  ): Promise<Checkpoint> {
    const snapshot = draftSnapshot(draft);
    const fingerprint = snapshotFingerprint(snapshot);
    const latest = await tx.articleRevision.findFirst({
      where: { localeId: draft.localeId },
      orderBy: { version: 'desc' },
      select: { ...SUMMARY, ...FINGERPRINT_SELECT },
    });
    if (latest && sameSnapshot(latest, fingerprint)) {
      const { id, version, title, wordCount, createdAt } = latest;
      return { created: false, revision: { id, version, title, wordCount, createdAt }, pruned: [] };
    }
    const revision = await tx.articleRevision.create({
      data: {
        localeId: draft.localeId,
        version: (latest?.version ?? 0) + 1,
        contentType: snapshot.contentType,
        title: snapshot.title,
        subtitle: snapshot.subtitle,
        slug: snapshot.slug,
        content: snapshot.content as unknown as Prisma.InputJsonValue,
        coverAssetId: snapshot.coverAssetId,
        coverAlt: snapshot.coverAlt,
        coverCredit: snapshot.coverCredit,
        categoryId: snapshot.categoryId,
        topicIds: snapshot.topicIds,
        tagIds: snapshot.tagIds,
        seoTitle: snapshot.seoTitle,
        seoDescription: snapshot.seoDescription,
        wordCount: draft.wordCount,
        contentHash: fingerprint.contentHash,
        createdById: userId,
        sources: { create: snapshot.sources.map((source, position) => ({ ...source, position })) },
        media: { create: draft.media.map(({ assetId }) => ({ assetId })) },
      },
      select: SUMMARY,
    });
    const pruned = await this.prune(tx, draft.localeId, keepId);
    return { created: true, revision, pruned };
  }

  /**
   * Keeps the newest unreferenced checkpoints, always counting `keepId` among them, and returns
   * the removed version numbers. Submitted and published versions are never pruned or counted.
   * Images only the removed versions used become eligible for cleanup after the grace period.
   */
  private async prune(tx: Prisma.TransactionClient, localeId: string, keepId?: string): Promise<number[]> {
    const stale = await tx.articleRevision.findMany({
      where: {
        localeId,
        kind: 'CHECKPOINT',
        ...(keepId ? { id: { not: keepId } } : {}),
        ...UNREFERENCED,
      },
      orderBy: { version: 'desc' },
      skip: this.config.articleRevisionLimit - (keepId ? 1 : 0),
      select: { id: true, version: true, media: { select: { assetId: true } } },
    });
    if (stale.length === 0) {
      return [];
    }
    await tx.articleRevision.deleteMany({ where: { id: { in: stale.map((item) => item.id) } } });
    await touchAssets(tx, [...new Set(stale.flatMap((item) => item.media.map((use) => use.assetId)))]);
    return stale.map((item) => item.version).sort((a, b) => a - b);
  }
}
