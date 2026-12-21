import { Injectable } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import { ARTICLE_LOCALE } from '../articles/article-access.js';
import { authError } from '../auth/http.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  formatUtcDate,
  isKnownBot,
  resolveUtcDateRange,
  toUtcDateOnly,
  type DateRangePreset,
} from './analytics-utils.js';
import { safeSearchDemandTerm } from './search-privacy.js';
import { issueSearchReceipt, verifySearchReceipt } from './search-receipt.js';

export const SEARCH_DEMAND_EVENT_RETENTION_DAYS = 2;
export const SEARCH_DEMAND_AGGREGATE_RETENTION_DAYS = 90;
export const SEARCH_OPPORTUNITY_MIN_SEARCHES = 5;
const TOP_TERMS = 20;

export type SearchDemandIngest = {
  eventId: string;
  receipt: string;
  consentGranted?: boolean;
};

export type SearchDemandContext = {
  userAgent?: string;
  authenticatedUserId?: string;
  analyticsEnabled?: boolean;
  consentCookie?: string;
};

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

function rate(part: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((part / total) * 1000) / 10;
}

@Injectable()
export class SearchDemandService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  issueReceipt(query: string, hasResults: boolean): string | null {
    if (!query) return null;
    const safe = safeSearchDemandTerm(query);
    return issueSearchReceipt(this.config.jwtSecret, {
      q: safe ?? '',
      locale: ARTICLE_LOCALE,
      hasResults,
      recordable: Boolean(safe),
    });
  }

  async ingest(
    input: SearchDemandIngest,
    ctx: SearchDemandContext,
  ): Promise<{ accepted: boolean; reason?: string }> {
    if (isKnownBot(ctx.userAgent)) {
      return { accepted: false, reason: 'bot' };
    }
    if (ctx.authenticatedUserId && ctx.analyticsEnabled === false) {
      return { accepted: false, reason: 'disabled' };
    }
    if (input.consentGranted !== true || ctx.consentCookie === 'denied') {
      return { accepted: false, reason: 'consent_required' };
    }

    const payload = verifySearchReceipt(this.config.jwtSecret, input.receipt);
    if (!payload) {
      throw authError(400, 'SEARCH_RECEIPT_INVALID', 'The search receipt is missing or expired');
    }
    if (!payload.recordable) {
      return { accepted: false, reason: 'unsafe_query' };
    }
    const term = safeSearchDemandTerm(payload.q);
    if (!term) {
      return { accepted: false, reason: 'unsafe_query' };
    }

    const day = toUtcDateOnly(new Date());
    try {
      await this.prisma.client.$transaction(async (tx) => {
        await tx.searchDemandEvent.create({
          data: { eventId: input.eventId, receiptNonce: payload.nonce },
        });
        await tx.searchDailyDemand.upsert({
          where: {
            day_locale_normalizedTerm: {
              day,
              locale: payload.locale,
              normalizedTerm: term,
            },
          },
          create: {
            day,
            locale: payload.locale,
            normalizedTerm: term,
            searchCount: 1,
            resultCount: payload.hasResults ? 1 : 0,
            zeroResultCount: payload.hasResults ? 0 : 1,
          },
          update: {
            searchCount: { increment: 1 },
            resultCount: payload.hasResults ? { increment: 1 } : undefined,
            zeroResultCount: payload.hasResults ? undefined : { increment: 1 },
          },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return { accepted: false, reason: 'duplicate' };
      }
      throw error;
    }

    return { accepted: true };
  }

  async getInsights(
    preset: DateRangePreset = '30d',
    fromStr?: string,
    toStr?: string,
    limit = TOP_TERMS,
  ) {
    const range = resolveUtcDateRange(preset, fromStr, toStr);
    const take = Math.min(50, Math.max(1, limit));
    const where = { day: { gte: range.from, lte: range.to }, locale: ARTICLE_LOCALE };

    const [totals, daily, topTerms, zeroTerms, opportunities, activeAliasCount] = await Promise.all([
      this.prisma.client.searchDailyDemand.aggregate({
        where,
        _sum: { searchCount: true, resultCount: true, zeroResultCount: true },
      }),
      this.prisma.client.searchDailyDemand.groupBy({
        by: ['day'],
        where,
        _sum: { searchCount: true, resultCount: true, zeroResultCount: true },
        orderBy: { day: 'asc' },
      }),
      this.prisma.client.searchDailyDemand.groupBy({
        by: ['normalizedTerm'],
        where,
        _sum: { searchCount: true, resultCount: true, zeroResultCount: true },
        orderBy: { _sum: { searchCount: 'desc' } },
        take,
      }),
      this.prisma.client.searchDailyDemand.groupBy({
        by: ['normalizedTerm'],
        where,
        _sum: { searchCount: true, resultCount: true, zeroResultCount: true },
        orderBy: { _sum: { zeroResultCount: 'desc' } },
        take,
      }),
      this.prisma.client.$queryRaw<
        Array<{
          term: string;
          searchCount: number;
          zeroResultCount: number;
        }>
      >`
        SELECT "normalizedTerm" AS term,
               SUM("searchCount")::int AS "searchCount",
               SUM("zeroResultCount")::int AS "zeroResultCount"
        FROM search_daily_demand
        WHERE day >= ${range.from} AND day <= ${range.to} AND locale = ${ARTICLE_LOCALE}
        GROUP BY "normalizedTerm"
        HAVING SUM("searchCount") >= ${SEARCH_OPPORTUNITY_MIN_SEARCHES}
           AND SUM("zeroResultCount") > 0
        ORDER BY SUM("zeroResultCount") DESC,
                 (SUM("zeroResultCount")::float / SUM("searchCount")) DESC,
                 SUM("searchCount") DESC,
                 "normalizedTerm" ASC
        LIMIT ${take}
      `,
      this.prisma.client.searchAlias.count({ where: { locale: ARTICLE_LOCALE, isActive: true } }),
    ]);

    const totalSearches = totals._sum.searchCount ?? 0;
    const searchesWithResults = totals._sum.resultCount ?? 0;
    const zeroResultSearches = totals._sum.zeroResultCount ?? 0;
    const seriesMap = new Map(
      daily.map((row) => [
        formatUtcDate(row.day),
        {
          bucket: formatUtcDate(row.day),
          searches: row._sum.searchCount ?? 0,
          withResults: row._sum.resultCount ?? 0,
          zeroResults: row._sum.zeroResultCount ?? 0,
        },
      ]),
    );
    const series = [];
    for (let cursor = new Date(range.from); cursor <= range.to; cursor = new Date(cursor.getTime() + 86_400_000)) {
      const key = formatUtcDate(cursor);
      series.push(seriesMap.get(key) ?? { bucket: key, searches: 0, withResults: 0, zeroResults: 0 });
    }

    const mapTerm = (row: {
      normalizedTerm: string;
      _sum: { searchCount: number | null; resultCount: number | null; zeroResultCount: number | null };
    }) => {
      const searches = row._sum.searchCount ?? 0;
      const zero = row._sum.zeroResultCount ?? 0;
      return {
        term: row.normalizedTerm,
        searchCount: searches,
        resultCount: row._sum.resultCount ?? 0,
        zeroResultCount: zero,
        zeroResultRate: rate(zero, searches),
      };
    };

    return {
      range: {
        preset: range.preset,
        from: formatUtcDate(range.from),
        to: formatUtcDate(range.to),
        timezone: 'UTC' as const,
      },
      measured: {
        totalSearches,
        searchesWithResults,
        zeroResultSearches,
        successRate: rate(searchesWithResults, totalSearches),
        zeroResultRate: rate(zeroResultSearches, totalSearches),
        successRateLabel: 'result availability',
      },
      activeAliasCount,
      series,
      topTerms: topTerms.filter((row) => (row._sum.searchCount ?? 0) > 0).map(mapTerm),
      zeroResultTerms: zeroTerms.filter((row) => (row._sum.zeroResultCount ?? 0) > 0).map(mapTerm),
      opportunities: opportunities.map((row) => ({
        term: row.term,
        searchCount: row.searchCount,
        zeroResultCount: row.zeroResultCount,
        zeroResultRate: rate(row.zeroResultCount, row.searchCount),
      })),
      opportunityMinSearches: SEARCH_OPPORTUNITY_MIN_SEARCHES,
    };
  }

  async pruneExpiredEvents(
    retentionDays = SEARCH_DEMAND_EVENT_RETENTION_DAYS,
    apply = false,
  ): Promise<{ cutoff: string; eligible: number; applied: boolean }> {
    const cutoff = new Date(Date.now() - retentionDays * 86_400_000);
    const eligible = await this.prisma.client.searchDemandEvent.count({
      where: { createdAt: { lt: cutoff } },
    });
    if (apply && eligible > 0) {
      await this.prisma.client.searchDemandEvent.deleteMany({ where: { createdAt: { lt: cutoff } } });
    }
    return { cutoff: cutoff.toISOString(), eligible, applied: apply };
  }

  async pruneExpiredAggregates(
    retentionDays = SEARCH_DEMAND_AGGREGATE_RETENTION_DAYS,
    apply = false,
  ): Promise<{ cutoff: string; eligible: number; applied: boolean }> {
    const cutoff = toUtcDateOnly(new Date(Date.now() - retentionDays * 86_400_000));
    const eligible = await this.prisma.client.searchDailyDemand.count({
      where: { day: { lt: cutoff } },
    });
    if (apply && eligible > 0) {
      await this.prisma.client.searchDailyDemand.deleteMany({ where: { day: { lt: cutoff } } });
    }
    return { cutoff: cutoff.toISOString(), eligible, applied: apply };
  }
}
