import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { AppLogger } from './logging.js';
import { readRequestId, type RequestWithId } from './request-context.js';
import type { FieldError } from './validation.js';

type ErrorBody = {
  code: string;
  message: string;
  requestId: string;
  fields?: FieldError[];
};

type MappedError = {
  status: number;
  code: string;
  message: string;
  fields?: FieldError[];
};

const STATUS_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'RATE_LIMITED',
  503: 'SERVICE_UNAVAILABLE',
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: AppLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    if (response.headersSent) {
      return;
    }

    const request = http.getRequest<RequestWithId>();
    const requestId = readRequestId(request);
    const mapped = mapException(exception);

    if (!(exception instanceof HttpException) && mapped.status >= 500) {
      this.logger.error('Unhandled exception', {
        requestId,
        errorCode: mapped.code,
        errorName: exception instanceof Error ? exception.name : 'UnknownError',
        prismaCode: readPrismaCode(exception),
      });
    }

    const body: { error: ErrorBody } = {
      error: {
        code: mapped.code,
        message: mapped.message,
        requestId,
        ...(mapped.fields ? { fields: mapped.fields } : {}),
      },
    };

    response.status(mapped.status).json(body);
  }
}

export function mapException(exception: unknown): MappedError {
  if (exception instanceof HttpException) {
    return mapHttpException(exception);
  }

  const prisma = classifyPrisma(exception);
  if (prisma) {
    return prisma;
  }

  const status = readStatus(exception);
  if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
    return {
      status,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request body is too large',
    };
  }

  if (status === HttpStatus.BAD_REQUEST && isParserError(exception)) {
    return {
      status,
      code: 'BAD_REQUEST',
      message: 'Request body could not be read',
    };
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred',
  };
}

function mapHttpException(exception: HttpException): MappedError {
  const status = exception.getStatus();
  const raw = exception.getResponse();

  if (isRecord(raw) && typeof raw.code === 'string') {
    return {
      status,
      code: raw.code,
      message:
        typeof raw.message === 'string'
          ? raw.message
          : publicStatusMessage(status),
      fields: Array.isArray(raw.fields)
        ? (raw.fields as FieldError[])
        : undefined,
    };
  }

  return {
    status,
    code: STATUS_CODES[status] ?? 'HTTP_ERROR',
    message: publicHttpMessage(raw, status),
  };
}

function classifyPrisma(exception: unknown): MappedError | undefined {
  const name = readName(exception);
  const code = readPrismaCode(exception);

  if (
    name === 'PrismaClientInitializationError' ||
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P1017'
  ) {
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Service unavailable',
    };
  }

  if (name !== 'PrismaClientKnownRequestError' || !code) {
    if (
      name === 'PrismaClientUnknownRequestError' ||
      name === 'PrismaClientRustPanicError' ||
      name === 'PrismaClientValidationError'
    ) {
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
      };
    }
    return undefined;
  }

  if (code === 'P2002' || code === 'P2003') {
    return {
      status: HttpStatus.CONFLICT,
      code: 'CONFLICT',
      message: 'The request conflicts with existing data',
    };
  }

  if (code === 'P2025') {
    return {
      status: HttpStatus.NOT_FOUND,
      code: 'NOT_FOUND',
      message: 'The requested resource was not found',
    };
  }

  if (code === 'P2000') {
    return {
      status: HttpStatus.BAD_REQUEST,
      code: 'BAD_REQUEST',
      message: 'The request could not be processed',
    };
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred',
  };
}

function publicHttpMessage(raw: unknown, status: number): string {
  if (status >= 500) {
    return 'An unexpected error occurred';
  }

  if (typeof raw === 'string') {
    return sanitizePublicMessage(raw, status);
  }

  if (isRecord(raw) && typeof raw.message === 'string') {
    return sanitizePublicMessage(raw.message, status);
  }

  if (isRecord(raw) && Array.isArray(raw.message)) {
    return 'Request validation failed';
  }

  return publicStatusMessage(status);
}

function sanitizePublicMessage(message: string, status: number): string {
  if (
    message.length > 200 ||
    /[\r\n]/.test(message) ||
    /postgres(ql)?:\/\//i.test(message) ||
    /password|token|secret|authorization/i.test(message)
  ) {
    return publicStatusMessage(status);
  }

  return message;
}

function publicStatusMessage(status: number): string {
  if (status === HttpStatus.NOT_FOUND) {
    return 'The requested resource was not found';
  }
  if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
    return 'Request body is too large';
  }
  if (status === HttpStatus.SERVICE_UNAVAILABLE) {
    return 'Service unavailable';
  }
  if (status >= 500) {
    return 'An unexpected error occurred';
  }
  return 'The request could not be processed';
}

function readPrismaCode(exception: unknown): string | undefined {
  if (!isRecord(exception) || typeof exception.code !== 'string') {
    return undefined;
  }

  const name = readName(exception);
  if (!name?.startsWith('PrismaClient')) {
    return undefined;
  }

  return exception.code;
}

function readName(exception: unknown): string | undefined {
  if (exception instanceof Error) {
    return exception.name;
  }
  if (isRecord(exception) && typeof exception.name === 'string') {
    return exception.name;
  }
  return undefined;
}

function readStatus(exception: unknown): number | undefined {
  if (!isRecord(exception)) {
    return undefined;
  }

  if (typeof exception.statusCode === 'number') {
    return exception.statusCode;
  }

  if (typeof exception.status === 'number') {
    return exception.status;
  }

  return undefined;
}

function isParserError(exception: unknown): boolean {
  return (
    isRecord(exception) &&
    (exception.type === 'entity.parse.failed' ||
      exception.type === 'entity.too.large' ||
      exception.type === 'encoding.unsupported')
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
