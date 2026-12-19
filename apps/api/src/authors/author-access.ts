import type { Prisma } from '@witquarry/database';
import { authError } from '../auth/http.js';
import { mediaUrl } from '../media/media-url.js';
import { toTopicView, type TopicView } from '../topics/topic.service.js';

/** Serializes author state changes for one user across concurrent requests. */
export async function lockAuthor(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(18420012, hashtext(${userId}))`;
}

export async function grantAuthorRole(
  tx: Prisma.TransactionClient,
  userId: string,
  grantorId: string | null,
): Promise<void> {
  const role = await tx.role.findUnique({ where: { key: 'AUTHOR' } });
  if (!role) {
    throw authError(503, 'SERVICE_UNAVAILABLE', 'Authorization catalog is not ready');
  }
  const active = await tx.userRole.findFirst({
    where: { userId, roleId: role.id, revokedAt: null, scopeType: null, scopeId: null },
  });
  if (!active) {
    await tx.userRole.create({ data: { userId, roleId: role.id, grantorId } });
  }
}

export async function revokeAuthorRole(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await tx.userRole.updateMany({
    where: { userId, revokedAt: null, scopeType: null, scopeId: null, role: { key: 'AUTHOR' } },
    data: { revokedAt: new Date() },
  });
}

export const AUTHOR_WITH_INTERESTS = {
  interests: {
    where: { topic: { isActive: true } },
    include: { topic: { include: { translations: true } } },
    orderBy: [{ topic: { displayOrder: 'asc' } }, { topic: { slug: 'asc' } }],
  },
} as const satisfies Prisma.AuthorProfileInclude;

type AuthorRow = Prisma.AuthorProfileGetPayload<{ include: typeof AUTHOR_WITH_INTERESTS }>;

export const AUTHOR_STATUSES = ['DRAFT_ONLY', 'ACTIVE', 'SUSPENDED', 'INACTIVE'] as const;
export type AuthorStatus = (typeof AUTHOR_STATUSES)[number];

/** Public-safe author fields. Never includes date of birth or account identity data. */
export type AuthorView = {
  id: string;
  displayName: string;
  username: string;
  bio: string | null;
  avatarUrl: string | null;
  status: AuthorStatus;
  onboardedAt: Date;
  updatedAt: Date;
  interests: TopicView[];
};

export function toAuthorView(author: AuthorRow, locale: string): AuthorView {
  return {
    id: author.id,
    displayName: author.displayName,
    username: author.username,
    bio: author.bio,
    avatarUrl: mediaUrl(author.avatarAssetId),
    status: author.status,
    onboardedAt: author.onboardedAt,
    updatedAt: author.updatedAt,
    interests: author.interests.map((item) => toTopicView(item.topic, locale)),
  };
}

/** Replaces active writing topics; references to disabled topics are preserved. */
export async function replaceAuthorInterests(
  tx: Prisma.TransactionClient,
  authorId: string,
  ids: string[],
): Promise<void> {
  await tx.authorInterest.deleteMany({
    where: { authorId, topicId: { notIn: ids }, topic: { isActive: true } },
  });
  await tx.authorInterest.createMany({
    data: ids.map((topicId) => ({ authorId, topicId })),
    skipDuplicates: true,
  });
}
