import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@witquarry/database';
import { AppLogger } from '../common/logging.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../auth/audit.service.js';
import type { AuthState } from '../auth/auth-state.js';
import { authError } from '../auth/http.js';
import { toPublicUser, type PublicUser } from '../auth/identity.service.js';
import { RateLimitService } from '../auth/rate-limit.service.js';
import { PUBLIC_MEDIA } from '../public/public-eligibility.js';
import { OBJECT_STORAGE } from '../storage/storage.module.js';
import { StorageUnavailableError, type ObjectStorage } from '../storage/storage.js';
import {
  ImageRejectedError,
  OUTPUT_MIME,
  processImage,
  type ImageProblem,
  type MediaPurpose,
} from './image-processing.js';
import { lockAsset, releaseAsset, type ReleaseOutcome } from './media-lifecycle.js';
import { mediaUrl } from './media-url.js';

export type UploadedFile = { buffer: Buffer; size: number };

/** Per client address per minute; behind the same-origin web proxy this is shared by all readers. */
const PUBLIC_MEDIA_LIMIT = 1200;

export type MediaView = {
  id: string;
  url: string;
  purpose: MediaPurpose;
  width: number;
  height: number;
};

const KEY_PREFIX: Record<MediaPurpose, string> = {
  USER_AVATAR: 'avatars/users',
  AUTHOR_AVATAR: 'avatars/authors',
  CATEGORY_IMAGE: 'categories',
  ARTICLE_COVER: 'articles/covers',
  ARTICLE_IMAGE: 'articles/images',
};

/** Uploads other than personal photos need the permission of the place they will be used. */
const UPLOAD_PERMISSION: Partial<Record<MediaPurpose, string>> = {
  CATEGORY_IMAGE: 'category.manage',
  ARTICLE_COVER: 'article.create',
  ARTICLE_IMAGE: 'article.create',
};

const PROBLEM_STATUS: Record<ImageProblem, number> = {
  FILE_TOO_LARGE: 413,
  IMAGE_UNSUPPORTED: 415,
  IMAGE_MALFORMED: 400,
  IMAGE_ANIMATED: 415,
  IMAGE_TOO_SMALL: 400,
  IMAGE_TOO_LARGE: 400,
};

const PROBLEM_MESSAGE: Record<ImageProblem, string> = {
  FILE_TOO_LARGE: 'The file is larger than the allowed size',
  IMAGE_UNSUPPORTED: 'Use a JPEG, PNG or WebP image',
  IMAGE_MALFORMED: 'The image could not be read',
  IMAGE_ANIMATED: 'Animated images are not supported',
  IMAGE_TOO_SMALL: 'The image is too small',
  IMAGE_TOO_LARGE: 'The image dimensions are too large',
};

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly config: AppConfigService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
    private readonly logger: AppLogger,
  ) {}

  /** Stores a new, unattached asset. Nothing references it until an explicit attach. */
  async upload(
    auth: AuthState,
    purpose: MediaPurpose,
    file: UploadedFile | undefined,
  ): Promise<MediaView> {
    const permission = UPLOAD_PERMISSION[purpose];
    if (permission && !auth.permissions.has(permission)) {
      throw authError(403, 'FORBIDDEN', 'You do not have permission to do that');
    }
    if (!file || file.size === 0) {
      throw authError(400, 'FILE_REQUIRED', 'Choose an image to upload');
    }
    this.rateLimit.consume(
      'media-upload',
      auth.userId,
      this.config.mediaUploadLimit,
      this.config.mediaUploadWindowSeconds,
    );

    let image;
    try {
      image = await processImage(file.buffer, purpose);
    } catch (error) {
      if (error instanceof ImageRejectedError) {
        throw authError(PROBLEM_STATUS[error.problem], error.problem, PROBLEM_MESSAGE[error.problem]);
      }
      throw error;
    }
    await this.assertQuota(auth.userId, image.buffer.length);

    const asset = await this.prisma.client.mediaAsset.create({
      data: {
        ownerId: auth.userId,
        driver: this.storage.driver === 'r2' ? 'R2' : 'LOCAL',
        storageKey: `${KEY_PREFIX[purpose]}/${randomUUID()}.webp`,
        purpose,
        mimeType: image.mimeType,
        originalBytes: file.size,
        bytes: image.buffer.length,
        width: image.width,
        height: image.height,
        status: 'PENDING',
      },
    });
    try {
      await this.storage.put(asset.storageKey, image.buffer, image.mimeType);
    } catch (error) {
      await this.prisma.client.mediaAsset.update({
        where: { id: asset.id },
        data: { status: 'FAILED' },
      });
      this.logStorageFailure('upload', error);
      throw authError(503, 'STORAGE_UNAVAILABLE', 'The upload could not be saved. Try again.');
    }
    await this.prisma.client.mediaAsset.update({
      where: { id: asset.id },
      data: { status: 'READY' },
    });
    return { id: asset.id, url: mediaUrl(asset.id) as string, purpose, width: image.width, height: image.height };
  }

  /**
   * Private read. Owners always; staff only for assets attached where their role
   * already grants visibility. Everything else is indistinguishable from missing.
   */
  async read(auth: AuthState, id: string): Promise<{ body: Buffer; mimeType: string }> {
    const asset = await this.prisma.client.mediaAsset.findUnique({
      where: { id },
      select: {
        ownerId: true,
        purpose: true,
        status: true,
        storageKey: true,
        mimeType: true,
        authorAvatars: { select: { id: true }, take: 1 },
        categoryImages: { select: { id: true }, take: 1 },
        // Only images inside a version that was submitted for review, never other drafts.
        revisionUses: {
          where: { revision: { submissions: { some: {} } } },
          select: { revisionId: true },
          take: 1,
        },
      },
    });
    const allowed =
      asset !== null &&
      asset.status === 'READY' &&
      (asset.ownerId === auth.userId ||
        (asset.authorAvatars.length > 0 &&
          (auth.permissions.has('author.read') || auth.permissions.has('editorial.queue.read'))) ||
        ((asset.categoryImages.length > 0 || asset.purpose === 'CATEGORY_IMAGE') &&
          auth.permissions.has('category.manage')) ||
        (asset.revisionUses.length > 0 && auth.permissions.has('article.review')));
    if (!asset || !allowed) {
      throw notFound();
    }

    let body: Buffer | null;
    try {
      body = await this.storage.get(asset.storageKey);
    } catch (error) {
      this.logStorageFailure('read', error);
      throw authError(503, 'STORAGE_UNAVAILABLE', 'The image is temporarily unavailable');
    }
    if (!body) {
      throw notFound();
    }
    return { body, mimeType: asset.mimeType };
  }

  /**
   * Anonymous read of an image that public content uses right now. Everything else, including
   * assets that were public before an unpublish, looks missing. `etag` lets a reader revalidate
   * without a storage read; the bytes behind an asset ID never change.
   */
  async readPublic(
    id: string,
    clientIp: string,
    etag: string,
  ): Promise<{ notModified: true } | { notModified: false; body: Buffer; mimeType: string }> {
    this.rateLimit.consume('public-media', clientIp, PUBLIC_MEDIA_LIMIT, 60);
    const asset = await this.prisma.client.mediaAsset.findFirst({
      where: { id, ...PUBLIC_MEDIA },
      select: { storageKey: true, mimeType: true },
    });
    // Processing re-encodes every upload, so any other stored type is never served anonymously.
    if (!asset || asset.mimeType !== OUTPUT_MIME) {
      throw notFound();
    }
    if (etag === `"${id}"`) {
      return { notModified: true };
    }
    let body: Buffer | null;
    try {
      body = await this.storage.get(asset.storageKey);
    } catch (error) {
      this.logStorageFailure('public read', error);
      throw authError(503, 'STORAGE_UNAVAILABLE', 'The image is temporarily unavailable');
    }
    if (!body) {
      throw notFound();
    }
    return { notModified: false, body, mimeType: asset.mimeType };
  }

  /**
   * Locks an asset inside the caller's transaction and checks it may be attached:
   * ready, an allowed purpose and, when `ownerId` is set, owned by that user.
   */
  async requireAttachable(
    tx: Prisma.TransactionClient,
    id: string,
    purposes: readonly MediaPurpose[],
    ownerId: string | null,
  ): Promise<void> {
    const asset = await lockAsset(tx, id);
    if (
      !asset ||
      asset.status !== 'READY' ||
      !purposes.includes(asset.purpose as MediaPurpose) ||
      (ownerId !== null && asset.ownerId !== ownerId)
    ) {
      throw authError(400, 'MEDIA_UNAVAILABLE', 'This image is not available. Upload it again.');
    }
  }

  /**
   * Points the account at a new photo (or none). The previous photo stays in place
   * until this commits, then is released unless something else still uses it.
   */
  async setUserAvatar(
    auth: AuthState,
    assetId: string | null,
    requestId?: string | null,
  ): Promise<PublicUser> {
    const previous = await this.prisma.client.$transaction(async (tx) => {
      if (assetId) {
        await this.requireAttachable(tx, assetId, ['USER_AVATAR'], auth.userId);
      }
      const user = await tx.user.findUniqueOrThrow({
        where: { id: auth.userId },
        select: { avatarAssetId: true },
      });
      if (user.avatarAssetId === assetId) {
        return null;
      }
      await tx.user.update({ where: { id: auth.userId }, data: { avatarAssetId: assetId } });
      await this.audit.record(
        {
          action: assetId ? 'auth.avatar.updated' : 'auth.avatar.removed',
          targetType: 'user',
          actorId: auth.userId,
          targetId: auth.userId,
          requestId,
        },
        tx,
      );
      return user.avatarAssetId;
    });
    await this.discard(previous);
    return toPublicUser({ ...auth, avatarAssetId: assetId });
  }

  /**
   * Lets the uploader drop an unattached upload right away instead of waiting for the
   * orphan grace period. Assets still in use are kept; other users' assets look missing.
   */
  async discardOwnUpload(auth: AuthState, id: string): Promise<void> {
    const asset = await this.prisma.client.mediaAsset.findUnique({
      where: { id },
      select: { ownerId: true },
    });
    if (!asset || asset.ownerId !== auth.userId) {
      throw notFound();
    }
    if ((await this.discard(id)) === 'referenced') {
      throw authError(409, 'MEDIA_IN_USE', 'This image is in use and was kept');
    }
  }

  /**
   * Best effort after a reference was dropped. Anything left behind (still
   * referenced elsewhere, or a storage failure) is handled by the cleanup CLI.
   */
  async discard(id: string | null | undefined): Promise<ReleaseOutcome | null> {
    if (!id) {
      return null;
    }
    try {
      const outcome = await releaseAsset(this.prisma.client, this.storage, id);
      if (outcome === 'storage_failed') {
        this.logger.warn('Replaced media was kept for cleanup', { context: 'MediaService' });
      }
      return outcome;
    } catch (error) {
      this.logStorageFailure('discard', error);
      return null;
    }
  }

  private async assertQuota(userId: string, bytes: number): Promise<void> {
    const active = { status: { not: 'DELETING' } } as const;
    const [mine, total] = await Promise.all([
      this.prisma.client.mediaAsset.aggregate({
        where: { ownerId: userId, ...active },
        _sum: { bytes: true },
      }),
      this.prisma.client.mediaAsset.aggregate({ where: active, _sum: { bytes: true } }),
    ]);
    if ((mine._sum.bytes ?? 0) + bytes > this.config.mediaUserQuotaBytes) {
      throw authError(413, 'MEDIA_QUOTA_EXCEEDED', 'You have reached your storage limit');
    }
    if ((total._sum.bytes ?? 0) + bytes > this.config.mediaTotalQuotaBytes) {
      throw authError(503, 'MEDIA_CAPACITY_REACHED', 'Uploads are paused right now. Try again later.');
    }
  }

  private logStorageFailure(operation: string, error: unknown): void {
    this.logger.warn(`Media ${operation} failed`, {
      context: 'MediaService',
      errorName: error instanceof Error ? error.name : 'Error',
      errorCode: error instanceof StorageUnavailableError ? error.reason : undefined,
    });
  }
}

function notFound() {
  return authError(404, 'NOT_FOUND', 'The requested resource was not found');
}
