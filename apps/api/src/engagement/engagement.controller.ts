import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthState } from '../auth/auth-state.js';
import { ResponseEnvelope } from '../common/response.js';
import { PublicPageQueryDto, publicPaging } from '../public/dto.js';
import { ReactionDto, ReactionListQueryDto, ViewerStateQueryDto, idList } from './dto.js';
import { EngagementService } from './engagement.service.js';

/**
 * Reader engagement. Every route needs a signed-in, active account (the global guards), and
 * every mutation also passes the origin and CSRF checks. Mutations are desired-state PUT/DELETE,
 * so repeating one never changes the outcome.
 */
@ApiTags('Engagement')
@Controller()
export class EngagementController {
  constructor(private readonly engagement: EngagementService) {}

  @Put('articles/:id/reaction')
  @ApiOperation({ summary: 'Set my reaction to a live article (LIKE or DISLIKE)' })
  react(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReactionDto) {
    return this.engagement.react(user.userId, id, body.type);
  }

  @Delete('articles/:id/reaction')
  @ApiOperation({ summary: 'Remove my reaction' })
  unreact(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.unreact(user.userId, id);
  }

  @Put('articles/:id/bookmark')
  @ApiOperation({ summary: 'Save a live article to my reading list' })
  bookmark(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.bookmark(user.userId, id);
  }

  @Delete('articles/:id/bookmark')
  @ApiOperation({ summary: 'Remove an article from my reading list' })
  unbookmark(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.unbookmark(user.userId, id);
  }

  @Put('authors/:id/follow')
  @ApiOperation({ summary: 'Follow a public author by profile ID' })
  follow(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.follow(user.userId, id);
  }

  @Delete('authors/:id/follow')
  @ApiOperation({ summary: 'Stop following an author' })
  unfollow(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.unfollow(user.userId, id);
  }

  @Get('me/engagement')
  @ApiOperation({ summary: 'My reactions, bookmarks and follows for the given articles and authors' })
  viewerState(@CurrentUser() user: AuthState, @Query() query: ViewerStateQueryDto) {
    return this.engagement.viewerState(user.userId, idList(query.articles), idList(query.authors));
  }

  @Get('me/bookmarks')
  @ApiOperation({ summary: 'My reading list, newest saved first' })
  async bookmarks(@CurrentUser() user: AuthState, @Query() query: PublicPageQueryDto) {
    const paging = publicPaging(query);
    const { items, total } = await this.engagement.bookmarks(user.userId, paging);
    return new ResponseEnvelope(items, { ...paging, total });
  }

  @Get('me/reactions')
  @ApiOperation({ summary: 'Articles I currently like or dislike' })
  async reactions(@CurrentUser() user: AuthState, @Query() query: ReactionListQueryDto) {
    const paging = publicPaging(query);
    const { items, total } = await this.engagement.reactions(user.userId, query.type, paging);
    return new ResponseEnvelope(items, { ...paging, total });
  }

  @Get('me/following')
  @ApiOperation({ summary: 'Authors I follow, newest first' })
  async following(@CurrentUser() user: AuthState, @Query() query: PublicPageQueryDto) {
    const paging = publicPaging(query);
    const { items, total } = await this.engagement.following(user.userId, paging);
    return new ResponseEnvelope(items, { ...paging, total });
  }

  @Get('me/activity')
  @ApiOperation({ summary: 'My current likes, dislikes, saved articles and followed authors' })
  activity(@CurrentUser() user: AuthState) {
    return this.engagement.activity(user.userId);
  }
}
