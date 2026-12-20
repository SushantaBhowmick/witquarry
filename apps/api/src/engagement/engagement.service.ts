import { Injectable } from '@nestjs/common';
import { ARTICLE_LOCALE } from '../articles/article-access.js';
import { authError } from '../auth/http.js';
import { RateLimitService } from '../auth/rate-limit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { PublicContentService, type Paging } from '../public/public-content.service.js';
import { LIVE_ARTICLE, PUBLIC_AUTHOR } from '../public/public-eligibility.js';
import type { PublicArticleCard, PublicAuthorSummary } from '../public/public-views.js';
import type { ReactionType } from './dto.js';
import { followerCounts, reactionCounts, type ReactionCounts } from './engagement-counts.js';

/** Per account per minute, across reactions, bookmarks and follows. */
const WRITE_LIMIT = 120;
const ACTIVITY_SECTION = 6;

export type ReactionState = ReactionCounts & { articleId: string; reaction: ReactionType | null };
export type BookmarkState = { articleId: string; bookmarked: boolean };
export type FollowState = { authorId: string; following: boolean; followerCount: number };

/** What the signed-in reader has done; `own` and `self` say which actions do not apply. */
export type ViewerState = {
  articles: Record<string, { reaction: ReactionType | null; bookmarked: boolean; own: boolean }>;
  authors: Record<string, { following: boolean; self: boolean }>;
};

/** Unavailable entries keep their ID and date so they can be removed, and nothing else. */
export type SavedArticle = { articleId: string; at: Date; article: PublicArticleCard | null };
export type FollowedAuthor = { authorId: string; followedAt: Date; author: PublicAuthorSummary | null };
export type Page<T> = { items: T[]; total: number };

/**
 * Reactions, bookmarks and follows. New relationships need a live article or a public author;
 * removing one always works, so readers can clean up after an article or author disappears.
 * Relationships are never deleted because visibility changed; public reads simply skip them.
 * Staff roles get no exceptions here.
 */
@Injectable()
export class EngagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
    private readonly content: PublicContentService,
  ) {}

  async react(userId: string, articleId: string, type: ReactionType): Promise<ReactionState> {
    this.limit(userId);
    const article = await this.liveArticle(articleId);
    if (article.author.userId === userId) {
      throw authError(403, 'OWN_ARTICLE', 'You cannot react to your own article');
    }
    // One statement, so concurrent requests can never create a second row or leave both reactions.
    await this.prisma.client.$executeRaw`
      INSERT INTO article_reactions ("userId", "articleId", type, "createdAt", "updatedAt")
      VALUES (${userId}::uuid, ${articleId}::uuid, ${type}::"ReactionType", now(), now())
      ON CONFLICT ("userId", "articleId") DO UPDATE
        SET type = EXCLUDED.type, "updatedAt" = EXCLUDED."updatedAt"
        WHERE article_reactions.type <> EXCLUDED.type`;
    return this.reactionState(userId, articleId);
  }

  async unreact(userId: string, articleId: string): Promise<ReactionState> {
    this.limit(userId);
    await this.prisma.client.articleReaction.deleteMany({ where: { userId, articleId } });
    return this.reactionState(userId, articleId);
  }

  async bookmark(userId: string, articleId: string): Promise<BookmarkState> {
    this.limit(userId);
    await this.liveArticle(articleId);
    await this.prisma.client.articleBookmark.createMany({ data: [{ userId, articleId }], skipDuplicates: true });
    return { articleId, bookmarked: true };
  }

  async unbookmark(userId: string, articleId: string): Promise<BookmarkState> {
    this.limit(userId);
    await this.prisma.client.articleBookmark.deleteMany({ where: { userId, articleId } });
    return { articleId, bookmarked: false };
  }

  async follow(userId: string, authorId: string): Promise<FollowState> {
    this.limit(userId);
    const author = await this.prisma.client.authorProfile.findFirst({
      where: { id: authorId, ...PUBLIC_AUTHOR },
      select: { userId: true },
    });
    if (!author) {
      throw authError(404, 'AUTHOR_NOT_FOUND', 'This author is not available');
    }
    if (author.userId === userId) {
      throw authError(403, 'SELF_FOLLOW', 'You cannot follow yourself');
    }
    await this.prisma.client.authorFollow.createMany({ data: [{ followerId: userId, authorId }], skipDuplicates: true });
    return this.followState(userId, authorId);
  }

  async unfollow(userId: string, authorId: string): Promise<FollowState> {
    this.limit(userId);
    await this.prisma.client.authorFollow.deleteMany({ where: { followerId: userId, authorId } });
    return this.followState(userId, authorId);
  }

  /** One round trip for every control on a page: bounded lists of article and author IDs. */
  async viewerState(userId: string, articleIds: string[], authorIds: string[]): Promise<ViewerState> {
    const [reactions, bookmarks, own, follows, self] = await Promise.all([
      this.prisma.client.articleReaction.findMany({
        where: { userId, articleId: { in: articleIds } },
        select: { articleId: true, type: true },
      }),
      this.prisma.client.articleBookmark.findMany({
        where: { userId, articleId: { in: articleIds } },
        select: { articleId: true },
      }),
      this.prisma.client.article.findMany({
        where: { id: { in: articleIds }, author: { userId } },
        select: { id: true },
      }),
      this.prisma.client.authorFollow.findMany({
        where: { followerId: userId, authorId: { in: authorIds } },
        select: { authorId: true },
      }),
      this.prisma.client.authorProfile.findFirst({ where: { userId, id: { in: authorIds } }, select: { id: true } }),
    ]);
    const reactionOf = new Map(reactions.map((row) => [row.articleId, row.type]));
    const saved = new Set(bookmarks.map((row) => row.articleId));
    const owned = new Set(own.map((row) => row.id));
    const followed = new Set(follows.map((row) => row.authorId));
    return {
      articles: Object.fromEntries(
        articleIds.map((id) => [id, { reaction: reactionOf.get(id) ?? null, bookmarked: saved.has(id), own: owned.has(id) }]),
      ),
      authors: Object.fromEntries(authorIds.map((id) => [id, { following: followed.has(id), self: self?.id === id }])),
    };
  }

  async bookmarks(userId: string, paging: Paging): Promise<Page<SavedArticle>> {
    const where = { userId };
    const [total, rows] = await Promise.all([
      this.prisma.client.articleBookmark.count({ where }),
      this.prisma.client.articleBookmark.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { articleId: 'desc' }],
        skip: (paging.page - 1) * paging.pageSize,
        take: paging.pageSize,
        select: { articleId: true, createdAt: true },
      }),
    ]);
    const cards = await this.content.cardsByArticleIds(rows.map((row) => row.articleId));
    return {
      total,
      items: rows.map((row) => ({ articleId: row.articleId, at: row.createdAt, article: cards.get(row.articleId) ?? null })),
    };
  }

  async reactions(userId: string, type: ReactionType, paging: Paging): Promise<Page<SavedArticle>> {
    const where = { userId, type };
    const [total, rows] = await Promise.all([
      this.prisma.client.articleReaction.count({ where }),
      this.prisma.client.articleReaction.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { articleId: 'desc' }],
        skip: (paging.page - 1) * paging.pageSize,
        take: paging.pageSize,
        select: { articleId: true, updatedAt: true },
      }),
    ]);
    const cards = await this.content.cardsByArticleIds(rows.map((row) => row.articleId));
    return {
      total,
      items: rows.map((row) => ({ articleId: row.articleId, at: row.updatedAt, article: cards.get(row.articleId) ?? null })),
    };
  }

  async following(userId: string, paging: Paging): Promise<Page<FollowedAuthor>> {
    const where = { followerId: userId };
    const [total, rows] = await Promise.all([
      this.prisma.client.authorFollow.count({ where }),
      this.prisma.client.authorFollow.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { authorId: 'desc' }],
        skip: (paging.page - 1) * paging.pageSize,
        take: paging.pageSize,
        select: { authorId: true, createdAt: true },
      }),
    ]);
    const authors = await this.content.authorsByIds(rows.map((row) => row.authorId));
    return {
      total,
      items: rows.map((row) => ({ authorId: row.authorId, followedAt: row.createdAt, author: authors.get(row.authorId) ?? null })),
    };
  }

  /** The reader's current relationships, newest first. Not a history of past actions. */
  async activity(userId: string) {
    const first = { page: 1, pageSize: ACTIVITY_SECTION };
    const [liked, disliked, saved, following] = await Promise.all([
      this.reactions(userId, 'LIKE', first),
      this.reactions(userId, 'DISLIKE', first),
      this.bookmarks(userId, first),
      this.following(userId, first),
    ]);
    return { liked, disliked, saved, following };
  }

  private async liveArticle(articleId: string) {
    const live = await this.prisma.client.articleLocale.findFirst({
      where: { articleId, locale: ARTICLE_LOCALE, ...LIVE_ARTICLE },
      select: { article: { select: { author: { select: { userId: true } } } } },
    });
    if (!live) {
      throw authError(404, 'ARTICLE_NOT_FOUND', 'This article is not available');
    }
    return live.article;
  }

  private async reactionState(userId: string, articleId: string): Promise<ReactionState> {
    const [mine, counts] = await Promise.all([
      this.prisma.client.articleReaction.findUnique({
        where: { userId_articleId: { userId, articleId } },
        select: { type: true },
      }),
      reactionCounts(this.prisma.client, [articleId]),
    ]);
    return { articleId, reaction: mine?.type ?? null, ...(counts.get(articleId) ?? { likes: 0, dislikes: 0 }) };
  }

  private async followState(userId: string, authorId: string): Promise<FollowState> {
    const [mine, counts] = await Promise.all([
      this.prisma.client.authorFollow.findUnique({
        where: { followerId_authorId: { followerId: userId, authorId } },
        select: { authorId: true },
      }),
      followerCounts(this.prisma.client, [authorId]),
    ]);
    return { authorId, following: Boolean(mine), followerCount: counts.get(authorId) ?? 0 };
  }

  private limit(userId: string): void {
    this.rateLimit.consume('engagement-write', userId, WRITE_LIMIT, 60);
  }
}
