import { BookOpen } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { PublicArticleCard, PublicImage, Paged } from '@/lib/public/types';
import { absoluteUrl } from '@/lib/site/site';
import { StoryRow } from './article-cards';
import { Breadcrumbs, JsonLd, PageIntro, Pagination } from './page-parts';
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
      <PageIntro
        eyebrow={eyebrow}
        title={name}
        description={description || undefined}
        aside={
          image ? (
            // eslint-disable-next-line @next/next/no-img-element -- media is served by the API; the image optimizer would cache it beyond a change
            <img
              src={image.url}
              alt=""
              width={image.width}
              height={image.height}
              decoding="async"
              className="aspect-[4/3] w-full max-w-xs shrink-0 rounded-md bg-surface-muted object-cover"
            />
          ) : undefined
        }
      >
        <p className="mt-4 text-sm font-medium text-foreground">{t('articleCount', { count: articleCount })}</p>
      </PageIntro>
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
