import { SearchX } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { pageParam, searchContent } from '@/lib/public/api';
import type { Paged, PublicSearch } from '@/lib/public/types';
import { StoryRow, authorHref } from '@/features/public/article-cards';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { Pagination, SectionHeading } from '@/features/public/page-parts';
import { SearchDemandTracker } from '@/features/public/search-demand-tracker';
import { SearchShell } from '@/features/public/search-shell';
import { SEARCH_QUERY_MAX } from '@/features/public/search-state';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';

export const instant = false;

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function queryParam(value: string | string[] | undefined): string {
  const text = Array.isArray(value) ? value[0] : value;
  return (text ?? '').replace(/\s+/g, ' ').trim().slice(0, SEARCH_QUERY_MAX);
}

function collectPreservedParams(
  searchParams: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const preserved: Record<string, string> = {};
  for (const [key, value] of Object.entries(searchParams)) {
    if (key === 'q' || key === 'page') continue;
    const single = Array.isArray(value) ? value[0] : value;
    if (single) preserved[key] = single;
  }
  return preserved;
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
  const preservedParams = collectPreservedParams(query);
  const t = await getTranslations('public');

  let results: Paged<PublicSearch> | null = null;
  let hasError = false;
  if (q.length >= 2) {
    try {
      results = await searchContent(q, page);
    } catch {
      hasError = true;
    }
  }

  return (
    <Container className="py-10 md:py-14">
      <SearchDemandTracker
        query={results?.items.query ?? q}
        page={page}
        receipt={typeof results?.meta.searchReceipt === 'string' ? results.meta.searchReceipt : null}
        hasError={hasError}
      />
      <SearchShell
        locale={locale}
        activeQuery={q}
        activePage={page}
        preservedParams={preservedParams}
        totalResults={results ? results.meta.total : null}
        hasError={hasError}
      >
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
                <Pagination meta={results.meta} pathname="/search" query={{ ...preservedParams, q }} />
              </section>
            ) : results.meta.total > 0 ? (
              <EmptyState
                icon={SearchX}
                title={t('searchPageEmptyTitle')}
                description={t('searchPageEmptyBody')}
                action={
                  <Button asChild variant="secondary">
                    <Link href={{ pathname: '/search', query: { ...preservedParams, q } }}>
                      {t('searchPageEmptyAction')}
                    </Link>
                  </Button>
                }
              />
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
      </SearchShell>
    </Container>
  );
}
