import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type RequestContextStore = {
  requestId: string;
};

export const requestContext = new AsyncLocalStorage<RequestContextStore>();

export type RequestWithId = Request & {
  requestId?: string;
};

export function resolveRequestId(header: string | undefined): string {
  const candidate = header?.trim();
  if (candidate && REQUEST_ID_PATTERN.test(candidate)) {
    return candidate.toLowerCase();
  }

  return randomUUID();
}

export function readRequestId(request: RequestWithId): string {
  return request.requestId ?? requestContext.getStore()?.requestId ?? 'unknown';
}

export function bindRequestContext(
  request: RequestWithId,
  response: Response,
  next: NextFunction,
): void {
  const requestId = resolveRequestId(request.header('x-request-id'));
  request.requestId = requestId;
  response.setHeader('X-Request-Id', requestId);
  requestContext.run({ requestId }, () => {
    next();
  });
}
