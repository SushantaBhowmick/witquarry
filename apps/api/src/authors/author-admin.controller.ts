import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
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
import { AuthorAdminService } from './author-admin.service.js';
import { AuthorListQueryDto, AuthorSuspensionDto } from './dto.js';

@ApiTags('Author administration')
@Controller('admin/authors')
export class AuthorAdminController {
  constructor(private readonly authors: AuthorAdminService) {}

  @Get()
  @RequirePermissions('author.read')
  @ApiOperation({ summary: 'Search and filter authors' })
  list(@Query() query: AuthorListQueryDto) {
    return this.authors.list(query);
  }

  @Get(':id')
  @RequirePermissions('author.read')
  @ApiOperation({ summary: 'Author profile, writing topics and audit history' })
  detail(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    return this.authors.detail(id, user.locale);
  }

  @Post(':id/suspension')
  @RequirePermissions('author.suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Suspend or restore an author with a reason' })
  suspend(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AuthorSuspensionDto,
    @Req() request: AuthRequest,
  ) {
    return this.authors.setSuspension(user, id, body, request.requestId);
  }
}
