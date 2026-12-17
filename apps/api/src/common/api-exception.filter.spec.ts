import {
  BadRequestException,
  HttpException,
  type ArgumentsHost,
} from '@nestjs/common';
import { ApiExceptionFilter, mapException } from './api-exception.filter.js';

describe('mapException', () => {
  it('maps validation payloads and Prisma conflicts to stable codes', () => {
    expect(
      mapException(
        new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          fields: [{ field: 'name', codes: ['isString'] }],
        }),
      ),
    ).toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      fields: [{ field: 'name', codes: ['isString'] }],
    });

    const conflict = new Error(
      'Unique constraint failed on the fields: (`email`)',
    );
    conflict.name = 'PrismaClientKnownRequestError';
    Object.assign(conflict, { code: 'P2002' });
    expect(mapException(conflict)).toMatchObject({
      status: 409,
      code: 'CONFLICT',
      message: 'The request conflicts with existing data',
    });
  });

  it('hides internal database details', () => {
    const secret = 'local-password';
    const failure = new Error(
      `Can't reach database server at postgresql://app:${secret}@127.0.0.1:5432/witquarry`,
    );
    failure.name = 'PrismaClientInitializationError';

    const mapped = mapException(failure);
    expect(mapped).toMatchObject({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Service unavailable',
    });
    expect(JSON.stringify(mapped)).not.toContain(secret);

    const unexpected = new Error(`password=${secret}`);
    const internal = mapException(unexpected);
    expect(internal).toMatchObject({
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
    expect(JSON.stringify(internal)).not.toContain(secret);
  });
});

describe('ApiExceptionFilter', () => {
  it('logs an unexpected exception once and returns the request id', () => {
    const error = vi.fn();
    const filter = new ApiExceptionFilter({ error } as never);
    const state: { status?: number; body?: unknown } = {};
    const response = {
      headersSent: false,
      status(code: number) {
        state.status = code;
        return this;
      },
      json(body: unknown) {
        state.body = body;
      },
    };
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ requestId: 'req-1' }),
        getResponse: () => response,
      }),
    } as ArgumentsHost;

    filter.catch(new Error('password=local-password'), host);
    filter.catch(new HttpException('Not found', 404), host);

    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error.mock.calls)).not.toContain('local-password');
    expect(state).toMatchObject({
      status: 404,
      body: {
        error: {
          code: 'NOT_FOUND',
          requestId: 'req-1',
        },
      },
    });
  });
});
