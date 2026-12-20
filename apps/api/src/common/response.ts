import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Observable, map } from 'rxjs';

export const RAW_RESPONSE = 'witquarry:raw-response';

/** Skip JSON envelope wrapping for downloads, streams, or other raw bodies. */
export const RawResponse = () => SetMetadata(RAW_RESPONSE, true);

export type ResponseMeta = Record<string, string | number | boolean | null | Record<string, number>>;

export class ResponseEnvelope<T> {
  constructor(
    readonly data: T,
    readonly meta?: ResponseMeta,
  ) {}
}

const PASSTHROUGH_STATUS = new Set([204, 301, 302, 303, 307, 308]);

export function shapeResponse(
  body: unknown,
  statusCode: number,
  raw: boolean,
): unknown {
  if (raw || PASSTHROUGH_STATUS.has(statusCode) || isStream(body)) {
    return body;
  }

  if (body instanceof ResponseEnvelope) {
    return body.meta === undefined
      ? { data: body.data }
      : { data: body.data, meta: body.meta };
  }

  return { data: body ?? null };
}

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    return next.handle().pipe(
      map((body: unknown) => {
        const response = context.switchToHttp().getResponse<{
          statusCode: number;
        }>();
        return shapeResponse(
          body,
          resolveStatusCode(this.reflector, context, response.statusCode),
          shouldBypass(this.reflector, context),
        );
      }),
    );
  }
}

export function resolveStatusCode(
  reflector: Reflector,
  context: ExecutionContext,
  responseStatus: number,
): number {
  const declared = reflector.getAllAndOverride<number>('__httpCode__', [
    context.getHandler(),
    context.getClass(),
  ]);
  return declared ?? responseStatus;
}

export function loggedStatus(
  reflector: Reflector,
  context: ExecutionContext,
  responseStatus: number,
  body: unknown,
): number {
  const redirect = reflector.get<{ statusCode?: number }>('__redirect__', context.getHandler());
  if (redirect !== undefined) {
    if (
      typeof body === 'object' &&
      body !== null &&
      'statusCode' in body &&
      typeof body.statusCode === 'number'
    ) {
      return body.statusCode;
    }
    if (typeof redirect.statusCode === 'number') {
      return redirect.statusCode;
    }
  }

  return resolveStatusCode(reflector, context, responseStatus);
}

function shouldBypass(
  reflector: Reflector,
  context: ExecutionContext,
): boolean {
  const handler = context.getHandler();
  const raw = reflector.getAllAndOverride<boolean>(RAW_RESPONSE, [
    handler,
    context.getClass(),
  ]);
  return (
    raw === true ||
    reflector.get('__redirect__', handler) !== undefined ||
    reflector.get('__sse__', handler) === true
  );
}

function isStream(body: unknown): boolean {
  return (
    typeof body === 'object' &&
    body !== null &&
    'pipe' in body &&
    typeof body.pipe === 'function'
  );
}
