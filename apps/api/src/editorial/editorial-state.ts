import type { Prisma } from '@witquarry/database';
import { sameSnapshot, type SnapshotFingerprint } from '../articles/article-draft.js';
import type { AuditService } from '../auth/audit.service.js';
import type { DbClient } from '../auth/catalog.js';
import { authError } from '../auth/http.js';

export const WORKFLOW_STATES = ['DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED'] as const;
export type WorkflowState = (typeof WORKFLOW_STATES)[number];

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

/** A submission still waiting for a decision or for publication. */
export const ACTIVE_SUBMISSION_STATUSES = ['IN_REVIEW', 'APPROVED'] as const satisfies readonly SubmissionStatus[];

export type DecisionKind = 'CHANGES_REQUESTED' | 'APPROVED' | 'REJECTED';
export type PublicationStatus = 'NOT_PUBLISHED' | 'PUBLISHED' | 'UNPUBLISHED';

/**
 * Serializes every change to one article: draft saves, restores, submissions, decisions and
 * publication all lock the draft row first, so none of them can act on a stale state.
 */
export async function lockArticleLocale(tx: Prisma.TransactionClient, localeId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM draft_workspaces WHERE "localeId" = ${localeId}::uuid FOR UPDATE`;
}

export function articleInReview() {
  return authError(409, 'ARTICLE_IN_REVIEW', 'Withdraw this article from review before editing it');
}

/**
 * Runs inside every transaction that changes draft content, after the draft row is locked.
 * An article in review must be withdrawn first. Editing an approved draft invalidates the
 * approval, because the approved snapshot no longer matches what the author is writing.
 */
export async function beforeDraftEdit(
  tx: Prisma.TransactionClient,
  audit: AuditService,
  locale: { id: string; workflowState: WorkflowState },
  context: { actorId: string; articleId: string; requestId?: string | null },
): Promise<void> {
  if (locale.workflowState === 'IN_REVIEW') {
    throw articleInReview();
  }
  if (locale.workflowState !== 'APPROVED') {
    return;
  }
  const approved = await tx.editorialSubmission.findFirst({
    where: { localeId: locale.id, status: 'APPROVED' },
    select: { id: true, number: true },
  });
  if (approved) {
    await tx.editorialSubmission.update({
      where: { id: approved.id },
      data: { status: 'SUPERSEDED', resolvedAt: new Date() },
    });
  }
  await tx.articleLocale.update({ where: { id: locale.id }, data: { workflowState: 'DRAFT' } });
  await audit.record(
    {
      action: 'article.approval.invalidated',
      targetType: 'article',
      actorId: context.actorId,
      targetId: context.articleId,
      requestId: context.requestId,
      metadata: { submissionId: approved?.id ?? null, submission: approved?.number ?? null },
    },
    tx,
  );
}

export type EditorialSummary = {
  state: WorkflowState;
  /** The newest submission and, once decided, the author-visible part of its decision. */
  submission: {
    id: string;
    number: number;
    status: SubmissionStatus;
    version: number;
    submittedAt: Date;
    resolvedAt: Date | null;
    decision: { kind: DecisionKind; feedback: string; createdAt: Date } | null;
  } | null;
  publication: {
    status: PublicationStatus;
    firstPublishedAt: Date | null;
    publishedAt: Date | null;
    publishedVersion: number | null;
    /** The URL slug cannot change once an article has been published. */
    slugLocked: boolean;
    /** The working draft differs from the live version. */
    hasUnpublishedChanges: boolean;
  };
};

export type EditorialLocale = {
  id: string;
  workflowState: WorkflowState;
  publishedRevisionId: string | null;
  firstPublishedAt: Date | null;
  publishedAt: Date | null;
};

export function publicationStatus(locale: Pick<EditorialLocale, 'publishedRevisionId' | 'firstPublishedAt'>): PublicationStatus {
  if (locale.publishedRevisionId) {
    return 'PUBLISHED';
  }
  return locale.firstPublishedAt ? 'UNPUBLISHED' : 'NOT_PUBLISHED';
}

export async function loadEditorialSummary(
  db: DbClient,
  locale: EditorialLocale,
  draft: SnapshotFingerprint,
): Promise<EditorialSummary> {
  const [latest, published] = await Promise.all([
    db.editorialSubmission.findFirst({
      where: { localeId: locale.id },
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
    locale.publishedRevisionId
      ? db.articleRevision.findUnique({
          where: { id: locale.publishedRevisionId },
          select: { version: true, contentHash: true, coverAlt: true, coverCredit: true },
        })
      : null,
  ]);
  return {
    state: locale.workflowState,
    submission: latest
      ? {
          id: latest.id,
          number: latest.number,
          status: latest.status,
          version: latest.revision.version,
          submittedAt: latest.submittedAt,
          resolvedAt: latest.resolvedAt,
          decision: latest.decision,
        }
      : null,
    publication: {
      status: publicationStatus(locale),
      firstPublishedAt: locale.firstPublishedAt,
      publishedAt: locale.publishedAt,
      publishedVersion: published?.version ?? null,
      slugLocked: locale.firstPublishedAt !== null,
      hasUnpublishedChanges: published !== null && !sameSnapshot(published, draft),
    },
  };
}
