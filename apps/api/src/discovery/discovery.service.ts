import { Injectable } from '@nestjs/common';
import { readingMinutes } from '../articles/rich-text.js';
import { authError } from '../auth/http.js';
import { PrismaService } from '../database/prisma.service.js';
import { LIVE_ARTICLE } from '../public/public-eligibility.js';
import type { PublicArticleCard, PublicCover } from '../public/public-views.js';

const ARTICLE_LOCALE = 'en';
const CANDIDATE_LIMIT = 150;
const RECENT_ENGAGEMENT_LIMIT = 50;
const COMPLETED_THRESHOLD = 95;

/**
 * Small, documented set of deterministic ranking weights for the For You feed.
 * Never uses age, DOB, location, or fabricated popularity scores.
 */
export const RANKING_WEIGHTS = {
  INTEREST_MATCH_PER_TOPIC: 40,
  INTEREST_MATCH_CAP: 80,
  FOLLOWED_AUTHOR: 35,
  ENGAGEMENT_TOPIC_PER_MATCH: 15,
  ENGAGEMENT_TOPIC_CAP: 30,
  RECENCY_MAX: 25,
  RECENCY_DECAY_DAYS_PER_POINT: 2,
  DISLIKED_PENALTY: -80,
  COMPLETED_PENALTY: -50,
} as const;

export type RecommendationReason = 'interest' | 'following' | 'engagement' | 'recent';

export type ForYouArticleCard = PublicArticleCard & {
  publishedRevisionId: string;
  reason: RecommendationReason;
};

export type ReadingHistoryItem = {
  articleId: string;
  progressPercent: number;
  firstReadAt: Date;
  lastReadAt: Date;
  completedAt: Date | null;
  revisionUpdated: boolean;
  unavailable: boolean;
  article: PublicArticleCard | null;
};

export type ContinueReadingItem = {
  articleId: string;
  publishedRevisionId: string;
  progressPercent: number;
  lastReadAt: Date;
  revisionUpdated: boolean;
  article: PublicArticleCard;
};

export type CandidateScoringInput = {
  articleId: string;
  authorId: string;
  topicIds: string[];
  publishedAt: Date;
  now: Date;
  interestTopicIds: Set<string>;
  followedAuthorIds: Set<string>;
  engagedTopicIds: Set<string>;
  dislikedArticleIds: Set<string>;
  completedArticleIds: Set<string>;
  useHistoryPersonalization: boolean;
};

/** Pure deterministic scorer for unit testing and feed ranking. */
export function scoreArticleCandidate(input: CandidateScoringInput): {
  score: number;
  reason: RecommendationReason;
} {
  let interestScore = 0;
  for (const tid of input.topicIds) {
    if (input.interestTopicIds.has(tid)) {
      interestScore += RANKING_WEIGHTS.INTEREST_MATCH_PER_TOPIC;
    }
  }
  interestScore = Math.min(interestScore, RANKING_WEIGHTS.INTEREST_MATCH_CAP);

  const followScore = input.followedAuthorIds.has(input.authorId)
    ? RANKING_WEIGHTS.FOLLOWED_AUTHOR
    : 0;

  let engagementScore = 0;
  for (const tid of input.topicIds) {
    if (input.engagedTopicIds.has(tid)) {
      engagementScore += RANKING_WEIGHTS.ENGAGEMENT_TOPIC_PER_MATCH;
    }
  }
  engagementScore = Math.min(engagementScore, RANKING_WEIGHTS.ENGAGEMENT_TOPIC_CAP);

  const ageMs = Math.max(0, input.now.getTime() - input.publishedAt.getTime());
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  const recencyScore = Math.max(
    0,
    RANKING_WEIGHTS.RECENCY_MAX - Math.floor(ageDays / RANKING_WEIGHTS.RECENCY_DECAY_DAYS_PER_POINT),
  );

  const dislikePenalty = input.dislikedArticleIds.has(input.articleId)
    ? RANKING_WEIGHTS.DISLIKED_PENALTY
    : 0;

  const completedPenalty =
    input.useHistoryPersonalization && input.completedArticleIds.has(input.articleId)
      ? RANKING_WEIGHTS.COMPLETED_PENALTY
      : 0;

  const score =
    interestScore + followScore + engagementScore + recencyScore + dislikePenalty + completedPenalty;

  let reason: RecommendationReason = 'recent';
  if (followScore > 0 && followScore >= interestScore) {
    reason = 'following';
  } else if (interestScore > 0) {
    reason = 'interest';
  } else if (engagementScore > 0) {
    reason = 'engagement';
  }

  return { score, reason };
}

function publicMediaUrl(assetId: string): string {
  return `/api/v1/public/media/${assetId}`;
}

type LocaleCardRow = {
  articleId: string;
  slug: string | null;
  publishedRevisionId: string | null;
  firstPublishedAt: Date | null;
  publishedAt: Date | null;
  article: {
    id: string;
    authorId: string;
    author: {
      username: string;
      displayName: string;
      avatarAssetId: string | null;
    };
  };
  publishedRevision: {
    contentType: PublicArticleCard['contentType'];
    title: string;
    subtitle: string | null;
    wordCount: number;
    coverAssetId: string | null;
    cover: { width: number | null; height: number | null } | null;
    coverAlt: string | null;
    coverCredit: string | null;
    category: {
      slug: string;
      isActive: boolean;
      translations: Array<{ locale: string; name: string }>;
    } | null;
    topicIds?: string[];
  } | null;
};

function toArticleCard(row: LocaleCardRow): PublicArticleCard {
  const rev = row.publishedRevision!;
  const cover: PublicCover | null =
    rev.coverAssetId && rev.cover && rev.cover.width && rev.cover.height
      ? {
          url: publicMediaUrl(rev.coverAssetId),
          width: rev.cover.width,
          height: rev.cover.height,
          alt: rev.coverAlt ?? '',
          credit: rev.coverCredit ?? '',
        }
      : null;

  const category =
    rev.category && rev.category.isActive
      ? {
          slug: rev.category.slug,
          name:
            rev.category.translations.find((t) => t.locale === ARTICLE_LOCALE)?.name ??
            rev.category.translations[0]?.name ??
            rev.category.slug,
        }
      : null;

  return {
    id: row.articleId,
    slug: row.slug!,
    contentType: rev.contentType,
    title: rev.title,
    subtitle: rev.subtitle ?? '',
    cover,
    category,
    author: {
      username: row.article.author.username,
      displayName: row.article.author.displayName,
      avatarUrl: row.article.author.avatarAssetId
        ? publicMediaUrl(row.article.author.avatarAssetId)
        : null,
    },
    readingMinutes: readingMinutes(rev.wordCount),
    firstPublishedAt: row.firstPublishedAt!,
    publishedAt: row.publishedAt!,
  };
}

const LOCALE_CARD_SELECT = {
  articleId: true,
  slug: true,
  publishedRevisionId: true,
  firstPublishedAt: true,
  publishedAt: true,
  article: {
    select: {
      id: true,
      authorId: true,
      author: {
        select: {
          username: true,
          displayName: true,
          avatarAssetId: true,
        },
      },
    },
  },
  publishedRevision: {
    select: {
      contentType: true,
      title: true,
      subtitle: true,
      wordCount: true,
      topicIds: true,
      coverAssetId: true,
      coverAlt: true,
      coverCredit: true,
      cover: { select: { width: true, height: true } },
      category: {
        select: {
          slug: true,
          isActive: true,
          translations: { select: { locale: true, name: true } },
        },
      },
    },
  },
} as const;

@Injectable()
export class DiscoveryService {
  constructor(private readonly prisma: PrismaService) {}

  async getForYouFeed(
    userId: string,
    paging: { page: number; pageSize: number },
  ): Promise<{
    items: ForYouArticleCard[];
    total: number;
    personalized: boolean;
    usingDefaults: boolean;
  }> {
    const [
      preference,
      explicitInterests,
      defaultTopics,
      follows,
      recentReactions,
      recentBookmarks,
      candidates,
    ] = await Promise.all([
      this.prisma.client.readerPreference.findUnique({ where: { userId } }),
      this.prisma.client.readingInterest.findMany({
        where: { userId, topic: { isActive: true } },
        select: { topicId: true },
      }),
      this.prisma.client.topic.findMany({
        where: { isActive: true, isDefault: true },
        select: { id: true },
      }),
      this.prisma.client.authorFollow.findMany({
        where: { followerId: userId },
        select: { authorId: true },
      }),
      this.prisma.client.articleReaction.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        take: RECENT_ENGAGEMENT_LIMIT,
        select: { articleId: true, type: true },
      }),
      this.prisma.client.articleBookmark.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: RECENT_ENGAGEMENT_LIMIT,
        select: { articleId: true },
      }),
      this.prisma.client.articleLocale.findMany({
        where: { ...LIVE_ARTICLE, locale: ARTICLE_LOCALE },
        orderBy: [{ publishedAt: 'desc' }, { articleId: 'desc' }],
        take: CANDIDATE_LIMIT,
        select: LOCALE_CARD_SELECT,
      }),
    ]);

    const personalizationEnabled = preference?.personalizationEnabled ?? true;
    const useHistoryPersonalization =
      personalizationEnabled && (preference?.historyPersonalizationEnabled ?? false);
    const usingDefaults = explicitInterests.length === 0;

    if (!personalizationEnabled) {
      const start = (paging.page - 1) * paging.pageSize;
      const slice = candidates.slice(start, start + paging.pageSize);
      return {
        items: slice.map((row) => ({
          ...toArticleCard(row as LocaleCardRow),
          publishedRevisionId: row.publishedRevisionId!,
          reason: 'recent',
        })),
        total: candidates.length,
        personalized: false,
        usingDefaults,
      };
    }

    const interestTopicIds = new Set(
      usingDefaults
        ? defaultTopics.map((t) => t.id)
        : explicitInterests.map((i) => i.topicId),
    );
    const followedAuthorIds = new Set(follows.map((f) => f.authorId));
    const dislikedArticleIds = new Set(
      recentReactions.filter((r) => r.type === 'DISLIKE').map((r) => r.articleId),
    );
    const positiveArticleIds = Array.from(
      new Set([
        ...recentReactions.filter((r) => r.type === 'LIKE').map((r) => r.articleId),
        ...recentBookmarks.map((b) => b.articleId),
      ]),
    );

    const [engagedLocales, completedProgress] = await Promise.all([
      positiveArticleIds.length > 0
        ? this.prisma.client.articleLocale.findMany({
            where: {
              ...LIVE_ARTICLE,
              locale: ARTICLE_LOCALE,
              articleId: { in: positiveArticleIds },
            },
            select: { publishedRevision: { select: { topicIds: true } } },
          })
        : Promise.resolve([]),
      useHistoryPersonalization
        ? this.prisma.client.articleReadingProgress.findMany({
            where: { userId, completedAt: { not: null } },
            orderBy: { lastReadAt: 'desc' },
            take: RECENT_ENGAGEMENT_LIMIT,
            select: { articleId: true },
          })
        : Promise.resolve([]),
    ]);

    const engagedTopicIds = new Set<string>();
    for (const loc of engagedLocales) {
      for (const tid of loc.publishedRevision?.topicIds ?? []) {
        engagedTopicIds.add(tid);
      }
    }
    const completedArticleIds = new Set(completedProgress.map((p) => p.articleId));

    const now = new Date();
    const scored = candidates.map((row) => {
      const { score, reason } = scoreArticleCandidate({
        articleId: row.articleId,
        authorId: row.article.authorId,
        topicIds: row.publishedRevision?.topicIds ?? [],
        publishedAt: row.publishedAt!,
        now,
        interestTopicIds,
        followedAuthorIds,
        engagedTopicIds,
        dislikedArticleIds,
        completedArticleIds,
        useHistoryPersonalization,
      });
      return { row, score, reason };
    });

    // Deterministic ordering: score DESC, publishedAt DESC, articleId DESC
    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const timeDiff = b.row.publishedAt!.getTime() - a.row.publishedAt!.getTime();
      if (timeDiff !== 0) return timeDiff;
      return b.row.articleId.localeCompare(a.row.articleId);
    });

    const start = (paging.page - 1) * paging.pageSize;
    const pageSlice = scored.slice(start, start + paging.pageSize);

    return {
      items: pageSlice.map(({ row, reason }) => ({
        ...toArticleCard(row as LocaleCardRow),
        publishedRevisionId: row.publishedRevisionId!,
        reason,
      })),
      total: scored.length,
      personalized: true,
      usingDefaults,
    };
  }

  async getFollowingFeed(
    userId: string,
    paging: { page: number; pageSize: number },
  ): Promise<{ items: PublicArticleCard[]; total: number; followingCount: number }> {
    const follows = await this.prisma.client.authorFollow.findMany({
      where: { followerId: userId },
      select: { authorId: true },
    });

    if (follows.length === 0) {
      return { items: [], total: 0, followingCount: 0 };
    }

    const authorIds = follows.map((f) => f.authorId);
    const where = {
      ...LIVE_ARTICLE,
      locale: ARTICLE_LOCALE,
      article: {
        ...LIVE_ARTICLE.article,
        authorId: { in: authorIds },
      },
    };

    const [rows, total] = await Promise.all([
      this.prisma.client.articleLocale.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { articleId: 'desc' }],
        skip: (paging.page - 1) * paging.pageSize,
        take: paging.pageSize,
        select: LOCALE_CARD_SELECT,
      }),
      this.prisma.client.articleLocale.count({ where }),
    ]);

    return {
      items: rows.map((row) => toArticleCard(row as LocaleCardRow)),
      total,
      followingCount: follows.length,
    };
  }

  async getReadingHistory(
    userId: string,
    paging: { page: number; pageSize: number },
  ): Promise<{ items: ReadingHistoryItem[]; total: number }> {
    const [rows, total] = await Promise.all([
      this.prisma.client.articleReadingProgress.findMany({
        where: { userId },
        orderBy: [{ lastReadAt: 'desc' }, { id: 'desc' }],
        skip: (paging.page - 1) * paging.pageSize,
        take: paging.pageSize,
      }),
      this.prisma.client.articleReadingProgress.count({ where: { userId } }),
    ]);

    if (rows.length === 0) {
      return { items: [], total };
    }

    const articleIds = rows.map((r) => r.articleId);
    const liveLocales = await this.prisma.client.articleLocale.findMany({
      where: {
        ...LIVE_ARTICLE,
        locale: ARTICLE_LOCALE,
        articleId: { in: articleIds },
      },
      select: LOCALE_CARD_SELECT,
    });
    const liveByArticleId = new Map(liveLocales.map((l) => [l.articleId, l]));

    const items: ReadingHistoryItem[] = rows.map((row) => {
      const live = liveByArticleId.get(row.articleId);
      if (!live) {
        return {
          articleId: row.articleId,
          progressPercent: row.progressPercent,
          firstReadAt: row.firstReadAt,
          lastReadAt: row.lastReadAt,
          completedAt: row.completedAt,
          revisionUpdated: false,
          unavailable: true,
          article: null,
        };
      }
      const revisionUpdated = live.publishedRevisionId !== row.publishedRevisionId;
      return {
        articleId: row.articleId,
        progressPercent: revisionUpdated ? 0 : row.progressPercent,
        firstReadAt: row.firstReadAt,
        lastReadAt: row.lastReadAt,
        completedAt: revisionUpdated ? null : row.completedAt,
        revisionUpdated,
        unavailable: false,
        article: toArticleCard(live as LocaleCardRow),
      };
    });

    return { items, total };
  }

  async getContinueReading(userId: string, limit = 6): Promise<ContinueReadingItem[]> {
    const rows = await this.prisma.client.articleReadingProgress.findMany({
      where: {
        userId,
        completedAt: null,
        progressPercent: { gt: 0, lt: COMPLETED_THRESHOLD },
      },
      orderBy: [{ lastReadAt: 'desc' }, { id: 'desc' }],
      take: Math.min(12, Math.max(1, limit)) * 2,
    });

    if (rows.length === 0) {
      return [];
    }

    const articleIds = rows.map((r) => r.articleId);
    const liveLocales = await this.prisma.client.articleLocale.findMany({
      where: {
        ...LIVE_ARTICLE,
        locale: ARTICLE_LOCALE,
        articleId: { in: articleIds },
      },
      select: LOCALE_CARD_SELECT,
    });
    const liveByArticleId = new Map(liveLocales.map((l) => [l.articleId, l]));

    const result: ContinueReadingItem[] = [];
    for (const row of rows) {
      if (result.length >= limit) break;
      const live = liveByArticleId.get(row.articleId);
      if (!live) continue;
      const revisionUpdated = live.publishedRevisionId !== row.publishedRevisionId;
      result.push({
        articleId: row.articleId,
        publishedRevisionId: live.publishedRevisionId!,
        progressPercent: revisionUpdated ? 0 : row.progressPercent,
        lastReadAt: row.lastReadAt,
        revisionUpdated,
        article: toArticleCard(live as LocaleCardRow),
      });
    }
    return result;
  }

  async saveReadingProgress(
    userId: string,
    articleId: string,
    input: { publishedRevisionId: string; progressPercent: number; sessionStartedAt?: string },
  ): Promise<{
    recorded: boolean;
    reason?: 'HISTORY_DISABLED' | 'STALE_AFTER_CLEAR';
    progressPercent?: number;
    completedAt?: Date | null;
  }> {
    const preference = await this.prisma.client.readerPreference.findUnique({
      where: { userId },
      select: { readingHistoryEnabled: true, historyClearedAt: true },
    });

    if (!preference?.readingHistoryEnabled) {
      return { recorded: false, reason: 'HISTORY_DISABLED' };
    }

    if (preference.historyClearedAt) {
      const started = input.sessionStartedAt ? new Date(input.sessionStartedAt) : null;
      if (!started || Number.isNaN(started.getTime()) || started < preference.historyClearedAt) {
        return { recorded: false, reason: 'STALE_AFTER_CLEAR' };
      }
    }

    const live = await this.prisma.client.articleLocale.findFirst({
      where: { ...LIVE_ARTICLE, locale: ARTICLE_LOCALE, articleId },
      select: { articleId: true, publishedRevisionId: true },
    });
    if (!live) {
      throw authError(404, 'ARTICLE_NOT_FOUND', 'The requested article was not found');
    }
    if (live.publishedRevisionId !== input.publishedRevisionId) {
      throw authError(
        409,
        'REVISION_MISMATCH',
        'Reading progress must reference the currently published revision',
      );
    }

    const clamped = Math.max(0, Math.min(100, Math.round(input.progressPercent)));
    const now = new Date();
    const isCompleted = clamped >= COMPLETED_THRESHOLD;

    const existing = await this.prisma.client.articleReadingProgress.findUnique({
      where: { userId_articleId: { userId, articleId } },
    });

    if (!existing) {
      const created = await this.prisma.client.articleReadingProgress.create({
        data: {
          userId,
          articleId,
          publishedRevisionId: input.publishedRevisionId,
          progressPercent: clamped,
          firstReadAt: now,
          lastReadAt: now,
          completedAt: isCompleted ? now : null,
        },
      });
      return {
        recorded: true,
        progressPercent: created.progressPercent,
        completedAt: created.completedAt,
      };
    }

    const sameRevision = existing.publishedRevisionId === input.publishedRevisionId;
    const nextPercent = sameRevision ? Math.max(existing.progressPercent, clamped) : clamped;
    const nextCompletedAt =
      sameRevision && existing.completedAt
        ? existing.completedAt
        : nextPercent >= COMPLETED_THRESHOLD
          ? now
          : null;

    const updated = await this.prisma.client.articleReadingProgress.update({
      where: { userId_articleId: { userId, articleId } },
      data: {
        publishedRevisionId: input.publishedRevisionId,
        progressPercent: nextPercent,
        lastReadAt: now,
        completedAt: nextCompletedAt,
      },
    });

    return {
      recorded: true,
      progressPercent: updated.progressPercent,
      completedAt: updated.completedAt,
    };
  }

  async deleteReadingHistoryEntry(userId: string, articleId: string): Promise<{ deleted: boolean }> {
    const result = await this.prisma.client.articleReadingProgress.deleteMany({
      where: { userId, articleId },
    });
    return { deleted: result.count > 0 };
  }

  async clearReadingHistory(userId: string): Promise<{ clearedCount: number; clearedAt: Date }> {
    const clearedAt = new Date();
    const deleted = await this.prisma.client.$transaction(async (tx) => {
      const res = await tx.articleReadingProgress.deleteMany({ where: { userId } });
      await tx.readerPreference.upsert({
        where: { userId },
        update: { historyClearedAt: clearedAt },
        create: { userId, historyClearedAt: clearedAt },
      });
      return res.count;
    });
    return { clearedCount: deleted, clearedAt };
  }
}
