'use client';

import { AlertCircle, Loader2, RefreshCw, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useRef, useState, useTransition } from 'react';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import {
  SEARCH_QUERY_MAX,
  buildSearchTarget,
  markSearchIntent,
  normalizeSearchInput,
  shouldSkipSearchSubmit,
} from './search-state';

export { SEARCH_QUERY_MAX };

type SearchShellProps = {
  locale: string;
  activeQuery: string;
  activePage: number;
  preservedParams?: Record<string, string>;
  totalResults: number | null;
  hasError: boolean;
  children: ReactNode;
};

export function SearchShell({
  locale,
  activeQuery,
  activePage,
  preservedParams = {},
  totalResults,
  hasError,
  children,
}: SearchShellProps) {
  const t = useTranslations('public');
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [inputValue, setInputValue] = useState(activeQuery);
  const [prevActiveQuery, setPrevActiveQuery] = useState(activeQuery);
  const [pendingQuery, setPendingQuery] = useState<string | null>(null);
  const pendingQueryRef = useRef<string | null>(null);

  // Keep the input synchronized with browser back/forward and direct URL changes.
  if (prevActiveQuery !== activeQuery) {
    setPrevActiveQuery(activeQuery);
    setInputValue(activeQuery);
  }

  const activePendingQuery = isPending ? pendingQuery : null;

  function navigateSearch(nextQuery: string, forceRefresh = false) {
    pendingQueryRef.current = nextQuery;
    setPendingQuery(nextQuery);
    const target = buildSearchTarget(nextQuery, preservedParams);
    startTransition(() => {
      if (forceRefresh && nextQuery === activeQuery && activePage === 1) {
        router.refresh();
      } else {
        router.push(target);
      }
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizeSearchInput(inputValue);
    if (
      shouldSkipSearchSubmit({
        nextQuery: normalized,
        activeQuery,
        activePage,
        isPending,
        pendingQuery: isPending ? pendingQueryRef.current : null,
        hasError,
      })
    ) {
      return;
    }
    markSearchIntent(normalized);
    navigateSearch(normalized, hasError);
  }

  function handleRetry() {
    if (isPending) return;
    markSearchIntent(activeQuery);
    navigateSearch(activeQuery, true);
  }

  const statusText = activePendingQuery
    ? t('searchLoadingResults', { query: activePendingQuery })
    : hasError
      ? t('searchErrorTitle')
      : totalResults !== null
        ? t('searchResults', { count: totalResults, query: activeQuery })
        : activeQuery.length === 1
          ? t('searchTooShort')
          : t('searchHint');

  return (
    <>
      <header className="max-w-3xl">
        <p className="eyebrow">{t('discover')}</p>
        <h1 className="mt-3 font-serif text-[2.5rem] leading-[1.08] tracking-tight text-foreground md:text-[3.25rem]">
          {t('searchTitle')}
        </h1>
        <form
          role="search"
          action={`/${locale}/search`}
          method="get"
          onSubmit={handleSubmit}
          aria-busy={isPending || undefined}
          className="mt-7 flex gap-2"
        >
          <label htmlFor="search-query" className="sr-only">
            {t('searchLabel')}
          </label>
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 size-[1.125rem] -translate-y-1/2 text-subtle"
            />
            <input
              id="search-query"
              type="search"
              name="q"
              value={inputValue}
              onChange={(event) => setInputValue(event.target.value)}
              maxLength={SEARCH_QUERY_MAX}
              placeholder={t('searchPlaceholder')}
              autoComplete="off"
              className="h-12 w-full rounded-md border border-border-strong bg-surface pr-3 pl-11 text-base text-foreground shadow-xs outline-none placeholder:text-subtle focus-visible:border-primary"
            />
          </div>
          <Button
            type="submit"
            size="lg"
            aria-busy={isPending || undefined}
            className="min-w-[7.5rem] shrink-0"
          >
            {isPending ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                <span>{t('searchPending')}</span>
              </>
            ) : (
              t('searchSubmit')
            )}
          </Button>
        </form>
        <p className="mt-3 text-sm text-muted" aria-live="polite" role="status">
          {statusText}
        </p>
      </header>

      {isPending ? (
        <SearchResultsSkeleton label={t('searchPending')} />
      ) : hasError ? (
        <div
          role="alert"
          className="mt-10 max-w-2xl rounded-lg border border-border bg-surface p-6 md:p-8"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
            <div className="min-w-0 flex-1">
              <h2 className="font-serif text-xl text-foreground">{t('searchErrorTitle')}</h2>
              <p className="mt-1.5 text-sm leading-6 text-muted">{t('searchErrorBody')}</p>
              <Button type="button" variant="secondary" size="sm" onClick={handleRetry} className="mt-4">
                <RefreshCw className="size-4" aria-hidden />
                {t('searchRetry')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        children
      )}
    </>
  );
}

function SearchResultsSkeleton({ label }: { label: string }) {
  return (
    <div
      className="mt-10 max-w-4xl space-y-6"
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      <div className="h-7 w-32 animate-pulse rounded bg-border/60" />
      <div className="divide-y divide-border border-t border-border">
        {[0, 1, 2].map((row) => (
          <div key={row} className="py-6">
            <div className="h-3.5 w-24 animate-pulse rounded bg-border/60" />
            <div className="mt-3 h-6 w-3/4 animate-pulse rounded bg-border/70" />
            <div className="mt-2.5 h-4 w-full max-w-2xl animate-pulse rounded bg-border/50" />
            <div className="mt-2 h-4 w-2/3 animate-pulse rounded bg-border/50" />
          </div>
        ))}
      </div>
    </div>
  );
}
