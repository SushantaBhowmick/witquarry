import { setRequestLocale } from 'next-intl/server';
import { ArticleEditor } from '@/features/articles/article-editor';

export const instant = false;

export default async function NewArticlePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ArticleEditor />;
}
