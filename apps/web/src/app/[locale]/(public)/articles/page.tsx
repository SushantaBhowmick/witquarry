import { BookOpen } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getCategories, listArticles, pageParam } from '@/lib/public/api';
import { StoryRow } from '@/features/public/article-cards';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { PageIntro, Pagination } from '@/features/public/page-parts';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';

export const instant = false;

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const TAG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function tagParam(value: string | string[] | undefined): string | undefined {
  const text = Array.isArray(value) ? value[0] : value;
  return text && text.length <= 96 && TAG.test(text) ? text : undefined;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const t = await getTranslations('public');
  const query = await searchParams;
  const page = pageParam(query.page);
  const tag = tagParam(query.tag);
  return pageMetadata({
    title: withSiteName(t('articlesTitle')),
    description: t('articlesDescription'),
    path: page > 1 ? `/articles?page=${page}` : '/articles',
    // Tag views repeat articles that already have canonical pages; keep them out of the index.
    noindex: Boolean(tag),
  });
}

export default async function ArticlesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const page = pageParam(query.page);
  const tag = tagParam(query.tag);
  const [t, list, categories] = await Promise.all([
    getTranslations('public'),
    listArticles({ tag, page }),
    getCategories(),
  ]);
  const tagName = tag ? `#${tag}` : null;
  const withContent = categories.filter((category) => category.articleCount > 0);

  return (
    <Container className="py-10 md:py-14">
      <PageIntro
        eyebrow={t('discover')}
        title={t('articlesTitle')}
        description={tagName ? t('filteredByTag', { name: tagName }) : t('articlesDescription')}
      >
        {tag ? (
          <Link href="/articles" className="mt-3 inline-block text-sm font-medium text-primary no-underline hover:underline">
            {t('clearFilter')}
          </Link>
        ) : null}
      </PageIntro>

      {withContent.length > 0 ? (
        <nav aria-label={t('categoryNav')} className="mt-6">
          <ul className="flex flex-wrap gap-2">
            {withContent.map((category) => (
              <li key={category.slug}>
                <Link
                  href={`/categories/${category.slug}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-strong px-3 text-[0.8125rem] text-foreground no-underline hover:border-primary hover:text-primary"
                >
                  {category.name}
                  <span className="text-subtle">{category.articleCount}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      <div className="mt-10 max-w-4xl">
        {list.items.length > 0 ? (
          list.items.map((article) => <StoryRow key={article.id} article={article} />)
        ) : (
          <EmptyState icon={BookOpen} title={t('articlesEmptyTitle')} description={t('articlesEmptyBody')} />
        )}
        <Pagination meta={list.meta} pathname="/articles" query={tag ? { tag } : {}} />
      </div>
    </Container>
  );
}
