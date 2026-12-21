'use client';

import { Eye, EyeOff, Loader2, Lock, LockOpen, Search, ShieldCheck, XCircle } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { useAuth } from '@/lib/auth/provider';
import { hasPermission } from '@/lib/auth/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/textarea';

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

type ManagedArticle = {
  id: string;
  slug: string;
  title: string;
  commentsEnabled: boolean;
  visibleCommentCount: number;
};

type ReportsPayload = {
  openCount: number;
  items: ReportItem[];
};

type StatusFilter = 'ALL' | 'OPEN' | 'RESOLVED' | 'DISMISSED';

type PendingAction =
  | { kind: 'hide'; commentId: string }
  | { kind: 'restore'; commentId: string }
  | { kind: 'resolve'; reportId: string }
  | { kind: 'dismiss'; reportId: string }
  | { kind: 'toggleArticle'; articleId: string; articleTitle: string; enabled: boolean };

export function ModerationQueue() {
  const t = useTranslations('moderation');
  const common = useTranslations('common');
  const format = useFormatter();
  const { user } = useAuth();
  const canManageArticleComments = hasPermission(user, 'article.comments.manage');

  const [status, setStatus] = useState<StatusFilter>('OPEN');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [openCount, setOpenCount] = useState(0);
  const [items, setItems] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [articles, setArticles] = useState<ManagedArticle[]>([]);
  const [articlesLoading, setArticlesLoading] = useState(false);

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status !== 'ALL') params.set('status', status);
      if (appliedSearch) params.set('q', appliedSearch);
      const data = await apiRequest<ReportsPayload>(`/admin/moderation/reports?${params.toString()}`);
      setOpenCount(data.openCount ?? 0);
      setItems(data.items ?? []);
    } catch {
      toast.error(t('actionError'));
    } finally {
      setLoading(false);
    }
  }, [status, appliedSearch, t]);

  const loadArticles = useCallback(async () => {
    if (!canManageArticleComments) return;
    setArticlesLoading(true);
    try {
      const data = await apiRequest<ManagedArticle[]>('/admin/moderation/articles');
      setArticles(data ?? []);
    } catch {
      toast.error(t('actionError'));
    } finally {
      setArticlesLoading(false);
    }
  }, [canManageArticleComments, t]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (status !== 'ALL') params.set('status', status);
    if (appliedSearch) params.set('q', appliedSearch);
    apiRequest<ReportsPayload>(`/admin/moderation/reports?${params.toString()}`)
      .then((data) => {
        if (cancelled) return;
        setOpenCount(data.openCount ?? 0);
        setItems(data.items ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        toast.error(t('actionError'));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [status, appliedSearch, t]);

  useEffect(() => {
    if (!canManageArticleComments) return;
    let cancelled = false;
    apiRequest<ManagedArticle[]>('/admin/moderation/articles')
      .then((data) => {
        if (cancelled) return;
        setArticles(data ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        toast.error(t('actionError'));
      });
    return () => {
      cancelled = true;
    };
  }, [canManageArticleComments, t]);

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
  }

  function openActionDialog(action: PendingAction) {
    setPendingAction(action);
    setReasonText('');
    setDialogError(null);
  }

  function closeActionDialog(open: boolean) {
    if (!open && !submitting) {
      setPendingAction(null);
      setDialogError(null);
    }
  }

  async function confirmPendingAction() {
    if (!pendingAction || submitting) return;
    const trimmed = reasonText.trim();
    if (trimmed.length < 3) {
      setDialogError(t('reasonValidation'));
      return;
    }

    setSubmitting(true);
    setDialogError(null);
    try {
      switch (pendingAction.kind) {
        case 'hide':
          await apiRequest(`/admin/moderation/comments/${pendingAction.commentId}/hide`, {
            method: 'POST',
            body: { reason: trimmed },
            csrf: true,
          });
          break;
        case 'restore':
          await apiRequest(`/admin/moderation/comments/${pendingAction.commentId}/restore`, {
            method: 'POST',
            body: { reason: trimmed },
            csrf: true,
          });
          break;
        case 'resolve':
          await apiRequest(`/admin/moderation/reports/${pendingAction.reportId}/resolve`, {
            method: 'POST',
            body: { note: trimmed },
            csrf: true,
          });
          break;
        case 'dismiss':
          await apiRequest(`/admin/moderation/reports/${pendingAction.reportId}/dismiss`, {
            method: 'POST',
            body: { note: trimmed },
            csrf: true,
          });
          break;
        case 'toggleArticle':
          await apiRequest(`/admin/moderation/articles/${pendingAction.articleId}/comments`, {
            method: 'PATCH',
            body: { enabled: pendingAction.enabled, reason: trimmed },
            csrf: true,
          });
          break;
      }

      toast.success(t('actionSuccess'));
      setPendingAction(null);
      setReasonText('');
      await Promise.all([load(), loadArticles()]);
    } catch (err) {
      setDialogError(isApiError(err) ? err.message : t('actionError'));
    } finally {
      setSubmitting(false);
    }
  }

  const dialogMeta = pendingAction
    ? (() => {
        switch (pendingAction.kind) {
          case 'hide':
            return {
              title: t('dialogHideTitle'),
              description: t('dialogHideDescription'),
              confirmLabel: t('hide'),
              fieldLabel: t('reasonLabel'),
              placeholder: t('reasonPlaceholder'),
              danger: true,
            };
          case 'restore':
            return {
              title: t('dialogRestoreTitle'),
              description: t('dialogRestoreDescription'),
              confirmLabel: t('restore'),
              fieldLabel: t('reasonLabel'),
              placeholder: t('reasonPlaceholder'),
              danger: false,
            };
          case 'resolve':
            return {
              title: t('dialogResolveTitle'),
              description: t('dialogResolveDescription'),
              confirmLabel: t('resolve'),
              fieldLabel: t('noteLabel'),
              placeholder: t('notePlaceholder'),
              danger: false,
            };
          case 'dismiss':
            return {
              title: t('dialogDismissTitle'),
              description: t('dialogDismissDescription'),
              confirmLabel: t('dismiss'),
              fieldLabel: t('noteLabel'),
              placeholder: t('notePlaceholder'),
              danger: false,
            };
          case 'toggleArticle':
            return pendingAction.enabled
              ? {
                  title: t('dialogEnableCommentsTitle', { title: pendingAction.articleTitle }),
                  description: t('dialogEnableCommentsDescription'),
                  confirmLabel: t('enableComments'),
                  fieldLabel: t('reasonLabel'),
                  placeholder: t('reasonPlaceholder'),
                  danger: false,
                }
              : {
                  title: t('dialogDisableCommentsTitle', { title: pendingAction.articleTitle }),
                  description: t('dialogDisableCommentsDescription'),
                  confirmLabel: t('disableComments'),
                  fieldLabel: t('reasonLabel'),
                  placeholder: t('reasonPlaceholder'),
                  danger: true,
                };
        }
      })()
    : null;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl tracking-tight text-foreground">{t('title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('subtitle')}</p>
        </div>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
          {t('openCount', { count: openCount })}
        </span>
      </header>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(['OPEN', 'RESOLVED', 'DISMISSED', 'ALL'] as const).map((s) => (
              <Button
                key={s}
                type="button"
                size="sm"
                variant={status === s ? 'primary' : 'secondary'}
                onClick={() => setStatus(s)}
              >
                {t(
                  s === 'ALL'
                    ? 'statusAll'
                    : s === 'OPEN'
                      ? 'statusOpen'
                      : s === 'RESOLVED'
                        ? 'statusResolved'
                        : 'statusDismissed',
                )}
              </Button>
            ))}
          </div>

          <form onSubmit={handleSearch} className="flex items-center gap-2">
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
              {t('searchButton')}
            </Button>
          </form>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            <span>{common('loading')}</span>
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
                    <time dateTime={report.createdAt}>
                      {format.dateTime(new Date(report.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}
                    </time>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!report.article.commentsEnabled ? (
                      <span className="rounded bg-warning-soft px-2 py-0.5 font-medium text-warning">
                        {t('commentsClosedBadge')}
                      </span>
                    ) : null}
                    {report.article.slug ? (
                      <Link href={`/articles/${report.article.slug}#discussion`} className="font-medium text-primary hover:underline">
                        {report.article.title}
                      </Link>
                    ) : (
                      <span>{report.article.title}</span>
                    )}
                  </div>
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
                      onClick={() => openActionDialog({ kind: 'hide', commentId: report.comment.id })}
                    >
                      <EyeOff className="size-3.5" aria-hidden />
                      {t('hide')}
                    </Button>
                  ) : report.comment.status === 'HIDDEN' ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => openActionDialog({ kind: 'restore', commentId: report.comment.id })}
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
                        onClick={() => openActionDialog({ kind: 'resolve', reportId: report.id })}
                      >
                        <ShieldCheck className="size-3.5" aria-hidden />
                        {t('resolve')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => openActionDialog({ kind: 'dismiss', reportId: report.id })}
                      >
                        <XCircle className="size-3.5" aria-hidden />
                        {t('dismiss')}
                      </Button>
                    </>
                  ) : null}

                  {canManageArticleComments ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        openActionDialog({
                          kind: 'toggleArticle',
                          articleId: report.article.id,
                          articleTitle: report.article.title,
                          enabled: !report.article.commentsEnabled,
                        })
                      }
                    >
                      {report.article.commentsEnabled ? (
                        <>
                          <Lock className="size-3.5" aria-hidden />
                          {t('disableComments')}
                        </>
                      ) : (
                        <>
                          <LockOpen className="size-3.5" aria-hidden />
                          {t('enableComments')}
                        </>
                      )}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canManageArticleComments ? (
        <section className="space-y-4 border-t border-border pt-6">
          <div>
            <h2 className="font-serif text-xl tracking-tight text-foreground">{t('articleControlsTitle')}</h2>
            <p className="mt-1 text-sm text-muted">{t('articleControlsSubtitle')}</p>
          </div>

          {articlesLoading && articles.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-muted">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              <span>{common('loading')}</span>
            </div>
          ) : articles.length === 0 ? (
            <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
              {t('articleControlsEmpty')}
            </p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
              {articles.map((article) => (
                <li
                  key={article.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/articles/${article.slug}#discussion`}
                        className="truncate text-sm font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {article.title}
                      </Link>
                      <span
                        className={
                          article.commentsEnabled
                            ? 'rounded bg-success-soft px-2 py-0.5 text-xs font-medium text-success'
                            : 'rounded bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning'
                        }
                      >
                        {article.commentsEnabled ? t('commentsOpenBadge') : t('commentsClosedBadge')}
                      </span>
                    </div>
                    <p className="text-xs text-muted">
                      {t('articleCommentCount', { count: article.visibleCommentCount })}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="self-start sm:self-auto"
                    onClick={() =>
                      openActionDialog({
                        kind: 'toggleArticle',
                        articleId: article.id,
                        articleTitle: article.title,
                        enabled: !article.commentsEnabled,
                      })
                    }
                  >
                    {article.commentsEnabled ? (
                      <>
                        <Lock className="size-3.5" aria-hidden />
                        {t('disableComments')}
                      </>
                    ) : (
                      <>
                        <LockOpen className="size-3.5" aria-hidden />
                        {t('enableComments')}
                      </>
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <Dialog
        open={pendingAction !== null}
        onOpenChange={closeActionDialog}
        title={dialogMeta?.title ?? ''}
        description={dialogMeta?.description}
        confirmLabel={dialogMeta?.confirmLabel}
        cancelLabel={common('cancel')}
        danger={dialogMeta?.danger}
        keepOpen
        loading={submitting}
        confirmDisabled={reasonText.trim().length < 3}
        onConfirm={() => void confirmPendingAction()}
      >
        <div className="mt-4 space-y-3">
          <FormField id="moderation-action-reason" label={dialogMeta?.fieldLabel ?? t('reasonLabel')}>
            <Textarea
              id="moderation-action-reason"
              rows={3}
              maxLength={500}
              value={reasonText}
              disabled={submitting}
              placeholder={dialogMeta?.placeholder}
              onChange={(event) => {
                setReasonText(event.target.value);
                if (dialogError) setDialogError(null);
              }}
            />
          </FormField>
          {dialogError ? <Alert tone="error">{dialogError}</Alert> : null}
        </div>
      </Dialog>
    </div>
  );
}
