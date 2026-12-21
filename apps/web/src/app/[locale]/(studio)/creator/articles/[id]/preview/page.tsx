import { setRequestLocale } from 'next-intl/server';
import { ArticlePreview } from '@/features/articles/article-preview';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Article preview');

export default async function ArticlePreviewPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <ArticlePreview articleId={id} />;
}
