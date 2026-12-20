import { LayoutGrid } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getCategories } from '@/lib/public/api';
import { CategoryCardGrid } from '@/features/public/category-cards';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { PageIntro } from '@/features/public/page-parts';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('public');
  return pageMetadata({
    title: withSiteName(t('categoriesTitle')),
    description: t('categoriesDescription'),
    path: '/categories',
  });
}

export default async function CategoriesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, categories] = await Promise.all([getTranslations('public'), getCategories()]);
  // Categories with writing first; empty ones stay listed but quieter, in editorial order.
  const ordered = [...categories].sort((a, b) => Number(b.articleCount > 0) - Number(a.articleCount > 0));

  return (
    <Container className="py-10 md:py-14">
      <PageIntro eyebrow={t('discover')} title={t('categoriesTitle')} description={t('categoriesDescription')} />
      {ordered.length > 0 ? (
        <CategoryCardGrid categories={ordered} />
      ) : (
        <EmptyState icon={LayoutGrid} title={t('categoriesEmpty')} className="mt-10" />
      )}
    </Container>
  );
}
