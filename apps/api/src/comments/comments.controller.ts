import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, type AuthRequest, type AuthState } from '../auth/auth-state.js';
import { RateLimitService } from '../auth/rate-limit.service.js';
import { authError } from '../auth/http.js';
import { ResponseEnvelope } from '../common/response.js';
import { PublicPageQueryDto, isPublicSlug, publicPaging } from '../public/dto.js';
import { CommentsService } from './comments.service.js';
import { CreateCommentDto, ReportCommentDto, UpdateCommentDto } from './dto.js';

@ApiTags('Comments')
@Controller()
export class CommentsController {
  constructor(
    private readonly comments: CommentsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Public()
  @Get('public/articles/:slug/comments')
  @ApiOperation({ summary: 'List public root comments for a live article' })
  async listArticleComments(
    @Param('slug') slug: string,
    @Query() query: PublicPageQueryDto,
    @Req() request: AuthRequest,
  ) {
    this.rateLimit.consume('public-read', request.ip || 'local', 1200, 60);
    if (!isPublicSlug(slug)) {
      throw authError(404, 'ARTICLE_NOT_FOUND', 'The requested article was not found');
    }
    const paging = publicPaging(query);
    const { total, ...data } = await this.comments.listArticleComments(slug, paging);
    return new ResponseEnvelope(data, { ...paging, total });
  }

  @Public()
  @Get('public/articles/:slug/comments/:id/replies')
  @ApiOperation({ summary: 'List visible replies for a root comment on a live article' })
  async listCommentReplies(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PublicPageQueryDto,
    @Req() request: AuthRequest,
  ) {
    this.rateLimit.consume('public-read', request.ip || 'local', 1200, 60);
    if (!isPublicSlug(slug)) {
      throw authError(404, 'ARTICLE_NOT_FOUND', 'The requested article was not found');
    }
    const paging = publicPaging(query);
    const { items, total } = await this.comments.listCommentReplies(slug, id, paging);
    return new ResponseEnvelope(items, { ...paging, total });
  }

  @Get('me/articles/:id/comment-state')
  @ApiOperation({ summary: 'My comment display identity, owned comment IDs, and open report IDs for an article' })
  viewerArticleState(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.comments.viewerArticleState(user.userId, id);
  }

  @Get('me/comments')
  @ApiOperation({ summary: 'List my own comments across articles' })
  async myComments(@CurrentUser() user: AuthState, @Query() query: PublicPageQueryDto) {
    const paging = publicPaging(query);
    const { items, total } = await this.comments.myComments(user.userId, paging);
    return new ResponseEnvelope(items, { ...paging, total });
  }

  @Post('articles/:id/comments')
  @ApiOperation({ summary: 'Post a comment or reply on a live article' })
  createComment(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CreateCommentDto,
  ) {
    return this.comments.createComment(user.userId, id, body);
  }

  @Patch('comments/:id')
  @ApiOperation({ summary: 'Edit my own visible comment' })
  updateComment(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCommentDto,
  ) {
    return this.comments.updateComment(user.userId, id, body);
  }

  @Delete('comments/:id')
  @ApiOperation({ summary: 'Delete my own comment' })
  deleteComment(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.comments.deleteComment(user.userId, id);
  }

  @Post('comments/:id/report')
  @ApiOperation({ summary: 'Report an inappropriate comment' })
  reportComment(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReportCommentDto,
  ) {
    return this.comments.reportComment(user.userId, id, body);
  }
}
