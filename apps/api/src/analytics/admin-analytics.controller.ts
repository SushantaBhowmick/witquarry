import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../auth/auth-state.js';
import { AnalyticsService } from './analytics.service.js';
import { AnalyticsPagingQueryDto, AnalyticsRangeQueryDto } from './dto.js';

@ApiTags('Admin Analytics')
@Controller('admin/analytics')
export class AdminAnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  @RequirePermissions('analytics.read.aggregate')
  @ApiOperation({ summary: 'Platform traffic and growth overview (UTC)' })
  overview(@Query() query: AnalyticsRangeQueryDto) {
    return this.analytics.getAdminOverview(
      query.preset ?? '30d',
      query.from,
      query.to,
      query.groupBy ?? 'day',
    );
  }

  @Get('content')
  @RequirePermissions('analytics.read.aggregate')
  @ApiOperation({ summary: 'Article performance breakdown' })
  content(@Query() query: AnalyticsPagingQueryDto) {
    return this.analytics.getAdminContent(
      query.preset ?? '30d',
      query.from,
      query.to,
      query.page ?? 1,
      query.pageSize ?? 20,
    );
  }

  @Get('authors')
  @RequirePermissions('analytics.read.aggregate')
  @ApiOperation({ summary: 'Author performance breakdown' })
  authors(@Query() query: AnalyticsPagingQueryDto) {
    return this.analytics.getAdminAuthors(
      query.preset ?? '30d',
      query.from,
      query.to,
      query.page ?? 1,
      query.pageSize ?? 20,
    );
  }

  @Get('acquisition')
  @RequirePermissions('analytics.read.aggregate')
  @ApiOperation({ summary: 'Traffic sources, referrers, campaigns and country breakdown' })
  acquisition(@Query() query: AnalyticsRangeQueryDto) {
    return this.analytics.getAdminAcquisition(query.preset ?? '30d', query.from, query.to);
  }
}
