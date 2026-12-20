import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { USERNAME_MAX_LENGTH } from '../authors/username.js';
import { SLUG_PATTERN } from '../taxonomy/slug.js';
import { PUBLIC_MAX_PAGE_SIZE, PUBLIC_PAGE_SIZE, type Paging } from './public-content.service.js';
import { SEARCH_MAX_LENGTH } from './public-search.service.js';

/** Article slugs are the longest; category, topic, tag slugs and usernames share the pattern. */
const SLUG_MAX = 96;

/** Path segments are checked before any query, so malformed ones are simply not found. */
export function isPublicSlug(value: string, max = SLUG_MAX): boolean {
  return value.length <= max && SLUG_PATTERN.test(value);
}

export function isPublicUsername(value: string): boolean {
  return isPublicSlug(value, USERNAME_MAX_LENGTH);
}

export class PublicPageQueryDto {
  @IsOptional()
  @Matches(/^[1-9]\d{0,3}$/)
  page?: string;

  @IsOptional()
  @Matches(/^[1-9]\d?$/)
  pageSize?: string;
}

export class PublicArticleQueryDto extends PublicPageQueryDto {
  @IsOptional()
  @MaxLength(SLUG_MAX)
  @Matches(SLUG_PATTERN)
  category?: string;

  @IsOptional()
  @MaxLength(SLUG_MAX)
  @Matches(SLUG_PATTERN)
  topic?: string;

  @IsOptional()
  @MaxLength(SLUG_MAX)
  @Matches(SLUG_PATTERN)
  tag?: string;

  @IsOptional()
  @MaxLength(USERNAME_MAX_LENGTH)
  @Matches(SLUG_PATTERN)
  author?: string;
}

export class PublicSearchQueryDto extends PublicPageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(SEARCH_MAX_LENGTH * 2)
  q?: string;
}

export function publicPaging(query: PublicPageQueryDto): Paging {
  return {
    page: Number(query.page ?? 1),
    pageSize: Math.min(PUBLIC_MAX_PAGE_SIZE, Number(query.pageSize ?? PUBLIC_PAGE_SIZE)),
  };
}
