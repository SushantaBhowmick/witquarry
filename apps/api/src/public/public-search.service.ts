import { Injectable } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import { ARTICLE_LOCALE } from '../articles/article-access.js';
import { RateLimitService } from '../auth/rate-limit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { SearchDemandService } from '../analytics/search-demand.service.js';
import { SearchDictionaryService } from '../search/search-dictionary.service.js';
import { PublicContentService, type Paging } from './public-content.service.js';
import { LIVE_FROM, liveWhere } from './public-eligibility.js';
import type { PublicSearch } from './public-views.js';

export const SEARCH_MAX_LENGTH = 100;
const SEARCH_MIN_LENGTH = 2;
const SEARCH_AUTHORS = 4;
/** Bounded candidate set shared by both page rows and total count. */
export const SEARCH_MAX_CANDIDATES = 200;
/** Minimum token length eligible for trigram fuzzy matching to avoid noisy short-word hits. */
const FUZZY_MIN_TOKEN_LENGTH = 4;
/** Tuned pg_trgm word_similarity threshold for spelling errors without returning unrelated text. */
const FUZZY_THRESHOLD = 0.45;
const MAX_FUZZY_TOKENS = 5;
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

function escapeLike(value: string): string {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * Extracts alphanumeric tokens for prefix tsquery matching (e.g. "predic" -> "predic:*").
 * Preserves only safe lexeme characters so `to_tsquery` never receives syntax operators.
 */
export function buildPrefixTsQuery(query: string): string | null {
  const tokens = (query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((token) => token.length >= 2)
    .slice(0, 8);
  if (tokens.length === 0) {
    return null;
  }
  return tokens.map((token) => `${token}:*`).join(' & ');
}

/**
 * Extracts tokens eligible for trigram fuzzy matching (length >= 4, bounded to 5 tokens).
 */
export function extractFuzzyTokens(query: string): string[] {
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const raw of query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (raw.length < FUZZY_MIN_TOKEN_LENGTH || seen.has(raw)) {
      continue;
    }
    seen.add(raw);
    tokens.push(raw);
    if (tokens.length >= MAX_FUZZY_TOKENS) {
      break;
    }
  }
  return tokens;
}

/**
 * PostgreSQL search over live content only: title and subtitle, active category, topic and tag
 * names, and the author's public name.
 *
 * Ranking priority (deterministic, with firstPublishedAt DESC and id DESC tie-breakers):
 *   1. Exact title or phrase matches
 *   2. Strong full-text matches (title A, subtitle/author B, taxonomy C)
 *   3. Recognized acronym / abbreviation equivalent phrase matches
 *   4. Prefix matches
 *   5. Lower-confidence pg_trgm fuzzy matches for misspelled words (>= 4 chars)
 */
@Injectable()
export class PublicSearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
    private readonly content: PublicContentService,
    private readonly dictionary: SearchDictionaryService,
    private readonly demand: SearchDemandService,
  ) {}

  async search(
    raw: string | undefined,
    paging: Paging,
    clientIp: string,
  ): Promise<PublicSearch & { total: number; searchReceipt: string | null }> {
    const query = normalizeQuery(raw);
    if (!query) {
      return { query, articles: [], authors: [], total: 0, searchReceipt: null };
    }
    this.rateLimit.consume('public-search', clientIp, SEARCH_LIMIT, 60);

    const locale = ARTICLE_LOCALE;
    const lowerQuery = query.toLowerCase();
    const pattern = escapeLike(query);
    const aliases = await this.dictionary.expand(query, locale);
    const prefixTsQuery = buildPrefixTsQuery(query);
    const fuzzyTokens = extractFuzzyTokens(query);

    const aliasConditions = aliases.map((alias) => {
      const aliasPattern = escapeLike(alias);
      return Prisma.sql`(doc @@ websearch_to_tsquery('english', ${alias}) OR haystack ILIKE ${aliasPattern})`;
    });
    const aliasMatchSql =
      aliasConditions.length > 0 ? Prisma.join(aliasConditions, ' OR ') : Prisma.sql`FALSE`;

    const aliasScoreParts = aliases.map((alias) => {
      const aliasPattern = escapeLike(alias);
      return Prisma.sql`(
        CASE WHEN title ILIKE ${aliasPattern} THEN 16.0 ELSE 0.0 END
        + CASE WHEN doc @@ websearch_to_tsquery('english', ${alias})
               THEN 12.0 + ts_rank_cd(doc, websearch_to_tsquery('english', ${alias})) * 5.0
               ELSE 0.0 END
        + CASE WHEN haystack ILIKE ${aliasPattern} THEN 10.0 ELSE 0.0 END
      )`;
    });
    const aliasScoreSql =
      aliasScoreParts.length > 0
        ? Prisma.sql`GREATEST(${Prisma.join(aliasScoreParts, ', ')})`
        : Prisma.sql`0.0`;

    const prefixMatchSql = prefixTsQuery
      ? Prisma.sql`doc @@ to_tsquery('english', ${prefixTsQuery})`
      : Prisma.sql`FALSE`;
    const prefixScoreSql = prefixTsQuery
      ? Prisma.sql`CASE WHEN doc @@ to_tsquery('english', ${prefixTsQuery})
                        THEN 6.0 + ts_rank(doc, to_tsquery('english', ${prefixTsQuery})) * 3.0
                        ELSE 0.0 END`
      : Prisma.sql`0.0`;

    // Require every fuzzy-eligible token in a multi-word query to match either directly or via
    // pg_trgm word_similarity, so one valid word + one gibberish word never returns noise.
    const fuzzyTokenChecks = fuzzyTokens.map((token) => {
      const tokenPattern = escapeLike(token);
      return Prisma.sql`(
        haystack ILIKE ${tokenPattern}
        OR GREATEST(
          word_similarity(${token}, title),
          word_similarity(${token}, subtitle),
          word_similarity(${token}, haystack)
        ) >= ${FUZZY_THRESHOLD}
      )`;
    });
    const fuzzyMatchSql =
      fuzzyTokenChecks.length > 0 ? Prisma.join(fuzzyTokenChecks, ' AND ') : Prisma.sql`FALSE`;

    const fuzzyScoreParts = fuzzyTokens.map(
      (token) => Prisma.sql`GREATEST(
        word_similarity(${token}, title) * 1.25,
        word_similarity(${token}, subtitle),
        word_similarity(${token}, haystack) * 0.9
      )`,
    );
    const fuzzyScoreSql =
      fuzzyScoreParts.length > 0
        ? Prisma.sql`((${Prisma.join(fuzzyScoreParts, ' + ')}) / ${fuzzyTokens.length}::float) * 4.0`
        : Prisma.sql`0.0`;

    // One bounded definition of the matching set for both the page and the total, so the total
    // never depends on which page was asked for and every match is reachable through pagination.
    const hits = Prisma.sql`
      WITH docs AS (
        SELECT l.id, l."firstPublishedAt", r.title, r.subtitle,
          concat_ws(' ', r.title, r.subtitle, ct.name, tp.names, tg.names, p."displayName") AS haystack,
          (
            setweight(to_tsvector('english', coalesce(r.title, '')), 'A')
            || setweight(to_tsvector('english', coalesce(r.subtitle, '')), 'B')
          )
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
      ), matched AS (
        SELECT id, "firstPublishedAt",
          (
            CASE WHEN lower(title) = ${lowerQuery} THEN 100.0 ELSE 0.0 END
            + CASE WHEN title ILIKE ${pattern} THEN 50.0 ELSE 0.0 END
            + CASE WHEN haystack ILIKE ${pattern} THEN 25.0 ELSE 0.0 END
            + CASE WHEN doc @@ q THEN 20.0 + ts_rank_cd(doc, q) * 10.0 ELSE 0.0 END
            + (${aliasScoreSql})
            + (${prefixScoreSql})
            + CASE WHEN (${fuzzyMatchSql}) THEN (${fuzzyScoreSql}) ELSE 0.0 END
          ) AS score
        FROM docs, websearch_to_tsquery('english', ${query}) AS q
        WHERE doc @@ q
          OR haystack ILIKE ${pattern}
          OR (${aliasMatchSql})
          OR (${prefixMatchSql})
          OR (${fuzzyMatchSql})
      ), hits AS (
        SELECT id, "firstPublishedAt", score
        FROM matched
        ORDER BY score DESC, "firstPublishedAt" DESC, id DESC
        LIMIT ${SEARCH_MAX_CANDIDATES}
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
            WHERE ${liveWhere(locale)} AND (
              p."displayName" ILIKE ${pattern}
              OR p.username ILIKE ${pattern}
              OR (${
                fuzzyTokens.length === 1
                  ? Prisma.sql`word_similarity(${fuzzyTokens[0]}, p."displayName") >= ${FUZZY_THRESHOLD}`
                  : Prisma.sql`FALSE`
              })
            )
            GROUP BY p.id
            ORDER BY count(*) DESC, p.id
            LIMIT ${SEARCH_AUTHORS}`
        : Promise.resolve([]),
    ]);
    const [articles, authorSummaries] = await Promise.all([
      this.content.cardsByIds(rows.map((row) => row.id)),
      this.content.authorSummaries(authors),
    ]);
    const total = totals[0]?.total ?? 0;
    const hasResults = total > 0 || authorSummaries.length > 0;
    return {
      query,
      articles,
      authors: authorSummaries,
      total,
      searchReceipt: this.demand.issueReceipt(query, hasResults),
    };
  }
}
