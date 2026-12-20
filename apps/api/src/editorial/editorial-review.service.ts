import { HttpException, Injectable } from '@nestjs/common';
import type { Prisma } from '@witquarry/database';
import { ARTICLE_LOCALE, notFound } from '../articles/article-access.js';
import type { ArticleContentType } from '../articles/dto.js';
import { readingMinutes, type RichTextDoc } from '../articles/rich-text.js';
import { AuditService } from '../auth/audit.service.js';
import type { AuthState } from '../auth/auth-state.js';
import { authError } from '../auth/http.js';
import { MailerService } from '../auth/mailer.service.js';
import { lockAuthor } from '../authors/author-access.js';
import { ResponseEnvelope } from '../common/response.js';
import type { FieldError } from '../common/validation.js';
import { PrismaService } from '../database/prisma.service.js';
import type { EmailRecipient, EmailTemplate } from '../mail/templates.js';
import { mediaUrl } from '../media/media-url.js';
import {
  cleanNote,
  EDITORIAL_LIMITS,
  type ApproveSubmissionDto,
  type EditorialQueueQueryDto,
  type ReviewDecisionDto,
  type UnpublishArticleDto,
} from './dto.js';
import {
  ACTIVE_SUBMISSION_STATUSES,
  lockArticleLocale,
  publicationStatus,
  SUBMISSION_STATUSES,
  type DecisionKind,
  type PublicationStatus,
  type SubmissionStatus,
  type WorkflowState,
} from './editorial-state.js';
import { editorialConflict } from './editorial.service.js';
import { readinessProblems } from './readiness.js';
import {
  REVISION_CONTENT_INCLUDE,
  revisionReadinessInput,
  revisionTaxonomy,
  type TaxonomyItem,
} from './revision-content.js';

const MAX_PAGE_SIZE = 50;
const AUDIT_HISTORY_LIMIT = 100;
const PUBLISHABLE_AUTHOR = new Set(['DRAFT_ONLY', 'ACTIVE']);

export type QueueAuthor = { id: string; displayName: string; username: string; avatarUrl: string | null };

export type QueueRow = {
  id: string;
  number: number;
  status: SubmissionStatus;
  submittedAt: Date;
  resolvedAt: Date | null;
  articleId: string;
  revisionId: string;
  version: number;
  title: string;
  wordCount: number;
  category: string | null;
  author: QueueAuthor;
  publication: PublicationStatus;
  decidedAt: Date | null;
};

type StaffDecision = {
  kind: DecisionKind;
  feedback: string;
  internalNote: string;
  selfApproval: boolean;
  selfApprovalReason: string | null;
  reviewerName: string | null;
  createdAt: Date;
};

export type SubmissionHistoryItem = {
  id: string;
  number: number;
  status: SubmissionStatus;
  version: number;
  submittedAt: Date;
  resolvedAt: Date | null;
  decision: StaffDecision | null;
};

export type PublicationHistoryItem = {
  id: string;
  action: 'PUBLISHED' | 'UNPUBLISHED';
  version: number;
  reason: string;
  actorName: string | null;
  createdAt: Date;
};

/** A submission exactly as submitted, for reviewers. Never includes account email or birth date. */
export type SubmissionDetail = {
  id: string;
  number: number;
  status: SubmissionStatus;
  submittedAt: Date;
  resolvedAt: Date | null;
  /** The reviewer is the article's author; approval then needs the owner self-approval path. */
  ownArticle: boolean;
  article: {
    id: string;
    contentType: ArticleContentType;
    workflowState: WorkflowState;
    slug: string | null;
    publication: PublicationStatus;
    publishedVersion: number | null;
    publishedRevisionId: string | null;
    firstPublishedAt: Date | null;
    publishedAt: Date | null;
  };
  author: QueueAuthor & { status: string };
  revision: {
    id: string;
    version: number;
    createdAt: Date;
    title: string;
    subtitle: string;
    slug: string | null;
    content: RichTextDoc;
    cover: { url: string; alt: string; credit: string } | null;
    category: TaxonomyItem | null;
    topics: TaxonomyItem[];
    tags: TaxonomyItem[];
    seoTitle: string;
    seoDescription: string;
    sources: Array<{ title: string; url: string; notes: string }>;
    wordCount: number;
    readingMinutes: number;
  };
  /** Problems that would block publishing this exact version now. */
  publishProblems: FieldError[];
  decision: StaffDecision | null;
  submissions: SubmissionHistoryItem[];
  publications: PublicationHistoryItem[];
};

export type EditorialHistory = {
  articleId: string;
  submissions: SubmissionHistoryItem[];
  publications: PublicationHistoryItem[];
  events: Array<{ id: string; action: string; actorName: string | null; createdAt: Date }>;
};

const DECISION_SELECT = {
  kind: true,
  feedback: true,
  internalNote: true,
  selfApproval: true,
  selfApprovalReason: true,
  createdAt: true,
  reviewer: { select: { fullName: true } },
} as const satisfies Prisma.EditorialDecisionSelect;

const AUTHOR_SELECT = {
  id: true,
  userId: true,
  displayName: true,
  username: true,
  avatarAssetId: true,
  status: true,
} as const satisfies Prisma.AuthorProfileSelect;

const DECISION_ACTIONS: Record<DecisionKind, string> = {
  CHANGES_REQUESTED: 'article.changes_requested',
  REJECTED: 'article.rejected',
  APPROVED: 'article.approved',
};

/** Staff side of the editorial workflow. Every transition is a compare-and-set on the current status. */
@Injectable()
export class EditorialReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
  ) {}

  async queue(query: EditorialQueueQueryDto): Promise<ResponseEnvelope<QueueRow[]>> {
    const page = Math.max(1, Number(query.page ?? 1));
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(query.pageSize ?? 20)));
    const search = query.q?.trim().replace(/^@/, '');
    const status = query.status ?? 'active';
    const submittedAt: Prisma.DateTimeFilter = {};
    if (query.from) {
      submittedAt.gte = new Date(`${query.from}T00:00:00.000Z`);
    }
    if (query.to) {
      submittedAt.lt = new Date(new Date(`${query.to}T00:00:00.000Z`).getTime() + 86_400_000);
    }
    const base: Prisma.EditorialSubmissionWhereInput = {
      locale: {
        locale: ARTICLE_LOCALE,
        ...(query.authorId ? { article: { authorId: query.authorId } } : {}),
      },
      ...(query.categoryId ? { revision: { categoryId: query.categoryId } } : {}),
      ...(query.from || query.to ? { submittedAt } : {}),
      ...(search
        ? {
            OR: [
              { revision: { title: { contains: search, mode: 'insensitive' } } },
              { locale: { article: { author: { displayName: { contains: search, mode: 'insensitive' } } } } },
              { locale: { article: { author: { username: { contains: search.toLowerCase() } } } } },
            ],
          }
        : {}),
    };
    const where: Prisma.EditorialSubmissionWhereInput = {
      ...base,
      ...(status === 'active'
        ? { status: { in: [...ACTIVE_SUBMISSION_STATUSES] } }
        : status === 'all'
          ? {}
          : { status }),
    };

    const [total, grouped, rows] = await Promise.all([
      this.prisma.client.editorialSubmission.count({ where }),
      this.prisma.client.editorialSubmission.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
      this.prisma.client.editorialSubmission.findMany({
        where,
        orderBy: [{ submittedAt: query.sort === 'newest' ? 'desc' : 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          number: true,
          status: true,
          submittedAt: true,
          resolvedAt: true,
          revision: {
            select: {
              id: true,
              version: true,
              title: true,
              wordCount: true,
              category: { select: { slug: true, translations: { where: { locale: ARTICLE_LOCALE }, select: { name: true } } } },
            },
          },
          locale: {
            select: {
              articleId: true,
              publishedRevisionId: true,
              firstPublishedAt: true,
              article: { select: { author: { select: AUTHOR_SELECT } } },
            },
          },
          decision: { select: { createdAt: true } },
        },
      }),
    ]);

    const counts: Record<string, number> = Object.fromEntries(SUBMISSION_STATUSES.map((key) => [key, 0]));
    for (const group of grouped) {
      counts[group.status] = group._count._all;
    }
    counts.active = ACTIVE_SUBMISSION_STATUSES.reduce((sum, key) => sum + counts[key], 0);
    counts.all = SUBMISSION_STATUSES.reduce((sum, key) => sum + counts[key], 0);

    return new ResponseEnvelope(
      rows.map((row) => ({
        id: row.id,
        number: row.number,
        status: row.status,
        submittedAt: row.submittedAt,
        resolvedAt: row.resolvedAt,
        articleId: row.locale.articleId,
        revisionId: row.revision.id,
        version: row.revision.version,
        title: row.revision.title,
        wordCount: row.revision.wordCount,
        category: row.revision.category
          ? (row.revision.category.translations[0]?.name ?? row.revision.category.slug)
          : null,
        author: queueAuthor(row.locale.article.author),
        publication: publicationStatus(row.locale),
        decidedAt: row.decision?.createdAt ?? null,
      })),
      { page, pageSize, total, counts },
    );
  }

  async detail(auth: AuthState, id: string): Promise<SubmissionDetail> {
    const submission = await this.prisma.client.editorialSubmission.findUnique({
      where: { id },
      include: {
        revision: { include: REVISION_CONTENT_INCLUDE },
        decision: { select: DECISION_SELECT },
        locale: {
          select: {
            id: true,
            slug: true,
            workflowState: true,
            publishedRevisionId: true,
            firstPublishedAt: true,
            publishedAt: true,
            publishedRevision: { select: { version: true } },
            article: { select: { id: true, contentType: true, author: { select: AUTHOR_SELECT } } },
          },
        },
      },
    });
    if (!submission) {
      throw notFound();
    }
    const { revision, locale } = submission;
    const author = locale.article.author;
    const [taxonomy, publishProblems, history] = await Promise.all([
      revisionTaxonomy(this.prisma.client, revision),
      readinessProblems(this.prisma.client, revisionReadinessInput(revision), author.userId),
      this.articleHistory(locale.id),
    ]);
    return {
      id: submission.id,
      number: submission.number,
      status: submission.status,
      submittedAt: submission.submittedAt,
      resolvedAt: submission.resolvedAt,
      ownArticle: author.userId === auth.userId,
      article: {
        id: locale.article.id,
        contentType: locale.article.contentType,
        workflowState: locale.workflowState,
        slug: locale.slug,
        publication: publicationStatus(locale),
        publishedVersion: locale.publishedRevision?.version ?? null,
        publishedRevisionId: locale.publishedRevisionId,
        firstPublishedAt: locale.firstPublishedAt,
        publishedAt: locale.publishedAt,
      },
      author: { ...queueAuthor(author), status: author.status },
      revision: {
        id: revision.id,
        version: revision.version,
        createdAt: revision.createdAt,
        title: revision.title,
        subtitle: revision.subtitle,
        slug: revision.slug,
        content: revision.content as unknown as RichTextDoc,
        cover: revision.coverAssetId
          ? {
              url: mediaUrl(revision.coverAssetId) as string,
              alt: revision.cover?.altText ?? '',
              credit: revision.cover?.credit ?? '',
            }
          : null,
        ...taxonomy,
        seoTitle: revision.seoTitle,
        seoDescription: revision.seoDescription,
        sources: revision.sources,
        wordCount: revision.wordCount,
        readingMinutes: readingMinutes(revision.wordCount),
      },
      publishProblems,
      decision: submission.decision ? toStaffDecision(submission.decision) : null,
      ...history,
    };
  }

  async history(articleId: string): Promise<EditorialHistory> {
    const locale = await this.prisma.client.articleLocale.findFirst({
      where: { articleId, locale: ARTICLE_LOCALE },
      select: { id: true },
    });
    if (!locale) {
      throw notFound();
    }
    const [history, events] = await Promise.all([
      this.articleHistory(locale.id),
      this.prisma.client.auditEvent.findMany({
        where: { targetType: 'article', targetId: articleId },
        orderBy: { createdAt: 'desc' },
        take: AUDIT_HISTORY_LIMIT,
        select: { id: true, action: true, createdAt: true, actor: { select: { fullName: true } } },
      }),
    ]);
    return {
      articleId,
      ...history,
      events: events.map(({ actor, ...event }) => ({ ...event, actorName: actor?.fullName ?? null })),
    };
  }

  requestChanges(auth: AuthState, id: string, input: ReviewDecisionDto, requestId?: string | null) {
    return this.decide(auth, id, 'CHANGES_REQUESTED', input, requestId);
  }

  reject(auth: AuthState, id: string, input: ReviewDecisionDto, requestId?: string | null) {
    return this.decide(auth, id, 'REJECTED', input, requestId);
  }

  approve(auth: AuthState, id: string, input: ApproveSubmissionDto, requestId?: string | null) {
    return this.decide(auth, id, 'APPROVED', input, requestId);
  }

  /**
   * Records the one decision a submission can have. Editors never decide on their own
   * articles; the owner may approve their own only explicitly, with a reason, and audited.
   */
  private async decide(
    auth: AuthState,
    id: string,
    kind: DecisionKind,
    input: ApproveSubmissionDto,
    requestId?: string | null,
  ): Promise<SubmissionDetail> {
    const feedback = cleanNote(
      input.feedback,
      EDITORIAL_LIMITS.feedback,
      kind === 'APPROVED' ? 0 : EDITORIAL_LIMITS.feedbackMin,
    );
    const internalNote = cleanNote(input.internalNote, EDITORIAL_LIMITS.internalNote);
    if (feedback === null || internalNote === null) {
      throw invalidFields([
        ...(feedback === null ? [{ field: 'feedback', codes: [kind === 'APPROVED' ? 'INVALID' : 'REQUIRED'] }] : []),
        ...(internalNote === null ? [{ field: 'internalNote', codes: ['INVALID'] }] : []),
      ]);
    }

    const outcome = await this.prisma.client.$transaction(async (tx) => {
      const submission = await this.lockSubmission(tx, id);
      if (submission.revisionId !== input.revisionId) {
        throw editorialConflict('This submission now points to a different version. Reload it before deciding.');
      }
      if (submission.status !== 'IN_REVIEW') {
        throw editorialConflict('This submission is no longer waiting for review');
      }
      const author = submission.locale.article.author;
      let selfApprovalReason: string | null = null;
      if (author.userId === auth.userId) {
        if (!auth.roles.includes('OWNER')) {
          throw authError(403, 'SELF_REVIEW_FORBIDDEN', 'Another editor must review your own article');
        }
        if (kind === 'APPROVED') {
          selfApprovalReason = cleanNote(
            input.selfApprovalReason,
            EDITORIAL_LIMITS.selfApprovalReason,
            EDITORIAL_LIMITS.selfApprovalReasonMin,
          );
          if (input.selfApproval !== true || !selfApprovalReason) {
            throw authError(
              400,
              'SELF_APPROVAL_REASON_REQUIRED',
              'Approving your own article needs explicit confirmation and a reason',
            );
          }
        }
      }

      const moved = await tx.editorialSubmission.updateMany({
        where: { id, status: 'IN_REVIEW' },
        data: { status: kind, resolvedAt: kind === 'APPROVED' ? null : new Date() },
      });
      if (moved.count === 0) {
        throw editorialConflict('This submission is no longer waiting for review');
      }
      await tx.editorialDecision.create({
        data: {
          submissionId: id,
          reviewerId: auth.userId,
          kind,
          feedback,
          internalNote,
          selfApproval: selfApprovalReason !== null,
          selfApprovalReason,
        },
      });
      await tx.articleLocale.update({ where: { id: submission.localeId }, data: { workflowState: kind } });
      await this.audit.record(
        {
          action: selfApprovalReason ? 'article.self_approved' : DECISION_ACTIONS[kind],
          targetType: 'article',
          actorId: auth.userId,
          targetId: submission.locale.articleId,
          requestId,
          metadata: {
            submissionId: id,
            submission: submission.number,
            version: submission.revision.version,
            ...(selfApprovalReason ? { reason: selfApprovalReason } : {}),
          },
        },
        tx,
      );
      return {
        articleId: submission.locale.articleId,
        title: submission.revision.title,
        recipient: author.user,
      };
    });

    const link = this.articleLink(outcome.recipient, outcome.articleId);
    const template: EmailTemplate =
      kind === 'CHANGES_REQUESTED'
        ? { kind: 'article-changes-requested', title: outcome.title, feedback, link }
        : kind === 'REJECTED'
          ? { kind: 'article-rejected', title: outcome.title, feedback, link }
          : { kind: 'article-approved', title: outcome.title, feedback, link };
    await this.mailer.send(outcome.recipient, template);
    return this.detail(auth, id);
  }

  /**
   * Makes an approved version live in one transaction. The previous live version stays live
   * until this commits, so a failed publish never takes an article down.
   */
  async publish(auth: AuthState, id: string, revisionId: string, requestId?: string | null): Promise<SubmissionDetail> {
    const outcome = await this.prisma.client.$transaction(async (tx) => {
      const submission = await this.lockSubmission(tx, id);
      if (submission.revisionId !== revisionId) {
        throw editorialConflict('This submission now points to a different version. Reload it before publishing.');
      }
      if (submission.status === 'PUBLISHED') {
        throw authError(409, 'ALREADY_PUBLISHED', 'This version is already published');
      }
      if (submission.status !== 'APPROVED') {
        throw authError(409, 'NOT_APPROVED', 'Only an approved submission can be published');
      }
      const { locale } = submission;
      const author = locale.article.author;
      if (locale.article.archivedAt) {
        throw authError(409, 'ARTICLE_ARCHIVED', 'This article is archived');
      }
      // Serializes with suspension, which takes the same lock.
      await lockAuthor(tx, author.userId);
      const authorStatus = (
        await tx.authorProfile.findUniqueOrThrow({ where: { id: author.id }, select: { status: true } })
      ).status;
      if (!PUBLISHABLE_AUTHOR.has(authorStatus)) {
        throw authError(409, 'AUTHOR_NOT_PUBLISHABLE', 'This author cannot be published right now');
      }
      const revision = await tx.articleRevision.findUniqueOrThrow({
        where: { id: revisionId },
        include: REVISION_CONTENT_INCLUDE,
      });
      if (!revision.slug || revision.slug !== locale.slug) {
        throw authError(409, 'SLUG_MISMATCH', 'The approved version has a different URL slug than the article');
      }
      const problems = await readinessProblems(tx, revisionReadinessInput(revision), author.userId);
      if (problems.length > 0) {
        throw new HttpException(
          { code: 'ARTICLE_NOT_PUBLISHABLE', message: 'This version no longer meets publishing requirements', fields: problems },
          422,
        );
      }

      const moved = await tx.editorialSubmission.updateMany({
        where: { id, status: 'APPROVED' },
        data: { status: 'PUBLISHED', resolvedAt: new Date() },
      });
      if (moved.count === 0) {
        throw editorialConflict('This submission is no longer waiting to be published');
      }
      const now = new Date();
      const previous = locale.publishedRevision;
      await tx.articleLocale.update({
        where: { id: locale.id },
        data: {
          publishedRevisionId: revision.id,
          publishedAt: now,
          firstPublishedAt: locale.firstPublishedAt ?? now,
          workflowState: 'DRAFT',
        },
      });
      await tx.articlePublication.create({
        data: { localeId: locale.id, revisionId: revision.id, submissionId: id, action: 'PUBLISHED', actorId: auth.userId },
      });
      await this.audit.record(
        {
          action: previous ? 'article.publication.updated' : 'article.published',
          targetType: 'article',
          actorId: auth.userId,
          targetId: locale.articleId,
          requestId,
          metadata: {
            submissionId: id,
            version: revision.version,
            previousVersion: previous?.version ?? null,
            republished: !previous && locale.firstPublishedAt !== null,
          },
        },
        tx,
      );
      if (authorStatus === 'DRAFT_ONLY') {
        await tx.authorProfile.update({ where: { id: author.id }, data: { status: 'ACTIVE' } });
        await this.audit.record(
          {
            action: 'author.activated',
            targetType: 'author',
            actorId: auth.userId,
            targetId: author.id,
            requestId,
            metadata: { articleId: locale.articleId, previousStatus: 'DRAFT_ONLY' },
          },
          tx,
        );
      }
      return {
        articleId: locale.articleId,
        title: revision.title,
        updated: previous !== null,
        recipient: author.user,
      };
    });

    await this.mailer.send(outcome.recipient, {
      kind: 'article-published',
      title: outcome.title,
      updated: outcome.updated,
      link: this.articleLink(outcome.recipient, outcome.articleId),
    });
    return this.detail(auth, id);
  }

  /** Takes the live version down. History, drafts and the slug are kept; republishing needs review. */
  async unpublish(
    auth: AuthState,
    articleId: string,
    input: UnpublishArticleDto,
    requestId?: string | null,
  ): Promise<EditorialHistory> {
    const reason = cleanNote(input.reason, EDITORIAL_LIMITS.unpublishReason, EDITORIAL_LIMITS.unpublishReasonMin);
    if (!reason) {
      throw invalidFields([{ field: 'reason', codes: ['REQUIRED'] }]);
    }
    const outcome = await this.prisma.client.$transaction(async (tx) => {
      const found = await tx.articleLocale.findFirst({
        where: { articleId, locale: ARTICLE_LOCALE },
        select: { id: true },
      });
      if (!found) {
        throw notFound();
      }
      await lockArticleLocale(tx, found.id);
      const locale = await tx.articleLocale.findUniqueOrThrow({
        where: { id: found.id },
        select: {
          publishedRevisionId: true,
          publishedRevision: { select: { version: true, title: true } },
          article: { select: { author: { select: { user: { select: RECIPIENT_SELECT } } } } },
        },
      });
      if (!locale.publishedRevisionId || !locale.publishedRevision) {
        throw authError(409, 'NOT_PUBLISHED', 'This article is not published');
      }
      if (locale.publishedRevisionId !== input.revisionId) {
        throw editorialConflict('The published version changed. Reload before unpublishing.');
      }
      await tx.articleLocale.update({ where: { id: found.id }, data: { publishedRevisionId: null } });
      await tx.articlePublication.create({
        data: {
          localeId: found.id,
          revisionId: locale.publishedRevisionId,
          action: 'UNPUBLISHED',
          actorId: auth.userId,
          reason,
        },
      });
      await this.audit.record(
        {
          action: 'article.unpublished',
          targetType: 'article',
          actorId: auth.userId,
          targetId: articleId,
          requestId,
          metadata: { version: locale.publishedRevision.version, reason },
        },
        tx,
      );
      return { title: locale.publishedRevision.title, recipient: locale.article.author.user };
    });

    await this.mailer.send(outcome.recipient, {
      kind: 'article-unpublished',
      title: outcome.title,
      reason,
      link: this.articleLink(outcome.recipient, articleId),
    });
    return this.history(articleId);
  }

  /** Locks the article first (same order as author edits), then reads the submission state. */
  private async lockSubmission(tx: Prisma.TransactionClient, id: string) {
    const found = await tx.editorialSubmission.findUnique({ where: { id }, select: { localeId: true } });
    if (!found) {
      throw notFound();
    }
    await lockArticleLocale(tx, found.localeId);
    return tx.editorialSubmission.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        number: true,
        status: true,
        localeId: true,
        revisionId: true,
        revision: { select: { version: true, title: true } },
        locale: {
          select: {
            id: true,
            articleId: true,
            slug: true,
            firstPublishedAt: true,
            publishedRevision: { select: { version: true } },
            article: {
              select: {
                archivedAt: true,
                author: { select: { id: true, userId: true, user: { select: RECIPIENT_SELECT } } },
              },
            },
          },
        },
      },
    });
  }

  private async articleHistory(
    localeId: string,
  ): Promise<{ submissions: SubmissionHistoryItem[]; publications: PublicationHistoryItem[] }> {
    const [submissions, publications] = await Promise.all([
      this.prisma.client.editorialSubmission.findMany({
        where: { localeId },
        orderBy: { number: 'desc' },
        select: {
          id: true,
          number: true,
          status: true,
          submittedAt: true,
          resolvedAt: true,
          revision: { select: { version: true } },
          decision: { select: DECISION_SELECT },
        },
      }),
      this.prisma.client.articlePublication.findMany({
        where: { localeId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          action: true,
          reason: true,
          createdAt: true,
          revision: { select: { version: true } },
          actor: { select: { fullName: true } },
        },
      }),
    ]);
    return {
      submissions: submissions.map(({ revision, decision, ...item }) => ({
        ...item,
        version: revision.version,
        decision: decision ? toStaffDecision(decision) : null,
      })),
      publications: publications.map(({ revision, actor, ...item }) => ({
        ...item,
        version: revision.version,
        actorName: actor?.fullName ?? null,
      })),
    };
  }

  private articleLink(recipient: EmailRecipient, articleId: string): string {
    return this.mailer.url(recipient.locale, `/creator/articles/${articleId}`);
  }
}

const RECIPIENT_SELECT = { email: true, fullName: true, locale: true } as const satisfies Prisma.UserSelect;

function queueAuthor(author: { id: string; displayName: string; username: string; avatarAssetId: string | null }): QueueAuthor {
  return {
    id: author.id,
    displayName: author.displayName,
    username: author.username,
    avatarUrl: mediaUrl(author.avatarAssetId),
  };
}

function toStaffDecision(
  decision: Prisma.EditorialDecisionGetPayload<{ select: typeof DECISION_SELECT }>,
): StaffDecision {
  const { reviewer, ...rest } = decision;
  return { ...rest, reviewerName: reviewer?.fullName ?? null };
}

function invalidFields(fields: FieldError[]) {
  return new HttpException({ code: 'VALIDATION_ERROR', message: 'Request validation failed', fields }, 400);
}
