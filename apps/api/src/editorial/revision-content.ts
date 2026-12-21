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

/** Sequential relation loads so a transaction client never runs overlapping queries. */
export async function loadRevisionContent(db: DbClient, revisionId: string): Promise<RevisionContentRow> {
  const revision = await db.articleRevision.findUniqueOrThrow({ where: { id: revisionId } });
  const sources = await db.articleSource.findMany({
    where: { revisionId },
    orderBy: REVISION_CONTENT_INCLUDE.sources.orderBy,
    select: REVISION_CONTENT_INCLUDE.sources.select,
  });
  const media = await db.articleRevisionMedia.findMany({
    where: { revisionId },
    select: REVISION_CONTENT_INCLUDE.media.select,
  });
  const category = revision.categoryId
    ? await db.category.findUnique({
        where: { id: revision.categoryId },
        select: REVISION_CONTENT_INCLUDE.category.select,
      })
    : null;
  return { ...revision, sources, media, category };
}

export type TaxonomyItem = { id: string; slug: string; name: string; isActive: boolean };

export async function revisionTaxonomy(
  db: DbClient,
  revision: Pick<RevisionContentRow, 'topicIds' | 'tagIds' | 'category'>,
): Promise<{ category: TaxonomyItem | null; topics: TaxonomyItem[]; tags: TaxonomyItem[] }> {
  const topics = await db.topic.findMany({
    where: { id: { in: revision.topicIds } },
    orderBy: { displayOrder: 'asc' },
  });
  const translations = await db.topicTranslation.findMany({
    where: { topicId: { in: revision.topicIds } },
  });
  const topicsWithTranslations = topics.map((topic) => ({
    ...topic,
    translations: translations.filter((row) => row.topicId === topic.id),
  }));
  const tags = await db.tag.findMany({
    where: { id: { in: revision.tagIds } },
    select: { id: true, slug: true, name: true, isActive: true },
    orderBy: { name: 'asc' },
  });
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
    topics: topicsWithTranslations.map((topic) => {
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
    coverAlt: revision.coverAlt,
    categoryId: revision.categoryId,
    topicIds: revision.topicIds,
    tagIds: revision.tagIds,
    sources: revision.sources,
    wordCount: revision.wordCount,
    mediaIds: revision.media.map((item) => item.assetId),
  };
}
