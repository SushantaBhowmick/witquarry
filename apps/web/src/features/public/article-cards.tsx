import { getFormatter, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import type { PublicArticleCard, PublicCover } from '@/lib/public/types';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/ui/avatar';
import { CardBookmark } from '@/features/engagement/card-bookmark';

export const articleHref = (slug: string) => `/articles/${slug}`;
export const authorHref = (username: string) => `/authors/${username}`;

/** Dates are shown in UTC so server output never depends on the host's time zone. */
export async function formatDate(iso: string): Promise<string> {
  const format = await getFormatter();
  return format.dateTime(new Date(iso), { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function CoverImage({
  cover,
  className,
  priority = false,
}: {
  cover: PublicCover;
  className?: string;
  priority?: boolean;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- media is served by the API; the image optimizer would cache it beyond an unpublish
    <img
      src={cover.url}
      alt={cover.alt}
      width={cover.width}
      height={cover.height}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      className={cn('block w-full bg-surface-muted object-cover', className)}
    />
  );
}

export async function ArticleMeta({
  article,
  showAuthor = true,
  className,
}: {
  article: PublicArticleCard;
  showAuthor?: boolean;
  className?: string;
}) {
  const t = await getTranslations('public');
  const date = await formatDate(article.firstPublishedAt);
  return (
    <p className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted', className)}>
      {showAuthor ? (
        <>
          <Link
            href={authorHref(article.author.username)}
            className="font-medium text-foreground no-underline hover:text-primary"
          >
            {article.author.displayName}
          </Link>
          <span aria-hidden>·</span>
        </>
      ) : null}
      <time dateTime={article.firstPublishedAt}>{date}</time>
      <span aria-hidden>·</span>
      <span>{t('readingTime', { minutes: article.readingMinutes })}</span>
    </p>
  );
}

function CategoryLabel({ article, className }: { article: PublicArticleCard; className?: string }) {
  if (!article.category) return null;
  return (
    <Link href={`/categories/${article.category.slug}`} className={cn('eyebrow no-underline hover:underline', className)}>
      {article.category.name}
    </Link>
  );
}

/** Decorative duplicate link around a cover; the title link is the one announced. */
function CoverLink({ article, children, className }: { article: PublicArticleCard; children: ReactNode; className?: string }) {
  return (
    <Link href={articleHref(article.slug)} tabIndex={-1} aria-hidden className={cn('block overflow-hidden rounded-md', className)}>
      {children}
    </Link>
  );
}

export async function LeadStory({ article, label }: { article: PublicArticleCard; label: string }) {
  return (
    <article className="grid items-center gap-7 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12">
      {article.cover ? (
        <CoverLink article={article}>
          <CoverImage cover={article.cover} priority className="aspect-[16/10]" />
        </CoverLink>
      ) : null}
      <div className={cn(!article.cover && 'max-w-3xl lg:col-span-2')}>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
          <span>{label}</span>
          {article.category ? <span aria-hidden className="h-3 w-px bg-border-strong" /> : null}
          <CategoryLabel article={article} />
        </p>
        <h2 className="mt-4 font-serif text-[2rem] leading-[1.08] tracking-tight text-foreground md:text-[2.75rem]">
          <Link href={articleHref(article.slug)} className="no-underline hover:text-primary">
            {article.title}
          </Link>
        </h2>
        <p className="mt-4 font-serif text-[1.1875rem] leading-snug text-foreground/75 md:text-[1.3125rem]">
          {article.subtitle}
        </p>
        <div className="mt-6 flex items-center gap-3">
          <Avatar name={article.author.displayName} src={article.author.avatarUrl} size="sm" />
          <ArticleMeta article={article} />
        </div>
      </div>
    </article>
  );
}

/** A list entry: text first, a small cover alongside. Rows are separated by rules, not boxes. */
export async function StoryRow({ article, showAuthor = true }: { article: PublicArticleCard; showAuthor?: boolean }) {
  return (
    <article className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-5 border-t border-border py-6 first:border-t-0 first:pt-0 md:gap-8">
      <div className="min-w-0">
        <CategoryLabel article={article} />
        <h3 className="mt-2 font-serif text-[1.3125rem] leading-snug tracking-tight text-foreground md:text-[1.5rem]">
          <Link href={articleHref(article.slug)} className="no-underline hover:text-primary">
            {article.title}
          </Link>
        </h3>
        <p className="mt-2 line-clamp-2 text-[0.9375rem] leading-relaxed text-muted max-sm:hidden">{article.subtitle}</p>
        <div className="mt-2 flex items-center gap-1">
          <ArticleMeta article={article} showAuthor={showAuthor} className="min-w-0 flex-1" />
          <CardBookmark articleId={article.id} title={article.title} className="-mr-1.5" />
        </div>
      </div>
      {article.cover ? (
        <CoverLink article={article} className="w-24 sm:w-40 md:w-52">
          <CoverImage cover={article.cover} className="aspect-[4/3]" />
        </CoverLink>
      ) : null}
    </article>
  );
}

/** A compact vertical entry for secondary sections such as related reading. */
export async function StoryTile({ article }: { article: PublicArticleCard }) {
  return (
    <article className="min-w-0">
      {article.cover ? (
        <CoverLink article={article} className="mb-4">
          <CoverImage cover={article.cover} className="aspect-[3/2]" />
        </CoverLink>
      ) : null}
      <CategoryLabel article={article} />
      <h3 className="mt-2 font-serif text-[1.25rem] leading-snug tracking-tight text-foreground">
        <Link href={articleHref(article.slug)} className="no-underline hover:text-primary">
          {article.title}
        </Link>
      </h3>
      <ArticleMeta article={article} className="mt-2" />
    </article>
  );
}
