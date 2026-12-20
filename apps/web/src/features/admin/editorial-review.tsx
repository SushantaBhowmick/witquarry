'use client';

import { ArrowLeft, CheckCircle2, CircleSlash, Globe, MessageSquareReply, RefreshCw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import type { DecisionKind, EditorialHistory, SubmissionDetail } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/provider';
import { hasPermission } from '@/lib/auth/types';
import { Alert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SectionCard } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { ArticleRenderer, safeHref } from '@/features/articles/article-renderer';
import { SubmissionStatusBadge } from '@/features/editorial/status-badges';

const LIMITS = { feedback: 2000, feedbackMin: 10, internalNote: 2000, selfReasonMin: 20, unpublishMin: 10, unpublish: 500 };

/** Codes meaning someone else moved the submission first; the page must be reloaded. */
const CONFLICT_CODES = new Set([
  'EDITORIAL_STATE_CHANGED',
  'ALREADY_PUBLISHED',
  'NOT_APPROVED',
  'NOT_PUBLISHED',
  'ARTICLE_ARCHIVED',
  'SLUG_MISMATCH',
]);

type Action = 'CHANGES_REQUESTED' | 'REJECTED' | 'APPROVED' | 'PUBLISH' | 'UNPUBLISH';

export function EditorialReview({ submissionId }: { submissionId: string }) {
  const t = useTranslations('adminEditorial');
  const editor = useTranslations('articleEditor');
  const editorialT = useTranslations('editorial');
  const common = useTranslations('common');
  const creator = useTranslations('creator');
  const format = useFormatter();
  const messageFor = useApiErrorMessage();
  const { user } = useAuth();
  const [detail, setDetail] = useState<SubmissionDetail | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [conflict, setConflict] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [selfApproval, setSelfApproval] = useState(false);
  const [selfReason, setSelfReason] = useState('');
  const [unpublishReason, setUnpublishReason] = useState('');
  const [unpublishConfirmed, setUnpublishConfirmed] = useState(false);
  const [confirming, setConfirming] = useState<Action | null>(null);
  const [pending, setPending] = useState(false);
  const [events, setEvents] = useState<EditorialHistory['events'] | null>(null);

  const canHistory = hasPermission(user, 'editorial.history.read');

  const loadEvents = useCallback(
    (articleId: string) => {
      if (canHistory) {
        apiRequest<EditorialHistory>(`/admin/editorial/articles/${articleId}/history`)
          .then((history) => setEvents(history.events))
          .catch(() => setEvents(null));
      }
    },
    [canHistory],
  );

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const next = await apiRequest<SubmissionDetail>(`/admin/editorial/submissions/${submissionId}`);
      setDetail(next);
      setConflict(false);
      loadEvents(next.article.id);
    } catch (err) {
      setLoadError(err);
    }
  }, [submissionId, loadEvents]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void load();
  }, [load]);

  if (loadError) {
    return <ErrorState message={messageFor(loadError)} onRetry={() => void load()} />;
  }
  if (!detail) {
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-12 w-3/4" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const { revision, article, author } = detail;
  const isOwner = Boolean(user?.roles.includes('OWNER'));
  const canReview = hasPermission(user, 'article.review');
  const canRequestChanges = canReview && hasPermission(user, 'article.changes.request');
  const canApprove = canReview && hasPermission(user, 'article.approve');
  const canPublish = hasPermission(user, 'article.publish');
  const canUnpublish = hasPermission(user, 'article.unpublish');
  const inReview = detail.status === 'IN_REVIEW';
  const selfBlocked = detail.ownArticle && !isOwner;
  const showDecision = inReview && (canRequestChanges || canApprove) && !selfBlocked;
  const showPublish = detail.status === 'APPROVED' && canPublish;
  const isLive = article.publication === 'PUBLISHED' && article.publishedRevisionId !== null;
  const feedbackOk = feedback.trim().length >= LIMITS.feedbackMin;
  const selfOk = !detail.ownArticle || (selfApproval && selfReason.trim().length >= LIMITS.selfReasonMin);
  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: 'medium', timeStyle: 'short' });
  const sources = revision.sources.filter((source) => safeHref(source.url));

  async function act(action: Action) {
    if (!detail) {
      return;
    }
    setPending(true);
    try {
      if (action === 'UNPUBLISH') {
        await apiRequest(`/admin/editorial/articles/${detail.article.id}/unpublish`, {
          method: 'POST',
          body: { revisionId: detail.article.publishedRevisionId, reason: unpublishReason.trim(), confirm: true },
          csrf: true,
        });
        setUnpublishReason('');
        setUnpublishConfirmed(false);
        await load();
      } else {
        const path = {
          CHANGES_REQUESTED: 'request-changes',
          REJECTED: 'reject',
          APPROVED: 'approve',
          PUBLISH: 'publish',
        }[action];
        const body =
          action === 'PUBLISH'
            ? { revisionId: detail.revision.id }
            : {
                revisionId: detail.revision.id,
                feedback: feedback.trim(),
                internalNote: internalNote.trim(),
                ...(action === 'APPROVED' && detail.ownArticle
                  ? { selfApproval, selfApprovalReason: selfReason.trim() }
                  : {}),
              };
        const next = await apiRequest<SubmissionDetail>(`/admin/editorial/submissions/${detail.id}/${path}`, {
          method: 'POST',
          body,
          csrf: true,
        });
        setDetail(next);
        loadEvents(next.article.id);
        setFeedback('');
        setInternalNote('');
        setSelfApproval(false);
        setSelfReason('');
      }
      setConfirming(null);
      toast.success(t(`done.${action === 'PUBLISH' ? 'PUBLISHED' : action === 'UNPUBLISH' ? 'UNPUBLISHED' : action}`));
    } catch (err) {
      setConfirming(null);
      if (isApiError(err) && (CONFLICT_CODES.has(err.code) || err.status === 409)) {
        setConflict(true);
      }
      toast.error(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  const dialogCopy: Record<Action, { title: string; body: string; label: string; danger?: boolean }> = {
    CHANGES_REQUESTED: { title: t('requestChangesTitle'), body: t('requestChangesBody'), label: t('requestChanges') },
    REJECTED: { title: t('rejectTitle'), body: t('rejectBody'), label: t('reject'), danger: true },
    APPROVED: { title: t('approveTitle', { version: revision.version }), body: t('approveBody'), label: t('approve') },
    PUBLISH: {
      title: t('publishTitle', { version: revision.version }),
      body: article.firstPublishedAt
        ? t('publishBody')
        : `${t('publishBody')} ${t('publishFirstBody', { slug: revision.slug ?? '' })}`,
      label: t('publish'),
    },
    UNPUBLISH: { title: t('unpublishTitle'), body: t('unpublishBody'), label: t('unpublish'), danger: true },
  };

  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="mb-4 -ml-2">
        <Link href="/admin/editorial">
          <ArrowLeft aria-hidden />
          {t('backToQueue')}
        </Link>
      </Button>

      {conflict ? (
        <Alert tone="warning" title={t('conflictTitle')} className="mb-6">
          <p>{t('conflictBody')}</p>
          <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={() => void load()}>
            <RefreshCw aria-hidden />
            {t('reload')}
          </Button>
        </Alert>
      ) : null}

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <SubmissionStatusBadge status={detail.status} />
        <Badge tone={isLive ? 'success' : 'neutral'} dot>
          {isLive ? t('liveVersion', { version: article.publishedVersion ?? 0 }) : t('notLive')}
        </Badge>
        <span className="text-sm text-muted">
          {t('submissionN', { number: detail.number })} · {t('submitted', { date: date(detail.submittedAt) })}
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <article className="min-w-0 rounded-lg border border-border bg-surface px-5 py-8 shadow-xs md:px-10">
          <p className="mb-6 rounded-md bg-primary-softer px-3 py-2 text-[0.8125rem] text-muted">
            {t('exactVersion', { version: revision.version })}
          </p>
          <div className="mx-auto max-w-[var(--prose-max)]">
            <p className="eyebrow">{editor(`contentTypes.${article.contentType}`)}</p>
            <h1 className="mt-3 font-serif text-[2rem] leading-tight font-medium tracking-tight text-foreground md:text-[2.5rem]">
              {revision.title}
            </h1>
            {revision.subtitle ? (
              <p className="mt-4 text-[1.1875rem] leading-relaxed text-muted">{revision.subtitle}</p>
            ) : null}
            <div className="mt-6 flex items-center gap-3 text-sm text-muted">
              <Avatar name={author.displayName} src={author.avatarUrl} size="sm" />
              <span>
                <span className="font-medium text-foreground">{author.displayName}</span> · @{author.username} ·{' '}
                {t('readingTime', { minutes: revision.readingMinutes })} · {t('words', { count: revision.wordCount })}
              </span>
            </div>
            {revision.cover ? (
              <figure className="mt-8">
                {/* eslint-disable-next-line @next/next/no-img-element -- private media is served by the API with session cookies */}
                <img
                  src={revision.cover.url}
                  alt={revision.cover.alt}
                  className="aspect-[16/9] w-full rounded-lg bg-surface-muted object-cover"
                />
                {revision.cover.credit ? (
                  <figcaption className="mt-2 text-center text-[0.8125rem] text-subtle">{revision.cover.credit}</figcaption>
                ) : null}
              </figure>
            ) : null}
            <ArticleRenderer doc={revision.content} className="mt-10" />
            {revision.sources.length > 0 ? (
              <section className="mt-14 border-t border-border pt-6">
                <h2 className="text-sm font-semibold tracking-wide text-muted uppercase">{t('sources')}</h2>
                <ol className="mt-3 list-decimal space-y-3 pl-5 text-[0.9375rem]">
                  {revision.sources.map((source, index) => (
                    <li key={index}>
                      {sources.includes(source) ? (
                        <a
                          href={safeHref(source.url) ?? undefined}
                          target="_blank"
                          rel="noopener noreferrer nofollow ugc"
                          className="text-primary underline underline-offset-2"
                        >
                          {source.title}
                        </a>
                      ) : (
                        <span>{source.title}</span>
                      )}
                      <span className="block truncate text-xs text-subtle">{source.url}</span>
                      {source.notes ? (
                        <span className="mt-0.5 block text-[0.8125rem] text-muted">
                          {t('sourceNotes')}: {source.notes}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
          </div>
        </article>

        <aside className="space-y-6">
          {detail.publishProblems.length > 0 && (inReview || detail.status === 'APPROVED') ? (
            <Alert tone="warning" title={t('publishProblemsTitle')}>
              <ul className="list-disc space-y-1 pl-5">
                {detail.publishProblems.flatMap((problem) =>
                  problem.codes.map((code) => {
                    const key = `problems.${problem.field}_${code}` as Parameters<typeof editorialT>[0];
                    return (
                      <li key={`${problem.field}-${code}`}>
                        {editorialT.has(key)
                          ? editorialT(key, { titleMin: 10, subtitleMin: 30, minWords: 200, minTopics: 1, minSources: 1 })
                          : editorialT('problems.fallback', { field: problem.field })}
                      </li>
                    );
                  }),
                )}
              </ul>
            </Alert>
          ) : null}

          {inReview ? (
            <SectionCard title={t('decision')}>
              {selfBlocked ? (
                <Alert tone="info">{t('ownArticleBlocked')}</Alert>
              ) : !showDecision ? (
                <Alert tone="info">{t('noDecisionRights')}</Alert>
              ) : (
                <div className="space-y-4">
                  <FormField id="feedback" label={t('feedback')} hint={t('feedbackHint')}>
                    <Textarea
                      id="feedback"
                      maxLength={LIMITS.feedback}
                      className="font-serif"
                      value={feedback}
                      onChange={(event) => setFeedback(event.target.value)}
                    />
                  </FormField>
                  <FormField id="internal-note" label={t('internalNote')} hint={t('internalNoteHint')}>
                    <Textarea
                      id="internal-note"
                      maxLength={LIMITS.internalNote}
                      className="min-h-16"
                      value={internalNote}
                      onChange={(event) => setInternalNote(event.target.value)}
                    />
                  </FormField>
                  {detail.ownArticle && canApprove ? (
                    <div className="space-y-3 rounded-md border border-warning/30 bg-warning-soft/50 p-3">
                      <p className="text-sm font-medium text-foreground">{t('selfApprovalTitle')}</p>
                      <p className="text-[0.8125rem] text-muted">{t('selfApprovalBody')}</p>
                      <label className="flex items-start gap-2 text-sm text-foreground">
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 accent-[var(--color-primary)]"
                          checked={selfApproval}
                          onChange={(event) => setSelfApproval(event.target.checked)}
                        />
                        {t('selfApprovalConfirm')}
                      </label>
                      <FormField id="self-reason" label={t('selfApprovalReason')} hint={t('selfApprovalReasonHint')}>
                        <Input
                          id="self-reason"
                          maxLength={500}
                          value={selfReason}
                          disabled={!selfApproval}
                          onChange={(event) => setSelfReason(event.target.value)}
                        />
                      </FormField>
                    </div>
                  ) : null}
                  {!feedbackOk && feedback.length > 0 ? (
                    <p className="text-[0.8125rem] text-muted">{t('feedbackRequired')}</p>
                  ) : null}
                  <div className="flex flex-col gap-2">
                    {canApprove ? (
                      <Button type="button" disabled={pending || !selfOk} onClick={() => setConfirming('APPROVED')}>
                        <CheckCircle2 aria-hidden />
                        {t('approve')}
                      </Button>
                    ) : null}
                    {canRequestChanges ? (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={pending || !feedbackOk}
                        onClick={() => setConfirming('CHANGES_REQUESTED')}
                      >
                        <MessageSquareReply aria-hidden />
                        {t('requestChanges')}
                      </Button>
                    ) : null}
                    {canApprove ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-error hover:bg-error-soft"
                        disabled={pending || !feedbackOk}
                        onClick={() => setConfirming('REJECTED')}
                      >
                        <CircleSlash aria-hidden />
                        {t('reject')}
                      </Button>
                    ) : null}
                  </div>
                </div>
              )}
            </SectionCard>
          ) : null}

          {detail.status === 'APPROVED' && !canPublish ? (
            <SectionCard title={t('publish')}>
              <Alert tone="info">{t('noPublishRights')}</Alert>
            </SectionCard>
          ) : null}

          {showPublish ? (
            <SectionCard title={t('publish')}>
              <p className="mb-4 text-sm text-muted">{t('publishBody')}</p>
              <Button
                type="button"
                className="w-full"
                disabled={pending || detail.publishProblems.length > 0}
                onClick={() => setConfirming('PUBLISH')}
              >
                <Globe aria-hidden />
                {t('publish')}
              </Button>
            </SectionCard>
          ) : null}

          {isLive && canUnpublish ? (
            <SectionCard title={t('unpublish')}>
              <div className="space-y-3">
                <FormField id="unpublish-reason" label={t('unpublishReason')} hint={t('unpublishReasonHint')}>
                  <Textarea
                    id="unpublish-reason"
                    className="min-h-16"
                    maxLength={LIMITS.unpublish}
                    value={unpublishReason}
                    onChange={(event) => setUnpublishReason(event.target.value)}
                  />
                </FormField>
                <label className="flex items-start gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-[var(--color-primary)]"
                    checked={unpublishConfirmed}
                    onChange={(event) => setUnpublishConfirmed(event.target.checked)}
                  />
                  {t('unpublishConfirm')}
                </label>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full text-error"
                  disabled={pending || !unpublishConfirmed || unpublishReason.trim().length < LIMITS.unpublishMin}
                  onClick={() => setConfirming('UNPUBLISH')}
                >
                  <Undo2 aria-hidden />
                  {t('unpublish')}
                </Button>
              </div>
            </SectionCard>
          ) : null}

          <SectionCard title={t('details')}>
            <dl className="space-y-3 text-sm">
              <Detail label={t('authorStatusLabel')}>
                {creator.has(`statusLabels.${author.status}` as Parameters<typeof creator>[0])
                  ? creator(`statusLabels.${author.status}` as Parameters<typeof creator>[0])
                  : author.status}
              </Detail>
              <Detail label={t('slug')}>{revision.slug ?? t('none')}</Detail>
              <Detail label={t('category')}>
                {revision.category ? <Taxonomy item={revision.category} inactive={t('inactive')} /> : t('none')}
              </Detail>
              <Detail label={t('topics')}>
                {revision.topics.length ? (
                  <span className="flex flex-wrap gap-1">
                    {revision.topics.map((topic) => (
                      <Taxonomy key={topic.id} item={topic} inactive={t('inactive')} />
                    ))}
                  </span>
                ) : (
                  t('none')
                )}
              </Detail>
              <Detail label={t('tags')}>
                {revision.tags.length ? (
                  <span className="flex flex-wrap gap-1">
                    {revision.tags.map((tag) => (
                      <Taxonomy key={tag.id} item={tag} inactive={t('inactive')} />
                    ))}
                  </span>
                ) : (
                  t('none')
                )}
              </Detail>
              <Detail label={t('seoTitle')}>{revision.seoTitle || t('none')}</Detail>
              <Detail label={t('seoDescription')}>{revision.seoDescription || t('none')}</Detail>
            </dl>
          </SectionCard>

          <SectionCard title={t('history')}>
            <ol className="space-y-3 text-sm">
              {detail.publications.map((item) => (
                <li key={item.id} className="border-l-2 border-success/40 pl-3">
                  <p className="text-foreground">
                    {t(item.action === 'PUBLISHED' ? 'publishedBy' : 'unpublishedBy', {
                      version: item.version,
                      name: item.actorName ?? t('someone'),
                    })}
                  </p>
                  <p className="text-xs text-muted">{date(item.createdAt)}</p>
                  {item.reason ? <p className="mt-1 text-muted">{item.reason}</p> : null}
                </li>
              ))}
              {detail.submissions.map((item) => (
                <li key={item.id} className="border-l-2 border-border pl-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">
                      {t('submissionN', { number: item.number })} · {t('version', { version: item.version })}
                    </span>
                    <SubmissionStatusBadge status={item.status} />
                  </div>
                  <p className="text-xs text-muted">{t('submitted', { date: date(item.submittedAt) })}</p>
                  {item.decision ? <DecisionView decision={item.decision} date={date} /> : null}
                </li>
              ))}
            </ol>
            {events && events.length > 0 ? (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium text-primary">{t('events')}</summary>
                <ol className="mt-2 space-y-1.5 text-[0.8125rem]">
                  {events.map((event) => (
                    <li key={event.id} className="text-muted">
                      <span className="text-foreground">{auditLabel(t, event.action)}</span>
                      {event.actorName ? ` · ${event.actorName}` : ''} · {date(event.createdAt)}
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}
          </SectionCard>
        </aside>
      </div>

      {confirming ? (
        <Dialog
          open
          onOpenChange={(open) => !pending && !open && setConfirming(null)}
          title={dialogCopy[confirming].title}
          description={dialogCopy[confirming].body}
          confirmLabel={dialogCopy[confirming].label}
          cancelLabel={common('cancel')}
          danger={dialogCopy[confirming].danger}
          keepOpen
          loading={pending}
          onConfirm={() => void act(confirming)}
        />
      ) : null}
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-0.5 break-words text-foreground">{children}</dd>
    </div>
  );
}

function Taxonomy({ item, inactive }: { item: { name: string; isActive: boolean }; inactive: string }) {
  return (
    <Badge tone={item.isActive ? 'neutral' : 'warning'}>
      {item.name}
      {item.isActive ? '' : ` · ${inactive}`}
    </Badge>
  );
}

function DecisionView({
  decision,
  date,
}: {
  decision: NonNullable<SubmissionDetail['decision']>;
  date: (value: string) => string;
}) {
  const t = useTranslations('adminEditorial');
  const editorial = useTranslations('editorial');
  const kind = editorial(`submissionStatus.${decision.kind satisfies DecisionKind}`);
  return (
    <div className="mt-2 space-y-1.5">
      <p className="text-xs text-muted">
        {decision.reviewerName ? t('decisionBy', { kind, name: decision.reviewerName }) : t('decisionByUnknown', { kind })} ·{' '}
        {date(decision.createdAt)}
        {decision.selfApproval ? ` · ${t('selfApproved')}` : ''}
      </p>
      {decision.feedback ? <p className="font-serif whitespace-pre-line text-foreground">{decision.feedback}</p> : null}
      {decision.selfApprovalReason ? <p className="text-[0.8125rem] text-muted">{decision.selfApprovalReason}</p> : null}
      {decision.internalNote ? (
        <p className="rounded-md bg-surface-muted px-2.5 py-1.5 text-[0.8125rem] text-muted">
          <span className="font-medium text-foreground">{t('internal')}:</span> {decision.internalNote}
        </p>
      ) : null}
    </div>
  );
}

function auditLabel(t: ReturnType<typeof useTranslations<'adminEditorial'>>, action: string): string {
  const key = `auditActions.${action.replace(/\./g, '_')}` as Parameters<typeof t>[0];
  return t.has(key) ? t(key) : action;
}
