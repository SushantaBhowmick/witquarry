import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  RequirePermissions,
  type AuthRequest,
  type AuthState,
} from '../auth/auth-state.js';
import { SearchDemandService } from '../analytics/search-demand.service.js';
import {
  SearchAliasCreateDto,
  SearchAliasListQueryDto,
  SearchAliasStatusDto,
  SearchAliasWriteDto,
  SearchInsightsQueryDto,
} from './dto.js';
import { SearchDictionaryService } from './search-dictionary.service.js';

@ApiTags('Admin Search')
@Controller('admin/search')
export class AdminSearchController {
  constructor(
    private readonly dictionary: SearchDictionaryService,
    private readonly demand: SearchDemandService,
  ) {}

  @Get('insights')
  @RequirePermissions('analytics.read.aggregate')
  @ApiOperation({ summary: 'Aggregate search demand, zero-result terms and content opportunities' })
  insights(@Query() query: SearchInsightsQueryDto) {
    return this.demand.getInsights(query.preset ?? '30d', query.from, query.to, query.limit ?? 20);
  }

  @Get('aliases')
  @RequirePermissions('search.dictionary.manage')
  @ApiOperation({ summary: 'Search and page through dictionary aliases' })
  list(@Query() query: SearchAliasListQueryDto) {
    return this.dictionary.list(query);
  }

  @Get('aliases/:id')
  @RequirePermissions('search.dictionary.manage')
  @ApiOperation({ summary: 'Read one alias with its audit history' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.dictionary.detail(id);
  }

  @Post('aliases')
  @RequirePermissions('search.dictionary.manage')
  @ApiOperation({ summary: 'Create a search alias pair' })
  create(@CurrentUser() user: AuthState, @Body() body: SearchAliasCreateDto, @Req() request: AuthRequest) {
    return this.dictionary.create(user, body, request.requestId);
  }

  @Patch('aliases/:id')
  @RequirePermissions('search.dictionary.manage')
  @ApiOperation({ summary: 'Edit a search alias pair' })
  update(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SearchAliasWriteDto,
    @Req() request: AuthRequest,
  ) {
    return this.dictionary.update(user, id, body, request.requestId);
  }

  @Post('aliases/:id/status')
  @HttpCode(200)
  @RequirePermissions('search.dictionary.manage')
  @ApiOperation({ summary: 'Enable or disable a search alias' })
  setStatus(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SearchAliasStatusDto,
    @Req() request: AuthRequest,
  ) {
    return this.dictionary.setActive(user, id, body.isActive, request.requestId);
  }
}
