import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions, type AuthState } from '../auth/auth-state.js';
import { ResponseEnvelope } from '../common/response.js';
import { publicPaging } from '../public/dto.js';
import { CommentsService } from './comments.service.js';
import {
  AdminModerationQueryDto,
  ModerateCommentDto,
  ResolveReportDto,
  ToggleArticleCommentsDto,
} from './dto.js';

@ApiTags('Admin Moderation')
@Controller('admin/moderation')
export class AdminCommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Get('reports')
  @RequirePermissions('comment.moderation.queue.read')
  @ApiOperation({ summary: 'List comment reports with open count, search, status filter and pagination' })
  async listReports(@Query() query: AdminModerationQueryDto) {
    const paging = publicPaging(query);
    const { total, ...data } = await this.comments.listReports(query, paging);
    return new ResponseEnvelope(data, { ...paging, total });
  }

  @Get('reports/:id')
  @RequirePermissions('comment.report.read', 'comment.moderation.history.read')
  @ApiOperation({ summary: 'View report detail and relevant moderation audit history' })
  getReportDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.comments.getReportDetail(id);
  }

  @Post('comments/:id/hide')
  @RequirePermissions('comment.hide')
  @ApiOperation({ summary: 'Hide an inappropriate comment with an audited reason' })
  hideComment(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ModerateCommentDto,
  ) {
    return this.comments.hideComment(user.userId, id, body.reason);
  }

  @Post('comments/:id/restore')
  @RequirePermissions('comment.restore')
  @ApiOperation({ summary: 'Restore a moderator-hidden comment with an audited reason' })
  restoreComment(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ModerateCommentDto,
  ) {
    return this.comments.restoreComment(user.userId, id, body.reason);
  }

  @Post('reports/:id/resolve')
  @RequirePermissions('comment.report.resolve')
  @ApiOperation({ summary: 'Resolve a comment report with an audited note' })
  resolveReport(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ResolveReportDto,
  ) {
    return this.comments.resolveReport(user.userId, id, 'RESOLVED', body.note);
  }

  @Post('reports/:id/dismiss')
  @RequirePermissions('comment.report.resolve')
  @ApiOperation({ summary: 'Dismiss a comment report with an audited note' })
  dismissReport(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ResolveReportDto,
  ) {
    return this.comments.resolveReport(user.userId, id, 'DISMISSED', body.note);
  }

  @Get('articles')
  @RequirePermissions('article.comments.manage')
  @ApiOperation({ summary: 'List published articles with their discussion status for comment controls' })
  listManagedArticles(@Query() query: AdminModerationQueryDto) {
    return this.comments.listManagedArticles(query.q);
  }

  @Patch('articles/:id/comments')
  @RequirePermissions('article.comments.manage')
  @ApiOperation({ summary: 'Enable or disable new comments on an article' })
  toggleArticleComments(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ToggleArticleCommentsDto,
  ) {
    return this.comments.setArticleCommentsEnabled(user.userId, id, body.enabled, body.reason);
  }
}
