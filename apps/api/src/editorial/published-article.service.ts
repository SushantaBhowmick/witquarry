import { Injectable } from '@nestjs/common';
import type { Prisma } from '@witquarry/database';
import { ARTICLE_LOCALE } from '../articles/article-access.js';
import type { ArticleContentType } from '../articles/dto.js';
import { readingMinutes, type RichTextDoc } from '../articles/rich-text.js';
import { PrismaService } from '../database/prisma.service.js';
import { mediaUrl } from '../media/media-url.js';
import { REVISION_CONTENT_INCLUDE, revisionTaxonomy } from './revision-content.js';

type PublicTaxonomy = { id: string; slug: string; name: string };

/**
 * The reader-safe shape of a live article. Built only from the published revision, never from
 * the working draft, and never carries account emails, birth dates, source notes or editorial notes.
 */
export type PublishedArticle = {
  id: string;
  locale: string;
  slug: string;
  version: number;
  contentType: ArticleContentType;
  title: string;
  subtitle: string;
  content: RichTextDoc;
  cover: { url: string; alt: string; credit: string } | null;
  category: PublicTaxonomy | null;
  topics: PublicTaxonomy[];
  tags: PublicTaxonomy[];
  sources: Array<{ title: string; url: string }>;
  wordCount: number;
  readingMinutes: number;
  seoTitle: string;
  seoDescription: string;
  firstPublishedAt: Date;
  publishedAt: Date;
  author: { id: string; displayName: string; username: string; avatarUrl: string | null };
};

/** Only live versions of articles whose author is active and that are not archived. */
const LIVE: Prisma.ArticleLocaleWhereInput = {
  publishedRevisionId: { not: null },
  article: { archivedAt: null, author: { status: 'ACTIVE' } },
};

const LIVE_SELECT = {
  slug: true,
  locale: true,
  firstPublishedAt: true,
  publishedAt: true,
  publishedRevision: { include: REVISION_CONTENT_INCLUDE },
  article: {
    select: {
      id: true,
      author: { select: { id: true, displayName: true, username: true, avatarAssetId: true } },
    },
  },
} as const satisfies Prisma.ArticleLocaleSelect;

@Injectable()
export class PublishedArticleService {
  constructor(private readonly prisma: PrismaService) {}

  async byArticleId(articleId: string, locale = ARTICLE_LOCALE): Promise<PublishedArticle | null> {
    const row = await this.prisma.client.articleLocale.findFirst({
      where: { ...LIVE, articleId, locale },
      select: LIVE_SELECT,
    });
    return row ? this.toPublished(row) : null;
  }

  async bySlug(slug: string, locale = ARTICLE_LOCALE): Promise<PublishedArticle | null> {
    const row = await this.prisma.client.articleLocale.findFirst({
      where: { ...LIVE, slug, locale },
      select: LIVE_SELECT,
    });
    return row ? this.toPublished(row) : null;
  }

  private async toPublished(
    row: Prisma.ArticleLocaleGetPayload<{ select: typeof LIVE_SELECT }>,
  ): Promise<PublishedArticle | null> {
    const revision = row.publishedRevision;
    if (!revision || !row.slug || !row.firstPublishedAt || !row.publishedAt) {
      return null;
    }
    const taxonomy = await revisionTaxonomy(this.prisma.client, revision);
    const strip = (item: { id: string; slug: string; name: string }) => ({ id: item.id, slug: item.slug, name: item.name });
    const { author } = row.article;
    return {
      id: row.article.id,
      locale: row.locale,
      slug: row.slug,
      version: revision.version,
      contentType: revision.contentType,
      title: revision.title,
      subtitle: revision.subtitle,
      content: revision.content as unknown as RichTextDoc,
      cover: revision.coverAssetId
        ? {
            url: mediaUrl(revision.coverAssetId) as string,
            alt: revision.cover?.altText ?? '',
            credit: revision.cover?.credit ?? '',
          }
        : null,
      category: taxonomy.category ? strip(taxonomy.category) : null,
      topics: taxonomy.topics.map(strip),
      tags: taxonomy.tags.map(strip),
      sources: revision.sources.map(({ title, url }) => ({ title, url })),
      wordCount: revision.wordCount,
      readingMinutes: readingMinutes(revision.wordCount),
      seoTitle: revision.seoTitle,
      seoDescription: revision.seoDescription,
      firstPublishedAt: row.firstPublishedAt,
      publishedAt: row.publishedAt,
      author: {
        id: author.id,
        displayName: author.displayName,
        username: author.username,
        avatarUrl: mediaUrl(author.avatarAssetId),
      },
    };
  }
}
