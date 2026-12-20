import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { LockVersionDto } from '../articles/dto.js';
import { CurrentUser, RequirePermissions, type AuthRequest, type AuthState } from '../auth/auth-state.js';
import { WithdrawSubmissionDto } from './dto.js';
import { EditorialService } from './editorial.service.js';

/** The author's side of editorial review. Status and history are also part of the article detail. */
@ApiTags('Creator articles')
@Controller('creator/articles/:id')
@RequirePermissions('article.submit.own')
export class CreatorEditorialController {
  constructor(private readonly editorial: EditorialService) {}

  @Get('readiness')
  @ApiOperation({ summary: 'Check whether the saved draft meets submission requirements' })
  readiness(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.editorial.readiness(user, id);
  }

  @Post('submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Submit the saved draft for editorial review' })
  submit(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: LockVersionDto,
    @Req() request: AuthRequest,
  ) {
    return this.editorial.submit(user, id, body.lockVersion, request.requestId);
  }

  @Post('withdraw')
  @HttpCode(200)
  @ApiOperation({ summary: 'Withdraw a submission that is in review or awaiting publication' })
  withdraw(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: WithdrawSubmissionDto,
    @Req() request: AuthRequest,
  ) {
    return this.editorial.withdraw(user, id, body.submissionId, request.requestId);
  }

  @Get('editorial-history')
  @ApiOperation({ summary: 'Submissions, editor feedback and publication history' })
  history(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.editorial.history(user, id);
  }
}
