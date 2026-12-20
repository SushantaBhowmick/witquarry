import { setRequestLocale } from 'next-intl/server';
import { ArticleEditor } from '@/features/articles/article-editor';

export const instant = false;

export default async function EditArticlePage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <ArticleEditor articleId={id} />;
}
