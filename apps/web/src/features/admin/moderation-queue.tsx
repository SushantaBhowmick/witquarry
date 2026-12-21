'use client';

import { Eye, EyeOff, Loader2, Search, ShieldCheck, XCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { Button } from '@/components/ui/button';

type ReportItem = {
  id: string;
  reason: string;
  description: string | null;
  reportedBody: string;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
  comment: {
    id: string;
    parentId: string | null;
    body: string;
    status: 'VISIBLE' | 'HIDDEN' | 'DELETED';
    hiddenReason: string | null;
    createdAt: string;
    editedAt: string | null;
    author: {
      userId: string;
      email: string;
      status: string;
      displayName: string;
      username: string | null;
    };
  };
  article: {
    id: string;
    slug: string | null;
    title: string;
    commentsEnabled: boolean;
  };
};

type ReportsPayload = {
  openCount: number;
  items: ReportItem[];
};

const STATUS_TABS = ['OPEN', 'RESOLVED', 'DISMISSED', 'ALL'] as const;

export function ModerationQueue() {
  const t = useTranslations('moderation');
  const [status, setStatus] = useState<(typeof STATUS_TABS)[number]>('OPEN');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ReportItem[]>([]);
  const [openCount, setOpenCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ status });
    if (query) params.set('q', query);
    try {
      const data = await apiRequest<ReportsPayload>(`/admin/moderation/reports?${params.toString()}`);
      setItems(data.items);
      setOpenCount(data.openCount);
    } catch (err) {
      toast.error(isApiError(err) ? err.message : t('actionError'));
    } finally {
      setLoading(false);
    }
  }, [status, query, t]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ status });
    if (query) params.set('q', query);
    apiRequest<ReportsPayload>(`/admin/moderation/reports?${params.toString()}`)
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
        setOpenCount(data.openCount);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        toast.error(isApiError(err) ? err.message : t('actionError'));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [status, query, t]);

  function handleSearch(event: FormEvent) {
    event.preventDefault();
    setQuery(searchInput.trim());
  }

  async function runCommentAction(commentId: string, action: 'hide' | 'restore') {
    const reason = window.prompt(t('reasonPrompt'));
    if (!reason || reason.trim().length < 3) return;
    setBusyId(commentId);
    try {
      await apiRequest(`/admin/moderation/comments/${commentId}/${action}`, {
        method: 'POST',
        body: { reason: reason.trim() },
      });
      toast.success(t('actionSuccess'));
      await load();
    } catch (err) {
      toast.error(isApiError(err) ? err.message : t('actionError'));
    } finally {
      setBusyId(null);
    }
  }

  async function runReportAction(reportId: string, action: 'resolve' | 'dismiss') {
    const note = window.prompt(t('notePrompt'));
    if (!note || note.trim().length < 3) return;
    setBusyId(reportId);
    try {
      await apiRequest(`/admin/moderation/reports/${reportId}/${action}`, {
        method: 'POST',
        body: { note: note.trim() },
      });
      toast.success(t('actionSuccess'));
      await load();
    } catch (err) {
      toast.error(isApiError(err) ? err.message : t('actionError'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-3xl tracking-tight text-foreground">{t('title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('subtitle')}</p>
        </div>
        <span className="inline-flex w-fit items-center rounded-full bg-accent/10 px-3 py-1 text-xs font-medium text-accent">
          {t('openCount', { count: openCount })}
        </span>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => (
            <Button
              key={tab}
              type="button"
              size="sm"
              variant={status === tab ? 'primary' : 'secondary'}
              onClick={() => setStatus(tab)}
            >
              {t(`status${tab[0]}${tab.slice(1).toLowerCase()}` as 'statusOpen' | 'statusResolved' | 'statusDismissed' | 'statusAll')}
            </Button>
          ))}
        </div>

        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-subtle" aria-hidden />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="h-9 rounded-md border border-border-strong bg-surface pr-3 pl-8 text-sm text-foreground outline-none focus-visible:border-primary"
            />
          </div>
          <Button type="submit" size="sm" variant="secondary">
            Search
          </Button>
        </form>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          <span>Loading...</span>
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">{t('empty')}</p>
      ) : (
        <ul className="space-y-4">
          {items.map((report) => (
            <li key={report.id} className="space-y-3 rounded-lg border border-border bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-surface-muted px-2 py-0.5 font-medium text-foreground">
                    {report.reason}
                  </span>
                  <span className="rounded bg-primary/10 px-2 py-0.5 font-medium text-primary">
                    {report.status}
                  </span>
                  <span>
                    Comment: <strong>{report.comment.status}</strong>
                  </span>
                  <time dateTime={report.createdAt}>{new Date(report.createdAt).toLocaleString()}</time>
                </div>
                {report.article.slug ? (
                  <Link href={`/articles/${report.article.slug}#discussion`} className="font-medium text-primary hover:underline">
                    {report.article.title}
                  </Link>
                ) : (
                  <span>{report.article.title}</span>
                )}
              </div>

              <div className="text-xs text-muted">
                Commenter: <strong className="text-foreground">{report.comment.author.displayName}</strong> ({report.comment.author.email})
              </div>

              <div className="rounded-md border border-border bg-surface-muted/40 p-3 text-sm">
                <p className="text-xs font-medium text-muted">{t('reportedText')}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-foreground">{report.reportedBody}</p>
                {report.description ? (
                  <p className="mt-2 border-t border-border pt-2 text-xs text-muted">Note: {report.description}</p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {report.comment.status === 'VISIBLE' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busyId === report.comment.id}
                    onClick={() => void runCommentAction(report.comment.id, 'hide')}
                  >
                    <EyeOff className="size-3.5" aria-hidden />
                    {t('hide')}
                  </Button>
                ) : report.comment.status === 'HIDDEN' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busyId === report.comment.id}
                    onClick={() => void runCommentAction(report.comment.id, 'restore')}
                  >
                    <Eye className="size-3.5" aria-hidden />
                    {t('restore')}
                  </Button>
                ) : null}

                {report.status === 'OPEN' ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === report.id}
                      onClick={() => void runReportAction(report.id, 'resolve')}
                    >
                      <ShieldCheck className="size-3.5" aria-hidden />
                      {t('resolve')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === report.id}
                      onClick={() => void runReportAction(report.id, 'dismiss')}
                    >
                      <XCircle className="size-3.5" aria-hidden />
                      {t('dismiss')}
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
