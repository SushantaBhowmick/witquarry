import type { Prisma, PrismaClient } from '@witquarry/database';
import type { DbClient } from '../auth/catalog.js';
import type { ObjectStorage } from '../storage/storage.js';

export type ReleaseOutcome = 'deleted' | 'referenced' | 'missing' | 'storage_failed';

type LockedAsset = { id: string; storageKey: string };

export type LockedRow = {
  id: string;
  ownerId: string | null;
  purpose: string;
  status: string;
  storageKey: string;
};

/** Row lock shared by attach and release so a reference cannot appear mid-delete. */
export async function lockAsset(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<LockedRow | null> {
  const rows = await tx.$queryRaw<LockedRow[]>`
    SELECT id::text, "ownerId"::text AS "ownerId", purpose::text AS purpose,
           status::text AS status, "storageKey"
    FROM media_assets WHERE id = ${id}::uuid FOR UPDATE`;
  return rows[0] ?? null;
}

/** Every place that may point at an asset: profiles, categories, article drafts and revisions. */
export async function countReferences(db: DbClient, id: string): Promise<number> {
  // Sequential: releaseAsset counts references on a transaction client.
  const counts = [
    await db.user.count({ where: { avatarAssetId: id } }),
    await db.authorProfile.count({ where: { avatarAssetId: id } }),
    await db.category.count({ where: { imageAssetId: id } }),
    await db.articleDraftMedia.count({ where: { assetId: id } }),
    await db.articleRevisionMedia.count({ where: { assetId: id } }),
    await db.draftWorkspace.count({ where: { coverAssetId: id } }),
    await db.articleRevision.count({ where: { coverAssetId: id } }),
  ];
  return counts.reduce((sum, count) => sum + count, 0);
}

/**
 * Deletes an asset only when nothing references it. Retry-safe: the row is marked
 * DELETING before the object is removed, and is dropped only after storage confirms.
 */
export async function releaseAsset(
  db: PrismaClient,
  storage: ObjectStorage,
  id: string,
): Promise<ReleaseOutcome> {
  const target = await db.$transaction(async (tx): Promise<LockedAsset | 'missing' | 'referenced'> => {
    const asset = await lockAsset(tx, id);
    if (!asset) {
      return 'missing';
    }
    if ((await countReferences(tx, id)) > 0) {
      return 'referenced';
    }
    if (asset.status !== 'DELETING') {
      await tx.mediaAsset.update({ where: { id }, data: { status: 'DELETING' } });
    }
    return { id: asset.id, storageKey: asset.storageKey };
  });
  if (typeof target === 'string') {
    return target;
  }

  try {
    await storage.delete(target.storageKey);
  } catch {
    return 'storage_failed';
  }
  await db.mediaAsset.deleteMany({ where: { id: target.id, status: 'DELETING' } });
  return 'deleted';
}

/** Unreferenced assets past the grace period, plus any left mid-delete. */
export async function findOrphans(
  db: DbClient,
  cutoff: Date,
): Promise<Array<{ id: string; purpose: string; status: string; bytes: number }>> {
  return db.mediaAsset.findMany({
    where: {
      userAvatars: { none: {} },
      authorAvatars: { none: {} },
      categoryImages: { none: {} },
      draftUses: { none: {} },
      revisionUses: { none: {} },
      draftCovers: { none: {} },
      revisionCovers: { none: {} },
      OR: [{ status: 'DELETING' }, { updatedAt: { lt: cutoff } }],
    },
    select: { id: true, purpose: true, status: true, bytes: true },
    orderBy: { updatedAt: 'asc' },
  });
}
