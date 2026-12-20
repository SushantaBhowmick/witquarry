'use client';

import { History, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api/client';
import type { RevisionDetail, RevisionSummary } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { ArticleRenderer } from './article-renderer';

export function RevisionHistory({
  articleId,
  open,
  disabled,
  onOpenChange,
  onRestore,
}: {
  articleId: string;
  open: boolean;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves true when the restore succeeded. */
  onRestore: (revision: RevisionSummary) => Promise<boolean>;
}) {
  const t = useTranslations('articleEditor');
  const common = useTranslations('common');
  const format = useFormatter();
  const messageFor = useApiErrorMessage();
  const [list, setList] = useState<RevisionSummary[] | null>(null);
  const [limit, setLimit] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<RevisionDetail | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when reopened
    setList(null);
    setSelected(null);
    setFailed(false);
    apiRequest<{ data: RevisionSummary[]; meta: { limit: number } }>(`/creator/articles/${articleId}/revisions`, {
      raw: true,
    })
      .then((page) => {
        if (!cancelled) {
          setList(page.data);
          setLimit(page.meta.limit);
        }
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [open, articleId]);

  async function select(revision: RevisionSummary) {
    setLoadingId(revision.id);
    try {
      setSelected(await apiRequest<RevisionDetail>(`/creator/articles/${articleId}/revisions/${revision.id}`));
    } catch {
      setFailed(true);
    } finally {
      setLoadingId(null);
    }
  }

  async function restore() {
    if (!selected) {
      return;
    }
    setRestoring(true);
    const ok = await onRestore(selected);
    setRestoring(false);
    setConfirming(false);
    if (ok) {
      onOpenChange(false);
    }
  }

  const when = (value: string) => format.dateTime(new Date(value), { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={t('historyTitle')}
        description={limit ? `${t('historyHint')} ${t('historyLimit', { limit })}` : t('historyHint')}
        cancelLabel={common('close')}
        size="xl"
      >
        {failed ? (
          <div className="mt-5">
            <ErrorState message={messageFor(null)} />
          </div>
        ) : list === null ? (
          <div className="mt-5 space-y-2" aria-busy>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : list.length === 0 ? (
          <EmptyState className="mt-5 border-0" icon={History} title={t('historyEmpty')} description={t('historyEmptyBody')} />
        ) : (
          <div className="mt-5 grid gap-5 md:grid-cols-[15rem_minmax(0,1fr)]">
            <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
              {list.map((revision) => (
                <li key={revision.id}>
                  <button
                    type="button"
                    className={cn(
                      'w-full rounded-md border px-3 py-2.5 text-left transition-colors',
                      selected?.id === revision.id
                        ? 'border-primary bg-primary-soft'
                        : 'border-transparent hover:bg-surface-muted',
                    )}
                    aria-current={selected?.id === revision.id || undefined}
                    disabled={loadingId !== null}
                    onClick={() => void select(revision)}
                  >
                    <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                      {t('versionLabel', { version: revision.version })}
                      {revision.kept ? (
                        <Badge tone="primary" title={t('historyKeptHint')}>
                          {t('historyKept')}
                        </Badge>
                      ) : null}
                    </span>
                    <span className="block text-xs text-muted">{when(revision.createdAt)}</span>
                    <span className="block truncate text-xs text-subtle">
                      {revision.title || t('untitled')} · {t('words', { count: revision.wordCount })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="max-h-[60vh] min-h-48 overflow-y-auto rounded-md border border-border p-5">
              {loadingId ? (
                <div className="space-y-3" aria-busy>
                  <Skeleton className="h-8 w-2/3" />
                  <Skeleton className="h-40 w-full" />
                </div>
              ) : selected ? (
                <article>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-muted">
                      {t('versionLabel', { version: selected.version })} · {when(selected.createdAt)}
                    </p>
                    <Button type="button" size="sm" disabled={disabled} onClick={() => setConfirming(true)}>
                      <RotateCcw aria-hidden />
                      {t('restoreVersion')}
                    </Button>
                  </div>
                  <h2 className="font-serif text-2xl leading-tight text-foreground">{selected.title || t('untitled')}</h2>
                  {selected.subtitle ? <p className="mt-2 text-muted">{selected.subtitle}</p> : null}
                  <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                    <div>
                      <dt className="inline">{t('category')}: </dt>
                      <dd className="inline">{selected.category ?? t('categoryNone')}</dd>
                    </div>
                    {selected.topics.length > 0 ? (
                      <div>
                        <dt className="inline">{t('topics')}: </dt>
                        <dd className="inline">{selected.topics.join(', ')}</dd>
                      </div>
                    ) : null}
                    {selected.tags.length > 0 ? (
                      <div>
                        <dt className="inline">{t('tags')}: </dt>
                        <dd className="inline">{selected.tags.join(', ')}</dd>
                      </div>
                    ) : null}
                  </dl>
                  {selected.coverUrl ? (
                    <figure className="mt-4">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private media is served by the API with session cookies */}
                      <img
                        src={selected.coverUrl}
                        alt={selected.coverAlt}
                        className="aspect-[16/9] w-full rounded-md object-cover"
                      />
                      {selected.coverCredit ? (
                        <figcaption className="mt-2 text-center text-[0.8125rem] text-subtle">
                          {selected.coverCredit}
                        </figcaption>
                      ) : null}
                    </figure>
                  ) : null}
                  <ArticleRenderer doc={selected.content} className="mt-5 text-[1.0625rem]" />
                </article>
              ) : (
                <p className="text-sm text-muted">{t('historySelect')}</p>
              )}
            </div>
          </div>
        )}
      </Dialog>
      <Dialog
        open={confirming}
        onOpenChange={(next) => !restoring && setConfirming(next)}
        title={t('restoreTitle', { version: selected?.version ?? 0 })}
        description={t('restoreBody')}
        confirmLabel={t('restoreVersion')}
        cancelLabel={common('cancel')}
        keepOpen
        loading={restoring}
        onConfirm={() => void restore()}
      />
    </>
  );
}
