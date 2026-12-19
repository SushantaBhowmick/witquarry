import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  RequirePermissions,
  type AuthRequest,
  type AuthState,
} from '../auth/auth-state.js';
import { CategoryService } from './category.service.js';
import {
  CreateCategoryDto,
  CreateTagDto,
  TaxonomyListQueryDto,
  UpdateCategoryDto,
  UpdateTagDto,
} from './dto.js';
import { TagService } from './tag.service.js';

@ApiTags('Taxonomy')
@Controller('admin')
export class TaxonomyController {
  constructor(
    private readonly categories: CategoryService,
    private readonly tags: TagService,
  ) {}

  @Get('categories')
  @RequirePermissions('category.manage')
  @ApiOperation({ summary: 'Search and page through categories' })
  listCategories(@Query() query: TaxonomyListQueryDto) {
    return this.categories.list(query);
  }

  @Get('categories/:id')
  @RequirePermissions('category.manage')
  @ApiOperation({ summary: 'Read a category with its change history' })
  category(@Param('id', ParseUUIDPipe) id: string) {
    return this.categories.detail(id);
  }

  @Post('categories')
  @RequirePermissions('category.manage')
  @ApiOperation({ summary: 'Create a category' })
  createCategory(
    @CurrentUser() user: AuthState,
    @Body() body: CreateCategoryDto,
    @Req() request: AuthRequest,
  ) {
    return this.categories.create(user, body, request.requestId);
  }

  @Patch('categories/:id')
  @RequirePermissions('category.manage')
  @ApiOperation({ summary: 'Update, reorder, enable or disable a category' })
  updateCategory(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCategoryDto,
    @Req() request: AuthRequest,
  ) {
    return this.categories.update(user, id, body, request.requestId);
  }

  @Get('tags')
  @RequirePermissions('tag.manage')
  @ApiOperation({ summary: 'Search and page through tags' })
  listTags(@Query() query: TaxonomyListQueryDto) {
    return this.tags.list(query);
  }

  @Post('tags')
  @RequirePermissions('tag.manage')
  @ApiOperation({ summary: 'Create a tag' })
  createTag(
    @CurrentUser() user: AuthState,
    @Body() body: CreateTagDto,
    @Req() request: AuthRequest,
  ) {
    return this.tags.create(user, body, request.requestId);
  }

  @Patch('tags/:id')
  @RequirePermissions('tag.manage')
  @ApiOperation({ summary: 'Rename, enable or disable a tag' })
  updateTag(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateTagDto,
    @Req() request: AuthRequest,
  ) {
    return this.tags.update(user, id, body, request.requestId);
  }
}
