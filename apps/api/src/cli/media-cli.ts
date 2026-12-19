import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@witquarry/database';
import { validateEnv, type AppEnv } from '../config/env.js';
import { findOrphans, releaseAsset, type ReleaseOutcome } from '../media/media-lifecycle.js';
import { createStorage, StorageUnavailableError, type ObjectStorage } from '../storage/storage.js';

const command = process.argv[2];
const apply = process.argv.includes('--apply');

const env = loadEnv();
const storage = createStorage(env);

try {
  if (command === 'verify-storage') {
    await verifyStorage(storage);
  } else if (command === 'cleanup') {
    await cleanup(storage, apply);
  } else {
    fail('Usage: media-cli.js <verify-storage|cleanup> [--apply]');
  }
} catch (error) {
  fail(error instanceof StorageUnavailableError ? `Storage error: ${error.reason}` : 'Command failed');
}

/** Writes, reads back and deletes one isolated object. Touches nothing else. */
async function verifyStorage(target: ObjectStorage): Promise<void> {
  const key = `verification/${randomUUID()}.txt`;
  const body = Buffer.from(`witquarry storage check ${new Date().toISOString()}`);
  console.log(`Checking the ${target.driver} storage driver with one temporary object.`);

  await step('upload', () => target.put(key, body, 'text/plain'));
  try {
    await step('exists', async () => {
      if (!(await target.exists(key))) {
        throw new Error('The uploaded object was not found');
      }
    });
    await step('read', async () => {
      const read = await target.get(key);
      if (!read?.equals(body)) {
        throw new Error('The object read back did not match');
      }
    });
  } finally {
    await step('delete', async () => {
      await target.delete(key);
      if (await target.exists(key)) {
        throw new Error('The object still exists after delete');
      }
    });
  }
  console.log('Storage verified: upload, read and delete all succeeded.');
}

async function step(name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
    console.log(`  ok  ${name}`);
  } catch (error) {
    const detail =
      error instanceof StorageUnavailableError ? error.reason : error instanceof Error ? error.message : 'Error';
    console.error(`  failed  ${name} (${detail})`);
    throw error;
  }
}

/**
 * Lists unattached assets older than MEDIA_ORPHAN_GRACE_HOURS (dry run by default).
 * With --apply, each one is rechecked for references under a row lock before deletion.
 */
async function cleanup(target: ObjectStorage, execute: boolean): Promise<void> {
  const prisma = createPrismaClient(env.databaseUrl);
  try {
    const cutoff = new Date(Date.now() - env.mediaOrphanGraceHours * 60 * 60 * 1000);
    const orphans = await findOrphans(prisma, cutoff);
    const groups = new Map<string, { count: number; bytes: number }>();
    for (const orphan of orphans) {
      const label = `${orphan.purpose} ${orphan.status}`;
      const group = groups.get(label) ?? { count: 0, bytes: 0 };
      group.count += 1;
      group.bytes += orphan.bytes;
      groups.set(label, group);
    }

    console.log(
      `${orphans.length} unattached asset(s) older than ${env.mediaOrphanGraceHours}h (${target.driver} storage).`,
    );
    for (const [label, group] of groups) {
      console.log(`  ${label}: ${group.count} (${formatBytes(group.bytes)})`);
    }
    if (!execute) {
      console.log('Dry run: nothing was deleted. Re-run with --apply to delete these assets.');
      return;
    }

    const results: Record<ReleaseOutcome, number> = {
      deleted: 0,
      referenced: 0,
      missing: 0,
      storage_failed: 0,
    };
    for (const orphan of orphans) {
      results[await releaseAsset(prisma, target, orphan.id)] += 1;
    }
    console.log(
      `Deleted ${results.deleted}; kept ${results.referenced} now in use; ` +
        `${results.missing} already gone; ${results.storage_failed} failed and will be retried next run.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

/** Validation messages name the setting that is wrong, never its value. */
function loadEnv(): AppEnv {
  try {
    return validateEnv(process.env);
  } catch (error) {
    fail(error instanceof Error ? error.message : 'Invalid environment configuration');
  }
}

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
