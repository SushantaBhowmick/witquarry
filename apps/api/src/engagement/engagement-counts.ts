import type { Prisma, PrismaClient } from '@witquarry/database';

/**
 * Public engagement counts are computed from the relationship rows on every read; there are no
 * stored counters to drift. Only accounts that are currently ACTIVE count, so reactions and
 * follows from suspended or deleted accounts drop out of public numbers without being deleted.
 */
export const COUNTED_ACCOUNT = { status: 'ACTIVE' } as const satisfies Prisma.UserWhereInput;

export type ReactionCounts = { likes: number; dislikes: number };

export async function reactionCounts(prisma: PrismaClient, articleIds: string[]): Promise<Map<string, ReactionCounts>> {
  const counts = new Map(articleIds.map((id) => [id, { likes: 0, dislikes: 0 }]));
  if (articleIds.length === 0) return counts;
  const groups = await prisma.articleReaction.groupBy({
    by: ['articleId', 'type'],
    where: { articleId: { in: articleIds }, user: COUNTED_ACCOUNT },
    _count: { _all: true },
  });
  for (const group of groups) {
    const entry = counts.get(group.articleId);
    if (!entry) continue;
    if (group.type === 'LIKE') entry.likes = group._count._all;
    else entry.dislikes = group._count._all;
  }
  return counts;
}

export async function followerCounts(prisma: PrismaClient, authorIds: string[]): Promise<Map<string, number>> {
  const counts = new Map(authorIds.map((id) => [id, 0]));
  if (authorIds.length === 0) return counts;
  const groups = await prisma.authorFollow.groupBy({
    by: ['authorId'],
    where: { authorId: { in: authorIds }, follower: COUNTED_ACCOUNT },
    _count: { _all: true },
  });
  for (const group of groups) counts.set(group.authorId, group._count._all);
  return counts;
}
