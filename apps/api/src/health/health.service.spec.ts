import { ROLE_KEYS } from '../auth/catalog.js';
import { HealthService } from './health.service.js';
import type { AppLogger } from '../common/logging.js';
import type { PrismaService } from '../database/prisma.service.js';

describe('HealthService', () => {
  it('reports liveness without a database call', () => {
    const query = vi.fn();
    const service = new HealthService(prisma(query), logger());
    expect(service.live()).toEqual({ status: 'ok' });
    expect(query).not.toHaveBeenCalled();
  });

  it('reports readiness when the database answers', async () => {
    const service = new HealthService(
      prisma(vi.fn().mockResolvedValue([{ result: 1 }]), ROLE_KEYS.length),
      logger(),
    );
    await expect(service.isReady()).resolves.toBe(true);
  });

  it('reports not ready without revealing the connection string', async () => {
    const secret = 'local-password';
    const logs = logger();
    const failure = new Error(
      `connect ECONNREFUSED postgresql://app:${secret}@127.0.0.1:55432/witquarry`,
    );
    const service = new HealthService(
      prisma(vi.fn().mockRejectedValue(failure)),
      logs,
    );

    await expect(service.isReady()).resolves.toBe(false);
    expect(JSON.stringify(logs.error.mock.calls)).not.toContain(secret);
    expect(JSON.stringify(logs.error.mock.calls)).not.toContain(
      'postgresql://',
    );
  });
});

function prisma(
  query: ReturnType<typeof vi.fn>,
  roleCount = 0,
): PrismaService {
  return {
    client: {
      $queryRaw: query,
      role: {
        count: vi.fn().mockResolvedValue(roleCount),
      },
    },
  } as unknown as PrismaService;
}

function logger(): AppLogger & { error: ReturnType<typeof vi.fn> } {
  return {
    error: vi.fn(),
  } as unknown as AppLogger & { error: ReturnType<typeof vi.fn> };
}
