import { mkdir, rm } from 'node:fs/promises';
import { localStorageRoot } from '../../src/storage/storage.js';

export async function ensureTestStorage(): Promise<void> {
  await mkdir(localStorageRoot('test'), { recursive: true });
}

/** Wipe and recreate the isolated test storage root so later readdir calls cannot hit ENOENT. */
export async function resetTestStorage(): Promise<void> {
  const root = localStorageRoot('test');
  await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 25 });
  await mkdir(root, { recursive: true });
}
