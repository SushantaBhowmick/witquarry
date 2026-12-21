'use client';

import { History, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import type { DiscoveryPreferences, ReadingHistoryItem } from '@/lib/discovery/types';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Switch } from '@/components/ui/switch';

export function ReadingHistoryView() {
  const t = useTranslations('discovery');
  const format = useFormatter();

  const [prefs, setPrefs] = useState<DiscoveryPreferences | null>(null);
  const [savingPref, setSavingPref] = useState(false);
  const [items, setItems] = useState<ReadingHistoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const loadHistory = useCallback(async (targetPage: number, append: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<ReadingHistoryItem[]>(
        `/me/reading-history?page=${targetPage}&pageSize=20`,
      );
      setItems((prev) => (append ? [...prev, ...data] : data));
      setHasMore(data.length === 20);
      setPage(targetPage);
    } catch {
      setError(t('historyLoadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      apiRequest<DiscoveryPreferences>('/me/preferences'),
      apiRequest<ReadingHistoryItem[]>('/me/reading-history?page=1&pageSize=20'),
    ])
      .then(([prefData, historyData]) => {
        if (cancelled) return;
        setPrefs(prefData);
        setItems(historyData);
        setHasMore(historyData.length === 20);
        setPage(1);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError(t('historyLoadError'));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  async function updatePref(patch: Partial<DiscoveryPreferences>) {
    if (!prefs) return;
    setSavingPref(true);
    setError(null);
    try {
      const updated = await apiRequest<DiscoveryPreferences>('/me/preferences', {
        method: 'PATCH',
        csrf: true,
        body: patch,
      });
      setPrefs(updated);
    } catch {
      setError(t('prefSaveError'));
    } finally {
      setSavingPref(false);
    }
  }

  async function removeEntry(articleId: string) {
    setError(null);
    try {
      await apiRequest(`/me/reading-history/${articleId}`, {
        method: 'DELETE',
        csrf: true,
      });
      setItems((prev) => prev.filter((item) => item.articleId !== articleId));
    } catch {
      setError(t('historyRemoveError'));
    }
  }

  async function clearAll() {
    setClearing(true);
    setError(null);
    try {
      await apiRequest('/me/reading-history', {
        method: 'DELETE',
        csrf: true,
      });
      setItems([]);
      setHasMore(false);
      setClearDialogOpen(false);
    } catch {
      setError(t('historyClearError'));
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title={t('historyTitle')}
        description={t('historyDescription')}
        actions={
          items.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setClearDialogOpen(true)}
            >
              <Trash2 className="mr-2 h-4 w-4" aria-hidden />
              {t('clearAllHistory')}
            </Button>
          ) : undefined
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}

      <Card className="space-y-5 p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <label htmlFor="save-reading-history" className="text-sm font-medium text-foreground">
              {t('saveHistoryLabel')}
            </label>
            <p className="mt-1 text-xs text-muted">{t('saveHistoryDescription')}</p>
          </div>
          <Switch
            id="save-reading-history"
            checked={prefs?.readingHistoryEnabled ?? false}
            disabled={!prefs || savingPref}
            onCheckedChange={(checked) => void updatePref({ readingHistoryEnabled: checked })}
          />
        </div>

        <div className="flex items-start justify-between gap-4 border-t border-border pt-4">
          <div>
            <label htmlFor="history-personalization" className="text-sm font-medium text-foreground">
              {t('historyPersonalizationLabel')}
            </label>
            <p className="mt-1 text-xs text-muted">{t('historyPersonalizationDescription')}</p>
          </div>
          <Switch
            id="history-personalization"
            checked={prefs?.historyPersonalizationEnabled ?? false}
            disabled={!prefs || savingPref}
            onCheckedChange={(checked) =>
              void updatePref({ historyPersonalizationEnabled: checked })
            }
          />
        </div>
      </Card>

      {loading && items.length === 0 ? (
        <p className="text-sm text-muted">{t('loadingHistory')}</p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={History}
          title={t('historyEmptyTitle')}
          description={t('historyEmptyBody')}
        />
      ) : (
        <div className="space-y-4">
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {items.map((item) => {
              const lastReadLabel = format.dateTime(new Date(item.lastReadAt), {
                dateStyle: 'medium',
                timeStyle: 'short',
              });
              return (
                <li
                  key={item.articleId}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    {item.unavailable || !item.article ? (
                      <p className="text-sm font-medium text-muted">
                        {t('unavailableArticle')}
                      </p>
                    ) : (
                      <>
                        <Link
                          href={`/articles/${item.article.slug}`}
                          className="font-serif text-lg text-foreground no-underline hover:text-primary"
                        >
                          {item.article.title}
                        </Link>
                        <p className="text-xs text-muted">{item.article.author.displayName}</p>
                      </>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span>{t('lastReadOn', { date: lastReadLabel })}</span>
                      {item.completedAt ? (
                        <Badge tone="success">{t('completedBadge')}</Badge>
                      ) : item.revisionUpdated ? (
                        <Badge tone="neutral">{t('articleUpdated')}</Badge>
                      ) : (
                        <span>· {t('percentRead', { percent: item.progressPercent })}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {!item.unavailable && item.article ? (
                      <Button asChild variant="secondary" size="sm">
                        <Link
                          href={
                            item.completedAt
                              ? `/articles/${item.article.slug}?fromStart=1`
                              : `/articles/${item.article.slug}`
                          }
                        >
                          {item.completedAt ? t('readAgain') : t('continueReadingCta')}
                        </Link>
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void removeEntry(item.articleId)}
                    >
                      {t('removeEntry')}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>

          {hasMore ? (
            <div>
              <Button
                variant="secondary"
                size="sm"
                disabled={loading}
                onClick={() => void loadHistory(page + 1, true)}
              >
                {loading ? t('loadingHistory') : t('loadMore')}
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <Dialog
        open={clearDialogOpen}
        onOpenChange={setClearDialogOpen}
        title={t('clearDialogTitle')}
        description={t('clearDialogBody')}
        cancelLabel={t('cancel')}
        confirmLabel={clearing ? t('clearing') : t('clearAllHistory')}
        onConfirm={() => void clearAll()}
      >
        <p className="text-sm text-muted">{t('clearDialogNote')}</p>
      </Dialog>
    </div>
  );
}
