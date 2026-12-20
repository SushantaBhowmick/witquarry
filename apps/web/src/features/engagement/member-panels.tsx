'use client';

import { Bookmark, ThumbsDown, ThumbsUp, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { PageHeader } from '@/components/ui/page-header';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import {
  fetchActivity,
  fetchBookmarks,
  fetchFollowing,
  fetchReactions,
  setBookmark,
  setFollow,
  type Activity,
  type ReactionType,
  type SavedArticle,
} from './api';
import { ArticleItem, AuthorItem, ListSkeleton, Pager, usePagedList } from './member-items';

/** Matches the section size of GET /me/activity, so later pages continue where it stopped. */
const ACTIVITY_PAGE = 6;

/** The reader's saved articles; unavailable ones stay listed so they can be removed. */
export function BookmarksPanel() {
  const t = useTranslations('engagement');
  const errorMessage = useApiErrorMessage();
  const { page, state, goTo, retry, reload, drop } = usePagedList(fetchBookmarks);

  const remove = async (articleId: string) => {
    const restore = drop((item) => item.articleId !== articleId);
    try {
      await setBookmark(articleId, false);
      toast.success(t('unsaved'));
      reload();
    } catch (error) {
      restore();
      toast.error(errorMessage(error));
    }
  };

  return (
    <div>
      <PageHeader title={t('bookmarksTitle')} description={t('bookmarksSubtitle')} />
      {state.status === 'loading' ? <ListSkeleton /> : null}
      {state.status === 'error' ? <ErrorState message={state.message} onRetry={retry} /> : null}
      {state.status === 'ready' && state.list.data.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title={t('bookmarksEmptyTitle')}
          description={t('bookmarksEmptyBody')}
          action={
            <Button asChild variant="secondary">
              <Link href="/articles">{t('browseArticles')}</Link>
            </Button>
          }
        />
      ) : null}
      {state.status === 'ready' && state.list.data.length > 0 ? (
        <>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {state.list.data.map((entry) => (
              <ArticleItem
                key={entry.articleId}
                entry={entry}
                dateLabel="savedOn"
                action={
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void remove(entry.articleId)}
                    aria-label={t('removeSaved', { title: entry.article?.title ?? t('unavailableTitle') })}
                  >
                    {t('remove')}
                  </Button>
                }
              />
            ))}
          </ul>
          <Pager page={page} pageSize={state.list.meta.pageSize} total={state.list.meta.total} onPage={goTo} />
        </>
      ) : null}
    </div>
  );
}

/** Authors the reader follows; authors who are no longer public can still be unfollowed. */
export function FollowingPanel() {
  const t = useTranslations('engagement');
  const errorMessage = useApiErrorMessage();
  const { page, state, goTo, retry, reload, drop } = usePagedList(fetchFollowing);

  const unfollow = async (authorId: string, name: string) => {
    const restore = drop((item) => item.authorId !== authorId);
    try {
      await setFollow(authorId, false);
      toast.success(t('unfollowed', { name }));
      reload();
    } catch (error) {
      restore();
      toast.error(errorMessage(error));
    }
  };

  return (
    <div>
      <PageHeader title={t('followingTitle')} description={t('followingSubtitle')} />
      {state.status === 'loading' ? <ListSkeleton /> : null}
      {state.status === 'error' ? <ErrorState message={state.message} onRetry={retry} /> : null}
      {state.status === 'ready' && state.list.data.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t('followingEmptyTitle')}
          description={t('followingEmptyBody')}
          action={
            <Button asChild variant="secondary">
              <Link href="/authors">{t('browseAuthors')}</Link>
            </Button>
          }
        />
      ) : null}
      {state.status === 'ready' && state.list.data.length > 0 ? (
        <>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {state.list.data.map((entry) => {
              const name = entry.author?.displayName ?? t('authorUnavailableTitle');
              return (
                <AuthorItem
                  key={entry.authorId}
                  entry={entry}
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void unfollow(entry.authorId, name)}
                      aria-label={t('unfollowLabel', { name })}
                    >
                      {t('unfollow')}
                    </Button>
                  }
                />
              );
            })}
          </ul>
          <Pager page={page} pageSize={state.list.meta.pageSize} total={state.list.meta.total} onPage={goTo} />
        </>
      ) : null}
    </div>
  );
}

/** A snapshot of the reader's current choices: what they like, dislike, saved and follow. */
export function ActivityPanel() {
  const t = useTranslations('engagement');
  const errorMessage = useApiErrorMessage();
  const [activity, setActivity] = useState<Activity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    fetchActivity()
      .then((result) => {
        if (active) setActivity(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [errorMessage, version]);

  const retry = () => {
    setError(null);
    setVersion((value) => value + 1);
  };

  return (
    <div>
      <PageHeader title={t('activityTitle')} description={t('activitySubtitle')} />
      {error ? <ErrorState message={error} onRetry={retry} /> : null}
      {!error && !activity ? <ListSkeleton rows={3} /> : null}
      {activity ? (
        <div className="space-y-10">
          <ReactionSection type="LIKE" initial={activity.liked} />
          <ReactionSection type="DISLIKE" initial={activity.disliked} />
          <Section
            title={t('savedSection')}
            total={activity.saved.total}
            empty={t('savedSectionEmpty')}
            more={activity.saved.total > activity.saved.items.length ? <MoreLink href="/me/bookmarks" label={t('viewAllSaved')} /> : null}
          >
            {activity.saved.items.map((entry) => (
              <ArticleItem key={entry.articleId} entry={entry} dateLabel="savedOn" />
            ))}
          </Section>
          <Section
            title={t('followingSection')}
            total={activity.following.total}
            empty={t('followingSectionEmpty')}
            more={
              activity.following.total > activity.following.items.length ? (
                <MoreLink href="/me/following" label={t('viewAllFollowing')} />
              ) : null
            }
          >
            {activity.following.items.map((entry) => (
              <AuthorItem key={entry.authorId} entry={entry} />
            ))}
          </Section>
        </div>
      ) : null}
    </div>
  );
}

/** Liked or disliked articles; further pages load in place. */
function ReactionSection({ type, initial }: { type: ReactionType; initial: Activity['liked'] }) {
  const t = useTranslations('engagement');
  const errorMessage = useApiErrorMessage();
  const [items, setItems] = useState<SavedArticle[]>(initial.items);
  const [loading, setLoading] = useState(false);

  const loadMore = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchReactions(type, Math.floor(items.length / ACTIVITY_PAGE) + 1, ACTIVITY_PAGE);
      setItems((current) => {
        const seen = new Set(current.map((item) => item.articleId));
        return [...current, ...next.data.filter((item) => !seen.has(item.articleId))];
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [errorMessage, items.length, type]);

  const like = type === 'LIKE';
  return (
    <Section
      title={like ? t('likedSection') : t('dislikedSection')}
      icon={like ? <ThumbsUp aria-hidden className="size-4" /> : <ThumbsDown aria-hidden className="size-4" />}
      total={initial.total}
      empty={like ? t('likedSectionEmpty') : t('dislikedSectionEmpty')}
      more={
        items.length < initial.total ? (
          <Button variant="secondary" size="sm" loading={loading} onClick={() => void loadMore()}>
            {t('showMore')}
          </Button>
        ) : null
      }
    >
      {items.map((entry) => (
        <ArticleItem key={entry.articleId} entry={entry} dateLabel={like ? 'likedOn' : 'dislikedOn'} />
      ))}
    </Section>
  );
}

function Section({
  title,
  icon,
  total,
  empty,
  more,
  children,
}: {
  title: string;
  icon?: ReactNode;
  total: number;
  empty: string;
  more?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
        {icon}
        {title}
        <span className="font-normal tracking-normal tabular-nums">· {total}</span>
      </h2>
      {total === 0 ? (
        <p className="rounded-lg border border-dashed border-border-strong bg-surface px-4 py-6 text-sm text-muted">{empty}</p>
      ) : (
        <>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">{children}</ul>
          {more ? <div className="mt-3">{more}</div> : null}
        </>
      )}
    </section>
  );
}

function MoreLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="text-sm font-medium text-primary no-underline hover:underline">
      {label}
    </Link>
  );
}
