import { Users } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getAuthors, pageParam } from '@/lib/public/api';
import { authorHref } from '@/features/public/article-cards';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { PageIntro, Pagination } from '@/features/public/page-parts';
import { Avatar } from '@/components/ui/avatar';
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
        <ul className="mt-10 grid gap-x-12 md:grid-cols-2">
          {authors.items.map((author) => (
            <li key={author.username} className="border-b border-border">
              <Link href={authorHref(author.username)} className="group flex items-start gap-5 py-7 no-underline">
                <Avatar name={author.displayName} src={author.avatarUrl} size="xl" />
                <span className="min-w-0">
                  <span className="block font-serif text-[1.5rem] leading-tight tracking-tight text-foreground group-hover:text-primary">
                    {author.displayName}
                  </span>
                  <span className="mt-1 block text-[0.8125rem] text-muted">
                    @{author.username} · {t('articleCount', { count: author.articleCount })}
                  </span>
                  {author.bio ? (
                    <span className="mt-2 line-clamp-3 block text-[0.9375rem] leading-7 text-muted">{author.bio}</span>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Users} title={t('authorsEmpty')} className="mt-10" />
      )}
      <Pagination meta={authors.meta} pathname="/authors" />
    </Container>
  );
}
