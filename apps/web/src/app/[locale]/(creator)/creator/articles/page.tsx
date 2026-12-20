import { setRequestLocale } from 'next-intl/server';
import { ArticleList } from '@/features/articles/article-list';

export const instant = false;

export default async function CreatorArticlesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ArticleList />;
}
