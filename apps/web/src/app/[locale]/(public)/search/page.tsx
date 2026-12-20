import { Search, SearchX } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { pageParam, searchContent } from '@/lib/public/api';
import { StoryRow, authorHref } from '@/features/public/article-cards';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { Pagination, SectionHeading } from '@/features/public/page-parts';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';

export const instant = false;

const QUERY_MAX = 100;

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function queryParam(value: string | string[] | undefined): string {
  const text = Array.isArray(value) ? value[0] : value;
  return (text ?? '').replace(/\s+/g, ' ').trim().slice(0, QUERY_MAX);
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('public');
  // Result pages are never indexed; the query stays out of the title and canonical URL.
  return pageMetadata({
    title: withSiteName(t('searchTitle')),
    description: t('searchDescription'),
    path: '/search',
    noindex: true,
  });
}

export default async function SearchPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const q = queryParam(query.q);
  const page = pageParam(query.page);
  const [t, results] = await Promise.all([
    getTranslations('public'),
    q.length >= 2 ? searchContent(q, page) : Promise.resolve(null),
  ]);

  return (
    <Container className="py-10 md:py-14">
      <header className="max-w-3xl">
        <p className="eyebrow">{t('discover')}</p>
        <h1 className="mt-3 font-serif text-[2.5rem] leading-[1.08] tracking-tight text-foreground md:text-[3.25rem]">
          {t('searchTitle')}
        </h1>
        <form role="search" action={`/${locale}/search`} method="get" className="mt-7 flex gap-2">
          <label htmlFor="search-query" className="sr-only">
            {t('searchLabel')}
          </label>
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-[1.125rem] -translate-y-1/2 text-subtle" />
            <input
              id="search-query"
              type="search"
              name="q"
              defaultValue={q}
              maxLength={QUERY_MAX}
              placeholder={t('searchPlaceholder')}
              autoComplete="off"
              className="h-12 w-full rounded-md border border-border-strong bg-surface pr-3 pl-11 text-base text-foreground shadow-xs outline-none placeholder:text-subtle focus-visible:border-primary"
            />
          </div>
          <Button type="submit" size="lg">
            {t('searchSubmit')}
          </Button>
        </form>
        <p className="mt-3 text-sm text-muted" aria-live="polite">
          {results
            ? t('searchResults', { count: results.meta.total, query: q })
            : q.length === 1
              ? t('searchTooShort')
              : t('searchHint')}
        </p>
      </header>

      {results ? (
        <div className="mt-10 max-w-4xl space-y-12">
          {results.items.authors.length > 0 ? (
            <section aria-labelledby="search-authors">
              <SectionHeading id="search-authors" title={t('searchAuthors')} />
              <ul className="grid gap-5 sm:grid-cols-2">
                {results.items.authors.map((author) => (
                  <li key={author.username}>
                    <Link href={authorHref(author.username)} className="group flex items-center gap-3 no-underline">
                      <Avatar name={author.displayName} src={author.avatarUrl} />
                      <span className="min-w-0">
                        <span className="block font-medium text-foreground group-hover:text-primary">{author.displayName}</span>
                        <span className="block text-[0.8125rem] text-muted">
                          @{author.username} · {t('articleCount', { count: author.articleCount })}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {results.items.articles.length > 0 ? (
            <section aria-labelledby="search-articles">
              <SectionHeading id="search-articles" title={t('searchArticles')} />
              {results.items.articles.map((article) => (
                <StoryRow key={article.id} article={article} />
              ))}
              <Pagination meta={results.meta} pathname="/search" query={{ q }} />
            </section>
          ) : results.items.authors.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={t('searchEmptyTitle')}
              description={t('searchEmptyBody')}
              action={
                <Button asChild variant="secondary">
                  <Link href="/categories">{t('categoriesTitle')}</Link>
                </Button>
              }
            />
          ) : null}
        </div>
      ) : null}
    </Container>
  );
}
