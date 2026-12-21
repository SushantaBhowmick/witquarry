import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthState } from '../auth/auth-state.js';
import { ResponseEnvelope } from '../common/response.js';
import { PublicPageQueryDto, publicPaging } from '../public/dto.js';
import { DiscoveryService } from './discovery.service.js';
import { ContinueReadingQueryDto, SaveReadingProgressDto } from './dto.js';

@ApiTags('Discovery & Reading History')
@Controller('me')
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Get('feed/for-you')
  @ApiOperation({ summary: 'Personalized For You article feed for the signed-in reader' })
  async forYou(@CurrentUser() user: AuthState, @Query() query: PublicPageQueryDto) {
    const paging = publicPaging(query);
    const { items, total, personalized, usingDefaults } = await this.discovery.getForYouFeed(
      user.userId,
      paging,
    );
    return new ResponseEnvelope(
      { items, personalized, usingDefaults },
      { ...paging, total },
    );
  }

  @Get('feed/following')
  @ApiOperation({ summary: 'Chronological feed of eligible articles from followed authors' })
  async following(@CurrentUser() user: AuthState, @Query() query: PublicPageQueryDto) {
    const paging = publicPaging(query);
    const { items, total, followingCount } = await this.discovery.getFollowingFeed(
      user.userId,
      paging,
    );
    return new ResponseEnvelope({ items, followingCount }, { ...paging, total });
  }

  @Get('reading-history')
  @ApiOperation({ summary: 'Paginated personal reading history' })
  async readingHistory(@CurrentUser() user: AuthState, @Query() query: PublicPageQueryDto) {
    const paging = publicPaging(query);
    const { items, total } = await this.discovery.getReadingHistory(user.userId, paging);
    return new ResponseEnvelope(items, { ...paging, total });
  }

  @Get('reading-progress')
  @ApiOperation({ summary: 'Bounded list of unfinished articles for Continue Reading' })
  continueReading(@CurrentUser() user: AuthState, @Query() query: ContinueReadingQueryDto) {
    return this.discovery.getContinueReading(user.userId, query.limit ?? 6);
  }

  @Put('articles/:id/reading-progress')
  @ApiOperation({ summary: 'Save personal reading progress when reading history is enabled' })
  saveProgress(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveReadingProgressDto,
  ) {
    return this.discovery.saveReadingProgress(user.userId, id, body);
  }

  @Delete('reading-history/:articleId')
  @ApiOperation({ summary: 'Remove a single entry from personal reading history' })
  removeHistoryEntry(
    @CurrentUser() user: AuthState,
    @Param('articleId', ParseUUIDPipe) articleId: string,
  ) {
    return this.discovery.deleteReadingHistoryEntry(user.userId, articleId);
  }

  @Delete('reading-history')
  @ApiOperation({ summary: 'Clear all personal reading history and invalidate stale writes' })
  clearHistory(@CurrentUser() user: AuthState) {
    return this.discovery.clearReadingHistory(user.userId);
  }
}
