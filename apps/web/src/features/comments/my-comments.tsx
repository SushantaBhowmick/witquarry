'use client';

import { Loader2, Trash2 } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

type MyCommentItem = {
  id: string;
  parentId: string | null;
  body: string | null;
  status: 'VISIBLE' | 'HIDDEN' | 'DELETED';
  createdAt: string;
  editedAt: string | null;
  article: { slug: string; title: string } | null;
};

export function MyCommentsView() {
  const t = useTranslations('comments');
  const format = useFormatter();
  const [items, setItems] = useState<MyCommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function loadPage(targetPage: number) {
    setLoading(true);
    try {
      const data = await apiRequest<MyCommentItem[]>(`/me/comments?page=${targetPage}`);
      setItems((prev) => (targetPage > 1 ? [...prev, ...data] : data));
      setPage(targetPage);
      setHasMore(data.length >= 20);
    } catch {
      toast.error(t('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    apiRequest<MyCommentItem[]>('/me/comments?page=1')
      .then((data) => {
        if (cancelled) return;
        setItems(data);
        setPage(1);
        setHasMore(data.length >= 20);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        toast.error(t('errorGeneric'));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  async function handleDelete(id: string) {
    setDeleting(true);
    try {
      await apiRequest(`/comments/${id}`, { method: 'DELETE', csrf: true });
      setItems((prev) => prev.map((c) => (c.id === id ? { ...c, status: 'DELETED', body: null } : c)));
      setPendingDeleteId(null);
    } catch (err) {
      toast.error(isApiError(err) ? err.message : t('errorGeneric'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-serif text-3xl tracking-tight text-foreground">{t('myCommentsTitle')}</h1>
        <p className="mt-2 text-sm text-muted">{t('myCommentsSubtitle')}</p>
      </header>

      {loading && items.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          <span>Loading...</span>
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted">{t('myCommentsEmpty')}</p>
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <li key={item.id} className="rounded-lg border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <div>
                  {item.article ? (
                    <Link
                      href={`/articles/${item.article.slug}#discussion`}
                      className="font-medium text-foreground no-underline hover:text-primary"
                    >
                      {item.article.title}
                    </Link>
                  ) : (
                    <span>{t('articleUnavailable')}</span>
                  )}
                  <span className="mx-1.5">·</span>
                  <time dateTime={item.createdAt}>{format.dateTime(new Date(item.createdAt), { dateStyle: 'medium' })}</time>
                  {item.editedAt ? <span> · {t('edited')}</span> : null}
                </div>
                <div className="flex items-center gap-2">
                  {item.status === 'HIDDEN' ? (
                    <span className="rounded bg-accent/10 px-2 py-0.5 text-[0.6875rem] font-medium text-accent">
                      {t('statusHidden')}
                    </span>
                  ) : item.status === 'DELETED' ? (
                    <span className="rounded bg-surface-muted px-2 py-0.5 text-[0.6875rem] text-muted">
                      {t('statusDeleted')}
                    </span>
                  ) : null}
                  {item.status !== 'DELETED' ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-xs text-muted hover:text-accent"
                      onClick={() => setPendingDeleteId(item.id)}
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                      {t('delete')}
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-foreground">
                {item.status === 'DELETED' ? t('deletedPlaceholder') : item.body}
              </p>
            </li>
          ))}
        </ul>
      )}

      {hasMore ? (
        <Button type="button" variant="secondary" size="sm" disabled={loading} onClick={() => void loadPage(page + 1)}>
          {t('loadMore')}
        </Button>
      ) : null}
      <Dialog
        open={pendingDeleteId !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDeleteId(null);
        }}
        title={t('deleteTitle')}
        description={t('deleteConfirm')}
        cancelLabel={t('cancel')}
        confirmLabel={t('delete')}
        danger
        keepOpen
        loading={deleting}
        onConfirm={() => {
          if (pendingDeleteId) void handleDelete(pendingDeleteId);
        }}
      />
    </div>
  );
}
