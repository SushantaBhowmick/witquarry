import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { findRepoRoot, type AppEnv, type R2Settings, type StorageDriverName } from '../config/env.js';

/** Generated keys only: lowercase segments, one extension, no dots or traversal. */
const KEY_PATTERN = /^[a-z0-9-]+(?:\/[a-z0-9-]+)*\.[a-z0-9]{2,5}$/;
const KEY_MAX = 200;

export interface ObjectStorage {
  readonly driver: StorageDriverName;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  /** Returns null when the object does not exist. */
  get(key: string): Promise<Buffer | null>;
  /** Succeeds when the object is already gone. */
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

/**
 * Raised for any backend failure. `reason` is the backend error name only
 * (e.g. NoSuchBucket); messages, keys and credentials are never kept.
 */
export class StorageUnavailableError extends Error {
  readonly reason: string;

  constructor(cause?: unknown) {
    super('Object storage is unavailable');
    this.name = 'StorageUnavailableError';
    this.reason = cause instanceof Error && /^[A-Za-z]{1,64}$/.test(cause.name) ? cause.name : 'Error';
  }
}

export function assertStorageKey(key: string): void {
  if (key.length > KEY_MAX || !KEY_PATTERN.test(key)) {
    throw new Error('Invalid storage key');
  }
}

export function localStorageRoot(nodeEnv: AppEnv['nodeEnv']): string {
  return path.join(findRepoRoot(), 'apps', 'api', 'tmp', 'storage', nodeEnv);
}

export function createStorage(env: Pick<AppEnv, 'nodeEnv' | 'storageDriver' | 'r2'>): ObjectStorage {
  if (env.storageDriver === 'r2') {
    if (!env.r2) {
      throw new Error('R2 storage is not configured');
    }
    return new R2Storage(env.r2);
  }
  return new LocalStorage(localStorageRoot(env.nodeEnv));
}

/** Development storage under apps/api/tmp (gitignored, never served statically). */
export class LocalStorage implements ObjectStorage {
  readonly driver = 'local' as const;

  constructor(private readonly root: string) {}

  async put(key: string, body: Buffer, _contentType: string): Promise<void> {
    const file = this.resolve(key);
    await guard(async () => {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, body, { flag: 'wx' });
    });
  }

  async get(key: string): Promise<Buffer | null> {
    const file = this.resolve(key);
    try {
      return await readFile(file);
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }
      throw new StorageUnavailableError(error);
    }
  }

  async delete(key: string): Promise<void> {
    const file = this.resolve(key);
    await guard(() => rm(file, { force: true }));
  }

  async exists(key: string): Promise<boolean> {
    const file = this.resolve(key);
    try {
      return (await stat(file)).isFile();
    } catch (error) {
      if (isNotFound(error)) {
        return false;
      }
      throw new StorageUnavailableError(error);
    }
  }

  private resolve(key: string): string {
    assertStorageKey(key);
    const root = path.resolve(this.root);
    const file = path.resolve(root, ...key.split('/'));
    if (!file.startsWith(root + path.sep)) {
      throw new Error('Invalid storage key');
    }
    return file;
  }
}

/** Private Cloudflare R2 bucket over the S3 API. Objects are never public. */
export class R2Storage implements ObjectStorage {
  readonly driver = 'r2' as const;
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(settings: R2Settings) {
    this.bucket = settings.bucket;
    this.client = new S3Client({
      region: settings.region,
      endpoint: settings.endpoint,
      credentials: {
        accessKeyId: settings.accessKeyId,
        secretAccessKey: settings.secretAccessKey,
      },
      maxAttempts: 3,
    });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    assertStorageKey(key);
    await guard(() =>
      this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          ContentLength: body.length,
        }),
      ),
    );
  }

  async get(key: string): Promise<Buffer | null> {
    assertStorageKey(key);
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      if (!result.Body) {
        return null;
      }
      return Buffer.from(await result.Body.transformToByteArray());
    } catch (error) {
      if (isMissingObject(error)) {
        return null;
      }
      throw new StorageUnavailableError(error);
    }
  }

  async delete(key: string): Promise<void> {
    assertStorageKey(key);
    await guard(() =>
      this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key })),
    );
  }

  async exists(key: string): Promise<boolean> {
    assertStorageKey(key);
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch (error) {
      if (isMissingObject(error)) {
        return false;
      }
      throw new StorageUnavailableError(error);
    }
  }
}

async function guard(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (error) {
    throw new StorageUnavailableError(error);
  }
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function isMissingObject(error: unknown): boolean {
  return (
    error instanceof S3ServiceException &&
    (error.name === 'NoSuchKey' || error.name === 'NotFound' || error.$metadata.httpStatusCode === 404)
  );
}
