import { Prisma } from '@witquarry/database';

/**
 * The single definition of what anonymous readers may see. Every public read (lists, detail,
 * search, counts, related, sitemap, media) goes through these filters.
 *
 * - An author is public while both the author profile and the account are ACTIVE. DRAFT_ONLY,
 *   SUSPENDED and INACTIVE profiles, and suspended or deleted accounts, are never public.
 * - An article locale is live while it points at a published revision, has a slug, is not
 *   archived and belongs to a public author. Unpublishing clears the pointer, so it drops out.
 * - Content always comes from the published revision, never from the draft workspace.
 * - Inactive categories, topics and tags are hidden from navigation and from article metadata,
 *   but never unpublish an article on their own.
 */
export const PUBLIC_AUTHOR = {
  status: 'ACTIVE',
  user: { status: 'ACTIVE' },
} as const satisfies Prisma.AuthorProfileWhereInput;

export const LIVE_ARTICLE = {
  publishedRevisionId: { not: null },
  slug: { not: null },
  firstPublishedAt: { not: null },
  publishedAt: { not: null },
  article: { archivedAt: null, author: PUBLIC_AUTHOR },
} as const satisfies Prisma.ArticleLocaleWhereInput;

/**
 * The same rule for raw queries. Use with {@link LIVE_FROM}, which binds the aliases
 * l (article_locales), a (articles), p (author_profiles), u (users) and r (the published revision).
 */
export const LIVE_FROM = Prisma.sql`
  article_locales l
  JOIN articles a ON a.id = l."articleId"
  JOIN author_profiles p ON p.id = a."authorId"
  JOIN users u ON u.id = p."userId"
  JOIN article_revisions r ON r.id = l."publishedRevisionId"`;

export function liveWhere(locale: string): Prisma.Sql {
  return Prisma.sql`l.locale = ${locale}
    AND l.slug IS NOT NULL
    AND l."firstPublishedAt" IS NOT NULL
    AND l."publishedAt" IS NOT NULL
    AND a."archivedAt" IS NULL
    AND p.status = 'ACTIVE'
    AND u.status = 'ACTIVE'`;
}

/**
 * An image is public only while something public currently uses it: the live revision of a
 * public article (cover or inline), a public author's profile photo, or an active category.
 * Its purpose, its owner's status, drafts and older revisions never make it public, and the
 * account photo (User.avatarAssetId) is not a public reference at all.
 */
export const PUBLIC_MEDIA = {
  status: 'READY',
  OR: [
    { revisionUses: { some: { revision: { publishedLocale: { is: LIVE_ARTICLE } } } } },
    { revisionCovers: { some: { publishedLocale: { is: LIVE_ARTICLE } } } },
    { authorAvatars: { some: PUBLIC_AUTHOR } },
    { categoryImages: { some: { isActive: true } } },
  ],
} as const satisfies Prisma.MediaAssetWhereInput;

/** Newest first by first publication, so later updates never reshuffle the reading order. */
export const LIVE_ORDER = [
  { firstPublishedAt: 'desc' },
  { id: 'desc' },
] as const satisfies Prisma.ArticleLocaleOrderByWithRelationInput[];
