'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import type { FollowedAuthor, PagedList, SavedArticle } from './api';

type ListState<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; list: PagedList<T> };

/** One page of a private list, with quiet reloads after a removal. */
export function usePagedList<T>(load: (page: number) => Promise<PagedList<T>>) {
  const errorMessage = useApiErrorMessage();
  const [page, setPage] = useState(1);
  const [state, setState] = useState<ListState<T>>({ status: 'loading' });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    load(page)
      .then((list) => {
        if (!active) return;
        // A removal can empty the last page; step back instead of showing nothing.
        if (list.data.length === 0 && page > 1) setPage(page - 1);
        else setState({ status: 'ready', list });
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', message: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [load, page, version, errorMessage]);

  const goTo = useCallback((next: number) => {
    setState({ status: 'loading' });
    setPage(next);
  }, []);
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setVersion((value) => value + 1);
  }, []);
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  /** Drops an entry at once; returns a function that puts it back. */
  const drop = useCallback((keep: (item: T) => boolean) => {
    let previous: ListState<T> | null = null;
    setState((current) => {
      previous = current;
      if (current.status !== 'ready') return current;
      const data = current.list.data.filter(keep);
      const removed = current.list.data.length - data.length;
      return { status: 'ready', list: { data, meta: { ...current.list.meta, total: current.list.meta.total - removed } } };
    });
    return () => {
      if (previous) setState(previous);
    };
  }, []);

  return { page, state, goTo, retry, reload, drop };
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-border rounded-lg border border-border bg-surface" aria-busy>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex gap-4 p-4">
          <Skeleton className="size-16 shrink-0" />
          <div className="flex-1 space-y-2 py-1">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const t = useTranslations('engagement');
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav aria-label={t('pagination')} className="mt-6 flex items-center justify-between gap-4">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft aria-hidden />
        {t('previous')}
      </Button>
      <p className="text-sm text-muted">{t('pageOf', { page, pages })}</p>
      <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {t('next')}
        <ChevronRight aria-hidden />
      </Button>
    </nav>
  );
}

/** A saved, liked or disliked article; unavailable ones keep only the date and the action. */
export function ArticleItem({ entry, dateLabel, action }: { entry: SavedArticle; dateLabel: string; action?: ReactNode }) {
  const t = useTranslations('engagement');
  const format = useFormatter();
  const date = format.dateTime(new Date(entry.at), { dateStyle: 'medium' });
  const article = entry.article;
  return (
    <li className="flex items-start gap-4 p-4">
      {article?.cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- media is served by the API, as on the public cards
        <img
          src={article.cover.url}
          alt=""
          width={article.cover.width}
          height={article.cover.height}
          loading="lazy"
          decoding="async"
          className="aspect-[4/3] w-20 shrink-0 rounded-md bg-surface-muted object-cover sm:w-28"
        />
      ) : (
        <span aria-hidden className="aspect-[4/3] w-20 shrink-0 rounded-md bg-surface-muted sm:w-28" />
      )}
      <div className="min-w-0 flex-1">
        {article ? (
          <>
            <h3 className="font-serif text-[1.125rem] leading-snug text-foreground sm:text-[1.25rem]">
              <Link href={`/articles/${article.slug}`} className="no-underline [overflow-wrap:anywhere] hover:text-primary">
                {article.title}
              </Link>
            </h3>
            <p className="mt-1 flex flex-wrap gap-x-2 text-[0.8125rem] text-muted">
              <Link href={`/authors/${article.author.username}`} className="font-medium text-foreground no-underline hover:text-primary">
                {article.author.displayName}
              </Link>
              <span aria-hidden>·</span>
              <span>{t('readingTime', { minutes: article.readingMinutes })}</span>
            </p>
          </>
        ) : (
          <>
            <h3 className="font-serif text-[1.125rem] leading-snug text-muted">{t('unavailableTitle')}</h3>
            <p className="mt-1 text-[0.8125rem] text-muted">{t('unavailableBody')}</p>
          </>
        )}
        <p className="mt-1 text-xs text-subtle">{t(dateLabel, { date })}</p>
      </div>
      {action}
    </li>
  );
}

export function AuthorItem({ entry, action }: { entry: FollowedAuthor; action?: ReactNode }) {
  const t = useTranslations('engagement');
  const format = useFormatter();
  const date = format.dateTime(new Date(entry.followedAt), { dateStyle: 'medium' });
  const author = entry.author;
  return (
    <li className="flex items-start gap-4 p-4">
      {author ? <Avatar name={author.displayName} src={author.avatarUrl} size="lg" /> : <Avatar name="?" size="lg" />}
      <div className="min-w-0 flex-1">
        {author ? (
          <>
            <h3 className="font-serif text-[1.125rem] leading-snug text-foreground">
              <Link href={`/authors/${author.username}`} className="no-underline [overflow-wrap:anywhere] hover:text-primary">
                {author.displayName}
              </Link>
            </h3>
            <p className="text-[0.8125rem] text-muted">
              @{author.username} · {t('articles', { count: author.articleCount })}
            </p>
            {author.bio ? <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-muted">{author.bio}</p> : null}
          </>
        ) : (
          <>
            <h3 className="font-serif text-[1.125rem] leading-snug text-muted">{t('authorUnavailableTitle')}</h3>
            <p className="mt-1 text-[0.8125rem] text-muted">{t('authorUnavailableBody')}</p>
          </>
        )}
        <p className="mt-1 text-xs text-subtle">{t('followedOn', { date })}</p>
      </div>
      {action}
    </li>
  );
}
