import { BookOpen } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getAuthor, listArticles, pageParam } from '@/lib/public/api';
import { StoryRow, authorHref } from '@/features/public/article-cards';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { Breadcrumbs, JsonLd, Pagination, SectionHeading } from '@/features/public/page-parts';
import { authorStructuredData } from '@/features/public/structured-data';
import { FollowButton, FollowerCount } from '@/features/engagement/follow-button';
import { Avatar } from '@/components/ui/avatar';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';

export const instant = false;

type Props = {
  params: Promise<{ locale: string; username: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { username } = await params;
  const page = pageParam((await searchParams).page);
  const [t, author] = await Promise.all([getTranslations('public'), getAuthor(username)]);
  return pageMetadata({
    title: withSiteName(author.displayName),
    description: author.bio || t('authorsDescription'),
    path: `${authorHref(author.username)}${page > 1 ? `?page=${page}` : ''}`,
    type: 'profile',
    image: author.avatarUrl ? { url: author.avatarUrl, alt: author.displayName } : null,
    // Profiles without published writing stay reachable but out of search indexes and the sitemap.
    noindex: author.articleCount === 0,
  });
}

export default async function AuthorPage({ params, searchParams }: Props) {
  const { locale, username } = await params;
  setRequestLocale(locale);
  const page = pageParam((await searchParams).page);
  const [t, author] = await Promise.all([getTranslations('public'), getAuthor(username)]);
  const list = author.articleCount > 0 ? await listArticles({ author: author.username, page }) : null;
  return (
    <Container className="py-10 md:py-14">
      <JsonLd data={authorStructuredData(author)} />
      <Breadcrumbs
        items={[
          { name: t('authorsTitle'), href: '/authors' },
          { name: author.displayName, href: authorHref(author.username) },
        ]}
        className="mb-8"
      />

      <header className="grid gap-8 border-b border-border pb-10 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-10">
        <Avatar name={author.displayName} src={author.avatarUrl} size="2xl" />
        <div className="max-w-2xl">
          <p className="eyebrow">{t('authorEyebrow')}</p>
          <h1 className="mt-2 font-serif text-[2.5rem] leading-[1.08] tracking-tight text-foreground md:text-[3.25rem]">
            {author.displayName}
          </h1>
          <p className="mt-2 flex flex-wrap gap-x-2 text-sm text-muted">
            <span>@{author.username}</span>
            <span aria-hidden>·</span>
            <span>{t('articleCount', { count: author.articleCount })}</span>
            <span aria-hidden>·</span>
            <FollowerCount authorId={author.id} initial={author.followerCount} />
          </p>
          <FollowButton authorId={author.id} name={author.displayName} followers={author.followerCount} size="default" className="mt-5" />
          {author.bio ? <p className="mt-4 font-serif text-[1.25rem] leading-relaxed text-foreground/80">{author.bio}</p> : null}
          {author.interests.length > 0 ? (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
                {t('authorInterests')}
              </span>
              {author.interests.map((topic) => (
                <Link
                  key={topic.slug}
                  href={`/topics/${topic.slug}`}
                  className="inline-flex h-8 items-center rounded-full border border-border-strong px-3 text-[0.8125rem] text-foreground no-underline hover:border-primary hover:text-primary"
                >
                  {topic.name}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </header>

      <section aria-labelledby="author-articles" className="mt-12 max-w-4xl">
        <SectionHeading id="author-articles" title={t('authorArticles')} />
        {list && list.items.length > 0 ? (
          <>
            {list.items.map((article) => (
              <StoryRow key={article.id} article={article} showAuthor={false} />
            ))}
            <Pagination meta={list.meta} pathname={authorHref(author.username)} />
          </>
        ) : (
          <EmptyState icon={BookOpen} title={t('authorEmptyTitle')} description={t('authorEmptyBody')} />
        )}
      </section>
    </Container>
  );
}
