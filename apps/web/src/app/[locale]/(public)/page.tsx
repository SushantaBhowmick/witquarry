import { BookOpen } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getHome } from '@/lib/public/api';
import type { PublicAuthorSummary } from '@/lib/public/types';
import { absoluteUrl } from '@/lib/site/site';
import { LeadStory, StoryRow, StoryTile, authorHref } from '@/features/public/article-cards';
import { ORGANIZATION, SITE_NAME, pageMetadata } from '@/features/public/metadata';
import { JsonLd, SectionHeading, TextLink } from '@/features/public/page-parts';
import { HomeInvitations } from '@/features/public/home-invitations';
import { Avatar } from '@/components/ui/avatar';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('home');
  return pageMetadata({ title: t('metaTitle'), description: t('metaDescription'), path: '/' });
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, p, home] = await Promise.all([getTranslations('home'), getTranslations('public'), getHome()]);

  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebSite',
              name: SITE_NAME,
              url: absoluteUrl('/en'),
              potentialAction: {
                '@type': 'SearchAction',
                target: `${absoluteUrl('/en/search')}?q={search_term_string}`,
                'query-input': 'required name=search_term_string',
              },
            },
            ORGANIZATION,
          ],
        }}
      />

      <Container className="py-10 md:py-14">
        <section className="grid gap-4 border-b border-border pb-10 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:items-end md:gap-12">
          <div>
            <p className="eyebrow">{t('eyebrow')}</p>
            <h1 className="mt-3 font-serif text-[2.125rem] leading-[1.1] tracking-tight text-foreground md:text-[2.875rem]">
              {t('title')}
            </h1>
          </div>
          <p className="text-[1.0625rem] leading-8 text-muted md:pb-1">{t('intro')}</p>
        </section>

        {home.lead ? (
          <section aria-label={t('leadLabel')} className="py-10 md:py-14">
            <LeadStory article={home.lead} label={t('leadLabel')} />
          </section>
        ) : (
          <EmptyState icon={BookOpen} title={t('emptyTitle')} description={t('emptyBody')} className="my-12" />
        )}

        {home.latest.length > 0 || home.categories.length > 0 ? (
          <div className="grid gap-12 border-t border-border pt-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-16">
            {home.latest.length > 0 ? (
              <section aria-labelledby="latest-heading">
                <SectionHeading
                  id="latest-heading"
                  title={t('latestHeading')}
                  action={<TextLink href="/articles">{t('allArticles')}</TextLink>}
                />
                <div>
                  {home.latest.map((article) => (
                    <StoryRow key={article.id} article={article} />
                  ))}
                </div>
              </section>
            ) : (
              <div />
            )}

            <aside className="space-y-12">
              {home.categories.length > 0 ? (
                <section aria-labelledby="categories-heading">
                  <SectionHeading
                    id="categories-heading"
                    title={t('categoriesHeading')}
                    action={<TextLink href="/categories">{t('allCategories')}</TextLink>}
                  />
                  <ul className="divide-y divide-border">
                    {home.categories.map((category) => (
                      <li key={category.slug}>
                        <Link
                          href={`/categories/${category.slug}`}
                          className="group flex items-baseline justify-between gap-4 py-3 no-underline"
                        >
                          <span className="font-serif text-[1.1875rem] text-foreground group-hover:text-primary">
                            {category.name}
                          </span>
                          <span className="shrink-0 text-[0.8125rem] text-muted">
                            {p('articleCount', { count: category.articleCount })}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {home.topics.length > 0 ? (
                <section aria-labelledby="topics-heading">
                  <h2 id="topics-heading" className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
                    {t('topicsHeading')}
                  </h2>
                  <ul className="mt-4 flex flex-wrap gap-2">
                    {home.topics.map((topic) => (
                      <li key={topic.slug}>
                        <Link
                          href={`/topics/${topic.slug}`}
                          className="inline-flex h-8 items-center rounded-full border border-border-strong px-3 text-[0.8125rem] text-foreground no-underline hover:border-primary hover:text-primary"
                        >
                          {topic.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </aside>
          </div>
        ) : null}

        {home.more.length > 0 ? (
          <section aria-labelledby="more-heading" className="mt-16">
            <SectionHeading id="more-heading" title={t('moreHeading')} />
            <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {home.more.map((article) => (
                <StoryTile key={article.id} article={article} />
              ))}
            </div>
          </section>
        ) : null}

        {home.authors.length > 0 ? (
          <section aria-labelledby="authors-heading" className="mt-16">
            <SectionHeading
              id="authors-heading"
              title={t('authorsHeading')}
              action={<TextLink href="/authors">{t('allAuthors')}</TextLink>}
            />
            <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
              {home.authors.map((author) => (
                <AuthorEntry key={author.username} author={author} count={p('articleCount', { count: author.articleCount })} />
              ))}
            </ul>
          </section>
        ) : null}

        <HomeInvitations />
      </Container>
    </>
  );
}

function AuthorEntry({ author, count }: { author: PublicAuthorSummary; count: string }) {
  return (
    <li>
      <Link href={authorHref(author.username)} className="group flex items-start gap-3 no-underline">
        <Avatar name={author.displayName} src={author.avatarUrl} size="lg" />
        <span className="min-w-0">
          <span className="block font-serif text-[1.1875rem] leading-snug text-foreground group-hover:text-primary">
            {author.displayName}
          </span>
          <span className="block text-[0.8125rem] text-muted">{count}</span>
          {author.bio ? <span className="mt-1.5 line-clamp-2 block text-sm leading-6 text-muted">{author.bio}</span> : null}
        </span>
      </Link>
    </li>
  );
}
