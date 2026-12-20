import { BookOpen } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { PublicArticleCard, PublicImage, Paged } from '@/lib/public/types';
import { absoluteUrl } from '@/lib/site/site';
import { StoryRow } from './article-cards';
import { Breadcrumbs, JsonLd, Pagination } from './page-parts';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';

/** Shared body of category and topic pages: intro, the live articles, pagination. */
export async function CollectionPage({
  eyebrow,
  parent,
  name,
  description,
  image,
  articleCount,
  path,
  list,
}: {
  eyebrow: string;
  parent?: { name: string; href: string };
  name: string;
  description: string;
  image?: PublicImage | null;
  articleCount: number;
  path: string;
  list: Paged<PublicArticleCard[]>;
}) {
  const t = await getTranslations('public');
  return (
    <Container className="py-10 md:py-14">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name,
          description: description || undefined,
          url: absoluteUrl(`/en${path}`),
        }}
      />
      <Breadcrumbs items={[...(parent ? [parent] : []), { name, href: path }]} className="mb-8" />
      <header className="overflow-hidden rounded-lg border border-border bg-gradient-to-br from-primary-softer via-surface to-surface shadow-xs">
        <div className="grid gap-8 p-6 md:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,14rem)] lg:items-center">
          <div className="min-w-0">
            <p className="eyebrow">{eyebrow}</p>
            <h1 className="mt-2 font-serif text-[2.25rem] leading-[1.08] tracking-tight text-foreground md:text-[2.75rem]">
              {name}
            </h1>
            {description ? (
              <p className="mt-4 max-w-2xl font-serif text-[1.125rem] leading-relaxed text-foreground/80 md:text-[1.25rem]">
                {description}
              </p>
            ) : null}
            <p className="mt-5 text-sm font-medium text-foreground">{t('articleCount', { count: articleCount })}</p>
          </div>
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- media is served by the API; the image optimizer would cache it beyond a change
            <img
              src={image.url}
              alt=""
              width={image.width}
              height={image.height}
              decoding="async"
              className="aspect-[4/3] w-full rounded-md border border-border/80 bg-surface-muted object-cover shadow-sm lg:max-w-none"
            />
          ) : (
            <div
              aria-hidden
              className="hidden aspect-[4/3] rounded-md border border-dashed border-border-strong bg-surface/60 lg:block"
            />
          )}
        </div>
      </header>
      <div className="mt-10 max-w-4xl">
        {list.items.length > 0 ? (
          list.items.map((article) => <StoryRow key={article.id} article={article} />)
        ) : (
          <EmptyState icon={BookOpen} title={t('articlesEmptyTitle')} description={t('articlesEmptyBody')} />
        )}
        <Pagination meta={list.meta} pathname={path} />
      </div>
    </Container>
  );
}
