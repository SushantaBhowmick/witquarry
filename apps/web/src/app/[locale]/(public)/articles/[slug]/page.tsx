import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getArticle, getRelated } from '@/lib/public/api';
import { absoluteUrl } from '@/lib/site/site';
import { ArticleRenderer, articleOutline, publicImageUrl, safeHref, type OutlineEntry } from '@/features/articles/article-renderer';
import { CoverImage, StoryTile, authorHref, formatDate } from '@/features/public/article-cards';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { articleStructuredData } from '@/features/public/structured-data';
import { Breadcrumbs, JsonLd, SectionHeading } from '@/features/public/page-parts';
import { ReadingProgress } from '@/features/public/reading-tools';
import { ArticleActions } from '@/features/engagement/article-actions';
import { FollowButton, FollowerCount } from '@/features/engagement/follow-button';
import { ForGuests } from '@/features/public/viewer';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';

export const instant = false;

/** A table of contents helps only once an article has enough sections to navigate. */
const OUTLINE_MIN = 3;
const BODY_ID = 'article-body';

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticle(slug);
  return pageMetadata({
    title: withSiteName(article.seo.title || article.title),
    description: article.seo.description || article.subtitle,
    path: `/articles/${article.slug}`,
    type: 'article',
    image: article.cover,
    article: {
      publishedTime: article.firstPublishedAt,
      modifiedTime: article.publishedAt,
      authorPath: authorHref(article.author.username),
      section: article.category?.name,
      tags: article.tags.map((tag) => tag.name),
    },
  });
}

export default async function ArticlePage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, tEngagement, article, related] = await Promise.all([
    getTranslations('public'),
    getTranslations('engagement'),
    getArticle(slug),
    getRelated(slug),
  ]);
  const outline = articleOutline(article.content);
  const showOutline = outline.filter((entry) => entry.level <= 3).length >= OUTLINE_MIN;
  const url = absoluteUrl(`/en/articles/${article.slug}`);
  const [published, updated] = await Promise.all([formatDate(article.firstPublishedAt), formatDate(article.publishedAt)]);
  const wasUpdated = article.publishedAt.slice(0, 10) !== article.firstPublishedAt.slice(0, 10);
  const sources = article.sources.filter((source) => safeHref(source.url));

  return (
    <>
      <ReadingProgress targetId={BODY_ID} />
      <JsonLd data={articleStructuredData(article)} />

      <article>
        <Container className="pt-8 md:pt-12">
          <Breadcrumbs
            items={[
              ...(article.category ? [{ name: article.category.name, href: `/categories/${article.category.slug}` }] : []),
              { name: article.title, href: `/articles/${article.slug}` },
            ]}
          />
          <header className="mx-auto mt-8 max-w-3xl md:mt-12">
            {article.category ? (
              <Link href={`/categories/${article.category.slug}`} className="eyebrow no-underline hover:underline">
                {article.category.name}
              </Link>
            ) : null}
            <h1 className="mt-4 font-serif text-[2.25rem] leading-[1.08] tracking-tight text-foreground md:text-[3.25rem]">
              {article.title}
            </h1>
            <p className="mt-5 font-serif text-[1.25rem] leading-snug text-foreground/75 md:text-[1.5rem]">
              {article.subtitle}
            </p>
            <div className="mt-8 flex flex-col gap-4 border-y border-border py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <Avatar name={article.author.displayName} src={article.author.avatarUrl} />
                <div className="text-[0.8125rem] leading-5 text-muted">
                  <Link
                    href={authorHref(article.author.username)}
                    className="text-sm font-medium text-foreground no-underline hover:text-primary"
                  >
                    {article.author.displayName}
                  </Link>
                  <p className="flex flex-wrap gap-x-2">
                    <time dateTime={article.firstPublishedAt}>{t('publishedOn', { date: published })}</time>
                    {wasUpdated ? (
                      <>
                        <span aria-hidden>·</span>
                        <time dateTime={article.publishedAt}>{t('updatedOn', { date: updated })}</time>
                      </>
                    ) : null}
                    <span aria-hidden>·</span>
                    <span>{t('readingTime', { minutes: article.readingMinutes })}</span>
                  </p>
                </div>
              </div>
              <FollowButton
                authorId={article.author.id}
                name={article.author.displayName}
                followers={article.author.followerCount}
                className="self-start sm:self-auto"
              />
            </div>
            <ArticleActions
              articleId={article.id}
              counts={article.reactions}
              share={{ url, title: article.title }}
              className="mt-3 -ml-3"
            />
          </header>

          {article.cover ? (
            <figure className="mx-auto mt-10 max-w-5xl">
              <CoverImage cover={article.cover} priority className="aspect-[16/9] rounded-md" />
              {article.cover.credit ? (
                <figcaption className="mt-2.5 text-right text-xs text-subtle">{article.cover.credit}</figcaption>
              ) : null}
            </figure>
          ) : null}

          <div className="mx-auto mt-10 grid max-w-5xl gap-10 md:mt-14 lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-14">
            <div id={BODY_ID} className="min-w-0">
              {showOutline ? <MobileOutline outline={outline} label={t('onThisPage')} /> : null}
              <ArticleRenderer
                doc={article.content}
                imageUrl={publicImageUrl}
                images={article.images}
                outline={outline}
                className="max-w-[36rem] [&_:is(h2,h3,h4)]:scroll-mt-28"
              />
            </div>
            {showOutline ? (
              <nav aria-label={t('onThisPage')} className="hidden lg:block">
                <div className="sticky top-32">
                  <p className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">{t('onThisPage')}</p>
                  <OutlineList outline={outline} />
                </div>
              </nav>
            ) : null}
          </div>
        </Container>

        <Container>
          <footer className="mx-auto mt-14 max-w-5xl space-y-12 lg:pr-[17.5rem]">
            <section
              aria-labelledby="reactions-heading"
              className="flex flex-col gap-3 rounded-lg border border-border bg-surface px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <h2 id="reactions-heading" className="text-[0.9375rem] font-medium text-foreground">
                {tEngagement('endPrompt')}
              </h2>
              <ArticleActions articleId={article.id} counts={article.reactions} className="-ml-3 sm:ml-0" />
            </section>

            {article.topics.length > 0 || article.tags.length > 0 ? (
              <div className="flex flex-wrap gap-2 border-t border-border pt-8">
                {article.topics.map((topic) => (
                  <Link
                    key={`topic-${topic.slug}`}
                    href={`/topics/${topic.slug}`}
                    className="inline-flex h-8 items-center rounded-full bg-primary-soft px-3 text-[0.8125rem] font-medium text-primary no-underline hover:bg-primary/15"
                  >
                    {topic.name}
                  </Link>
                ))}
                {article.tags.map((tag) => (
                  <Link
                    key={`tag-${tag.slug}`}
                    href={{ pathname: '/articles', query: { tag: tag.slug } }}
                    className="inline-flex h-8 items-center rounded-full border border-border-strong px-3 text-[0.8125rem] text-muted no-underline hover:text-foreground"
                  >
                    #{tag.name}
                  </Link>
                ))}
              </div>
            ) : null}

            {sources.length > 0 ? (
              <section aria-labelledby="sources-heading">
                <h2 id="sources-heading" className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
                  {t('sources')}
                </h2>
                <ol className="mt-4 list-decimal space-y-2.5 pl-5 text-[0.9375rem] leading-6 marker:text-subtle">
                  {sources.map((source) => (
                    <li key={source.url}>
                      <a
                        href={safeHref(source.url) ?? undefined}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-primary"
                      >
                        {source.title}
                      </a>
                      <span className="ml-2 text-[0.8125rem] text-subtle">{new URL(source.url).hostname}</span>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            <section aria-labelledby="author-heading" className="rounded-lg bg-surface-muted p-6 md:p-8">
              <h2 id="author-heading" className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
                {t('aboutAuthor')}
              </h2>
              <div className="mt-4 flex items-start gap-4">
                <Avatar name={article.author.displayName} src={article.author.avatarUrl} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <div className="min-w-0">
                      <Link
                        href={authorHref(article.author.username)}
                        className="font-serif text-[1.375rem] leading-snug text-foreground no-underline hover:text-primary"
                      >
                        {article.author.displayName}
                      </Link>
                      <FollowerCount
                        authorId={article.author.id}
                        initial={article.author.followerCount}
                        className="block text-[0.8125rem] text-muted"
                      />
                    </div>
                    <FollowButton authorId={article.author.id} name={article.author.displayName} followers={article.author.followerCount} />
                  </div>
                  {article.author.bio ? <p className="mt-1.5 text-[0.9375rem] leading-7 text-muted">{article.author.bio}</p> : null}
                  <Link
                    href={authorHref(article.author.username)}
                    className="mt-3 inline-block text-sm font-medium text-primary no-underline hover:underline"
                  >
                    {t('moreFromAuthor', { name: article.author.displayName })}
                  </Link>
                </div>
              </div>
            </section>
          </footer>
        </Container>
      </article>

      <Container className="pb-4">
        {related.length > 0 ? (
          <section aria-labelledby="related-heading" className="mx-auto mt-16 max-w-5xl">
            <SectionHeading id="related-heading" title={t('related')} />
            <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((item) => (
                <StoryTile key={item.id} article={item} />
              ))}
            </div>
          </section>
        ) : null}

        <section className="mx-auto mt-16 flex max-w-5xl flex-col gap-5 border-t border-border pt-10 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 className="font-serif text-[1.5rem] leading-snug tracking-tight">{t('articleCtaTitle')}</h2>
            <p className="mt-1.5 text-[0.9375rem] leading-7 text-muted">{t('articleCtaBody')}</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button asChild variant="secondary">
              <Link href="/articles">{t('articleCtaBrowse')}</Link>
            </Button>
            <ForGuests>
              <Button asChild>
                <Link href="/register">{t('articleCtaJoin')}</Link>
              </Button>
            </ForGuests>
          </div>
        </section>
      </Container>
    </>
  );
}

function OutlineList({ outline }: { outline: OutlineEntry[] }) {
  return (
    <ol className="mt-3 space-y-2 border-l border-border text-[0.8125rem] leading-5">
      {outline
        .filter((entry) => entry.level <= 3)
        .map((entry) => (
          <li key={entry.id} className={entry.level === 3 ? 'pl-6' : 'pl-3'}>
            <a href={`#${entry.id}`} className="text-muted no-underline hover:text-primary">
              {entry.text}
            </a>
          </li>
        ))}
    </ol>
  );
}

function MobileOutline({ outline, label }: { outline: OutlineEntry[]; label: string }) {
  return (
    <details className="mb-8 rounded-md border border-border bg-surface px-4 py-3 lg:hidden">
      <summary className="cursor-pointer text-sm font-medium text-foreground">{label}</summary>
      <OutlineList outline={outline} />
    </details>
  );
}