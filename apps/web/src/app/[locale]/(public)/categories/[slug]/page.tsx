import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getCategory, listArticles, pageParam } from '@/lib/public/api';
import { CollectionPage } from '@/features/public/collection-page';
import { pageMetadata, withSiteName } from '@/features/public/metadata';

export const instant = false;

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = pageParam((await searchParams).page);
  const [t, category] = await Promise.all([getTranslations('public'), getCategory(slug)]);
  return pageMetadata({
    title: withSiteName(category.name),
    description: category.description || t('categoriesDescription'),
    path: `/categories/${category.slug}${page > 1 ? `?page=${page}` : ''}`,
    image: category.image ? { ...category.image, alt: category.name } : null,
    // An empty category is reachable but not worth indexing until it has writing.
    noindex: category.articleCount === 0,
  });
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const page = pageParam((await searchParams).page);
  const [t, category, list] = await Promise.all([
    getTranslations('public'),
    getCategory(slug),
    listArticles({ category: slug, page }),
  ]);
  return (
    <CollectionPage
      eyebrow={t('categoryEyebrow')}
      parent={{ name: t('categoriesTitle'), href: '/categories' }}
      name={category.name}
      description={category.description}
      image={category.image}
      articleCount={category.articleCount}
      path={`/categories/${category.slug}`}
      list={list}
    />
  );
}
