import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  RequirePermissions,
  type AuthRequest,
  type AuthState,
} from './auth-state.js';
import { RoleChangeDto, SuspensionDto } from './dto.js';
import { GoogleService } from './google.service.js';
import { RoleService } from './role.service.js';

@ApiTags('Authentication')
@Controller('auth')
export class RoleController {
  constructor(
    private readonly roles: RoleService,
    private readonly google: GoogleService,
  ) {}

  @Post('roles/grant')
  @RequirePermissions('role.assign')
  @HttpCode(200)
  @ApiOperation({ summary: 'Grant a role within the actor authority' })
  grant(
    @CurrentUser() user: AuthState,
    @Body() body: RoleChangeDto,
    @Req() request: AuthRequest,
  ) {
    return this.roles.grant(user, body.userId, body.role, request.requestId);
  }

  @Post('roles/revoke')
  @RequirePermissions('role.assign')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke a role' })
  revoke(
    @CurrentUser() user: AuthState,
    @Body() body: RoleChangeDto,
    @Req() request: AuthRequest,
  ) {
    return this.roles.revoke(user, body.userId, body.role, request.requestId);
  }

  @Post('users/:userId/suspension')
  @RequirePermissions('user.suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Suspend or restore an account' })
  suspend(
    @CurrentUser() user: AuthState,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() body: SuspensionDto,
    @Req() request: AuthRequest,
  ) {
    return this.roles.setSuspension(
      user,
      userId,
      body.suspended,
      request.requestId,
    );
  }

  @Delete('google')
  @HttpCode(200)
  @ApiOperation({ summary: 'Unlink Google when another sign-in method exists' })
  unlink(@CurrentUser() user: AuthState, @Req() request: AuthRequest) {
    return this.google.unlink(user, request.requestId);
  }
}
