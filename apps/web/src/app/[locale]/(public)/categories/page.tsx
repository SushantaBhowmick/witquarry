import { LayoutGrid } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getCategories } from '@/lib/public/api';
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
        <ul className="mt-10 grid gap-x-12 md:grid-cols-2">
          {ordered.map((category) => (
            <li key={category.slug} className="border-b border-border">
              <Link href={`/categories/${category.slug}`} className="group flex gap-5 py-7 no-underline">
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-4">
                    <span className="font-serif text-[1.625rem] leading-tight tracking-tight text-foreground group-hover:text-primary">
                      {category.name}
                    </span>
                    <span className="shrink-0 text-[0.8125rem] text-muted">
                      {t('articleCount', { count: category.articleCount })}
                    </span>
                  </span>
                  {category.description ? (
                    <span className="mt-2 block text-[0.9375rem] leading-7 text-muted">{category.description}</span>
                  ) : null}
                </span>
                {category.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- media is served by the API; the image optimizer would cache it beyond a change
                  <img
                    src={category.image.url}
                    alt=""
                    width={category.image.width}
                    height={category.image.height}
                    loading="lazy"
                    decoding="async"
                    className="aspect-square w-20 shrink-0 rounded-md bg-surface-muted object-cover"
                  />
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={LayoutGrid} title={t('categoriesEmpty')} className="mt-10" />
      )}
    </Container>
  );
}
