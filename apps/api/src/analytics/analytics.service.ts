import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import { authError } from '../auth/http.js';
import { PrismaService } from '../database/prisma.service.js';
import { ARTICLE_LOCALE } from '../articles/article-access.js';
import { LIVE_ARTICLE } from '../public/public-eligibility.js';
import {
  ANALYTICS_RAW_RETENTION_DAYS,
  ANALYTICS_SESSION_TIMEOUT_MINUTES,
  QUALIFIED_READ_MAX_SECONDS,
  QUALIFIED_READ_MIN_PROGRESS,
  QUALIFIED_READ_MIN_SECONDS,
  bucketKeyForUtcDate,
  classifyPageType,
  classifyTrafficSource,
  formatUtcDate,
  isKnownBot,
  resolveCountryCode,
  resolveUtcDateRange,
  sanitizeRoutePath,
  toUtcDateOnly,
  type DateGroupBy,
  type DateRangePreset,
} from './analytics-utils.js';
import type { IngestAnalyticsEventDto } from './dto.js';
import { SearchDemandService } from './search-demand.service.js';

export type IngestContext = {
  visitorId?: string;
  sessionKey?: string;
  userAgent?: string;
  headers: Record<string, string | string[] | undefined>;
  ownHost?: string;
  authenticatedUserId?: string;
  trustProxyGeo?: boolean;
  consentCookie?: string;
};

export type IngestResult = {
  accepted: boolean;
  reason?: string;
  visitorId?: string;
  sessionKey?: string;
};

function newRandomToken(bytes = 16): string {
  return randomBytes(bytes).toString('hex');
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly demand: SearchDemandService,
  ) {}

  async getPreference(userId: string): Promise<{ analyticsEnabled: boolean }> {
    const pref = await this.prisma.client.readerPreference.findUnique({
      where: { userId },
      select: { analyticsEnabled: true },
    });
    return { analyticsEnabled: pref?.analyticsEnabled ?? false };
  }

  async updatePreference(
    userId: string,
    analyticsEnabled: boolean,
  ): Promise<{ analyticsEnabled: boolean }> {
    const pref = await this.prisma.client.readerPreference.upsert({
      where: { userId },
      create: { userId, analyticsEnabled },
      update: { analyticsEnabled },
      select: { analyticsEnabled: true },
    });
    return { analyticsEnabled: pref.analyticsEnabled };
  }

  async ingestEvent(dto: IngestAnalyticsEventDto, ctx: IngestContext): Promise<IngestResult> {
    if (isKnownBot(ctx.userAgent)) {
      return { accepted: false, reason: 'bot' };
    }

    const routePath = sanitizeRoutePath(dto.routePath);
    if (!routePath) {
      throw authError(400, 'INVALID_ROUTE', 'Route is not eligible for public analytics');
    }

    // Signed-in accounts stay disabled even if a stale browser body still claims consent.
    if (ctx.authenticatedUserId) {
      const pref = await this.getPreference(ctx.authenticatedUserId);
      if (!pref.analyticsEnabled) {
        return { accepted: false, reason: 'disabled' };
      }
    }

    if (dto.consentGranted !== true || ctx.consentCookie === 'denied') {
      return { accepted: false, reason: 'consent_required' };
    }

    const isArticleEvent =
      dto.eventType === 'ARTICLE_VIEW' || dto.eventType === 'QUALIFIED_READ';
    let articleAuthorUserId: string | null = null;
    let verifiedRevisionId: string | null = null;

    if (isArticleEvent) {
      if (!dto.articleId) {
        throw authError(400, 'ARTICLE_REQUIRED', 'articleId is required for article events');
      }
      const locale = await this.prisma.client.articleLocale.findFirst({
        where: {
          ...LIVE_ARTICLE,
          locale: ARTICLE_LOCALE,
          articleId: dto.articleId,
        },
        select: {
          publishedRevisionId: true,
          article: {
            select: {
              author: { select: { userId: true } },
            },
          },
        },
      });
      if (!locale || !locale.publishedRevisionId) {
        return { accepted: false, reason: 'ineligible_article' };
      }
      if (dto.publishedRevisionId && dto.publishedRevisionId !== locale.publishedRevisionId) {
        return { accepted: false, reason: 'revision_mismatch' };
      }
      verifiedRevisionId = locale.publishedRevisionId;
      articleAuthorUserId = locale.article.author.userId;
    }

    if (dto.eventType === 'QUALIFIED_READ') {
      const secs = dto.activeSeconds ?? 0;
      const pct = dto.progressPercent ?? 0;
      if (secs < QUALIFIED_READ_MIN_SECONDS || secs > QUALIFIED_READ_MAX_SECONDS) {
        throw authError(400, 'INVALID_ACTIVE_TIME', 'Active reading time is outside valid bounds');
      }
      if (pct < QUALIFIED_READ_MIN_PROGRESS || pct > 100) {
        throw authError(400, 'INVALID_PROGRESS', 'Reading progress is outside valid bounds');
      }
      if (ctx.authenticatedUserId && articleAuthorUserId === ctx.authenticatedUserId) {
        return { accepted: false, reason: 'self_read' };
      }
    }

    const now = new Date();
    const eventDate = toUtcDateOnly(now);
    const visitorId =
      ctx.visitorId && /^[a-f0-9]{16,64}$/i.test(ctx.visitorId)
        ? ctx.visitorId
        : newRandomToken(16);

    const countryCode = resolveCountryCode(ctx.headers, Boolean(ctx.trustProxyGeo));
    const attribution = classifyTrafficSource({
      referrer: dto.referrer,
      utmSource: dto.utmSource,
      utmMedium: dto.utmMedium,
      utmCampaign: dto.utmCampaign,
      ownHost: ctx.ownHost,
    });

    const timeoutCutoff = new Date(
      now.getTime() - ANALYTICS_SESSION_TIMEOUT_MINUTES * 60 * 1000,
    );

    let session =
      ctx.sessionKey && /^[a-f0-9]{16,64}$/i.test(ctx.sessionKey)
        ? await this.prisma.client.analyticsSession.findUnique({
            where: { sessionKey: ctx.sessionKey },
          })
        : null;

    let createdNewSession = false;
    if (
      !session ||
      session.visitorId !== visitorId ||
      session.lastActivityAt < timeoutCutoff
    ) {
      const newKey = newRandomToken(16);
      session = await this.prisma.client.analyticsSession.create({
        data: {
          visitorId,
          sessionKey: newKey,
          isAuthenticated: Boolean(ctx.authenticatedUserId),
          trafficSource: attribution.trafficSource,
          referrerDomain: attribution.referrerDomain,
          utmSource: attribution.utmSource,
          utmMedium: attribution.utmMedium,
          utmCampaign: attribution.utmCampaign,
          countryCode,
          startedAt: now,
          lastActivityAt: now,
        },
      });
      createdNewSession = true;
    } else {
      session = await this.prisma.client.analyticsSession.update({
        where: { id: session.id },
        data: {
          lastActivityAt: now,
          isAuthenticated: session.isAuthenticated || Boolean(ctx.authenticatedUserId),
        },
      });
    }

    const dedupeKey =
      dto.eventType === 'QUALIFIED_READ' && dto.articleId
        ? `qr:${visitorId}:${dto.articleId}:${formatUtcDate(eventDate)}`
        : null;

    const pageType = classifyPageType(routePath);
    const isAuth = Boolean(ctx.authenticatedUserId);

    const isPageView = dto.eventType === 'PAGE_VIEW';
    const isArticleView = dto.eventType === 'ARTICLE_VIEW';
    const isQualifiedRead = dto.eventType === 'QUALIFIED_READ';

    try {
      await this.prisma.client.$transaction(async (tx) => {
        await tx.analyticsEvent.create({
          data: {
            eventId: dto.eventId,
            sessionId: session.id,
            visitorId,
            eventType: dto.eventType,
            pageType,
            routePath,
            articleId: isArticleEvent ? dto.articleId! : null,
            publishedRevisionId: verifiedRevisionId,
            isAuthenticated: isAuth,
            trafficSource: session.trafficSource,
            countryCode: session.countryCode,
            activeSeconds: dto.eventType === 'QUALIFIED_READ' ? dto.activeSeconds! : null,
            progressPercent: dto.eventType === 'QUALIFIED_READ' ? dto.progressPercent! : null,
            eventDate,
            dedupeKey,
          },
        });

        await tx.analyticsDailyPlatform.upsert({
          where: { date: eventDate },
          create: {
            date: eventDate,
            pageViews: isPageView ? 1 : 0,
            articleViews: isArticleView ? 1 : 0,
            qualifiedReads: isQualifiedRead ? 1 : 0,
            sessions: createdNewSession ? 1 : 0,
            uniqueVisitors: 1,
            authenticatedViews: isPageView && isAuth ? 1 : 0,
            anonymousViews: isPageView && !isAuth ? 1 : 0,
          },
          update: {
            pageViews: isPageView ? { increment: 1 } : undefined,
            articleViews: isArticleView ? { increment: 1 } : undefined,
            qualifiedReads: isQualifiedRead ? { increment: 1 } : undefined,
            sessions: createdNewSession ? { increment: 1 } : undefined,
            authenticatedViews: isPageView && isAuth ? { increment: 1 } : undefined,
            anonymousViews: isPageView && !isAuth ? { increment: 1 } : undefined,
          },
        });

        if (isArticleEvent && dto.articleId) {
          await tx.analyticsDailyArticle.upsert({
            where: { date_articleId: { date: eventDate, articleId: dto.articleId } },
            create: {
              date: eventDate,
              articleId: dto.articleId,
              articleViews: isArticleView ? 1 : 0,
              qualifiedReads: isQualifiedRead ? 1 : 0,
            },
            update: {
              articleViews: isArticleView ? { increment: 1 } : undefined,
              qualifiedReads: isQualifiedRead ? { increment: 1 } : undefined,
            },
          });
        }
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        return {
          accepted: false,
          reason: 'duplicate',
          visitorId,
          sessionKey: session.sessionKey,
        };
      }
      throw err;
    }

    return {
      accepted: true,
      visitorId,
      sessionKey: session.sessionKey,
    };
  }

  async getAdminOverview(
    preset: DateRangePreset = '30d',
    fromStr?: string,
    toStr?: string,
    groupBy: DateGroupBy = 'day',
  ) {
    const range = resolveUtcDateRange(preset, fromStr, toStr);
    const retentionCutoff = toUtcDateOnly(
      new Date(Date.now() - ANALYTICS_RAW_RETENTION_DAYS * 86_400_000),
    );
    const withinRawWindow = range.from >= retentionCutoff;

    const [
      dailyRows,
      newRegistrations,
      newAuthors,
      publishedArticles,
      totalUsers,
      totalPublishedArticles,
      activeAuthors,
      registrationRows,
    ] = await Promise.all([
      this.prisma.client.analyticsDailyPlatform.findMany({
        where: { date: { gte: range.from, lte: range.to } },
        orderBy: { date: 'asc' },
      }),
      this.prisma.client.user.count({
        where: { createdAt: { gte: range.from, lt: range.toExclusive } },
      }),
      this.prisma.client.authorProfile.count({
        where: { createdAt: { gte: range.from, lt: range.toExclusive } },
      }),
      this.prisma.client.articlePublication.count({
        where: { createdAt: { gte: range.from, lt: range.toExclusive } },
      }),
      this.prisma.client.user.count({ where: { status: 'ACTIVE' } }),
      this.prisma.client.articleLocale.count({ where: LIVE_ARTICLE }),
      this.prisma.client.authorProfile.count({ where: { status: 'ACTIVE' } }),
      this.prisma.client.$queryRaw<Array<{ day: Date; count: number }>>`
        SELECT (("createdAt" AT TIME ZONE 'UTC')::date) AS day, count(*)::int AS count
        FROM users
        WHERE "createdAt" >= ${range.from} AND "createdAt" < ${range.toExclusive}
        GROUP BY 1
      `,
    ]);

    let uniqueVisitors: number | null = null;
    let returningVisitors: number | null = null;

    if (withinRawWindow) {
      const [uniqueRow] = await this.prisma.client.$queryRaw<Array<{ count: number }>>`
        SELECT count(DISTINCT "visitorId")::int AS count
        FROM analytics_events
        WHERE "eventDate" >= ${range.from} AND "eventDate" <= ${range.to}
      `;
      uniqueVisitors = uniqueRow?.count ?? 0;

      if (uniqueVisitors > 0) {
        const [returningRow] = await this.prisma.client.$queryRaw<Array<{ count: number }>>`
          SELECT count(DISTINCT current."visitorId")::int AS count
          FROM analytics_events current
          WHERE current."eventDate" >= ${range.from} AND current."eventDate" <= ${range.to}
            AND EXISTS (
              SELECT 1 FROM analytics_events prior
              WHERE prior."visitorId" = current."visitorId"
                AND prior."eventDate" < ${range.from}
            )
        `;
        returningVisitors = returningRow?.count ?? 0;
      } else {
        returningVisitors = 0;
      }
    }

    let pageViews = 0;
    let articleViews = 0;
    let qualifiedReads = 0;
    let sessions = 0;
    let authenticatedViews = 0;
    let anonymousViews = 0;

    const buckets = new Map<
      string,
      {
        bucket: string;
        pageViews: number;
        articleViews: number;
        qualifiedReads: number;
        sessions: number;
        registrations: number;
      }
    >();

    // Seed all buckets in range so charts have continuous axes
    for (
      let cursor = new Date(range.from);
      cursor <= range.to;
      cursor = new Date(cursor.getTime() + 86_400_000)
    ) {
      const key = bucketKeyForUtcDate(cursor, groupBy);
      if (!buckets.has(key)) {
        buckets.set(key, {
          bucket: key,
          pageViews: 0,
          articleViews: 0,
          qualifiedReads: 0,
          sessions: 0,
          registrations: 0,
        });
      }
    }

    for (const row of dailyRows) {
      pageViews += row.pageViews;
      articleViews += row.articleViews;
      qualifiedReads += row.qualifiedReads;
      sessions += row.sessions;
      authenticatedViews += row.authenticatedViews;
      anonymousViews += row.anonymousViews;

      const key = bucketKeyForUtcDate(row.date, groupBy);
      const b = buckets.get(key);
      if (b) {
        b.pageViews += row.pageViews;
        b.articleViews += row.articleViews;
        b.qualifiedReads += row.qualifiedReads;
        b.sessions += row.sessions;
      }
    }

    for (const reg of registrationRows) {
      const key = bucketKeyForUtcDate(toUtcDateOnly(new Date(reg.day)), groupBy);
      const b = buckets.get(key);
      if (b) b.registrations += reg.count;
    }

    return {
      range: {
        preset: range.preset,
        from: formatUtcDate(range.from),
        to: formatUtcDate(range.to),
        groupBy,
        timezone: 'UTC' as const,
      },
      measured: {
        uniqueVisitors,
        uniqueVisitorsAvailable: withinRawWindow,
        returningVisitors,
        sessions,
        pageViews,
        articleViews,
        qualifiedReads,
        authenticatedViews,
        anonymousViews,
      },
      platform: {
        newRegistrations,
        newAuthors,
        publishedArticles,
        totalActiveUsers: totalUsers,
        totalActiveAuthors: activeAuthors,
        totalPublishedArticles,
      },
      series: Array.from(buckets.values()),
    };
  }

  async getAdminContent(
    preset: DateRangePreset = '30d',
    fromStr?: string,
    toStr?: string,
    page = 1,
    pageSize = 20,
  ) {
    const range = resolveUtcDateRange(preset, fromStr, toStr);
    const offset = (page - 1) * pageSize;
    const [countRows, grouped] = await Promise.all([
      this.prisma.client.$queryRaw<Array<{ total: number }>>`
        SELECT count(*)::int AS total FROM (
          SELECT "articleId"
          FROM analytics_daily_article
          WHERE date >= ${range.from} AND date <= ${range.to}
          GROUP BY "articleId"
        ) counted
      `,
      this.prisma.client.$queryRaw<Array<{ articleId: string; articleViews: number; qualifiedReads: number }>>`
        SELECT "articleId",
               COALESCE(SUM("articleViews"), 0)::int AS "articleViews",
               COALESCE(SUM("qualifiedReads"), 0)::int AS "qualifiedReads"
        FROM analytics_daily_article
        WHERE date >= ${range.from} AND date <= ${range.to}
        GROUP BY "articleId"
        ORDER BY "qualifiedReads" DESC, "articleViews" DESC, "articleId" DESC
        LIMIT ${pageSize} OFFSET ${offset}
      `,
    ]);

    const total = countRows[0]?.total ?? 0;
    const slice = grouped;
    const articleIds = slice.map((r) => r.articleId);

    const [locales, reactionGroups] = await Promise.all([
      articleIds.length > 0
        ? this.prisma.client.articleLocale.findMany({
            where: { articleId: { in: articleIds }, locale: 'en' },
            select: {
              articleId: true,
              slug: true,
              publishedRevision: {
                select: {
                  title: true,
                  category: {
                    select: {
                      slug: true,
                      translations: { where: { locale: 'en' }, select: { name: true } },
                    },
                  },
                },
              },
              article: {
                select: {
                  author: { select: { displayName: true, username: true } },
                },
              },
            },
          })
        : [],
      articleIds.length > 0
        ? this.prisma.client.articleReaction.groupBy({
            by: ['articleId', 'type'],
            where: { articleId: { in: articleIds }, user: { status: 'ACTIVE' } },
            _count: { _all: true },
          })
        : [],
    ]);

    const localeMap = new Map(locales.map((l) => [l.articleId, l]));
    const likesMap = new Map<string, number>();
    const dislikesMap = new Map<string, number>();
    for (const r of reactionGroups) {
      if (r.type === 'LIKE') likesMap.set(r.articleId, r._count._all);
      if (r.type === 'DISLIKE') dislikesMap.set(r.articleId, r._count._all);
    }

    const items = slice.map((row) => {
      const loc = localeMap.get(row.articleId);
      return {
        articleId: row.articleId,
        slug: loc?.slug ?? null,
        title: loc?.publishedRevision?.title ?? 'Unavailable article',
        categoryName:
          loc?.publishedRevision?.category?.translations[0]?.name ??
          loc?.publishedRevision?.category?.slug ??
          null,
        authorName: loc?.article.author.displayName ?? 'Unknown',
        articleViews: row.articleViews,
        qualifiedReads: row.qualifiedReads,
        lifetimeLikes: likesMap.get(row.articleId) ?? 0,
        lifetimeDislikes: dislikesMap.get(row.articleId) ?? 0,
      };
    });

    return {
      range: { from: formatUtcDate(range.from), to: formatUtcDate(range.to), timezone: 'UTC' as const },
      items,
      total,
      page,
      pageSize,
    };
  }

  async getAdminAuthors(
    preset: DateRangePreset = '30d',
    fromStr?: string,
    toStr?: string,
    page = 1,
    pageSize = 20,
  ) {
    const range = resolveUtcDateRange(preset, fromStr, toStr);
    const offset = (page - 1) * pageSize;
    const [countRows, rows] = await Promise.all([
      this.prisma.client.authorProfile.count({
        where: { status: { in: ['ACTIVE', 'DRAFT_ONLY'] } },
      }),
      this.prisma.client.$queryRaw<
        Array<{
          authorId: string;
          displayName: string;
          username: string;
          status: string;
          publishedArticles: number;
          articleViews: number;
          qualifiedReads: number;
          lifetimeLikes: number;
          followers: number;
        }>
      >`
        WITH eligible AS (
          SELECT id, "displayName", username, status
          FROM author_profiles
          WHERE status IN ('ACTIVE', 'DRAFT_ONLY')
        ), published AS (
          SELECT a."authorId" AS "authorId", count(*)::int AS "publishedArticles"
          FROM article_locales l
          JOIN articles a ON a.id = l."articleId"
          JOIN author_profiles p ON p.id = a."authorId"
          JOIN users u ON u.id = p."userId"
          WHERE l."publishedRevisionId" IS NOT NULL
            AND l.slug IS NOT NULL
            AND l."firstPublishedAt" IS NOT NULL
            AND l."publishedAt" IS NOT NULL
            AND a."archivedAt" IS NULL
            AND p.status = 'ACTIVE'
            AND u.status = 'ACTIVE'
          GROUP BY a."authorId"
        ), metrics AS (
          SELECT a."authorId" AS "authorId",
                 COALESCE(SUM(d."articleViews"), 0)::int AS "articleViews",
                 COALESCE(SUM(d."qualifiedReads"), 0)::int AS "qualifiedReads"
          FROM articles a
          LEFT JOIN analytics_daily_article d
            ON d."articleId" = a.id
           AND d.date >= ${range.from}
           AND d.date <= ${range.to}
          GROUP BY a."authorId"
        ), likes AS (
          SELECT a."authorId" AS "authorId", count(*)::int AS "lifetimeLikes"
          FROM article_reactions r
          JOIN articles a ON a.id = r."articleId"
          JOIN users ru ON ru.id = r."userId"
          WHERE r.type = 'LIKE' AND ru.status = 'ACTIVE'
          GROUP BY a."authorId"
        ), follows AS (
          SELECT "authorId", count(*)::int AS followers
          FROM author_follows
          GROUP BY "authorId"
        )
        SELECT e.id AS "authorId",
               e."displayName",
               e.username,
               e.status::text AS status,
               COALESCE(p."publishedArticles", 0)::int AS "publishedArticles",
               COALESCE(m."articleViews", 0)::int AS "articleViews",
               COALESCE(m."qualifiedReads", 0)::int AS "qualifiedReads",
               COALESCE(l."lifetimeLikes", 0)::int AS "lifetimeLikes",
               COALESCE(f.followers, 0)::int AS followers
        FROM eligible e
        LEFT JOIN published p ON p."authorId" = e.id
        LEFT JOIN metrics m ON m."authorId" = e.id
        LEFT JOIN likes l ON l."authorId" = e.id
        LEFT JOIN follows f ON f."authorId" = e.id
        ORDER BY "qualifiedReads" DESC, "articleViews" DESC, e.id DESC
        LIMIT ${pageSize} OFFSET ${offset}
      `,
    ]);

    const total = countRows;
    const items = rows;

    return {
      range: { from: formatUtcDate(range.from), to: formatUtcDate(range.to), timezone: 'UTC' as const },
      items,
      total,
      page,
      pageSize,
    };
  }

  async getAdminAcquisition(
    preset: DateRangePreset = '30d',
    fromStr?: string,
    toStr?: string,
  ) {
    const range = resolveUtcDateRange(preset, fromStr, toStr);
    const sessionWhere = { startedAt: { gte: range.from, lt: range.toExclusive } };

    const [sources, referrers, campaigns, countries] = await Promise.all([
      this.prisma.client.analyticsSession.groupBy({
        by: ['trafficSource'],
        where: sessionWhere,
        _count: { _all: true },
        orderBy: { _count: { trafficSource: 'desc' } },
      }),
      this.prisma.client.analyticsSession.groupBy({
        by: ['referrerDomain'],
        where: { ...sessionWhere, referrerDomain: { not: null } },
        _count: { _all: true },
        orderBy: { _count: { referrerDomain: 'desc' } },
        take: 15,
      }),
      this.prisma.client.analyticsSession.groupBy({
        by: ['utmSource', 'utmMedium', 'utmCampaign'],
        where: {
          ...sessionWhere,
          OR: [
            { utmSource: { not: null } },
            { utmMedium: { not: null } },
            { utmCampaign: { not: null } },
          ],
        },
        _count: { _all: true },
        orderBy: { _count: { utmSource: 'desc' } },
        take: 15,
      }),
      this.prisma.client.analyticsSession.groupBy({
        by: ['countryCode'],
        where: sessionWhere,
        _count: { _all: true },
        orderBy: { _count: { countryCode: 'desc' } },
        take: 20,
      }),
    ]);

    const hasGeoData = countries.some((c) => c.countryCode !== 'UNKNOWN');

    return {
      range: { from: formatUtcDate(range.from), to: formatUtcDate(range.to), timezone: 'UTC' as const },
      sources: sources.map((s) => ({ source: String(s.trafficSource), sessions: s._count._all })),
      referrers: referrers.map((r) => ({ domain: r.referrerDomain!, sessions: r._count._all })),
      campaigns: campaigns.map((c) => ({
        utmSource: c.utmSource,
        utmMedium: c.utmMedium,
        utmCampaign: c.utmCampaign,
        sessions: c._count._all,
      })),
      countries: countries.map((c) => ({ countryCode: c.countryCode, sessions: c._count._all })),
      geoAvailable: hasGeoData,
    };
  }

  async getCreatorOverview(
    userId: string,
    preset: DateRangePreset = '30d',
    fromStr?: string,
    toStr?: string,
    groupBy: DateGroupBy = 'day',
  ) {
    const author = await this.prisma.client.authorProfile.findUnique({
      where: { userId },
      select: { id: true, status: true, _count: { select: { followers: true } } },
    });
    if (!author) {
      throw authError(403, 'AUTHOR_PROFILE_REQUIRED', 'An author profile is required to view creator analytics');
    }

    const range = resolveUtcDateRange(preset, fromStr, toStr);
    const [publishedRows, dailyRows, reactionRows, commentRows] = await Promise.all([
      this.prisma.client.$queryRaw<Array<{ count: number }>>`
        SELECT count(*)::int AS count
        FROM article_locales l
        JOIN articles a ON a.id = l."articleId"
        JOIN author_profiles p ON p.id = a."authorId"
        JOIN users u ON u.id = p."userId"
        WHERE a."authorId" = ${author.id}::uuid
          AND l."publishedRevisionId" IS NOT NULL
          AND l.slug IS NOT NULL
          AND l."firstPublishedAt" IS NOT NULL
          AND l."publishedAt" IS NOT NULL
          AND a."archivedAt" IS NULL
          AND p.status = 'ACTIVE'
          AND u.status = 'ACTIVE'
      `,
      this.prisma.client.$queryRaw<Array<{ date: Date; articleViews: number; qualifiedReads: number }>>`
        SELECT d.date,
               COALESCE(SUM(d."articleViews"), 0)::int AS "articleViews",
               COALESCE(SUM(d."qualifiedReads"), 0)::int AS "qualifiedReads"
        FROM analytics_daily_article d
        JOIN articles a ON a.id = d."articleId"
        WHERE a."authorId" = ${author.id}::uuid
          AND d.date >= ${range.from}
          AND d.date <= ${range.to}
        GROUP BY d.date
        ORDER BY d.date ASC
      `,
      this.prisma.client.$queryRaw<Array<{ type: string; count: number }>>`
        SELECT r.type::text AS type, count(*)::int AS count
        FROM article_reactions r
        JOIN articles a ON a.id = r."articleId"
        JOIN users ru ON ru.id = r."userId"
        WHERE a."authorId" = ${author.id}::uuid AND ru.status = 'ACTIVE'
        GROUP BY r.type
      `,
      this.prisma.client.$queryRaw<Array<{ count: number }>>`
        SELECT count(*)::int AS count
        FROM comments c
        JOIN articles a ON a.id = c."articleId"
        WHERE a."authorId" = ${author.id}::uuid AND c.status = 'VISIBLE'
      `,
    ]);
    const publishedArticles = publishedRows[0]?.count ?? 0;
    const commentCount = commentRows[0]?.count ?? 0;

    let articleViews = 0;
    let qualifiedReads = 0;
    const buckets = new Map<
      string,
      { bucket: string; articleViews: number; qualifiedReads: number }
    >();
    for (
      let cursor = new Date(range.from);
      cursor <= range.to;
      cursor = new Date(cursor.getTime() + 86_400_000)
    ) {
      const key = bucketKeyForUtcDate(cursor, groupBy);
      if (!buckets.has(key)) {
        buckets.set(key, { bucket: key, articleViews: 0, qualifiedReads: 0 });
      }
    }

    for (const row of dailyRows) {
      articleViews += row.articleViews;
      qualifiedReads += row.qualifiedReads;
      const key = bucketKeyForUtcDate(row.date, groupBy);
      const b = buckets.get(key);
      if (b) {
        b.articleViews += row.articleViews;
        b.qualifiedReads += row.qualifiedReads;
      }
    }

    let lifetimeLikes = 0;
    let lifetimeDislikes = 0;
    for (const r of reactionRows) {
      if (r.type === 'LIKE') lifetimeLikes = r.count;
      if (r.type === 'DISLIKE') lifetimeDislikes = r.count;
    }

    return {
      range: {
        preset: range.preset,
        from: formatUtcDate(range.from),
        to: formatUtcDate(range.to),
        groupBy,
        timezone: 'UTC' as const,
      },
      period: {
        articleViews,
        qualifiedReads,
      },
      lifetime: {
        publishedArticles,
        likes: lifetimeLikes,
        dislikes: lifetimeDislikes,
        comments: commentCount,
        followers: author._count.followers,
      },
      series: Array.from(buckets.values()),
    };
  }

  async getCreatorArticles(
    userId: string,
    preset: DateRangePreset = '30d',
    fromStr?: string,
    toStr?: string,
    page = 1,
    pageSize = 20,
  ) {
    const author = await this.prisma.client.authorProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!author) {
      throw authError(403, 'AUTHOR_PROFILE_REQUIRED', 'An author profile is required to view creator analytics');
    }

    const range = resolveUtcDateRange(preset, fromStr, toStr);
    const offset = (page - 1) * pageSize;
    const [countRows, items] = await Promise.all([
      this.prisma.client.$queryRaw<Array<{ total: number }>>`
        SELECT count(*)::int AS total
        FROM article_locales l
        JOIN articles a ON a.id = l."articleId"
        JOIN author_profiles p ON p.id = a."authorId"
        JOIN users u ON u.id = p."userId"
        WHERE a."authorId" = ${author.id}::uuid
          AND l."publishedRevisionId" IS NOT NULL
          AND l.slug IS NOT NULL
          AND l."firstPublishedAt" IS NOT NULL
          AND l."publishedAt" IS NOT NULL
          AND a."archivedAt" IS NULL
          AND p.status = 'ACTIVE'
          AND u.status = 'ACTIVE'
      `,
      this.prisma.client.$queryRaw<
        Array<{
          articleId: string;
          slug: string;
          title: string;
          firstPublishedAt: Date | null;
          articleViews: number;
          qualifiedReads: number;
          lifetimeLikes: number;
          lifetimeDislikes: number;
          lifetimeComments: number;
        }>
      >`
        SELECT l."articleId" AS "articleId",
               l.slug,
               COALESCE(r.title, l.slug) AS title,
               l."firstPublishedAt" AS "firstPublishedAt",
               COALESCE(m.views, 0)::int AS "articleViews",
               COALESCE(m.reads, 0)::int AS "qualifiedReads",
               COALESCE(likes.likes, 0)::int AS "lifetimeLikes",
               COALESCE(dislikes.dislikes, 0)::int AS "lifetimeDislikes",
               COALESCE(comments.comments, 0)::int AS "lifetimeComments"
        FROM article_locales l
        JOIN articles a ON a.id = l."articleId"
        JOIN author_profiles p ON p.id = a."authorId"
        JOIN users u ON u.id = p."userId"
          JOIN article_revisions r ON r.id = l."publishedRevisionId"
        LEFT JOIN (
          SELECT d."articleId",
                 COALESCE(SUM(d."articleViews"), 0)::int AS views,
                 COALESCE(SUM(d."qualifiedReads"), 0)::int AS reads
          FROM articles owned
          JOIN analytics_daily_article d ON d."articleId" = owned.id
          WHERE owned."authorId" = ${author.id}::uuid
            AND d.date >= ${range.from} AND d.date <= ${range.to}
          GROUP BY d."articleId"
        ) m ON m."articleId" = l."articleId"
        LEFT JOIN (
          SELECT rx."articleId" AS "articleId", count(*)::int AS likes
          FROM articles owned
          JOIN article_reactions rx ON rx."articleId" = owned.id
          JOIN users ru ON ru.id = rx."userId"
          WHERE owned."authorId" = ${author.id}::uuid
            AND rx.type = 'LIKE' AND ru.status = 'ACTIVE'
          GROUP BY rx."articleId"
        ) likes ON likes."articleId" = l."articleId"
        LEFT JOIN (
          SELECT rx."articleId" AS "articleId", count(*)::int AS dislikes
          FROM articles owned
          JOIN article_reactions rx ON rx."articleId" = owned.id
          JOIN users ru ON ru.id = rx."userId"
          WHERE owned."authorId" = ${author.id}::uuid
            AND rx.type = 'DISLIKE' AND ru.status = 'ACTIVE'
          GROUP BY rx."articleId"
        ) dislikes ON dislikes."articleId" = l."articleId"
        LEFT JOIN (
          SELECT c."articleId", count(*)::int AS comments
          FROM articles owned
          JOIN comments c ON c."articleId" = owned.id
          WHERE owned."authorId" = ${author.id}::uuid
            AND c.status = 'VISIBLE'
          GROUP BY c."articleId"
        ) comments ON comments."articleId" = l."articleId"
        WHERE a."authorId" = ${author.id}::uuid
          AND l."publishedRevisionId" IS NOT NULL
          AND l.slug IS NOT NULL
          AND l."firstPublishedAt" IS NOT NULL
          AND l."publishedAt" IS NOT NULL
          AND a."archivedAt" IS NULL
          AND p.status = 'ACTIVE'
          AND u.status = 'ACTIVE'
        ORDER BY "qualifiedReads" DESC, "articleViews" DESC, l."articleId" DESC
        LIMIT ${pageSize} OFFSET ${offset}
      `,
    ]);

    const total = countRows[0]?.total ?? 0;

    return {
      range: { from: formatUtcDate(range.from), to: formatUtcDate(range.to), timezone: 'UTC' as const },
      items,
      total,
      page,
      pageSize,
    };
  }

  /**
   * Safe, idempotent housekeeping: recomputes daily aggregates for dates older than retentionDays
   * before pruning raw events and expired sessions.
   */
  async runRetentionAndAggregation(
    retentionDays = ANALYTICS_RAW_RETENTION_DAYS,
    apply = false,
  ): Promise<{ cutoffDate: string; eventsEligible: number; sessionsEligible: number; applied: boolean }> {
    const cutoff = toUtcDateOnly(new Date(Date.now() - retentionDays * 86_400_000));
    const [eventsEligible, sessionsEligible] = await Promise.all([
      this.prisma.client.analyticsEvent.count({ where: { eventDate: { lt: cutoff } } }),
      this.prisma.client.analyticsSession.count({ where: { lastActivityAt: { lt: cutoff } } }),
    ]);

    if (apply && (eventsEligible > 0 || sessionsEligible > 0)) {
      await this.prisma.client.$transaction(async (tx) => {
        await tx.analyticsEvent.deleteMany({ where: { eventDate: { lt: cutoff } } });
        await tx.analyticsSession.deleteMany({ where: { lastActivityAt: { lt: cutoff } } });
      });
    }

    await this.demand.pruneExpiredEvents(undefined, apply);
    await this.demand.pruneExpiredAggregates(undefined, apply);

    return {
      cutoffDate: formatUtcDate(cutoff),
      eventsEligible,
      sessionsEligible,
      applied: apply,
    };
  }
}
