import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const NODE_ENVIRONMENTS = ['development', 'test', 'production'] as const;
export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;

export type NodeEnvironment = (typeof NODE_ENVIRONMENTS)[number];
export type LogLevel = (typeof LOG_LEVELS)[number];

export type AppEnv = {
  nodeEnv: NodeEnvironment;
  port: number;
  webOrigin: string;
  databaseUrl: string;
  logLevel: LogLevel;
};

export function findRepoRoot(
  start = path.dirname(fileURLToPath(import.meta.url)),
): string {
  let current = start;

  while (!existsSync(path.join(current, 'pnpm-workspace.yaml'))) {
    const parent = path.dirname(current);
    if (parent === current) {
      throw new Error(
        'Could not locate the repository root. Expected pnpm-workspace.yaml above the API.',
      );
    }
    current = parent;
  }

  return current;
}

export function validateEnv(source: Record<string, unknown>): AppEnv {
  const errors: string[] = [];
  const nodeEnv = readNodeEnv(source.NODE_ENV, errors);
  const port = readPort(source.PORT, errors);
  const webOrigin = readWebOrigin(source.WEB_ORIGIN, nodeEnv, errors);
  const databaseUrl = readDatabaseUrl(source.DATABASE_URL, errors);
  const logLevel = readLogLevel(source.LOG_LEVEL, nodeEnv, errors);

  if (errors.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n- ${errors.join('\n- ')}`,
    );
  }

  return { nodeEnv, port, webOrigin, databaseUrl, logLevel };
}

function readNodeEnv(value: unknown, errors: string[]): NodeEnvironment {
  if (value === undefined || value === '') {
    return 'development';
  }

  if (isNodeEnvironment(value)) {
    return value;
  }

  errors.push('NODE_ENV must be development, test, or production');
  return 'development';
}

function readPort(value: unknown, errors: string[]): number {
  if (value === undefined || value === '') {
    return 4000;
  }

  const port = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT must be an integer from 1 to 65535');
    return 4000;
  }

  return port;
}

function readWebOrigin(
  value: unknown,
  nodeEnv: NodeEnvironment,
  errors: string[],
): string {
  if (value === undefined || value === '') {
    if (nodeEnv === 'production') {
      errors.push('WEB_ORIGIN is required in production');
    }
    return 'http://localhost:3000';
  }

  if (typeof value !== 'string' || value.includes('*')) {
    errors.push('WEB_ORIGIN must be one explicit http(s) origin');
    return 'http://localhost:3000';
  }

  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      errors.push('WEB_ORIGIN must use http or https');
    }
    if (url.username || url.password) {
      errors.push('WEB_ORIGIN must not include credentials');
    }
    if (url.pathname !== '/' || url.search || url.hash) {
      errors.push(
        'WEB_ORIGIN must be an origin without a path, query, or hash',
      );
    }
    return url.origin;
  } catch {
    errors.push('WEB_ORIGIN must be a valid origin');
    return 'http://localhost:3000';
  }
}

function readDatabaseUrl(value: unknown, errors: string[]): string {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push('DATABASE_URL is required');
    return '';
  }

  const databaseUrl = value.trim();
  if (/\s/.test(databaseUrl) || !/^postgres(ql)?:\/\//.test(databaseUrl)) {
    errors.push('DATABASE_URL must be a PostgreSQL connection URL');
    return '';
  }

  return databaseUrl;
}

function readLogLevel(
  value: unknown,
  nodeEnv: NodeEnvironment,
  errors: string[],
): LogLevel {
  if (value === undefined || value === '') {
    return nodeEnv === 'development' ? 'debug' : 'info';
  }

  if (isLogLevel(value)) {
    return value;
  }

  errors.push('LOG_LEVEL must be debug, info, warn, or error');
  return 'info';
}

function isNodeEnvironment(value: unknown): value is NodeEnvironment {
  return (
    typeof value === 'string' &&
    NODE_ENVIRONMENTS.some((environment) => environment === value)
  );
}

function isLogLevel(value: unknown): value is LogLevel {
  return (
    typeof value === 'string' && LOG_LEVELS.some((level) => level === value)
  );
}
