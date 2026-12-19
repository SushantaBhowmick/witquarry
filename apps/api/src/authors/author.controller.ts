import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthRequest, type AuthState } from '../auth/auth-state.js';
import { TopicSelectionDto } from '../topics/dto.js';
import { AuthorService } from './author.service.js';
import { AuthorAvatarDto, AuthorOnboardingDto, UpdateAuthorDto } from './dto.js';

@ApiTags('Authors')
@Controller('authors')
export class AuthorController {
  constructor(private readonly authors: AuthorService) {}

  @Get('me')
  @ApiOperation({ summary: 'Read the current user author profile, or null' })
  me(@CurrentUser() user: AuthState) {
    return this.authors.me(user);
  }

  @Get('onboarding')
  @ApiOperation({ summary: 'Prefill and suggestions for author onboarding' })
  context(@CurrentUser() user: AuthState) {
    return this.authors.onboardingContext(user);
  }

  @Get('username-availability')
  @ApiOperation({ summary: 'Check a username after normalization' })
  username(@Query('username') username = '') {
    return this.authors.checkUsername(username.slice(0, 64));
  }

  @Post('onboarding')
  @ApiOperation({ summary: 'Create the author profile and grant author access' })
  onboard(
    @CurrentUser() user: AuthState,
    @Body() body: AuthorOnboardingDto,
    @Req() request: AuthRequest,
  ) {
    return this.authors.onboard(user, body, request.requestId);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update display name or bio' })
  update(
    @CurrentUser() user: AuthState,
    @Body() body: UpdateAuthorDto,
    @Req() request: AuthRequest,
  ) {
    return this.authors.update(user, body, request.requestId);
  }

  @Put('me/interests')
  @ApiOperation({ summary: 'Replace writing interests' })
  interests(
    @CurrentUser() user: AuthState,
    @Body() body: TopicSelectionDto,
    @Req() request: AuthRequest,
  ) {
    return this.authors.setInterests(user, body.topicIds, request.requestId);
  }

  @Put('me/avatar')
  @ApiOperation({ summary: 'Set the author photo from an upload or the account photo' })
  setAvatar(
    @CurrentUser() user: AuthState,
    @Body() body: AuthorAvatarDto,
    @Req() request: AuthRequest,
  ) {
    return this.authors.setAvatar(user, body, request.requestId);
  }

  @Delete('me/avatar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove the author photo' })
  removeAvatar(@CurrentUser() user: AuthState, @Req() request: AuthRequest) {
    return this.authors.setAvatar(user, null, request.requestId);
  }

  @Post('me/deactivate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Voluntarily deactivate author access' })
  deactivate(@CurrentUser() user: AuthState, @Req() request: AuthRequest) {
    return this.authors.deactivate(user, request.requestId);
  }

  @Post('me/reactivate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Undo a voluntary deactivation' })
  reactivate(@CurrentUser() user: AuthState, @Req() request: AuthRequest) {
    return this.authors.reactivate(user, request.requestId);
  }
}
