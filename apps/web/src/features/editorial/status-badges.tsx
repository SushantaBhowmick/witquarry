'use client';

import { useTranslations } from 'next-intl';
import type { PublicationStatus, SubmissionStatus, WorkflowState } from '@/lib/api/types';
import { Badge } from '@/components/ui/badge';

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'error';

const STATE_TONE: Record<WorkflowState, Tone> = {
  DRAFT: 'neutral',
  IN_REVIEW: 'primary',
  CHANGES_REQUESTED: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
};

const SUBMISSION_TONE: Record<SubmissionStatus, Tone> = {
  IN_REVIEW: 'primary',
  CHANGES_REQUESTED: 'warning',
  REJECTED: 'error',
  APPROVED: 'success',
  PUBLISHED: 'success',
  WITHDRAWN: 'neutral',
  SUPERSEDED: 'neutral',
};

/**
 * An article's editorial state and publication state side by side, since a published article
 * can have its next version in review. Draft is implied when nothing else applies.
 */
export function ArticleStatusBadges({
  state,
  publication,
  hasUnpublishedChanges,
  archived,
}: {
  state: WorkflowState;
  publication: PublicationStatus;
  hasUnpublishedChanges: boolean;
  archived: boolean;
}) {
  const t = useTranslations('editorial');
  const articles = useTranslations('articles');
  if (archived) {
    return <Badge tone="neutral">{articles('statuses.archived')}</Badge>;
  }
  const showState = state !== 'DRAFT' || publication === 'NOT_PUBLISHED';
  return (
    <>
      {publication !== 'NOT_PUBLISHED' ? (
        <Badge tone={publication === 'PUBLISHED' ? 'success' : 'neutral'} dot>
          {t(`publication.${publication}`)}
        </Badge>
      ) : null}
      {showState ? <Badge tone={STATE_TONE[state]}>{t(`states.${state}`)}</Badge> : null}
      {publication === 'PUBLISHED' && hasUnpublishedChanges && state === 'DRAFT' ? (
        <Badge tone="warning">{t('unpublishedChanges')}</Badge>
      ) : null}
    </>
  );
}

export function SubmissionStatusBadge({ status }: { status: SubmissionStatus }) {
  const t = useTranslations('editorial');
  return <Badge tone={SUBMISSION_TONE[status]}>{t(`submissionStatus.${status}`)}</Badge>;
}
