import { setRequestLocale } from 'next-intl/server';
import { ArticleList } from '@/features/articles/article-list';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Articles');

export default async function CreatorArticlesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ArticleList />;
}
