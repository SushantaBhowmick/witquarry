import type { PrismaService } from '../../src/database/prisma.service.js';

function isRetryableLockError(error: unknown): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
  const message = error instanceof Error ? error.message : String(error);
  return code === '40P01' || code === 'P2034' || /deadlock detected/i.test(message);
}

/** TRUNCATE needs ACCESS EXCLUSIVE locks; retry confirmed deadlocks instead of failing the suite. */
export async function truncateTables(prisma: PrismaService, sql: string): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await prisma.client.$executeRawUnsafe(sql);
      return;
    } catch (error) {
      lastError = error;
      if (!isRetryableLockError(error) || attempt === 3) {
        throw error;
      }
    }
  }
  throw lastError;
}
