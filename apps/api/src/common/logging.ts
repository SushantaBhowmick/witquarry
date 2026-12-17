import { Injectable } from '@nestjs/common';
import type { LoggerService } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import type { LogLevel, NodeEnvironment } from '../config/env.js';
import { redact } from './redact.js';

export const SERVICE_NAME = 'witquarry-api';

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export type LogFields = {
  requestId?: string;
  method?: string;
  route?: string;
  status?: number;
  durationMs?: number;
  errorCode?: string;
  errorName?: string;
  prismaCode?: string;
  context?: string;
  stack?: string;
};

type LogEntry = LogFields & {
  timestamp: string;
  level: LogLevel;
  service: typeof SERVICE_NAME;
  environment: NodeEnvironment;
  message: string;
};

@Injectable()
export class AppLogger implements LoggerService {
  constructor(private readonly config: AppConfigService) {}

  log(message: unknown, ...rest: unknown[]): void {
    this.write('info', message, rest);
  }

  error(message: unknown, ...rest: unknown[]): void {
    this.write('error', message, rest);
  }

  warn(message: unknown, ...rest: unknown[]): void {
    this.write('warn', message, rest);
  }

  debug(message: unknown, ...rest: unknown[]): void {
    this.write('debug', message, rest);
  }

  verbose(message: unknown, ...rest: unknown[]): void {
    this.write('debug', message, rest);
  }

  fatal(message: unknown, ...rest: unknown[]): void {
    this.write('error', message, rest);
  }

  request(
    fields: Required<
      Pick<LogFields, 'method' | 'route' | 'status' | 'durationMs'>
    > &
      LogFields,
  ): void {
    const level = fields.status >= 500 ? 'error' : 'info';
    this.write(level, 'http_request', [fields]);
  }

  private write(level: LogLevel, message: unknown, rest: unknown[]): void {
    if (LEVEL_RANK[level] < LEVEL_RANK[this.config.logLevel]) {
      return;
    }

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      service: SERVICE_NAME,
      environment: this.config.nodeEnv,
      message: publicMessage(message),
      ...fieldsFrom(rest),
    };
    const line = formatLogEntry(entry, this.config.nodeEnv);
    process.stdout.write(`${line}\n`);
  }
}

export function formatLogEntry(
  entry: LogEntry,
  environment: NodeEnvironment,
): string {
  const safe = redact(entry) as LogEntry;
  if (environment === 'production') {
    return JSON.stringify(safe);
  }

  const details = (
    [
      'requestId',
      'method',
      'route',
      'status',
      'durationMs',
      'errorCode',
      'errorName',
      'prismaCode',
      'context',
    ] as const
  )
    .filter((key) => safe[key] !== undefined)
    .map((key) => `${key}=${String(safe[key])}`)
    .join(' ');

  const head = `${safe.timestamp} ${safe.level.toUpperCase()} ${safe.service} env=${safe.environment} ${safe.message}`;
  const text = details ? `${head} ${details}` : head;
  return safe.stack ? `${text}\n${safe.stack}` : text;
}

function publicMessage(message: unknown): string {
  if (typeof message === 'string') {
    return message;
  }

  if (message instanceof Error) {
    return message.name;
  }

  return 'log';
}

function fieldsFrom(rest: unknown[]): LogFields {
  const fields: LogFields = {};

  for (const item of rest) {
    if (typeof item === 'string') {
      if (item.includes('\n')) {
        fields.stack = item;
      } else if (!fields.context) {
        fields.context = item;
      }
      continue;
    }

    if (item instanceof Error) {
      fields.errorName = item.name;
      continue;
    }

    if (item && typeof item === 'object' && !Array.isArray(item)) {
      Object.assign(fields, item);
    }
  }

  return fields;
}
