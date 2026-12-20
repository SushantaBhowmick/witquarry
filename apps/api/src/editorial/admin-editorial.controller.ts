import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions, type AuthRequest, type AuthState } from '../auth/auth-state.js';
import { authError } from '../auth/http.js';
import {
  ApproveSubmissionDto,
  EditorialQueueQueryDto,
  PublishSubmissionDto,
  ReviewDecisionDto,
  UnpublishArticleDto,
} from './dto.js';
import { EditorialReviewService } from './editorial-review.service.js';
import { PublishedArticleService } from './published-article.service.js';

@ApiTags('Editorial review')
@Controller('admin/editorial')
export class AdminEditorialController {
  constructor(
    private readonly review: EditorialReviewService,
    private readonly published: PublishedArticleService,
  ) {}

  @Get('submissions')
  @RequirePermissions('editorial.queue.read')
  @ApiOperation({ summary: 'Search, filter and page through editorial submissions' })
  queue(@Query() query: EditorialQueueQueryDto) {
    return this.review.queue(query);
  }

  @Get('submissions/:id')
  @RequirePermissions('editorial.queue.read', 'article.review')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @ApiOperation({ summary: 'The exact submitted version with its review and publication history' })
  detail(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.review.detail(user, id);
  }

  @Post('submissions/:id/request-changes')
  @RequirePermissions('article.review', 'article.changes.request')
  @HttpCode(200)
  @ApiOperation({ summary: 'Return the submission to the author with feedback' })
  requestChanges(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReviewDecisionDto,
    @Req() request: AuthRequest,
  ) {
    return this.review.requestChanges(user, id, body, request.requestId);
  }

  @Post('submissions/:id/reject')
  @RequirePermissions('article.review', 'article.approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject the submission with feedback' })
  reject(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReviewDecisionDto,
    @Req() request: AuthRequest,
  ) {
    return this.review.reject(user, id, body, request.requestId);
  }

  @Post('submissions/:id/approve')
  @RequirePermissions('article.review', 'article.approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve the submitted version for publication' })
  approve(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ApproveSubmissionDto,
    @Req() request: AuthRequest,
  ) {
    return this.review.approve(user, id, body, request.requestId);
  }

  @Post('submissions/:id/publish')
  @RequirePermissions('article.publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Publish the approved version' })
  publish(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: PublishSubmissionDto,
    @Req() request: AuthRequest,
  ) {
    return this.review.publish(user, id, body.revisionId, request.requestId);
  }

  @Post('articles/:articleId/unpublish')
  @RequirePermissions('article.unpublish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Unpublish the live version with a reason' })
  unpublish(
    @CurrentUser() user: AuthState,
    @Param('articleId', ParseUUIDPipe) articleId: string,
    @Body() body: UnpublishArticleDto,
    @Req() request: AuthRequest,
  ) {
    return this.review.unpublish(user, articleId, body, request.requestId);
  }

  @Get('articles/:articleId/history')
  @RequirePermissions('editorial.history.read')
  @ApiOperation({ summary: 'Editorial, publication and audit history of an article' })
  history(@Param('articleId', ParseUUIDPipe) articleId: string) {
    return this.review.history(articleId);
  }

  @Get('articles/:articleId/published')
  @RequirePermissions('editorial.history.read')
  @ApiOperation({ summary: 'The reader-safe projection of the live version' })
  async publishedVersion(@Param('articleId', ParseUUIDPipe) articleId: string) {
    const article = await this.published.byArticleId(articleId);
    if (!article) {
      throw authError(404, 'NOT_FOUND', 'The requested resource was not found');
    }
    return article;
  }
}
