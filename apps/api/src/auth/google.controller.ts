import {
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Redirect,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentUser,
  Public,
  type AuthRequest,
  type AuthState,
} from './auth-state.js';
import { GoogleService } from './google.service.js';

@ApiTags('Authentication')
@Controller('auth/google')
export class GoogleController {
  constructor(private readonly google: GoogleService) {}

  @Public()
  @Get('start')
  @Redirect()
  @ApiOperation({ summary: 'Start Google sign-in when the feature is enabled' })
  async start(): Promise<{ url: string; statusCode: number }> {
    return { url: await this.google.start(), statusCode: 302 };
  }

  @Public()
  @Get('callback')
  @Redirect()
  @ApiOperation({ summary: 'Complete Google sign-in' })
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ url: string; statusCode: number }> {
    return {
      url: await this.google.callback({
        code,
        state,
        response,
        userAgent: request.header('user-agent'),
        requestId: request.requestId,
      }),
      statusCode: 302,
    };
  }

  @Post('link')
  @HttpCode(200)
  @ApiOperation({ summary: 'Link Google to the current account' })
  link(@CurrentUser() user: AuthState) {
    return this.google.beginLink(user);
  }
}
