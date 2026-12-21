import {
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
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
import {
  OAUTH_COOKIE,
  clearOAuthCookie,
  readCookie,
  writeOAuthCookie,
} from './cookies.js';
import { GoogleService } from './google.service.js';

@ApiTags('Authentication')
@Controller('auth/google')
export class GoogleController {
  constructor(private readonly google: GoogleService) {}

  @Public()
  @Get('start')
  @ApiOperation({ summary: 'Start Google sign-in when the feature is enabled' })
  async start(@Res() response: Response): Promise<void> {
    const started = await this.google.start();
    writeOAuthCookie(response, started.state, this.google.cookieSecure());
    response.redirect(302, started.url);
  }

  @Public()
  @Get('callback')
  @ApiOperation({ summary: 'Complete Google sign-in' })
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ): Promise<void> {
    const url = await this.google.callback({
      code,
      state,
      boundState: readCookie(request, OAUTH_COOKIE),
      response,
      userAgent: request.header('user-agent'),
      requestId: request.requestId,
    });
    clearOAuthCookie(response, this.google.cookieSecure());
    response.redirect(302, url);
  }

  @Post('link')
  @HttpCode(200)
  @ApiOperation({ summary: 'Link Google to the current account' })
  async link(
    @CurrentUser() user: AuthState,
    @Res({ passthrough: true }) response: Response,
  ) {
    const started = await this.google.beginLink(user);
    writeOAuthCookie(response, started.state, this.google.cookieSecure());
    return { url: started.url };
  }
}
