import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { RateLimitService } from '../auth/rate-limit.service.js';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  Public,
  RequirePermissions,
  type AuthRequest,
  type AuthState,
} from '../auth/auth-state.js';
import { resolveContentLocale } from './catalog.js';
import { CreateTopicDto, UpdateTopicDto } from './dto.js';
import { TopicService } from './topic.service.js';

@ApiTags('Topics')
@Controller()
export class TopicController {
  constructor(
    private readonly topics: TopicService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Get('topics')
  @Public()
  @ApiOperation({ summary: 'List active topics' })
  list(
    @Req() request: AuthRequest,
    @Query('onboarding') onboarding?: string,
    @Query('locale') locale?: string,
  ) {
    this.rateLimit.consume('public-read', request.ip || 'local', 1200, 60);
    return this.topics.listActive(resolveContentLocale(locale), onboarding === 'true');
  }

  @Get('admin/topics')
  @RequirePermissions('topic.manage')
  @ApiOperation({ summary: 'List every topic with usage counts' })
  adminList(@CurrentUser() user: AuthState) {
    return this.topics.adminList(resolveContentLocale(user.locale));
  }

  @Post('admin/topics')
  @RequirePermissions('topic.manage')
  @ApiOperation({ summary: 'Create a topic' })
  create(
    @CurrentUser() user: AuthState,
    @Body() body: CreateTopicDto,
    @Req() request: AuthRequest,
  ) {
    return this.topics.create(user, body, request.requestId);
  }

  @Patch('admin/topics/:id')
  @RequirePermissions('topic.manage')
  @ApiOperation({ summary: 'Update, enable or disable a topic' })
  update(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateTopicDto,
    @Req() request: AuthRequest,
  ) {
    return this.topics.update(user, id, body, request.requestId);
  }
}
