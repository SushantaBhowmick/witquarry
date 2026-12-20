import { Injectable } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import { ARTICLE_LOCALE } from '../articles/article-access.js';
import { RateLimitService } from '../auth/rate-limit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { PublicContentService, type Paging } from './public-content.service.js';
import { LIVE_FROM, liveWhere } from './public-eligibility.js';
import type { PublicSearch } from './public-views.js';

export const SEARCH_MAX_LENGTH = 100;
const SEARCH_MIN_LENGTH = 2;
const SEARCH_AUTHORS = 4;
/** Per client address per minute; behind the same-origin web proxy this is shared by all readers. */
const SEARCH_LIMIT = 300;

/** Collapses whitespace and strips control characters; returns '' for queries too short to search. */
export function normalizeQuery(raw: string | undefined): string {
  const query = (raw ?? '')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SEARCH_MAX_LENGTH);
  return query.length >= SEARCH_MIN_LENGTH ? query : '';
}

/**
 * PostgreSQL search over live content only: title and subtitle, active category, topic and tag
 * names, and the author's public name. Full-text matches rank by weight; a plain substring
 * match also counts so partial words still find something. Every value is a bound parameter.
 */
@Injectable()
export class PublicSearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
    private readonly content: PublicContentService,
  ) {}

  async search(raw: string | undefined, paging: Paging, clientIp: string): Promise<PublicSearch & { total: number }> {
    const query = normalizeQuery(raw);
    if (!query) {
      return { query, articles: [], authors: [], total: 0 };
    }
    this.rateLimit.consume('public-search', clientIp, SEARCH_LIMIT, 60);
    const pattern = `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
    const locale = ARTICLE_LOCALE;
    // One definition of the matching set for both the page and the total, so the total never
    // depends on which page was asked for and every match is reachable through pagination.
    const hits = Prisma.sql`
        WITH docs AS (
          SELECT l.id, l."firstPublishedAt", r.title,
            concat_ws(' ', r.title, r.subtitle, ct.name, tp.names, tg.names, p."displayName") AS haystack,
            setweight(to_tsvector('english', r.title), 'A')
              || setweight(to_tsvector('english', r.subtitle), 'B')
              || setweight(to_tsvector('english', concat_ws(' ', ct.name, tp.names, tg.names)), 'C')
              || setweight(to_tsvector('simple', p."displayName"), 'B') AS doc
          FROM ${LIVE_FROM}
          LEFT JOIN categories c ON c.id = r."categoryId" AND c."isActive"
          LEFT JOIN category_translations ct ON ct."categoryId" = c.id AND ct.locale = ${locale}
          LEFT JOIN LATERAL (
            SELECT string_agg(tt.name, ' ') AS names FROM topics t
            JOIN topic_translations tt ON tt."topicId" = t.id AND tt.locale = ${locale}
            WHERE t.id = ANY(r."topicIds") AND t."isActive"
          ) tp ON true
          LEFT JOIN LATERAL (
            SELECT string_agg(g.name, ' ') AS names FROM tags g
            WHERE g.id = ANY(r."tagIds") AND g."isActive"
          ) tg ON true
          WHERE ${liveWhere(locale)}
        ), hits AS (
          SELECT id, "firstPublishedAt",
            ts_rank(doc, q) + (CASE WHEN title ILIKE ${pattern} THEN 1 ELSE 0 END) AS score
          FROM docs, websearch_to_tsquery('english', ${query}) AS q
          WHERE doc @@ q OR haystack ILIKE ${pattern}
        )`;
    const [rows, totals, authors] = await Promise.all([
      // Equal scores fall back to publication date, then the unique row ID, so every row has
      // exactly one position and no page repeats or skips a result.
      this.prisma.client.$queryRaw<Array<{ id: string }>>`
        ${hits}
        SELECT id FROM hits
        ORDER BY score DESC, "firstPublishedAt" DESC, id DESC
        LIMIT ${paging.pageSize} OFFSET ${(paging.page - 1) * paging.pageSize}`,
      this.prisma.client.$queryRaw<Array<{ total: number }>>`${hits} SELECT count(*)::int AS total FROM hits`,
      paging.page === 1
        ? this.prisma.client.$queryRaw<Array<{ id: string; count: number }>>`
            SELECT p.id, count(*)::int AS count FROM ${LIVE_FROM}
            WHERE ${liveWhere(locale)} AND (p."displayName" ILIKE ${pattern} OR p.username ILIKE ${pattern})
            GROUP BY p.id
            ORDER BY count(*) DESC, p.id
            LIMIT ${SEARCH_AUTHORS}`
        : Promise.resolve([]),
    ]);
    const [articles, authorSummaries] = await Promise.all([
      this.content.cardsByIds(rows.map((row) => row.id)),
      this.content.authorSummaries(authors),
    ]);
    return { query, articles, authors: authorSummaries, total: totals[0]?.total ?? 0 };
  }
}
