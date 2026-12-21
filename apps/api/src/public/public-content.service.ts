import { Injectable } from '@nestjs/common';
import type { Prisma } from '@witquarry/database';
import { ARTICLE_LOCALE } from '../articles/article-access.js';
import { readingMinutes, type RichTextDoc } from '../articles/rich-text.js';
import { authError } from '../auth/http.js';
import { PrismaService } from '../database/prisma.service.js';
import { followerCounts, reactionCounts } from '../engagement/engagement-counts.js';
import { publicMediaUrl } from '../media/media-url.js';
import { toTopicView } from '../topics/topic.service.js';
import { LIVE_ARTICLE, LIVE_FROM, LIVE_ORDER, PUBLIC_AUTHOR, liveWhere } from './public-eligibility.js';
import type {
  PublicArticle,
  PublicArticleCard,
  PublicAuthor,
  PublicAuthorSummary,
  PublicCategory,
  PublicHome,
  PublicSitemap,
  PublicTerm,
  PublicTopic,
} from './public-views.js';

const LOCALE = ARTICLE_LOCALE;
const LIVE = { locale: LOCALE, ...LIVE_ARTICLE } as const satisfies Prisma.ArticleLocaleWhereInput;

export const PUBLIC_PAGE_SIZE = 12;
export const PUBLIC_MAX_PAGE_SIZE = 24;
const HOME_LATEST = 6;
const HOME_MORE = 6;
const HOME_TOPICS = 12;
const HOME_AUTHORS = 4;
const RELATED = 3;
/** One sitemap file holds at most 50,000 URLs; stay far below until sitemaps are split. */
const SITEMAP_LIMIT = 5000;

const AUTHOR_REF = { username: true, displayName: true, avatarAssetId: true } as const;

const CATEGORY_REF = {
  slug: true,
  isActive: true,
  translations: { where: { locale: LOCALE }, select: { name: true } },
} as const satisfies Prisma.CategorySelect;

const REVISION_CARD = {
  id: true,
  contentType: true,
  title: true,
  subtitle: true,
  wordCount: true,
  coverAssetId: true,
  coverAlt: true,
  coverCredit: true,
  cover: { select: { width: true, height: true } },
  category: { select: CATEGORY_REF },
} as const satisfies Prisma.ArticleRevisionSelect;

const CARD = {
  id: true,
  slug: true,
  firstPublishedAt: true,
  publishedAt: true,
  article: { select: { id: true, author: { select: AUTHOR_REF } } },
  publishedRevision: { select: REVISION_CARD },
} as const satisfies Prisma.ArticleLocaleSelect;

const DETAIL = {
  ...CARD,
  article: { select: { id: true, author: { select: { ...AUTHOR_REF, id: true, bio: true } } } },
  publishedRevision: {
    select: {
      ...REVISION_CARD,
      content: true,
      topicIds: true,
      tagIds: true,
      seoTitle: true,
      seoDescription: true,
      sources: { orderBy: { position: 'asc' }, select: { title: true, url: true } },
      media: { select: { asset: { select: { id: true, width: true, height: true } } } },
    },
  },
} as const satisfies Prisma.ArticleLocaleSelect;

type CardRow = Prisma.ArticleLocaleGetPayload<{ select: typeof CARD }>;
type AuthorRefRow = { username: string; displayName: string; avatarAssetId: string | null };

export type ArticleFilter = { category?: string; topic?: string; tag?: string; author?: string };
export type Paging = { page: number; pageSize: number };

@Injectable()
export class PublicContentService {
  constructor(private readonly prisma: PrismaService) {}

  async home(): Promise<PublicHome> {
    const [rows, categories, topics, authors] = await Promise.all([
      this.prisma.client.articleLocale.findMany({
        where: LIVE,
        orderBy: LIVE_ORDER,
        take: 1 + HOME_LATEST + HOME_MORE,
        select: CARD,
      }),
      this.categories(),
      this.topics(),
      this.authors({ page: 1, pageSize: HOME_AUTHORS }),
    ]);
    const cards = rows.flatMap(toCard);
    // The newest story with a cover leads; without covers, simply the newest.
    const lead = cards.find((card) => card.cover) ?? cards[0] ?? null;
    const rest = cards.filter((card) => card !== lead);
    return {
      lead,
      latest: rest.slice(0, HOME_LATEST),
      more: rest.slice(HOME_LATEST),
      categories: categories.filter((item) => item.articleCount > 0),
      topics: topics
        .filter((item) => item.articleCount > 0)
        .sort((a, b) => b.articleCount - a.articleCount)
        .slice(0, HOME_TOPICS),
      authors: authors.items,
    };
  }

  async articles(filter: ArticleFilter, paging: Paging): Promise<{ items: PublicArticleCard[]; total: number }> {
    const conditions: Prisma.ArticleLocaleWhereInput[] = [];
    if (filter.category) {
      const category = await this.prisma.client.category.findFirst({
        where: { slug: filter.category, isActive: true },
        select: { id: true },
      });
      if (!category) throw notFound('CATEGORY_NOT_FOUND');
      conditions.push({ publishedRevision: { is: { categoryId: category.id } } });
    }
    if (filter.topic) {
      const topic = await this.prisma.client.topic.findFirst({
        where: { slug: filter.topic, isActive: true },
        select: { id: true },
      });
      if (!topic) throw notFound('TOPIC_NOT_FOUND');
      conditions.push({ publishedRevision: { is: { topicIds: { has: topic.id } } } });
    }
    if (filter.tag) {
      const tag = await this.prisma.client.tag.findFirst({
        where: { slug: filter.tag, isActive: true },
        select: { id: true },
      });
      if (!tag) throw notFound('TAG_NOT_FOUND');
      conditions.push({ publishedRevision: { is: { tagIds: { has: tag.id } } } });
    }
    if (filter.author) {
      const author = await this.prisma.client.authorProfile.findFirst({
        where: { username: filter.author, ...PUBLIC_AUTHOR },
        select: { id: true },
      });
      if (!author) throw notFound('AUTHOR_NOT_FOUND');
      conditions.push({ article: { authorId: author.id } });
    }
    const where: Prisma.ArticleLocaleWhereInput = { ...LIVE, AND: conditions };
    const [total, rows] = await Promise.all([
      this.prisma.client.articleLocale.count({ where }),
      this.prisma.client.articleLocale.findMany({
        where,
        orderBy: LIVE_ORDER,
        skip: (paging.page - 1) * paging.pageSize,
        take: paging.pageSize,
        select: CARD,
      }),
    ]);
    return { items: rows.flatMap(toCard), total };
  }

  async articleExists(slug: string): Promise<boolean> {
    return (await this.prisma.client.articleLocale.count({ where: { ...LIVE, slug } })) > 0;
  }

  async article(slug: string): Promise<PublicArticle> {
    const row = await this.prisma.client.articleLocale.findFirst({ where: { ...LIVE, slug }, select: DETAIL });
    const card = row ? toCard(row)[0] : undefined;
    if (!row?.publishedRevision || !card) {
      throw notFound('ARTICLE_NOT_FOUND');
    }
    const revision = row.publishedRevision;
    const author = row.article.author;
    const [topics, tags, reactions, followers] = await Promise.all([
      this.prisma.client.topic.findMany({
        where: { id: { in: revision.topicIds }, isActive: true },
        include: { translations: true },
        orderBy: [{ displayOrder: 'asc' }, { slug: 'asc' }],
      }),
      this.prisma.client.tag.findMany({
        where: { id: { in: revision.tagIds }, isActive: true },
        select: { slug: true, name: true },
        orderBy: { name: 'asc' },
      }),
      reactionCounts(this.prisma.client, [row.article.id]),
      followerCounts(this.prisma.client, [author.id]),
    ]);
    return {
      ...card,
      publishedRevisionId: revision.id,
      content: revision.content as unknown as RichTextDoc,
      images: Object.fromEntries(
        revision.media.map(({ asset }) => [asset.id, { width: asset.width, height: asset.height }]),
      ),
      topics: topics.map((topic) => term(toTopicView(topic, LOCALE))),
      tags,
      sources: revision.sources,
      wordCount: revision.wordCount,
      seo: { title: revision.seoTitle, description: revision.seoDescription },
      reactions: reactions.get(row.article.id) ?? { likes: 0, dislikes: 0 },
      author: { ...authorRef(author), id: author.id, bio: author.bio ?? '', followerCount: followers.get(author.id) ?? 0 },
    };
  }

  /** Shared category, topics and tags score first, then recency; never the article itself. */
  async related(slug: string): Promise<PublicArticleCard[]> {
    const current = await this.prisma.client.articleLocale.findFirst({
      where: { ...LIVE, slug },
      select: { id: true, publishedRevision: { select: { categoryId: true, topicIds: true, tagIds: true } } },
    });
    if (!current?.publishedRevision) {
      throw notFound('ARTICLE_NOT_FOUND');
    }
    const { categoryId, topicIds, tagIds } = current.publishedRevision;
    const ids = await this.prisma.client.$queryRaw<Array<{ id: string }>>`
      SELECT l.id FROM ${LIVE_FROM}
      WHERE ${liveWhere(LOCALE)} AND l.id <> ${current.id}::uuid
      ORDER BY
        (CASE WHEN r."categoryId" = ${categoryId}::uuid THEN 3 ELSE 0 END)
        + 2 * cardinality(ARRAY(SELECT unnest(r."topicIds") INTERSECT SELECT unnest(${topicIds}::uuid[])))
        + cardinality(ARRAY(SELECT unnest(r."tagIds") INTERSECT SELECT unnest(${tagIds}::uuid[]))) DESC,
        l."firstPublishedAt" DESC, l.id DESC
      LIMIT ${RELATED}`;
    return this.cardsByIds(ids.map((row) => row.id));
  }

  async categories(): Promise<PublicCategory[]> {
    const [rows, counts] = await Promise.all([
      this.prisma.client.category.findMany({
        where: { isActive: true },
        orderBy: [{ displayOrder: 'asc' }, { slug: 'asc' }],
        select: CATEGORY_VIEW,
      }),
      this.categoryCounts(),
    ]);
    return rows.map((row) => toCategory(row, counts.get(row.id)?.count ?? 0));
  }

  async category(slug: string): Promise<PublicCategory> {
    const row = await this.prisma.client.category.findFirst({
      where: { slug, isActive: true },
      select: CATEGORY_VIEW,
    });
    if (!row) throw notFound('CATEGORY_NOT_FOUND');
    const count = await this.prisma.client.articleLocale.count({
      where: { ...LIVE, publishedRevision: { is: { categoryId: row.id } } },
    });
    return toCategory(row, count);
  }

  async categoryExists(slug: string): Promise<boolean> {
    return (await this.prisma.client.category.count({ where: { slug, isActive: true } })) > 0;
  }

  async topics(): Promise<PublicTopic[]> {
    const [rows, counts] = await Promise.all([
      this.prisma.client.topic.findMany({
        where: { isActive: true },
        include: { translations: true },
        orderBy: [{ displayOrder: 'asc' }, { slug: 'asc' }],
      }),
      this.topicCounts(),
    ]);
    return rows.map((row) => toTopic(row, counts.get(row.id)?.count ?? 0));
  }

  async topic(slug: string): Promise<PublicTopic> {
    const row = await this.prisma.client.topic.findFirst({
      where: { slug, isActive: true },
      include: { translations: true },
    });
    if (!row) throw notFound('TOPIC_NOT_FOUND');
    const count = await this.prisma.client.articleLocale.count({
      where: { ...LIVE, publishedRevision: { is: { topicIds: { has: row.id } } } },
    });
    return toTopic(row, count);
  }

  async topicExists(slug: string): Promise<boolean> {
    return (await this.prisma.client.topic.count({ where: { slug, isActive: true } })) > 0;
  }

  /** Discovery lists only public authors with at least one live article, most recent first. */
  async authors(paging: Paging): Promise<{ items: PublicAuthorSummary[]; total: number }> {
    const [page, totals] = await Promise.all([
      this.prisma.client.$queryRaw<Array<{ id: string; count: number }>>`
        SELECT p.id, count(*)::int AS count FROM ${LIVE_FROM}
        WHERE ${liveWhere(LOCALE)}
        GROUP BY p.id
        ORDER BY max(l."firstPublishedAt") DESC, p.id DESC
        LIMIT ${paging.pageSize} OFFSET ${(paging.page - 1) * paging.pageSize}`,
      this.prisma.client.$queryRaw<Array<{ total: number }>>`
        SELECT count(DISTINCT p.id)::int AS total FROM ${LIVE_FROM} WHERE ${liveWhere(LOCALE)}`,
    ]);
    return { items: await this.authorSummaries(page), total: totals[0]?.total ?? 0 };
  }

  async author(username: string): Promise<PublicAuthor> {
    const row = await this.prisma.client.authorProfile.findFirst({
      where: { username, ...PUBLIC_AUTHOR },
      select: {
        ...AUTHOR_REF,
        id: true,
        bio: true,
        interests: {
          where: { topic: { isActive: true } },
          select: { topic: { include: { translations: true } } },
          orderBy: { topic: { displayOrder: 'asc' } },
        },
      },
    });
    if (!row) throw notFound('AUTHOR_NOT_FOUND');
    const [articleCount, followers] = await Promise.all([
      this.prisma.client.articleLocale.count({
        where: { ...LIVE, article: { ...LIVE.article, authorId: row.id } },
      }),
      followerCounts(this.prisma.client, [row.id]),
    ]);
    return {
      ...authorRef(row),
      id: row.id,
      bio: row.bio ?? '',
      articleCount,
      followerCount: followers.get(row.id) ?? 0,
      interests: row.interests.map(({ topic }) => term(toTopicView(topic, LOCALE))),
    };
  }

  async authorExists(username: string): Promise<boolean> {
    return (await this.prisma.client.authorProfile.count({ where: { username, ...PUBLIC_AUTHOR } })) > 0;
  }

  /** Only resources a reader can open and that have content; private and empty pages stay out. */
  async sitemap(): Promise<PublicSitemap> {
    const [articles, authors, categories, topics] = await Promise.all([
      this.prisma.client.articleLocale.findMany({
        where: LIVE,
        orderBy: LIVE_ORDER,
        take: SITEMAP_LIMIT,
        select: { slug: true, publishedAt: true },
      }),
      this.prisma.client.$queryRaw<Array<{ username: string; updatedAt: Date }>>`
        SELECT p.username, max(l."publishedAt") AS "updatedAt" FROM ${LIVE_FROM}
        WHERE ${liveWhere(LOCALE)}
        GROUP BY p.username ORDER BY p.username LIMIT ${SITEMAP_LIMIT}`,
      this.categoryCounts(),
      this.topicCounts(),
    ]);
    const [categoryRows, topicRows] = await Promise.all([
      this.prisma.client.category.findMany({
        where: { id: { in: [...categories.keys()] }, isActive: true },
        orderBy: [{ displayOrder: 'asc' }, { slug: 'asc' }],
        select: { id: true, slug: true },
      }),
      this.prisma.client.topic.findMany({
        where: { id: { in: [...topics.keys()] }, isActive: true },
        orderBy: [{ displayOrder: 'asc' }, { slug: 'asc' }],
        select: { id: true, slug: true },
      }),
    ]);
    return {
      articles: articles.flatMap(({ slug, publishedAt }) => (slug && publishedAt ? [{ slug, updatedAt: publishedAt }] : [])),
      authors,
      categories: categoryRows.map(({ id, slug }) => ({ slug, updatedAt: categories.get(id)!.updatedAt })),
      topics: topicRows.map(({ id, slug }) => ({ slug, updatedAt: topics.get(id)!.updatedAt })),
    };
  }

  /** Cards in the given order, dropping any that stopped being live in between. */
  async cardsByIds(ids: string[]): Promise<PublicArticleCard[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.client.articleLocale.findMany({ where: { ...LIVE, id: { in: ids } }, select: CARD });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? toCard(row) : [];
    });
  }

  /** Live cards keyed by article ID; articles that are not live are simply absent. */
  async cardsByArticleIds(articleIds: string[]): Promise<Map<string, PublicArticleCard>> {
    if (articleIds.length === 0) return new Map();
    const rows = await this.prisma.client.articleLocale.findMany({
      where: { ...LIVE, articleId: { in: articleIds } },
      select: CARD,
    });
    return new Map(rows.flatMap(toCard).map((card) => [card.id, card]));
  }

  /** Public authors keyed by profile ID, with live article counts (possibly zero). */
  async authorsByIds(ids: string[]): Promise<Map<string, PublicAuthorSummary>> {
    if (ids.length === 0) return new Map();
    const [rows, counts] = await Promise.all([
      this.prisma.client.authorProfile.findMany({
        where: { id: { in: ids }, ...PUBLIC_AUTHOR },
        select: { ...AUTHOR_REF, id: true, bio: true },
      }),
      this.prisma.client.$queryRaw<Array<{ id: string; count: number }>>`
        SELECT p.id, count(*)::int AS count FROM ${LIVE_FROM}
        WHERE ${liveWhere(LOCALE)} AND p.id = ANY(${ids}::uuid[])
        GROUP BY p.id`,
    ]);
    const live = new Map(counts.map((item) => [item.id, item.count]));
    const followerMap = await followerCounts(
      this.prisma.client,
      rows.map((row) => row.id),
    );
    return new Map(
      rows.map((row) => [
        row.id,
        {
          ...authorRef(row),
          id: row.id,
          bio: row.bio ?? '',
          articleCount: live.get(row.id) ?? 0,
          followerCount: followerMap.get(row.id) ?? 0,
        },
      ]),
    );
  }

  async authorSummaries(page: Array<{ id: string; count: number }>): Promise<PublicAuthorSummary[]> {
    if (page.length === 0) return [];
    const rows = await this.prisma.client.authorProfile.findMany({
      where: { id: { in: page.map((item) => item.id) }, ...PUBLIC_AUTHOR },
      select: { ...AUTHOR_REF, id: true, bio: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const followerMap = await followerCounts(this.prisma.client, page.map((item) => item.id));
    return page.flatMap(({ id, count }) => {
      const row = byId.get(id);
      return row
        ? [
            {
              ...authorRef(row),
              id: row.id,
              bio: row.bio ?? '',
              articleCount: count,
              followerCount: followerMap.get(row.id) ?? 0,
            },
          ]
        : [];
    });
  }

  private async categoryCounts(): Promise<Map<string, { count: number; updatedAt: Date }>> {
    const rows = await this.prisma.client.$queryRaw<Array<{ id: string; count: number; updatedAt: Date }>>`
      SELECT r."categoryId" AS id, count(*)::int AS count, max(l."publishedAt") AS "updatedAt" FROM ${LIVE_FROM}
      WHERE ${liveWhere(LOCALE)} AND r."categoryId" IS NOT NULL
      GROUP BY r."categoryId"`;
    return new Map(rows.map(({ id, ...rest }) => [id, rest]));
  }

  private async topicCounts(): Promise<Map<string, { count: number; updatedAt: Date }>> {
    const rows = await this.prisma.client.$queryRaw<Array<{ id: string; count: number; updatedAt: Date }>>`
      SELECT t.id, count(*)::int AS count, max(l."publishedAt") AS "updatedAt" FROM ${LIVE_FROM}
      CROSS JOIN LATERAL unnest(r."topicIds") AS t(id)
      WHERE ${liveWhere(LOCALE)}
      GROUP BY t.id`;
    return new Map(rows.map(({ id, ...rest }) => [id, rest]));
  }
}

const CATEGORY_VIEW = {
  id: true,
  slug: true,
  imageAssetId: true,
  image: { select: { width: true, height: true } },
  translations: { where: { locale: LOCALE }, select: { name: true, description: true } },
} as const satisfies Prisma.CategorySelect;

function toCard(row: CardRow): PublicArticleCard[] {
  const revision = row.publishedRevision;
  if (!revision || !row.slug || !row.firstPublishedAt || !row.publishedAt) {
    return [];
  }
  const category = revision.category;
  return [
    {
      id: row.article.id,
      slug: row.slug,
      contentType: revision.contentType,
      title: revision.title,
      subtitle: revision.subtitle,
      cover:
        revision.coverAssetId && revision.cover
          ? {
              url: publicMediaUrl(revision.coverAssetId) as string,
              width: revision.cover.width,
              height: revision.cover.height,
              alt: revision.coverAlt,
              credit: revision.coverCredit,
            }
          : null,
      category:
        category?.isActive === true
          ? { slug: category.slug, name: category.translations[0]?.name ?? category.slug }
          : null,
      author: authorRef(row.article.author),
      readingMinutes: readingMinutes(revision.wordCount),
      firstPublishedAt: row.firstPublishedAt,
      publishedAt: row.publishedAt,
    },
  ];
}

function authorRef(row: AuthorRefRow) {
  return { username: row.username, displayName: row.displayName, avatarUrl: publicMediaUrl(row.avatarAssetId) };
}

function term(view: { slug: string; name: string }): PublicTerm {
  return { slug: view.slug, name: view.name };
}

function toCategory(row: Prisma.CategoryGetPayload<{ select: typeof CATEGORY_VIEW }>, articleCount: number): PublicCategory {
  const translation = row.translations[0];
  return {
    slug: row.slug,
    name: translation?.name ?? row.slug,
    description: translation?.description ?? '',
    image:
      row.imageAssetId && row.image
        ? { url: publicMediaUrl(row.imageAssetId) as string, width: row.image.width, height: row.image.height }
        : null,
    articleCount,
  };
}

function toTopic(row: Parameters<typeof toTopicView>[0], articleCount: number): PublicTopic {
  const view = toTopicView(row, LOCALE);
  return { slug: view.slug, name: view.name, description: view.description, articleCount };
}

function notFound(code: string) {
  return authError(404, code, 'The requested page was not found');
}