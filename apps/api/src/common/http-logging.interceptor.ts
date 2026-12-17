import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Observable, catchError, tap, throwError } from 'rxjs';
import type { Request } from 'express';
import { mapException } from './api-exception.filter.js';
import { AppLogger } from './logging.js';
import { readRequestId, type RequestWithId } from './request-context.js';
import { loggedStatus } from './response.js';

@Injectable()
export class HttpLoggingInterceptor implements NestInterceptor {
  constructor(
    private readonly logger: AppLogger,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<RequestWithId>();
    const started = Date.now();

    return next.handle().pipe(
      tap((body: unknown) => {
        const response = context.switchToHttp().getResponse<{
          statusCode: number;
        }>();
        this.logger.request({
          requestId: readRequestId(request),
          method: request.method,
          route: safeRoute(request),
          status: loggedStatus(
            this.reflector,
            context,
            response.statusCode,
            body,
          ),
          durationMs: Date.now() - started,
        });
      }),
      catchError((error: unknown) => {
        const mapped = mapException(error);
        const status =
          error instanceof HttpException ? error.getStatus() : mapped.status;
        this.logger.request({
          requestId: readRequestId(request),
          method: request.method,
          route: safeRoute(request),
          status,
          durationMs: Date.now() - started,
          errorCode: mapped.code,
        });
        return throwError(() => error);
      }),
    );
  }
}

export function safeRoute(request: Request): string {
  const routePath = request.route?.path;
  if (typeof routePath === 'string' && routePath.length > 0) {
    return `${request.baseUrl ?? ''}${routePath}`.slice(0, 200);
  }

  const path = request.path || request.originalUrl?.split('?')[0] || '';
  return path.slice(0, 200);
}
