'use client';

import { Flag, Loader2, MessageSquare, Pencil, Trash2 } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import type { PageMeta } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/provider';
import { withReturnTo } from '@/lib/auth/return-to';
import type { PublicArticleComments, PublicCommentItem } from '@/lib/public/types';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

const COMMENT_MAX = 2000;
const REPORT_REASONS = ['SPAM', 'HARASSMENT', 'HATE', 'INAPPROPRIATE', 'PRIVACY', 'OTHER'] as const;

type ViewerCommentState = {
  identity: {
    displayName: string | null;
    isAuthor: boolean;
    needsDisplayName: boolean;
  };
  ownedCommentIds: string[];
  reportedCommentIds: string[];
};

type ArticleDiscussionProps = {
  articleId: string;
  slug: string;
  initial: PublicArticleComments;
  initialMeta: PageMeta;
};

export function ArticleDiscussion({ articleId, slug, initial, initialMeta }: ArticleDiscussionProps) {
  const t = useTranslations('comments');
  const locale = useLocale();
  const format = useFormatter();
  const auth = useAuth();
  const signedIn = auth.status === 'authenticated' || auth.status === 'mfa_enrollment_required';

  const [comments, setComments] = useState<PublicCommentItem[]>(initial.items);
  const [visibleCount, setVisibleCount] = useState(initial.visibleCount);
  const [commentsEnabled] = useState(initial.commentsEnabled);
  const [page, setPage] = useState(initialMeta.page);
  const [totalRoots, setTotalRoots] = useState(initialMeta.total);
  const [loadingMore, setLoadingMore] = useState(false);

  const [viewerState, setViewerState] = useState<ViewerCommentState | null>(null);
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PublicCommentItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Per-thread UI state
  const [repliesByRoot, setRepliesByRoot] = useState<Record<string, { items: PublicCommentItem[]; page: number; total: number; open: boolean; loading: boolean }>>({});
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [replySubmitting, setReplySubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);

  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<(typeof REPORT_REASONS)[number]>('SPAM');
  const [reportDescription, setReportDescription] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    apiRequest<ViewerCommentState>(`/me/articles/${articleId}/comment-state`)
      .then((state) => {
        if (!cancelled) setViewerState(state);
      })
      .catch(() => {
        if (!cancelled) setViewerState(null);
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, articleId]);

  const activeViewerState = signedIn ? viewerState : null;
  const ownedIds = new Set(activeViewerState?.ownedCommentIds ?? []);
  const reportedIds = new Set(activeViewerState?.reportedCommentIds ?? []);

  async function handlePostRoot(event: FormEvent) {
    event.preventDefault();
    if (submitting || !commentsEnabled) return;
    setFormError(null);
    const trimmed = body.trim();
    if (!trimmed) return;

    setSubmitting(true);
    try {
      const payload: { body: string; displayName?: string } = { body: trimmed };
      if (viewerState?.identity.needsDisplayName && displayNameInput.trim()) {
        payload.displayName = displayNameInput.trim();
      }
      const created = await apiRequest<PublicCommentItem>(`/articles/${articleId}/comments`, {
        method: 'POST',
        body: payload,
        csrf: true,
      });
      setComments((prev) => [created, ...prev]);
      setVisibleCount((c) => c + 1);
      setTotalRoots((c) => c + 1);
      setBody('');
      setViewerState((prev) =>
        prev
          ? {
              ...prev,
              identity: {
                ...prev.identity,
                displayName: prev.identity.displayName ?? payload.displayName ?? created.author?.displayName ?? null,
                needsDisplayName: false,
              },
              ownedCommentIds: [...prev.ownedCommentIds, created.id],
            }
          : prev,
      );
    } catch (err) {
      setFormError(isApiError(err) ? err.message : t('errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  }

  async function loadReplies(rootId: string, nextPage = 1) {
    setRepliesByRoot((prev) => ({
      ...prev,
      [rootId]: {
        items: prev[rootId]?.items ?? [],
        page: prev[rootId]?.page ?? 0,
        total: prev[rootId]?.total ?? 0,
        open: true,
        loading: true,
      },
    }));
    try {
      const items = await apiRequest<PublicCommentItem[]>(
        `/public/articles/${encodeURIComponent(slug)}/comments/${rootId}/replies?page=${nextPage}`,
      );
      setRepliesByRoot((prev) => {
        const existing = nextPage > 1 ? (prev[rootId]?.items ?? []) : [];
        const combined = [...existing, ...items];
        return {
          ...prev,
          [rootId]: {
            items: combined,
            page: nextPage,
            total: items.length === 0 ? combined.length : Math.max(combined.length, prev[rootId]?.total ?? combined.length),
            open: true,
            loading: false,
          },
        };
      });
    } catch {
      toast.error(t('errorGeneric'));
      setRepliesByRoot((prev) => ({
        ...prev,
        [rootId]: { ...(prev[rootId] ?? { items: [], page: 0, total: 0, open: true }), loading: false },
      }));
    }
  }

  async function handlePostReply(rootId: string, event: FormEvent) {
    event.preventDefault();
    if (replySubmitting || !commentsEnabled) return;
    const trimmed = replyBody.trim();
    if (!trimmed) return;

    setReplySubmitting(true);
    try {
      const payload: { body: string; parentId: string; displayName?: string } = {
        body: trimmed,
        parentId: rootId,
      };
      if (viewerState?.identity.needsDisplayName && displayNameInput.trim()) {
        payload.displayName = displayNameInput.trim();
      }
      const created = await apiRequest<PublicCommentItem>(`/articles/${articleId}/comments`, {
        method: 'POST',
        body: payload,
        csrf: true,
      });
      setComments((prev) =>
        prev.map((c) => (c.id === rootId ? { ...c, replyCount: c.replyCount + 1 } : c)),
      );
      setVisibleCount((c) => c + 1);
      setRepliesByRoot((prev) => {
        const current = prev[rootId];
        return {
          ...prev,
          [rootId]: {
            items: [...(current?.items ?? []), created],
            page: current?.page || 1,
            total: (current?.total ?? 0) + 1,
            open: true,
            loading: false,
          },
        };
      });
      setViewerState((prev) =>
        prev
          ? {
              ...prev,
              identity: {
                ...prev.identity,
                displayName: prev.identity.displayName ?? payload.displayName ?? created.author?.displayName ?? null,
                needsDisplayName: false,
              },
              ownedCommentIds: [...prev.ownedCommentIds, created.id],
            }
          : prev,
      );
      setReplyBody('');
      setReplyTargetId(null);
    } catch (err) {
      toast.error(isApiError(err) ? err.message : t('errorGeneric'));
    } finally {
      setReplySubmitting(false);
    }
  }

  async function handleSaveEdit(comment: PublicCommentItem, event: FormEvent) {
    event.preventDefault();
    if (editSubmitting) return;
    const trimmed = editBody.trim();
    if (!trimmed) return;
    setEditSubmitting(true);
    try {
      const updated = await apiRequest<PublicCommentItem>(`/comments/${comment.id}`, {
        method: 'PATCH',
        body: { body: trimmed },
        csrf: true,
      });
      if (comment.parentId) {
        setRepliesByRoot((prev) => {
          const thread = prev[comment.parentId!];
          if (!thread) return prev;
          return {
            ...prev,
            [comment.parentId!]: {
              ...thread,
              items: thread.items.map((item) => (item.id === comment.id ? updated : item)),
            },
          };
        });
      } else {
        setComments((prev) => prev.map((item) => (item.id === comment.id ? updated : item)));
      }
      setEditingId(null);
      setEditBody('');
    } catch (err) {
      toast.error(isApiError(err) ? err.message : t('errorGeneric'));
    } finally {
      setEditSubmitting(false);
    }
  }

  async function handleDelete(comment: PublicCommentItem) {
    setDeleting(true);
    try {
      await apiRequest(`/comments/${comment.id}`, { method: 'DELETE', csrf: true });
      setVisibleCount((c) => Math.max(0, c - 1));
      if (comment.parentId) {
        setRepliesByRoot((prev) => {
          const thread = prev[comment.parentId!];
          if (!thread) return prev;
          return {
            ...prev,
            [comment.parentId!]: {
              ...thread,
              items: thread.items.filter((item) => item.id !== comment.id),
              total: Math.max(0, thread.total - 1),
            },
          };
        });
        setComments((prev) =>
          prev.map((c) =>
            c.id === comment.parentId ? { ...c, replyCount: Math.max(0, c.replyCount - 1) } : c,
          ),
        );
      } else if (comment.replyCount > 0) {
        setComments((prev) =>
          prev.map((item) =>
            item.id === comment.id
              ? { ...item, status: 'DELETED', body: null, author: null, editedAt: null }
              : item,
          ),
        );
      } else {
        setComments((prev) => prev.filter((item) => item.id !== comment.id));
        setTotalRoots((c) => Math.max(0, c - 1));
      }
    } catch (err) {
      toast.error(isApiError(err) ? err.message : t('errorGeneric'));
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  }

  async function handleReport(commentId: string, event: FormEvent) {
    event.preventDefault();
    if (reportSubmitting) return;
    setReportSubmitting(true);
    try {
      await apiRequest(`/comments/${commentId}/report`, {
        method: 'POST',
        body: {
          reason: reportReason,
          description: reportDescription.trim() || undefined,
        },
        csrf: true,
      });
      toast.success(t('reportSuccess'));
      setViewerState((prev) =>
        prev ? { ...prev, reportedCommentIds: [...prev.reportedCommentIds, commentId] } : prev,
      );
      setReportingId(null);
      setReportDescription('');
    } catch (err) {
      toast.error(isApiError(err) ? err.message : t('errorGeneric'));
    } finally {
      setReportSubmitting(false);
    }
  }

  async function handleLoadMoreRoots() {
    if (loadingMore) return;
    setLoadingMore(true);
    const nextPage = page + 1;
    try {
      const next = await apiRequest<PublicArticleComments>(
        `/public/articles/${encodeURIComponent(slug)}/comments?page=${nextPage}`,
      );
      setComments((prev) => [...prev, ...next.items]);
      setPage(nextPage);
      setVisibleCount(next.visibleCount);
    } catch {
      toast.error(t('errorGeneric'));
    } finally {
      setLoadingMore(false);
    }
  }

  function renderCommentCard(comment: PublicCommentItem, isReply = false) {
    const isOwner = ownedIds.has(comment.id);
    const hasReported = reportedIds.has(comment.id);
    const isEditing = editingId === comment.id;
    const isReporting = reportingId === comment.id;

    if (comment.status !== 'VISIBLE' || !comment.author) {
      return (
        <div className="rounded-md border border-border bg-surface-muted/50 px-4 py-3 text-sm text-muted italic">
          {comment.status === 'DELETED' ? t('deletedPlaceholder') : t('hiddenPlaceholder')}
        </div>
      );
    }

    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar name={comment.author.displayName} src={comment.author.avatarUrl} size="sm" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-medium text-foreground">
                  {comment.author.displayName}
                </span>
                {comment.author.isArticleAuthor ? (
                  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[0.6875rem] font-medium text-primary">
                    {t('authorBadge')}
                  </span>
                ) : null}
                {comment.editedAt ? (
                  <span className="text-xs text-muted">· {t('edited')}</span>
                ) : null}
              </div>
              <time dateTime={comment.createdAt} className="block text-xs text-muted">
                {format.dateTime(new Date(comment.createdAt), { dateStyle: 'medium' })}
              </time>
            </div>
          </div>
        </div>

        {isEditing ? (
          <form onSubmit={(e) => void handleSaveEdit(comment, e)} className="space-y-2 pt-1">
            <textarea
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              maxLength={COMMENT_MAX}
              rows={3}
              className="w-full rounded-md border border-border-strong bg-surface p-3 text-sm text-foreground outline-none focus-visible:border-primary"
            />
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted">
                {editBody.length} / {COMMENT_MAX}
              </span>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                  {t('cancel')}
                </Button>
                <Button type="submit" size="sm" disabled={editSubmitting || !editBody.trim()}>
                  {editSubmitting ? t('saving') : t('save')}
                </Button>
              </div>
            </div>
          </form>
        ) : (
          <p className="whitespace-pre-wrap break-words text-[0.9375rem] leading-6 text-foreground">
            {comment.body}
          </p>
        )}

        {!isEditing ? (
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-muted">
            {!isReply && signedIn && commentsEnabled ? (
              <button
                type="button"
                className="font-medium hover:text-foreground"
                onClick={() => {
                  setReplyTargetId(replyTargetId === comment.id ? null : comment.id);
                  setReplyBody('');
                }}
              >
                {t('reply')}
              </button>
            ) : null}
            {isOwner ? (
              <>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-foreground"
                  onClick={() => {
                    setEditingId(comment.id);
                    setEditBody(comment.body ?? '');
                  }}
                >
                  <Pencil className="size-3.5" aria-hidden />
                  {t('edit')}
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-accent"
                  onClick={() => setPendingDelete(comment)}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                  {t('delete')}
                </button>
              </>
            ) : signedIn ? (
              hasReported ? (
                <span className="inline-flex items-center gap-1 text-muted">
                  <Flag className="size-3.5" aria-hidden />
                  {t('reported')}
                </span>
              ) : (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-foreground"
                  onClick={() => setReportingId(isReporting ? null : comment.id)}
                >
                  <Flag className="size-3.5" aria-hidden />
                  {t('report')}
                </button>
              )
            ) : null}
          </div>
        ) : null}

        {isReporting ? (
          <form
            onSubmit={(e) => void handleReport(comment.id, e)}
            className="mt-2 space-y-3 rounded-md border border-border bg-surface-muted/40 p-3"
          >
            <p className="text-xs font-medium text-foreground">{t('reportTitle')}</p>
            <div>
              <label className="block text-xs text-muted">{t('reportReason')}</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as (typeof REPORT_REASONS)[number])}
                className="mt-1 h-9 w-full rounded-md border border-border-strong bg-surface px-2.5 text-sm text-foreground"
              >
                {REPORT_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {t(`reasons.${reason}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-muted">{t('reportDescription')}</label>
              <textarea
                value={reportDescription}
                onChange={(e) => setReportDescription(e.target.value)}
                maxLength={500}
                rows={2}
                className="mt-1 w-full rounded-md border border-border-strong bg-surface p-2 text-sm text-foreground"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setReportingId(null)}>
                {t('cancel')}
              </Button>
              <Button type="submit" size="sm" disabled={reportSubmitting}>
                {t('reportSubmit')}
              </Button>
            </div>
          </form>
        ) : null}
      </div>
    );
  }

  return (
    <section id="discussion" aria-labelledby="discussion-heading" className="mx-auto mt-14 max-w-3xl border-t border-border pt-10">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="discussion-heading" className="flex items-center gap-2 font-serif text-[1.625rem] tracking-tight text-foreground">
          <MessageSquare className="size-5 text-primary" aria-hidden />
          {t('title')}
        </h2>
        <span className="text-sm text-muted">{t('count', { count: visibleCount })}</span>
      </div>

      {!commentsEnabled ? (
        <p className="mt-5 rounded-md border border-border bg-surface-muted/50 px-4 py-3 text-sm text-muted">
          {t('closedNotice')}
        </p>
      ) : signedIn ? (
        <form onSubmit={(e) => void handlePostRoot(e)} className="mt-6 space-y-3 rounded-lg border border-border bg-surface p-4">
          {viewerState?.identity.needsDisplayName ? (
            <div className="space-y-1">
              <label htmlFor="comment-display-name" className="block text-xs font-medium text-foreground">
                {t('displayNameLabel')}
              </label>
              <input
                id="comment-display-name"
                type="text"
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                maxLength={80}
                required
                placeholder={t('displayNamePlaceholder')}
                className="h-10 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-foreground outline-none focus-visible:border-primary"
              />
              <p className="text-xs text-muted">{t('displayNameHint')}</p>
            </div>
          ) : viewerState?.identity.displayName ? (
            <p className="text-xs text-muted">
              {t('postingAs', { name: viewerState.identity.displayName })}
            </p>
          ) : null}

          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={COMMENT_MAX}
            rows={3}
            placeholder={t('placeholder')}
            className="w-full rounded-md border border-border-strong bg-surface p-3 text-sm text-foreground outline-none placeholder:text-subtle focus-visible:border-primary"
          />
          {formError ? <p className="text-xs text-accent">{formError}</p> : null}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted">
              {body.length} / {COMMENT_MAX}
            </span>
            <Button type="submit" size="sm" disabled={submitting || !body.trim()}>
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  {t('posting')}
                </>
              ) : (
                t('post')
              )}
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-6 flex flex-col items-start justify-between gap-3 rounded-lg border border-border bg-surface p-4 sm:flex-row sm:items-center">
          <p className="text-sm text-muted">{t('signInPrompt')}</p>
          <Button asChild size="sm">
            <Link href={withReturnTo('/login', `/${locale}/articles/${slug}#discussion`)}>
              {t('signInButton')}
            </Link>
          </Button>
        </div>
      )}

      <div className="mt-8 space-y-6">
        {comments.length === 0 ? (
          <p className="text-sm text-muted">{t('empty')}</p>
        ) : (
          comments.map((comment) => {
            const thread = repliesByRoot[comment.id];
            const isReplying = replyTargetId === comment.id;
            return (
              <div key={comment.id} className="space-y-3 border-b border-border pb-6 last:border-b-0">
                {renderCommentCard(comment)}

                {isReplying ? (
                  <form
                    onSubmit={(e) => void handlePostReply(comment.id, e)}
                    className="ml-6 space-y-2 rounded-md border border-border bg-surface p-3"
                  >
                    <textarea
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      maxLength={COMMENT_MAX}
                      rows={2}
                      placeholder={t('replyPlaceholder')}
                      className="w-full rounded-md border border-border-strong bg-surface p-2.5 text-sm text-foreground outline-none focus-visible:border-primary"
                    />
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted">
                        {replyBody.length} / {COMMENT_MAX}
                      </span>
                      <div className="flex gap-2">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setReplyTargetId(null)}>
                          {t('cancel')}
                        </Button>
                        <Button type="submit" size="sm" disabled={replySubmitting || !replyBody.trim()}>
                          {replySubmitting ? t('posting') : t('postReply')}
                        </Button>
                      </div>
                    </div>
                  </form>
                ) : null}

                {comment.replyCount > 0 ? (
                  <div className="ml-6 border-l-2 border-border pl-4">
                    {!thread?.open ? (
                      <button
                        type="button"
                        className="text-xs font-medium text-primary hover:underline"
                        onClick={() => void loadReplies(comment.id, 1)}
                      >
                        {t('viewReplies', { count: comment.replyCount })}
                      </button>
                    ) : (
                      <div className="space-y-4">
                        <button
                          type="button"
                          className="text-xs font-medium text-muted hover:text-foreground"
                          onClick={() =>
                            setRepliesByRoot((prev) => ({
                              ...prev,
                              [comment.id]: { ...prev[comment.id], open: false },
                            }))
                          }
                        >
                          {t('hideReplies')}
                        </button>
                        {thread.items.map((reply) => (
                          <div key={reply.id}>{renderCommentCard(reply, true)}</div>
                        ))}
                        {thread.items.length < thread.total ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={thread.loading}
                            onClick={() => void loadReplies(comment.id, thread.page + 1)}
                          >
                            {thread.loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                            {t('loadMoreReplies')}
                          </Button>
                        ) : null}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })
        )}

        {comments.length < totalRoots ? (
          <div className="pt-2">
            <Button type="button" variant="secondary" size="sm" disabled={loadingMore} onClick={() => void handleLoadMoreRoots()}>
              {loadingMore ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {t('loadMore')}
            </Button>
          </div>
        ) : null}
      </div>
      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
        title={t('deleteTitle')}
        description={t('deleteConfirm')}
        cancelLabel={t('cancel')}
        confirmLabel={t('delete')}
        danger
        keepOpen
        loading={deleting}
        onConfirm={() => {
          if (pendingDelete) void handleDelete(pendingDelete);
        }}
      />
    </section>
  );
}
