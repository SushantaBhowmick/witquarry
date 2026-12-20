import { Users } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getAuthors, pageParam } from '@/lib/public/api';
import { AuthorListRow } from '@/features/public/author-list-row';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { PageIntro, Pagination } from '@/features/public/page-parts';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';

export const instant = false;

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const t = await getTranslations('public');
  const page = pageParam((await searchParams).page);
  return pageMetadata({
    title: withSiteName(t('authorsTitle')),
    description: t('authorsDescription'),
    path: page > 1 ? `/authors?page=${page}` : '/authors',
  });
}

export default async function AuthorsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const page = pageParam((await searchParams).page);
  const [t, authors] = await Promise.all([getTranslations('public'), getAuthors(page)]);

  return (
    <Container className="py-10 md:py-14">
      <PageIntro eyebrow={t('discover')} title={t('authorsTitle')} description={t('authorsDescription')} />
      {authors.items.length > 0 ? (
        <ul className="mt-10 max-w-3xl divide-y divide-border rounded-lg border border-border bg-surface px-5 shadow-xs sm:px-6">
          {authors.items.map((author) => (
            <AuthorListRow key={author.username} author={author} />
          ))}
        </ul>
      ) : (
        <EmptyState icon={Users} title={t('authorsEmpty')} className="mt-10" />
      )}
      <Pagination meta={authors.meta} pathname="/authors" />
    </Container>
  );
}
