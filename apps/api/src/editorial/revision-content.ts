import type { Prisma } from '@witquarry/database';
import { ARTICLE_LOCALE } from '../articles/article-access.js';
import type { RichTextDoc } from '../articles/rich-text.js';
import type { DbClient } from '../auth/catalog.js';
import { toTopicView } from '../topics/topic.service.js';
import type { ReadinessInput } from './readiness.js';

/** Everything needed to render or re-check one immutable version. */
export const REVISION_CONTENT_INCLUDE = {
  sources: { orderBy: { position: 'asc' }, select: { title: true, url: true, notes: true } },
  media: { select: { assetId: true } },
  cover: { select: { altText: true, credit: true } },
  category: {
    select: {
      id: true,
      slug: true,
      isActive: true,
      translations: { where: { locale: ARTICLE_LOCALE }, select: { name: true } },
    },
  },
} as const satisfies Prisma.ArticleRevisionInclude;

export type RevisionContentRow = Prisma.ArticleRevisionGetPayload<{ include: typeof REVISION_CONTENT_INCLUDE }>;

export type TaxonomyItem = { id: string; slug: string; name: string; isActive: boolean };

export async function revisionTaxonomy(
  db: DbClient,
  revision: Pick<RevisionContentRow, 'topicIds' | 'tagIds' | 'category'>,
): Promise<{ category: TaxonomyItem | null; topics: TaxonomyItem[]; tags: TaxonomyItem[] }> {
  const [topics, tags] = await Promise.all([
    db.topic.findMany({
      where: { id: { in: revision.topicIds } },
      include: { translations: true },
      orderBy: { displayOrder: 'asc' },
    }),
    db.tag.findMany({
      where: { id: { in: revision.tagIds } },
      select: { id: true, slug: true, name: true, isActive: true },
      orderBy: { name: 'asc' },
    }),
  ]);
  const category = revision.category;
  return {
    category: category
      ? {
          id: category.id,
          slug: category.slug,
          name: category.translations[0]?.name ?? category.slug,
          isActive: category.isActive,
        }
      : null,
    topics: topics.map((topic) => {
      const view = toTopicView(topic, ARTICLE_LOCALE);
      return { id: view.id, slug: view.slug, name: view.name, isActive: view.isActive };
    }),
    tags,
  };
}

export function revisionReadinessInput(revision: RevisionContentRow): ReadinessInput {
  return {
    title: revision.title,
    subtitle: revision.subtitle,
    slug: revision.slug,
    content: revision.content as unknown as RichTextDoc,
    coverAssetId: revision.coverAssetId,
    categoryId: revision.categoryId,
    topicIds: revision.topicIds,
    tagIds: revision.tagIds,
    sources: revision.sources,
    wordCount: revision.wordCount,
    mediaIds: revision.media.map((item) => item.assetId),
  };
}
