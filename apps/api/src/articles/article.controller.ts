import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  RequirePermissions,
  type AuthRequest,
  type AuthState,
} from '../auth/auth-state.js';
import { CategoryService } from '../taxonomy/category.service.js';
import { TagService } from '../taxonomy/tag.service.js';
import { TopicService } from '../topics/topic.service.js';
import { ARTICLE_LOCALE } from './article-access.js';
import { ArticleRevisionService } from './article-revision.service.js';
import { ArticleService } from './article.service.js';
import {
  ArticleListQueryDto,
  CreateArticleDto,
  LockVersionDto,
  SaveDraftDto,
  TagSearchQueryDto,
} from './dto.js';

/** The author's private writing space. Nothing here is publicly visible. */
@ApiTags('Creator articles')
@Controller('creator')
@RequirePermissions('article.create')
export class ArticleController {
  constructor(
    private readonly articles: ArticleService,
    private readonly revisions: ArticleRevisionService,
    private readonly categories: CategoryService,
    private readonly topics: TopicService,
    private readonly tags: TagService,
  ) {}

  @Get('articles')
  @ApiOperation({ summary: 'Search and page through the current author articles' })
  list(@CurrentUser() user: AuthState, @Query() query: ArticleListQueryDto) {
    return this.articles.list(user, query);
  }

  @Post('articles')
  @ApiOperation({ summary: 'Create an article draft (idempotent per creation key)' })
  create(@CurrentUser() user: AuthState, @Body() body: CreateArticleDto, @Req() request: AuthRequest) {
    return this.articles.create(user, body, request.requestId);
  }

  @Get('articles/:id')
  @ApiOperation({ summary: 'Read an own article draft for editing' })
  detail(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.articles.detail(user, id);
  }

  @Put('articles/:id/draft')
  @ApiOperation({ summary: 'Save the draft if lockVersion still matches' })
  save(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveDraftDto,
    @Req() request: AuthRequest,
  ) {
    return this.articles.save(user, id, body, request.requestId);
  }

  @Get('articles/:id/preview')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @ApiOperation({ summary: 'Read the saved draft in reading form' })
  preview(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.articles.preview(user, id);
  }

  @Post('articles/:id/archive')
  @HttpCode(200)
  @ApiOperation({ summary: 'Archive an article' })
  archive(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.articles.setArchived(user, id, true, request.requestId);
  }

  @Post('articles/:id/restore')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore an archived article' })
  restore(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.articles.setArchived(user, id, false, request.requestId);
  }

  @Get('articles/:id/revisions')
  @ApiOperation({ summary: 'List saved versions' })
  listRevisions(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.revisions.list(user, id);
  }

  @Post('articles/:id/revisions')
  @ApiOperation({ summary: 'Save the current draft as a version when it changed' })
  createRevision(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: LockVersionDto,
    @Req() request: AuthRequest,
  ) {
    return this.revisions.create(user, id, body.lockVersion, request.requestId);
  }

  @Get('articles/:id/revisions/:revisionId')
  @ApiOperation({ summary: 'Read a saved version' })
  revision(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('revisionId', ParseUUIDPipe) revisionId: string,
  ) {
    return this.revisions.detail(user, id, revisionId);
  }

  @Post('articles/:id/revisions/:revisionId/restore')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore a saved version as the newest draft' })
  restoreRevision(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('revisionId', ParseUUIDPipe) revisionId: string,
    @Body() body: LockVersionDto,
    @Req() request: AuthRequest,
  ) {
    return this.revisions.restore(user, id, revisionId, body.lockVersion, request.requestId);
  }

  @Get('taxonomy')
  @ApiOperation({ summary: 'Enabled categories and topics for article settings' })
  async taxonomy() {
    const [categories, topics] = await Promise.all([
      this.categories.listActive(),
      this.topics.listActive(ARTICLE_LOCALE),
    ]);
    return {
      categories: categories.map(({ id, name }) => ({ id, name })),
      topics: topics.map(({ id, name }) => ({ id, name })),
    };
  }

  @Get('tags')
  @ApiOperation({ summary: 'Search enabled tags' })
  async searchTags(@Query() query: TagSearchQueryDto) {
    const page = await this.tags.list({ q: query.q, status: 'active', pageSize: '20' });
    return page.data.map(({ id, name }) => ({ id, name }));
  }
}
