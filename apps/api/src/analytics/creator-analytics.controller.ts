import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions, type AuthState } from '../auth/auth-state.js';
import { AnalyticsService } from './analytics.service.js';
import { AnalyticsPagingQueryDto, AnalyticsRangeQueryDto } from './dto.js';

@ApiTags('Creator Analytics')
@Controller('creator/analytics')
export class CreatorAnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  @RequirePermissions('analytics.read.own')
  @ApiOperation({ summary: 'Author-scoped analytics overview (period views + lifetime engagement)' })
  overview(@CurrentUser() user: AuthState, @Query() query: AnalyticsRangeQueryDto) {
    return this.analytics.getCreatorOverview(
      user.userId,
      query.preset ?? '30d',
      query.from,
      query.to,
      query.groupBy ?? 'day',
    );
  }

  @Get('articles')
  @RequirePermissions('analytics.read.own')
  @ApiOperation({ summary: 'Author-scoped per-article performance' })
  articles(@CurrentUser() user: AuthState, @Query() query: AnalyticsPagingQueryDto) {
    return this.analytics.getCreatorArticles(
      user.userId,
      query.preset ?? '30d',
      query.from,
      query.to,
      query.page ?? 1,
      query.pageSize ?? 20,
    );
  }
}
