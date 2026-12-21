import { Controller, Get, Head, Param, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public, type AuthRequest } from '../auth/auth-state.js';
import { authError } from '../auth/http.js';
import { RateLimitService } from '../auth/rate-limit.service.js';
import { ResponseEnvelope } from '../common/response.js';
import {
  PublicArticleQueryDto,
  PublicPageQueryDto,
  PublicSearchQueryDto,
  isPublicSlug,
  isPublicUsername,
  publicPaging,
} from './dto.js';
import { PublicContentService } from './public-content.service.js';
import { PublicSearchService } from './public-search.service.js';

/** Per client address per minute; behind the same-origin web proxy this is shared by all readers. */
const READ_LIMIT = 1200;

/**
 * Anonymous reads of published content. Every route is public, sessions are ignored for
 * content decisions, and every response is built from published revisions only.
 * HEAD routes answer "does this page exist" without building it, for the web app's 404s.
 */
@ApiTags('Public')
@Public()
@Controller('public')
export class PublicController {
  constructor(
    private readonly content: PublicContentService,
    private readonly searchService: PublicSearchService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Get('home')
  @ApiOperation({ summary: 'Homepage sections built from live content' })
  home(@Req() request: AuthRequest) {
    this.limit(request);
    return this.content.home();
  }

  @Get('articles')
  @ApiOperation({ summary: 'Live articles, newest first, optionally by category, topic, tag or author' })
  async articles(@Query() query: PublicArticleQueryDto, @Req() request: AuthRequest) {
    this.limit(request);
    const paging = publicPaging(query);
    const { items, total } = await this.content.articles(query, paging);
    return new ResponseEnvelope(items, { ...paging, total });
  }

  @Head('articles/:slug')
  async articleExists(@Param('slug') slug: string, @Req() request: AuthRequest) {
    this.limit(request);
    await exists(isPublicSlug(slug) && (await this.content.articleExists(slug)));
  }

  @Get('articles/:slug')
  @ApiOperation({ summary: 'One live article from its published revision' })
  article(@Param('slug') slug: string, @Req() request: AuthRequest) {
    this.limit(request);
    return isPublicSlug(slug) ? this.content.article(slug) : Promise.reject(missing());
  }

  @Get('articles/:slug/related')
  @ApiOperation({ summary: 'Up to three related live articles' })
  related(@Param('slug') slug: string, @Req() request: AuthRequest) {
    this.limit(request);
    return isPublicSlug(slug) ? this.content.related(slug) : Promise.reject(missing());
  }

  @Get('authors')
  @ApiOperation({ summary: 'Public authors with at least one live article' })
  async authors(@Query() query: PublicPageQueryDto, @Req() request: AuthRequest) {
    this.limit(request);
    const paging = publicPaging(query);
    const { items, total } = await this.content.authors(paging);
    return new ResponseEnvelope(items, { ...paging, total });
  }

  @Head('authors/:username')
  async authorExists(@Param('username') username: string, @Req() request: AuthRequest) {
    this.limit(request);
    await exists(isPublicUsername(username) && (await this.content.authorExists(username)));
  }

  @Get('authors/:username')
  @ApiOperation({ summary: 'A public author profile' })
  author(@Param('username') username: string, @Req() request: AuthRequest) {
    this.limit(request);
    return isPublicUsername(username) ? this.content.author(username) : Promise.reject(missing());
  }

  @Get('categories')
  @ApiOperation({ summary: 'Active categories with live article counts' })
  categories(@Req() request: AuthRequest) {
    this.limit(request);
    return this.content.categories();
  }

  @Head('categories/:slug')
  async categoryExists(@Param('slug') slug: string, @Req() request: AuthRequest) {
    this.limit(request);
    await exists(isPublicSlug(slug) && (await this.content.categoryExists(slug)));
  }

  @Get('categories/:slug')
  @ApiOperation({ summary: 'An active category' })
  category(@Param('slug') slug: string, @Req() request: AuthRequest) {
    this.limit(request);
    return isPublicSlug(slug) ? this.content.category(slug) : Promise.reject(missing());
  }

  @Get('topics')
  @ApiOperation({ summary: 'Active topics with live article counts' })
  topics(@Req() request: AuthRequest) {
    this.limit(request);
    return this.content.topics();
  }

  @Head('topics/:slug')
  async topicExists(@Param('slug') slug: string, @Req() request: AuthRequest) {
    this.limit(request);
    await exists(isPublicSlug(slug) && (await this.content.topicExists(slug)));
  }

  @Get('topics/:slug')
  @ApiOperation({ summary: 'An active topic' })
  topic(@Param('slug') slug: string, @Req() request: AuthRequest) {
    this.limit(request);
    return isPublicSlug(slug) ? this.content.topic(slug) : Promise.reject(missing());
  }

  @Get('search')
  @ApiOperation({ summary: 'Search live articles and their authors' })
  async search(@Query() query: PublicSearchQueryDto, @Req() request: AuthRequest) {
    this.limit(request);
    const paging = publicPaging(query);
    const { total, searchReceipt, ...result } = await this.searchService.search(
      query.q,
      paging,
      clientIp(request),
    );
    return new ResponseEnvelope(result, { ...paging, total, searchReceipt });
  }

  @Get('sitemap')
  @ApiOperation({ summary: 'Indexable public resources for the sitemap' })
  sitemap(@Req() request: AuthRequest) {
    this.limit(request);
    return this.content.sitemap();
  }

  private limit(request: AuthRequest): void {
    this.rateLimit.consume('public-read', clientIp(request), READ_LIMIT, 60);
  }
}

function clientIp(request: AuthRequest): string {
  return request.ip || 'local';
}

function missing() {
  return authError(404, 'NOT_FOUND', 'The requested page was not found');
}

async function exists(found: boolean): Promise<void> {
  if (!found) {
    throw missing();
  }
}
