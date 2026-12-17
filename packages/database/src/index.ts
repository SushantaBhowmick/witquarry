import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

const DEFAULT_CONNECTION_TIMEOUT_MS = 5_000;
const DEFAULT_QUERY_TIMEOUT_MS = 5_000;
const DEFAULT_POOL_SIZE = 10;

export type PrismaPoolOptions = {
  connectionTimeoutMillis?: number;
  queryTimeoutMillis?: number;
  maxConnections?: number;
};

export function createPrismaClient(
  databaseUrl: string,
  options: PrismaPoolOptions = {},
): PrismaClient {
  const queryTimeoutMs =
    options.queryTimeoutMillis ?? DEFAULT_QUERY_TIMEOUT_MS;

  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    connectionTimeoutMillis:
      options.connectionTimeoutMillis ?? DEFAULT_CONNECTION_TIMEOUT_MS,
    query_timeout: queryTimeoutMs,
    statement_timeout: queryTimeoutMs,
    max: options.maxConnections ?? DEFAULT_POOL_SIZE,
    idleTimeoutMillis: 30_000,
    application_name: 'witquarry',
  });

  return new PrismaClient({ adapter });
}

export {
  PrismaClient,
  Prisma,
} from './generated/prisma/client.js';