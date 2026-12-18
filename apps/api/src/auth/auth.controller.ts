import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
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
import { REFRESH_COOKIE, readCookie } from './cookies.js';
import {
  ChangePasswordDto,
  EmailDto,
  LoginDto,
  ReauthenticateDto,
  RegisterDto,
  ResetPasswordDto,
  TokenDto,
  UpdateProfileDto,
} from './dto.js';
import { IdentityService } from './identity.service.js';
import { LoginService } from './login.service.js';
import { SessionService } from './session.service.js';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly identity: IdentityService,
    private readonly loginService: LoginService,
    private readonly sessions: SessionService,
  ) {}

  @Public()
  @OriginOnly()
  @Post('register')
  @HttpCode(202)
  @ApiOperation({ summary: 'Register a member account' })
  register(@Body() body: RegisterDto, @Req() request: AuthRequest) {
    return this.identity.register({
      fullName: body.fullName,
      email: body.email,
      password: body.password,
      locale: body.locale,
      requestId: request.requestId,
      ip: request.ip || 'local',
    });
  }

  @Public()
  @OriginOnly()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with email and password' })
  login(
    @Body() body: LoginDto,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.loginService.login(body, request, response);
  }

  @Public()
  @OriginOnly()
  @Post('verify-email')
  @HttpCode(200)
  @ApiOperation({ summary: 'Consume an email verification link' })
  verify(@Body() body: TokenDto, @Req() request: AuthRequest) {
    return this.identity.verifyEmail(body.token, request.ip || 'local', request.requestId);
  }

  @Public()
  @OriginOnly()
  @Post('resend-verification')
  @HttpCode(202)
  @ApiOperation({ summary: 'Resend a verification email' })
  resend(@Body() body: EmailDto, @Req() request: AuthRequest) {
    return this.identity.resendVerification(
      body.email,
      request.ip || 'local',
      request.requestId,
    );
  }

  @Public()
  @OriginOnly()
  @Post('forgot-password')
  @HttpCode(202)
  @ApiOperation({ summary: 'Request a password reset email' })
  forgot(@Body() body: EmailDto, @Req() request: AuthRequest) {
    return this.identity.forgotPassword(
      body.email,
      request.ip || 'local',
      request.requestId,
    );
  }

  @Public()
  @OriginOnly()
  @Post('reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reset a password and revoke sessions' })
  async reset(
    @Body() body: ResetPasswordDto,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.identity.resetPassword({
      token: body.token,
      password: body.password,
      ip: request.ip || 'local',
      requestId: request.requestId,
    });
    this.identity.clearCredentials(response);
    return result;
  }

  @Post('change-password')
  @MfaEnrollmentRoute()
  @HttpCode(200)
  @ApiOperation({ summary: 'Change the current password' })
  change(
    @CurrentUser() user: AuthState,
    @Body() body: ChangePasswordDto,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.identity.changePassword({
      auth: user,
      currentPassword: body.currentPassword,
      password: body.password,
      code: body.code,
      response,
      requestId: request.requestId,
    });
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate the refresh session' })
  refresh(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.sessions.refresh({
      rawToken: readCookie(request, REFRESH_COOKIE),
      response,
      userAgent: request.header('user-agent'),
      requestId: request.requestId,
    });
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke the current session' })
  logout(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.loginService.logout(request, response);
  }

  @Post('logout-all')
  @MfaEnrollmentRoute()
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke every session for the current user' })
  logoutAll(
    @CurrentUser() user: AuthState,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.loginService.logoutAll(user, response, request.requestId);
  }

  @Get('me')
  @MfaEnrollmentRoute()
  @ApiOperation({ summary: 'Read the current user and effective permissions' })
  me(@CurrentUser() user: AuthState) {
    return this.identity.profile(user);
  }

  @Patch('me')
  @MfaEnrollmentRoute()
  @HttpCode(200)
  @ApiOperation({ summary: "Update the current user's own full name" })
  updateMe(
    @CurrentUser() user: AuthState,
    @Body() body: UpdateProfileDto,
    @Req() request: AuthRequest,
  ) {
    return this.identity.updateProfile({
      auth: user,
      fullName: body.fullName,
      requestId: request.requestId,
    });
  }

  @Public()
  @Get('csrf')
  @ApiOperation({ summary: 'Issue a session-bound CSRF token' })
  csrf(@Req() request: AuthRequest) {
    return this.loginService.csrf(request);
  }

  @Get('sessions')
  @MfaEnrollmentRoute()
  @ApiOperation({ summary: 'List active sessions' })
  listSessions(@CurrentUser() user: AuthState) {
    return this.loginService.listSessions(user);
  }

  @Delete('sessions/:id')
  @MfaEnrollmentRoute()
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke an owned session' })
  async revokeSession(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.sessions.revokeOne({
      actorId: user.userId,
      sessionId: id,
      currentSessionId: user.sessionId,
      response,
      requestId: request.requestId,
    });
    return { status: 'revoked' };
  }

  @Post('reauthenticate')
  @MfaEnrollmentRoute()
  @HttpCode(200)
  @ApiOperation({ summary: 'Confirm a recent sign-in for a sensitive change' })
  reauthenticate(
    @CurrentUser() user: AuthState,
    @Body() body: ReauthenticateDto,
    @Req() request: AuthRequest,
  ) {
    return this.loginService.reauthenticate(user, body, request.requestId);
  }
}
