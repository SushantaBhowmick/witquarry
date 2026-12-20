'use client';

import { History, Send, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import type {
  ArticleDetail,
  AuthorEditorialHistory,
  EditorialSummary,
  FieldProblem,
  SubmissionReadiness,
} from '@/lib/api/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { ArticleStatusBadges, SubmissionStatusBadge } from '@/features/editorial/status-badges';

type RunVersioned = <T>(action: (id: string, lockVersion: number) => Promise<T>) => Promise<T | null>;

const DEFAULT_RULES: SubmissionReadiness['rules'] = {
  titleMin: 10,
  subtitleMin: 30,
  minWords: 200,
  minTopics: 1,
  minSources: 1,
};

/** Whether the author may submit from this state. */
export function canSubmit(editorial: EditorialSummary): boolean {
  return editorial.state !== 'IN_REVIEW' && editorial.state !== 'APPROVED';
}

/** Status, editor feedback and the withdraw action shown above the draft. */
export function EditorialNotice({
  articleId,
  editorial,
  archived,
  onChange,
}: {
  articleId: string;
  editorial: EditorialSummary;
  archived: boolean;
  onChange: (next: EditorialSummary) => void;
}) {
  const t = useTranslations('editorial');
  const common = useTranslations('common');
  const messageFor = useApiErrorMessage();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const { submission, publication, state } = editorial;

  async function withdraw() {
    if (!submission) {
      return;
    }
    setPending(true);
    try {
      const detail = await apiRequest<ArticleDetail>(`/creator/articles/${articleId}/withdraw`, {
        method: 'POST',
        body: { submissionId: submission.id },
        csrf: true,
      });
      onChange(detail.editorial);
      setConfirming(false);
      toast.success(t('withdrawn'));
    } catch (err) {
      toast.error(messageFor(err));
      if (isApiError(err) && err.code === 'EDITORIAL_STATE_CHANGED') {
        setConfirming(false);
        const fresh = await apiRequest<ArticleDetail>(`/creator/articles/${articleId}`).catch(() => null);
        if (fresh) {
          onChange(fresh.editorial);
        }
      }
    } finally {
      setPending(false);
    }
  }

  const status = submission?.status;
  const noticeKey =
    state === 'IN_REVIEW' || state === 'APPROVED' || state === 'CHANGES_REQUESTED' || state === 'REJECTED'
      ? state
      : status === 'WITHDRAWN' || status === 'SUPERSEDED'
        ? status
        : null;
  const tone =
    state === 'APPROVED' ? 'success' : state === 'CHANGES_REQUESTED' ? 'warning' : state === 'REJECTED' ? 'error' : 'info';
  const feedback = submission?.decision?.feedback;
  const showFeedback = Boolean(feedback) && (state === 'CHANGES_REQUESTED' || state === 'REJECTED' || state === 'APPROVED');
  const canWithdraw = !archived && (state === 'IN_REVIEW' || state === 'APPROVED');

  return (
    <section aria-label={t('historyTitle')} className="mb-6 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ArticleStatusBadges
          state={state}
          publication={publication.status}
          hasUnpublishedChanges={publication.hasUnpublishedChanges}
          archived={archived}
        />
        {submission ? (
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => setHistoryOpen(true)}>
            <History aria-hidden />
            {t('historyButton')}
          </Button>
        ) : null}
      </div>

      {publication.status === 'PUBLISHED' ? (
        <Alert tone="success">
          <p>{t('publishedNotice', { version: publication.publishedVersion ?? 0 })}</p>
        </Alert>
      ) : publication.status === 'UNPUBLISHED' && state === 'DRAFT' ? (
        <Alert tone="warning">
          <p>{t('unpublishedNotice')}</p>
        </Alert>
      ) : null}

      {noticeKey && !archived ? (
        <Alert tone={tone}>
          <p>{t(`notice.${noticeKey}`, { version: submission?.version ?? 0 })}</p>
          {showFeedback ? (
            <div className="mt-2 rounded-md border border-border bg-surface px-3 py-2 text-foreground">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">{t('feedback')}</p>
              <p className="mt-1 font-serif whitespace-pre-line">{feedback}</p>
            </div>
          ) : null}
          {canWithdraw ? (
            <Button type="button" size="sm" variant="secondary" className="mt-3" onClick={() => setConfirming(true)}>
              <Undo2 aria-hidden />
              {t('withdraw')}
            </Button>
          ) : null}
        </Alert>
      ) : null}

      <Dialog
        open={confirming}
        onOpenChange={(open) => !pending && setConfirming(open)}
        title={t('withdrawTitle')}
        description={t('withdrawBody')}
        confirmLabel={t('withdraw')}
        cancelLabel={common('cancel')}
        keepOpen
        loading={pending}
        onConfirm={() => void withdraw()}
      />
      <EditorialHistoryDialog articleId={articleId} open={historyOpen} onOpenChange={setHistoryOpen} />
    </section>
  );
}

/** Saves pending edits, checks readiness on the server, then submits the saved draft. */
export function SubmitDialog({
  open,
  onOpenChange,
  runVersioned,
  onSubmitted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  runVersioned: RunVersioned;
  onSubmitted: (next: ArticleDetail) => void;
}) {
  const t = useTranslations('editorial');
  const common = useTranslations('common');
  const messageFor = useApiErrorMessage();
  const [readiness, setReadiness] = useState<SubmissionReadiness | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  const check = useCallback(async () => {
    setReadiness(null);
    setError(null);
    try {
      const result = await runVersioned((id) => apiRequest<SubmissionReadiness>(`/creator/articles/${id}/readiness`));
      if (result) {
        setReadiness(result);
      } else {
        onOpenChange(false);
      }
    } catch (err) {
      setError(err);
    }
  }, [runVersioned, onOpenChange]);

  useEffect(() => {
    if (open) {
      void check();
    }
    // Only when the dialog opens; a new check while it's open would race the submit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function submit() {
    setPending(true);
    try {
      const detail = await runVersioned((id, lockVersion) =>
        apiRequest<ArticleDetail>(`/creator/articles/${id}/submit`, {
          method: 'POST',
          body: { lockVersion },
          csrf: true,
        }),
      );
      if (detail) {
        onSubmitted(detail);
        onOpenChange(false);
        toast.success(t('submitted'));
      }
    } catch (err) {
      if (isApiError(err) && err.code === 'ARTICLE_NOT_READY' && err.fields) {
        setReadiness((current) => ({
          ready: false,
          problems: err.fields as FieldProblem[],
          rules: current?.rules ?? DEFAULT_RULES,
        }));
      } else {
        toast.error(messageFor(err));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !pending && onOpenChange(next)}
      title={t('submitTitle')}
      description={t('submitBody')}
      confirmLabel={t('submitConfirm')}
      cancelLabel={common('cancel')}
      keepOpen
      loading={pending}
      confirmDisabled={!readiness?.ready || pending}
      onConfirm={() => void submit()}
    >
      <div className="mt-4" aria-live="polite">
        {error ? (
          <ErrorState message={messageFor(error)} onRetry={() => void check()} />
        ) : readiness === null ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner className="size-4" />
            {t('checking')}
          </p>
        ) : readiness.ready ? (
          <Alert tone="success">
            <p>{t('ready')}</p>
          </Alert>
        ) : (
          <Alert tone="warning" title={t('notReadyTitle')}>
            <p>{t('notReadyBody')}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {readiness.problems.flatMap((problem) =>
                problem.codes.map((code) => (
                  <li key={`${problem.field}-${code}`}>{problemMessage(t, problem.field, code, readiness.rules)}</li>
                )),
              )}
            </ul>
          </Alert>
        )}
      </div>
    </Dialog>
  );
}

function problemMessage(
  t: ReturnType<typeof useTranslations<'editorial'>>,
  field: string,
  code: string,
  rules: SubmissionReadiness['rules'],
): string {
  const key = `problems.${field}_${code}` as Parameters<typeof t>[0];
  return t.has(key) ? t(key, rules) : t('problems.fallback', { field });
}

export function SubmitButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  const t = useTranslations('editorial');
  return (
    <Button type="button" size="sm" disabled={disabled} onClick={onClick}>
      <Send aria-hidden />
      <span className="hidden sm:inline">{t('submit')}</span>
    </Button>
  );
}

function EditorialHistoryDialog({
  articleId,
  open,
  onOpenChange,
}: {
  articleId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('editorial');
  const common = useTranslations('common');
  const format = useFormatter();
  const messageFor = useApiErrorMessage();
  const [history, setHistory] = useState<AuthorEditorialHistory | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setError(null);
    setHistory(null);
    try {
      setHistory(await apiRequest<AuthorEditorialHistory>(`/creator/articles/${articleId}/editorial-history`));
    } catch (err) {
      setError(err);
    }
  }, [articleId]);

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- loads when the dialog opens
      void load();
    }
  }, [open, load]);

  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t('historyTitle')} cancelLabel={common('close')} size="lg">
      <div className="mt-4 space-y-5">
        {error ? (
          <ErrorState message={messageFor(error)} onRetry={() => void load()} />
        ) : history === null ? (
          <div className="space-y-2" aria-busy>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : (
          <>
            {history.publications.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-foreground">{t('publicationsTitle')}</h3>
                <ul className="space-y-2 text-sm">
                  {history.publications.map((item) => (
                    <li key={item.id} className="rounded-md border border-border px-3 py-2">
                      <p className="text-foreground">
                        {t(item.action === 'PUBLISHED' ? 'publishedEvent' : 'unpublishedEvent', { version: item.version })}
                      </p>
                      <p className="text-xs text-muted">{date(item.createdAt)}</p>
                      {item.reason ? (
                        <p className="mt-1 text-muted">
                          {t('reason')}: {item.reason}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {history.submissions.length === 0 ? (
              <p className="text-sm text-muted">{t('historyEmpty')}</p>
            ) : (
              <ol className="space-y-2 text-sm">
                {history.submissions.map((item) => (
                  <li key={item.id} className="rounded-md border border-border px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-foreground">
                        {t('submissionLabel', { number: item.number, version: item.version })}
                      </p>
                      <SubmissionStatusBadge status={item.status} />
                    </div>
                    <p className="text-xs text-muted">{t('submittedOn', { date: date(item.submittedAt) })}</p>
                    {item.decision ? (
                      <div className="mt-2">
                        <p className="text-xs text-muted">{t('decidedOn', { date: date(item.decision.createdAt) })}</p>
                        {item.decision.feedback ? (
                          <p className="mt-1 font-serif whitespace-pre-line text-foreground">{item.decision.feedback}</p>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
