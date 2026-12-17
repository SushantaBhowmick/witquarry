import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../auth/auth-state.js';
import { HealthService } from './health.service.js';

const healthOkSchema = {
  type: 'object',
  required: ['data'],
  properties: {
    data: {
      type: 'object',
      required: ['status'],
      properties: {
        status: { type: 'string', example: 'ok' },
      },
    },
  },
};

const errorSchema = {
  type: 'object',
  required: ['error'],
  properties: {
    error: {
      type: 'object',
      required: ['code', 'message', 'requestId'],
      properties: {
        code: { type: 'string', example: 'SERVICE_UNAVAILABLE' },
        message: { type: 'string', example: 'Service unavailable' },
        requestId: { type: 'string' },
        fields: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              field: { type: 'string' },
              codes: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
    },
  },
};

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get('live')
  @ApiOperation({ summary: 'Process liveness' })
  @ApiOkResponse({
    description:
      'The API process is running. This check does not use the database.',
    schema: healthOkSchema,
  })
  live(): { status: 'ok' } {
    return this.health.live();
  }

  @Get('ready')
  @ApiOperation({ summary: 'Dependency readiness' })
  @ApiOkResponse({
    description: 'The API can run a lightweight database query.',
    schema: healthOkSchema,
  })
  @ApiServiceUnavailableResponse({
    description: 'The database is unavailable.',
    schema: errorSchema,
  })
  async ready(): Promise<{ status: 'ok' }> {
    const ready = await this.health.isReady();
    if (!ready) {
      throw new ServiceUnavailableException({
        code: 'SERVICE_UNAVAILABLE',
        message: 'Service unavailable',
      });
    }

    return { status: 'ok' };
  }
}
