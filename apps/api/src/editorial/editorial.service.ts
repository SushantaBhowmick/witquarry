import { Injectable } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import {
  ARTICLE_LOCALE,
  draftSnapshot,
  FINGERPRINT_SELECT,
  findOwnDraft,
  loadArticleDetail,
  lockOwnDraft,
  mediaIdsOf,
  notFound,
  requireWritingAuthor,
  type ArticleDetail,
  type DraftRow,
} from '../articles/article-access.js';
import { sameSnapshot, snapshotFingerprint } from '../articles/article-draft.js';
import { ArticleRevisionService } from '../articles/article-revision.service.js';
import type { RichTextDoc } from '../articles/rich-text.js';
import { AuditService } from '../auth/audit.service.js';
import type { AuthState } from '../auth/auth-state.js';
import { authError } from '../auth/http.js';
import type { FieldError } from '../common/validation.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  ACTIVE_SUBMISSION_STATUSES,
  lockArticleLocale,
  type DecisionKind,
  type SubmissionStatus,
} from './editorial-state.js';
import { notReady, readinessProblems, SUBMISSION_RULES, type ReadinessInput } from './readiness.js';

export type Readiness = { ready: boolean; problems: FieldError[]; rules: typeof SUBMISSION_RULES };

/** What an author sees of their article's review and publication history. Never internal notes. */
export type AuthorEditorialHistory = {
  submissions: Array<{
    id: string;
    number: number;
    status: SubmissionStatus;
    version: number;
    submittedAt: Date;
    resolvedAt: Date | null;
    decision: { kind: DecisionKind; feedback: string; createdAt: Date } | null;
  }>;
  publications: Array<{
    id: string;
    action: 'PUBLISHED' | 'UNPUBLISHED';
    version: number;
    reason: string;
    createdAt: Date;
  }>;
};

export function editorialConflict(message = 'This submission changed. Reload to see its current state.') {
  return authError(409, 'EDITORIAL_STATE_CHANGED', message);
}

/** Author actions on their own article: readiness, submission, withdrawal and history. */
@Injectable()
export class EditorialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revisions: ArticleRevisionService,
  ) {}

  async readiness(auth: AuthState, articleId: string): Promise<Readiness> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    const draft = await findOwnDraft(this.prisma.client, author.id, articleId);
    const problems = await readinessProblems(this.prisma.client, draftReadinessInput(draft), auth.userId);
    return { ready: problems.length === 0, problems, rules: SUBMISSION_RULES };
  }

  /**
   * Freezes the saved draft as an immutable version and puts it in the editorial queue. The
   * client saves pending edits first and passes the resulting lockVersion, so what the author
   * last saw is exactly what is submitted.
   */
  async submit(
    auth: AuthState,
    articleId: string,
    lockVersion: number,
    requestId?: string | null,
  ): Promise<ArticleDetail> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    try {
      await this.prisma.client.$transaction(async (tx) => {
        const draft = await lockOwnDraft(tx, author.id, articleId, lockVersion);
        if (draft.locale.workflowState === 'IN_REVIEW') {
          throw authError(409, 'ALREADY_SUBMITTED', 'This article is already waiting for review');
        }
        if (draft.locale.workflowState === 'APPROVED') {
          throw authError(409, 'ALREADY_APPROVED', 'This article is approved and waiting to be published');
        }
        const problems = await readinessProblems(tx, draftReadinessInput(draft), auth.userId);
        if (problems.length > 0) {
          throw notReady(problems);
        }
        if (draft.locale.publishedRevisionId) {
          const live = await tx.articleRevision.findUniqueOrThrow({
            where: { id: draft.locale.publishedRevisionId },
            select: FINGERPRINT_SELECT,
          });
          if (sameSnapshot(live, snapshotFingerprint(draftSnapshot(draft)))) {
            throw authError(409, 'NO_CHANGES', 'This version is already published. Make a change before submitting.');
          }
        }

        const checkpoint = await this.revisions.checkpoint(tx, draft, auth.userId);
        const last = await tx.editorialSubmission.aggregate({
          where: { localeId: draft.localeId },
          _max: { number: true },
        });
        const submission = await tx.editorialSubmission.create({
          data: {
            localeId: draft.localeId,
            revisionId: checkpoint.revision.id,
            number: (last._max.number ?? 0) + 1,
            submittedById: auth.userId,
          },
          select: { id: true, number: true },
        });
        await tx.articleLocale.update({ where: { id: draft.localeId }, data: { workflowState: 'IN_REVIEW' } });
        await this.audit.record(
          {
            action: 'article.submitted',
            targetType: 'article',
            actorId: auth.userId,
            targetId: articleId,
            requestId,
            metadata: {
              submissionId: submission.id,
              submission: submission.number,
              version: checkpoint.revision.version,
              newVersion: checkpoint.created,
              resubmission: submission.number > 1,
            },
          },
          tx,
        );
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw authError(409, 'ALREADY_SUBMITTED', 'This article is already waiting for review');
      }
      throw error;
    }
    return loadArticleDetail(this.prisma.client, await findOwnDraft(this.prisma.client, author.id, articleId));
  }

  /** Takes a submission out of review (or out of the publishing queue) and reopens the draft. */
  async withdraw(
    auth: AuthState,
    articleId: string,
    submissionId: string,
    requestId?: string | null,
  ): Promise<ArticleDetail> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    await this.prisma.client.$transaction(async (tx) => {
      const locale = await tx.articleLocale.findFirst({
        where: { articleId, locale: ARTICLE_LOCALE, article: { authorId: author.id } },
        select: { id: true },
      });
      if (!locale) {
        throw notFound();
      }
      await lockArticleLocale(tx, locale.id);
      const withdrawn = await tx.editorialSubmission.updateMany({
        where: { id: submissionId, localeId: locale.id, status: { in: [...ACTIVE_SUBMISSION_STATUSES] } },
        data: { status: 'WITHDRAWN', resolvedAt: new Date() },
      });
      if (withdrawn.count === 0) {
        throw editorialConflict('This submission is no longer waiting for review or publication');
      }
      await tx.articleLocale.update({ where: { id: locale.id }, data: { workflowState: 'DRAFT' } });
      await this.audit.record(
        {
          action: 'article.submission.withdrawn',
          targetType: 'article',
          actorId: auth.userId,
          targetId: articleId,
          requestId,
          metadata: { submissionId },
        },
        tx,
      );
    });
    return loadArticleDetail(this.prisma.client, await findOwnDraft(this.prisma.client, author.id, articleId));
  }

  async history(auth: AuthState, articleId: string): Promise<AuthorEditorialHistory> {
    const author = await requireWritingAuthor(this.prisma.client, auth);
    const draft = await findOwnDraft(this.prisma.client, author.id, articleId);
    const [submissions, publications] = await Promise.all([
      this.prisma.client.editorialSubmission.findMany({
        where: { localeId: draft.localeId },
        orderBy: { number: 'desc' },
        select: {
          id: true,
          number: true,
          status: true,
          submittedAt: true,
          resolvedAt: true,
          revision: { select: { version: true } },
          decision: { select: { kind: true, feedback: true, createdAt: true } },
        },
      }),
      this.prisma.client.articlePublication.findMany({
        where: { localeId: draft.localeId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, action: true, reason: true, createdAt: true, revision: { select: { version: true } } },
      }),
    ]);
    return {
      submissions: submissions.map(({ revision, ...submission }) => ({ ...submission, version: revision.version })),
      publications: publications.map(({ revision, ...publication }) => ({ ...publication, version: revision.version })),
    };
  }
}

function draftReadinessInput(draft: DraftRow): ReadinessInput {
  const snapshot = draftSnapshot(draft);
  return {
    title: snapshot.title,
    subtitle: snapshot.subtitle,
    slug: snapshot.slug,
    content: snapshot.content as RichTextDoc,
    coverAssetId: snapshot.coverAssetId,
    coverAlt: snapshot.coverAlt,
    categoryId: snapshot.categoryId,
    topicIds: snapshot.topicIds,
    tagIds: snapshot.tagIds,
    sources: snapshot.sources,
    wordCount: draft.wordCount,
    mediaIds: mediaIdsOf(draft.coverAssetId, draft.media.map((item) => item.assetId)),
  };
}
