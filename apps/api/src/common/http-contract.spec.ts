import 'reflect-metadata';
import { Body, Controller, Get, HttpCode, Module, Post } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ApiExceptionFilter } from './api-exception.filter.js';
import { HttpLoggingInterceptor } from './http-logging.interceptor.js';
import { AppLogger } from './logging.js';
import { bindRequestContext } from './request-context.js';
import {
  RawResponse,
  ResponseEnvelope,
  ResponseInterceptor,
} from './response.js';
import { createValidationPipe } from './validation.js';

class ItemDto {
  @IsString()
  name!: string;
}

@Controller('samples')
class SampleController {
  @Get()
  get(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('page')
  page(): ResponseEnvelope<{ status: 'ok' }> {
    return new ResponseEnvelope(
      { status: 'ok' },
      { page: 1, limit: 20, total: 1 },
    );
  }

  @Get('raw')
  @RawResponse()
  raw(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Post()
  create(@Body() body: ItemDto): ItemDto {
    return body;
  }

  @Post('empty')
  @HttpCode(204)
  empty(): void {
    return;
  }
}

@Module({
  controllers: [SampleController],
  providers: [
    {
      provide: AppLogger,
      useValue: {
        log: vi.fn(),
        error: vi.fn(),
        warn: vi.fn(),
        debug: vi.fn(),
        verbose: vi.fn(),
        fatal: vi.fn(),
        request: vi.fn(),
      },
    },
    { provide: APP_PIPE, useFactory: () => createValidationPipe() },
    { provide: APP_INTERCEPTOR, useClass: HttpLoggingInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
class SampleModule {}

describe('HTTP contract', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [SampleModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use(bindRequestContext);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('wraps success responses and returns a request id', async () => {
    const response = await request(app.getHttpServer())
      .get('/samples')
      .set('X-Request-Id', 'not-a-request-id')
      .expect(200);

    expect(response.body).toEqual({ data: { status: 'ok' } });
    expect(response.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(response.headers['x-request-id']).not.toBe('not-a-request-id');
  });

  it('returns pagination metadata without a second envelope', async () => {
    const response = await request(app.getHttpServer())
      .get('/samples/page')
      .set('X-Request-Id', 'b6c2e4a0-1f3d-4a5b-8c7d-123456789abc')
      .expect(200);

    expect(response.body).toEqual({
      data: { status: 'ok' },
      meta: { page: 1, limit: 20, total: 1 },
    });
    expect(response.headers['x-request-id']).toBe(
      'b6c2e4a0-1f3d-4a5b-8c7d-123456789abc',
    );
  });

  it('can bypass wrapping for a raw response', async () => {
    await request(app.getHttpServer())
      .get('/samples/raw')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('returns an empty 204 response', async () => {
    const response = await request(app.getHttpServer())
      .post('/samples/empty')
      .expect(204);
    expect(response.text).toBe('');
  });

  it('returns validation errors without submitted secrets', async () => {
    const secret = 'super-secret-value';
    const response = await request(app.getHttpServer())
      .post('/samples')
      .send({ name: 15, password: secret })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toBe('Request validation failed');
    expect(response.body.error.requestId).toEqual(expect.any(String));
    expect(response.body.error.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'name' }),
        expect.objectContaining({
          field: 'password',
          codes: ['whitelistValidation'],
        }),
      ]),
    );
    expect(JSON.stringify(response.body)).not.toContain(secret);
  });
});
