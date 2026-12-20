'use client';

import { ArrowLeft, Lock, Pencil, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import type { ArticlePreview as Preview } from '@/lib/api/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { ArticleRenderer, safeHref } from './article-renderer';

/** The saved draft in reading layout. Unsaved edits in an open editor are never shown here. */
export function ArticlePreview({ articleId }: { articleId: string }) {
  const t = useTranslations('articlePreview');
  const editor = useTranslations('articleEditor');
  const format = useFormatter();
  const messageFor = useApiErrorMessage();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [newer, setNewer] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setPreview(await apiRequest<Preview>(`/creator/articles/${articleId}/preview`));
      setNewer(false);
    } catch (err) {
      setError(err);
    }
  }, [articleId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void load();
  }, [load]);

  // When the author returns from the editor, check whether a newer save exists.
  useEffect(() => {
    if (!preview) {
      return;
    }
    const check = () => {
      if (document.visibilityState !== 'visible') {
        return;
      }
      apiRequest<Preview>(`/creator/articles/${articleId}/preview`)
        .then((latest) => setNewer(latest.lockVersion !== preview.lockVersion))
        .catch(() => undefined);
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [articleId, preview]);

  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <ErrorState message={messageFor(error)} onRetry={() => void load()} />
      </div>
    );
  }
  if (!preview) {
    return (
      <div className="mx-auto max-w-[var(--prose-max)] space-y-4 px-4 py-12" aria-busy>
        <Skeleton className="h-12 w-3/4" />
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="aspect-[16/9] w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const sources = preview.sources.filter((source) => safeHref(source.url));

  return (
    <div className="min-h-dvh bg-surface">
      <div className="sticky top-0 z-20 border-b border-border bg-surface-inverse text-on-inverse">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[0.8125rem]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Lock className="size-3.5" aria-hidden />
            {t('banner')}
          </span>
          <span className="text-on-inverse/75">
            {t('savedAt', {
              time: format.dateTime(new Date(preview.updatedAt), { dateStyle: 'medium', timeStyle: 'short' }),
            })}
          </span>
          <div className="ml-auto flex gap-1">
            <Button asChild variant="ghost" size="sm" className="h-8 text-on-inverse hover:bg-white/10">
              <Link href="/creator/articles">
                <ArrowLeft aria-hidden />
                {t('backToArticles')}
              </Link>
            </Button>
            {preview.archived ? null : (
              <Button asChild variant="ghost" size="sm" className="h-8 text-on-inverse hover:bg-white/10">
                <Link href={`/creator/articles/${preview.id}`}>
                  <Pencil aria-hidden />
                  {t('edit')}
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      <main id="main" className="px-4 pt-10 pb-24 md:pt-16">
        <article className="mx-auto max-w-[var(--prose-max)]">
          {newer ? (
            <Alert tone="info" className="mb-6">
              <p>{t('newerAvailable')}</p>
              <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={() => void load()}>
                <RefreshCw aria-hidden />
                {t('refresh')}
              </Button>
            </Alert>
          ) : null}
          {preview.archived ? (
            <Alert tone="warning" className="mb-6">
              {t('archived')}
            </Alert>
          ) : null}
          <p className="eyebrow">{editor(`contentTypes.${preview.contentType}`)}</p>
          <h1 className="mt-3 font-serif text-[2.25rem] leading-tight font-medium tracking-tight text-foreground md:text-[2.875rem]">
            {preview.title || editor('untitled')}
          </h1>
          {preview.subtitle ? (
            <p className="mt-4 text-[1.25rem] leading-relaxed text-muted">{preview.subtitle}</p>
          ) : null}
          <p className="mt-6 text-sm text-muted">
            <span className="font-medium text-foreground">{preview.authorName}</span>
            {' · '}
            {editor('readingTime', { minutes: preview.readingMinutes })}
          </p>
          {preview.cover ? (
            <figure className="mt-8">
              {/* eslint-disable-next-line @next/next/no-img-element -- private media is served by the API with session cookies */}
              <img
                src={preview.cover.url}
                alt={preview.cover.alt}
                className="aspect-[16/9] w-full rounded-lg bg-surface-muted object-cover"
              />
              {preview.cover.credit ? (
                <figcaption className="mt-2 text-center text-[0.8125rem] text-subtle">{preview.cover.credit}</figcaption>
              ) : null}
            </figure>
          ) : null}
          <ArticleRenderer doc={preview.content} className="mt-10" />
          {sources.length > 0 ? (
            <section className="mt-14 border-t border-border pt-6">
              <h2 className="text-sm font-semibold tracking-wide text-muted uppercase">{t('sources')}</h2>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-[0.9375rem]">
                {sources.map((source, index) => (
                  <li key={index}>
                    <a
                      href={safeHref(source.url) ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer nofollow ugc"
                      className="text-primary underline underline-offset-2"
                    >
                      {source.title}
                    </a>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </article>
      </main>
    </div>
  );
}
