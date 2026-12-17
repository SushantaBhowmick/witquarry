import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentUser,
  MfaEnrollmentRoute,
  OriginOnly,
  Public,
  type AuthRequest,
  type AuthState,
} from './auth-state.js';
import { MfaConfirmDto, MfaRecoverDto, MfaVerifyDto } from './dto.js';
import { authError } from './http.js';
import { LoginService } from './login.service.js';
import { MfaService } from './mfa.service.js';

@ApiTags('Authentication')
@Controller('auth/mfa')
export class MfaController {
  constructor(
    private readonly mfa: MfaService,
    private readonly login: LoginService,
  ) {}

  @Post('enroll')
  @MfaEnrollmentRoute()
  @HttpCode(200)
  @ApiOperation({ summary: 'Start authenticator enrollment' })
  enroll(@CurrentUser() user: AuthState) {
    return this.mfa.beginEnrollment(user);
  }

  @Post('confirm')
  @MfaEnrollmentRoute()
  @HttpCode(200)
  @ApiOperation({ summary: 'Confirm authenticator enrollment' })
  confirm(
    @CurrentUser() user: AuthState,
    @Body() body: MfaConfirmDto,
    @Req() request: AuthRequest,
  ) {
    return this.mfa.confirmEnrollment({
      auth: user,
      challengeId: body.challengeId,
      code: body.code,
      requestId: request.requestId,
    });
  }

  @Public()
  @OriginOnly()
  @Post('verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Finish staff sign-in with an authenticator code' })
  verify(
    @Body() body: MfaVerifyDto,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const challengeId = this.login.challengeId(request, body.challengeId);
    if (!challengeId) {
      throw authError(401, 'MFA_INVALID', 'The sign-in challenge was not accepted');
    }

    return this.mfa.verifyLogin({
      challengeId,
      code: body.code,
      response,
      userAgent: request.header('user-agent'),
      requestId: request.requestId,
    });
  }

  @Public()
  @OriginOnly()
  @Post('recover')
  @HttpCode(200)
  @ApiOperation({ summary: 'Finish staff sign-in with a recovery code' })
  recover(
    @Body() body: MfaRecoverDto,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const challengeId = this.login.challengeId(request, body.challengeId);
    if (!challengeId) {
      throw authError(401, 'MFA_INVALID', 'The sign-in challenge was not accepted');
    }

    return this.mfa.recoverLogin({
      challengeId,
      recoveryCode: body.recoveryCode,
      response,
      userAgent: request.header('user-agent'),
      requestId: request.requestId,
    });
  }
}
