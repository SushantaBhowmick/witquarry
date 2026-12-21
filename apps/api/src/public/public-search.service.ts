import { Injectable } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import { ARTICLE_LOCALE } from '../articles/article-access.js';
import { RateLimitService } from '../auth/rate-limit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { SearchDemandService } from '../analytics/search-demand.service.js';
import { SearchDictionaryService } from '../search/search-dictionary.service.js';
import { PublicContentService, type Paging } from './public-content.service.js';
import { liveWhere } from './public-eligibility.js';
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

/** Indexed title + subtitle vector. The expression must stay identical to the GIN migration. */
const TITLE_SUBTITLE_DOC = Prisma.sql`(
  setweight(to_tsvector('english', coalesce(r.title, '')), 'A')
  || setweight(to_tsvector('english', coalesce(r.subtitle, '')), 'B')
)`;

function textMatchSql(
  expression: Prisma.Sql,
  query: string,
  aliases: string[],
  prefixTsQuery: string | null,
  fuzzyTokens: string[],
): Prisma.Sql {
  const pattern = escapeLike(query);
  const parts: Prisma.Sql[] = [
    Prisma.sql`${expression} ILIKE ${pattern}`,
    Prisma.sql`to_tsvector('english', coalesce(${expression}, '')) @@ websearch_to_tsquery('english', ${query})`,
  ];
  if (prefixTsQuery) {
    parts.push(
      Prisma.sql`to_tsvector('english', coalesce(${expression}, '')) @@ to_tsquery('english', ${prefixTsQuery})`,
    );
  }
  for (const alias of aliases) {
    const aliasPattern = escapeLike(alias);
    parts.push(Prisma.sql`${expression} ILIKE ${aliasPattern}`);
    parts.push(
      Prisma.sql`to_tsvector('english', coalesce(${expression}, '')) @@ websearch_to_tsquery('english', ${alias})`,
    );
    const aliasPrefix = buildPrefixTsQuery(alias);
    if (aliasPrefix) {
      parts.push(
        Prisma.sql`to_tsvector('english', coalesce(${expression}, '')) @@ to_tsquery('english', ${aliasPrefix})`,
      );
    }
  }
  for (const token of fuzzyTokens) {
    parts.push(Prisma.sql`${expression} ILIKE ${escapeLike(token)}`);
    parts.push(Prisma.sql`word_similarity(${token}, coalesce(${expression}, '')) >= ${FUZZY_THRESHOLD}`);
  }
  return Prisma.join(parts, ' OR ');
}

function unionSelects(parts: Prisma.Sql[]): Prisma.Sql {
  return Prisma.join(parts, ' UNION ');
}

function revisionIdsWhere(condition: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`SELECT r.id FROM article_revisions r WHERE ${condition}`;
}

/** Index-friendly title/subtitle branches. Combined OR predicates previously forced sequential scans. */
function titleSubtitleCandidateSql(
  query: string,
  aliases: string[],
  prefixTsQuery: string | null,
  fuzzyTokens: string[],
): Prisma.Sql[] {
  const pattern = escapeLike(query);
  const parts: Prisma.Sql[] = [
    revisionIdsWhere(Prisma.sql`${TITLE_SUBTITLE_DOC} @@ websearch_to_tsquery('english', ${query})`),
    revisionIdsWhere(Prisma.sql`r.title ILIKE ${pattern}`),
    revisionIdsWhere(Prisma.sql`r.subtitle ILIKE ${pattern}`),
  ];
  if (prefixTsQuery) {
    parts.push(revisionIdsWhere(Prisma.sql`${TITLE_SUBTITLE_DOC} @@ to_tsquery('english', ${prefixTsQuery})`));
  }
  for (const alias of aliases) {
    const aliasPattern = escapeLike(alias);
    parts.push(revisionIdsWhere(Prisma.sql`${TITLE_SUBTITLE_DOC} @@ websearch_to_tsquery('english', ${alias})`));
    parts.push(revisionIdsWhere(Prisma.sql`r.title ILIKE ${aliasPattern}`));
    parts.push(revisionIdsWhere(Prisma.sql`r.subtitle ILIKE ${aliasPattern}`));
    const aliasPrefix = buildPrefixTsQuery(alias);
    if (aliasPrefix) {
      parts.push(revisionIdsWhere(Prisma.sql`${TITLE_SUBTITLE_DOC} @@ to_tsquery('english', ${aliasPrefix})`));
    }
  }
  for (const token of fuzzyTokens) {
    const tokenPattern = escapeLike(token);
    parts.push(revisionIdsWhere(Prisma.sql`r.title ILIKE ${tokenPattern}`));
    parts.push(revisionIdsWhere(Prisma.sql`r.subtitle ILIKE ${tokenPattern}`));
    parts.push(revisionIdsWhere(Prisma.sql`${token} <% coalesce(r.title, '')`));
    parts.push(revisionIdsWhere(Prisma.sql`${token} <% coalesce(r.subtitle, '')`));
  }
  parts.push(revisionIdsWhere(Prisma.sql`concat_ws(' ', r.title, r.subtitle) ILIKE ${pattern}`));
  for (const alias of aliases) {
    parts.push(revisionIdsWhere(Prisma.sql`concat_ws(' ', r.title, r.subtitle) ILIKE ${escapeLike(alias)}`));
  }
  return parts;
}

function queryTokens(query: string): string[] {
  return [...new Set((query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((token) => token.length >= 2))].slice(
    0,
    8,
  );
}

/** One token may land on title, taxonomy or author; multi-word AND matches need the intersection. */
function tokenCandidateSql(token: string, locale: string): Prisma.Sql {
  const pattern = escapeLike(token);
  const prefix = `${token}:*`;
  const fuzzy = token.length >= FUZZY_MIN_TOKEN_LENGTH ? [token] : [];
  const nameMatch = (expression: Prisma.Sql) => textMatchSql(expression, token, [], prefix, fuzzy);
  return unionSelects([
    revisionIdsWhere(Prisma.sql`${TITLE_SUBTITLE_DOC} @@ to_tsquery('english', ${prefix})`),
    revisionIdsWhere(Prisma.sql`r.title ILIKE ${pattern}`),
    revisionIdsWhere(Prisma.sql`r.subtitle ILIKE ${pattern}`),
    ...(fuzzy.length > 0
      ? [
          revisionIdsWhere(Prisma.sql`${token} <% coalesce(r.title, '')`),
          revisionIdsWhere(Prisma.sql`${token} <% coalesce(r.subtitle, '')`),
        ]
      : []),
    Prisma.sql`
      SELECT r.id
      FROM article_revisions r
      JOIN categories c ON c.id = r."categoryId" AND c."isActive"
      JOIN category_translations ct ON ct."categoryId" = c.id AND ct.locale = ${locale}
      WHERE ${nameMatch(Prisma.sql`ct.name`)}`,
    Prisma.sql`
      SELECT r.id
      FROM article_revisions r
      WHERE r."topicIds" && COALESCE((
        SELECT array_agg(t.id)
        FROM topics t
        JOIN topic_translations tt ON tt."topicId" = t.id AND tt.locale = ${locale}
        WHERE t."isActive" AND (${nameMatch(Prisma.sql`tt.name`)})
      ), ARRAY[]::uuid[])`,
    Prisma.sql`
      SELECT r.id
      FROM article_revisions r
      WHERE r."tagIds" && COALESCE((
        SELECT array_agg(g.id)
        FROM tags g
        WHERE g."isActive" AND (${nameMatch(Prisma.sql`g.name`)})
      ), ARRAY[]::uuid[])`,
    Prisma.sql`
      SELECT l."publishedRevisionId" AS id
      FROM author_profiles p
      JOIN users u ON u.id = p."userId"
      JOIN articles a ON a."authorId" = p.id
      JOIN article_locales l ON l."articleId" = a.id
      WHERE p.status = 'ACTIVE'
        AND u.status = 'ACTIVE'
        AND l.locale = ${locale}
        AND l."publishedRevisionId" IS NOT NULL
        AND ((${nameMatch(Prisma.sql`p."displayName"`)}) OR (${nameMatch(Prisma.sql`p.username`)}))`,
  ]);
}

function splitFieldCandidateSql(query: string, locale: string): Prisma.Sql | null {
  const tokens = queryTokens(query);
  if (tokens.length < 2) {
    return null;
  }
  return Prisma.sql`
    SELECT id FROM (
      ${Prisma.join(
        tokens.map((token) => Prisma.sql`SELECT id FROM (${tokenCandidateSql(token, locale)}) AS token_hits`),
        ' INTERSECT ',
      )}
    ) AS split_fields`;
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

    const categoryNameMatch = textMatchSql(Prisma.sql`ct.name`, query, aliases, prefixTsQuery, fuzzyTokens);
    const topicNameMatch = textMatchSql(Prisma.sql`tt.name`, query, aliases, prefixTsQuery, fuzzyTokens);
    const tagNameMatch = textMatchSql(Prisma.sql`g.name`, query, aliases, prefixTsQuery, fuzzyTokens);
    const authorNameMatch = textMatchSql(Prisma.sql`p."displayName"`, query, aliases, prefixTsQuery, fuzzyTokens);
    const authorUsernameMatch = textMatchSql(Prisma.sql`p.username`, query, aliases, prefixTsQuery, fuzzyTokens);
    const candidateBranches: Prisma.Sql[] = [
      ...titleSubtitleCandidateSql(query, aliases, prefixTsQuery, fuzzyTokens),
      Prisma.sql`
        SELECT r.id
        FROM article_revisions r
        JOIN categories c ON c.id = r."categoryId" AND c."isActive"
        JOIN category_translations ct ON ct."categoryId" = c.id AND ct.locale = ${locale}
        WHERE ${categoryNameMatch}`,
      Prisma.sql`
        SELECT r.id
        FROM article_revisions r
        WHERE r."topicIds" && COALESCE((
          SELECT array_agg(t.id)
          FROM topics t
          JOIN topic_translations tt ON tt."topicId" = t.id AND tt.locale = ${locale}
          WHERE t."isActive" AND (${topicNameMatch})
        ), ARRAY[]::uuid[])`,
      Prisma.sql`
        SELECT r.id
        FROM article_revisions r
        WHERE r."tagIds" && COALESCE((
          SELECT array_agg(g.id)
          FROM tags g
          WHERE g."isActive" AND (${tagNameMatch})
        ), ARRAY[]::uuid[])`,
      Prisma.sql`
        SELECT l."publishedRevisionId" AS id
        FROM author_profiles p
        JOIN users u ON u.id = p."userId"
        JOIN articles a ON a."authorId" = p.id
        JOIN article_locales l ON l."articleId" = a.id
        WHERE p.status = 'ACTIVE'
          AND u.status = 'ACTIVE'
          AND l.locale = ${locale}
          AND l."publishedRevisionId" IS NOT NULL
          AND ((${authorNameMatch}) OR (${authorUsernameMatch}))`,
    ];
    const splitFields = splitFieldCandidateSql(query, locale);
    if (splitFields) {
      candidateBranches.push(splitFields);
    }

    // Candidate lookup is a UNION of independently indexable predicates. Ranking documents
    // are built only for live rows in that superset.
    const hits = Prisma.sql`
      WITH candidate_revisions AS MATERIALIZED (
        ${unionSelects(candidateBranches)}
      ), candidates AS (
        SELECT DISTINCT l.id
        FROM candidate_revisions cr
        JOIN article_locales l ON l."publishedRevisionId" = cr.id
        JOIN articles a ON a.id = l."articleId"
        JOIN author_profiles p ON p.id = a."authorId"
        JOIN users u ON u.id = p."userId"
        JOIN article_revisions r ON r.id = l."publishedRevisionId"
        WHERE ${liveWhere(locale)}
      ), topic_names AS (
        SELECT cand.id, string_agg(tt.name, ' ') AS names
        FROM candidates cand
        JOIN article_locales l ON l.id = cand.id
        JOIN article_revisions r ON r.id = l."publishedRevisionId"
        JOIN topics t ON t.id = ANY(r."topicIds") AND t."isActive"
        JOIN topic_translations tt ON tt."topicId" = t.id AND tt.locale = ${locale}
        GROUP BY cand.id
      ), tag_names AS (
        SELECT cand.id, string_agg(g.name, ' ') AS names
        FROM candidates cand
        JOIN article_locales l ON l.id = cand.id
        JOIN article_revisions r ON r.id = l."publishedRevisionId"
        JOIN tags g ON g.id = ANY(r."tagIds") AND g."isActive"
        GROUP BY cand.id
      ), docs AS (
        SELECT l.id, l."firstPublishedAt", r.title, r.subtitle,
          concat_ws(' ', r.title, r.subtitle, ct.name, tp.names, tg.names, p."displayName") AS haystack,
          (
            ${TITLE_SUBTITLE_DOC}
          )
            || setweight(to_tsvector('english', concat_ws(' ', ct.name, tp.names, tg.names)), 'C')
            || setweight(to_tsvector('simple', p."displayName"), 'B') AS doc
        FROM candidates cand
        JOIN article_locales l ON l.id = cand.id
        JOIN articles a ON a.id = l."articleId"
        JOIN author_profiles p ON p.id = a."authorId"
        JOIN users u ON u.id = p."userId"
        JOIN article_revisions r ON r.id = l."publishedRevisionId"
        LEFT JOIN categories c ON c.id = r."categoryId" AND c."isActive"
        LEFT JOIN category_translations ct ON ct."categoryId" = c.id AND ct.locale = ${locale}
        LEFT JOIN topic_names tp ON tp.id = cand.id
        LEFT JOIN tag_names tg ON tg.id = cand.id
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

    const [rows, totals, authors] = await this.prisma.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(FUZZY_THRESHOLD)}, true)`;
      // Equal scores fall back to publication date, then the unique row ID, so every row has
      // exactly one position and no page repeats or skips a result.
      const pageRows = await tx.$queryRaw<Array<{ id: string | null; total: number }>>`
        ${hits}
        SELECT page.id, totals.total
        FROM (SELECT count(*)::int AS total FROM hits) totals
        LEFT JOIN LATERAL (
          SELECT id FROM hits
          ORDER BY score DESC, "firstPublishedAt" DESC, id DESC
          LIMIT ${paging.pageSize} OFFSET ${(paging.page - 1) * paging.pageSize}
        ) page ON true`;
      const found = pageRows.flatMap((row) => (row.id ? [{ id: row.id }] : []));
      const counted = [{ total: pageRows[0]?.total ?? 0 }];
      const authorRows =
        paging.page === 1
          ? await tx.$queryRaw<Array<{ id: string; count: number }>>`
            SELECT p.id, count(*)::int AS count
            FROM author_profiles p
            JOIN users u ON u.id = p."userId"
            JOIN articles a ON a."authorId" = p.id
            JOIN article_locales l ON l."articleId" = a.id
            WHERE p.status = 'ACTIVE'
              AND u.status = 'ACTIVE'
              AND a."archivedAt" IS NULL
              AND l.locale = ${locale}
              AND l.slug IS NOT NULL
              AND l."firstPublishedAt" IS NOT NULL
              AND l."publishedAt" IS NOT NULL
              AND l."publishedRevisionId" IS NOT NULL
              AND (
                p."displayName" ILIKE ${pattern}
                OR p.username ILIKE ${pattern}
                OR (${
                  fuzzyTokens.length === 1
                    ? Prisma.sql`${fuzzyTokens[0]} <% p."displayName"`
                    : Prisma.sql`FALSE`
                })
              )
            GROUP BY p.id
            ORDER BY count(*) DESC, p.id
            LIMIT ${SEARCH_AUTHORS}`
          : [];
      return [found, counted, authorRows] as const;
    });
    const [articles, authorSummaries] = await Promise.all([
      this.content.cardsByIds(rows.map((row) => row.id)),
      this.content.authorSummaries(authors),
    ]);
    const total = totals[0]?.total ?? 0;
    // Result availability is based on the complete candidate set, not the current page.
    // Page 2+ omits the author sidecar, so author matches are counted only on page 1.
    const hasResults = total > 0 || authors.length > 0;
    return {
      query,
      articles,
      authors: authorSummaries,
      total,
      searchReceipt: this.demand.issueReceipt(query, hasResults),
    };
  }
}
