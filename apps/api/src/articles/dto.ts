import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const ARTICLE_CONTENT_TYPES = ['ARTICLE', 'TUTORIAL', 'GUIDE', 'EXPLAINER', 'REVIEW'] as const;
export type ArticleContentType = (typeof ARTICLE_CONTENT_TYPES)[number];

/** Draft limits. Publication requirements are checked later, at editorial submission. */
export const ARTICLE_LIMITS = {
  title: 160,
  subtitle: 300,
  slug: 96,
  seoTitle: 70,
  seoDescription: 160,
  topics: 5,
  tags: 10,
  sources: 20,
  sourceTitle: 200,
  sourceNotes: 1000,
  coverAlt: 200,
  coverCredit: 200,
} as const;

/** Leaves room for whitespace the service trims before checking the real limit. */
const SLACK = 40;

export class ArticleSourceDto {
  @IsString()
  @MaxLength(ARTICLE_LIMITS.sourceTitle + SLACK)
  title!: string;

  @IsString()
  @MaxLength(2048 + SLACK)
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(ARTICLE_LIMITS.sourceNotes + SLACK)
  notes?: string;
}

export class ArticleDraftDto {
  @IsIn(ARTICLE_CONTENT_TYPES)
  contentType!: ArticleContentType;

  @IsString()
  @MaxLength(ARTICLE_LIMITS.title + SLACK)
  title!: string;

  @IsString()
  @MaxLength(ARTICLE_LIMITS.subtitle + SLACK)
  subtitle!: string;

  /** null means no slug chosen yet. */
  @IsOptional()
  @IsString()
  @MaxLength(ARTICLE_LIMITS.slug + SLACK)
  slug!: string | null;

  /** Rich-text document; validated structurally by the service. */
  @IsObject()
  content!: Record<string, unknown>;

  @IsOptional()
  @IsUUID()
  coverAssetId!: string | null;

  @IsString()
  @MaxLength(ARTICLE_LIMITS.coverAlt + SLACK)
  coverAlt!: string;

  @IsString()
  @MaxLength(ARTICLE_LIMITS.coverCredit + SLACK)
  coverCredit!: string;

  @IsOptional()
  @IsUUID()
  categoryId!: string | null;

  @IsArray()
  @ArrayMaxSize(ARTICLE_LIMITS.topics * 2)
  @IsUUID('all', { each: true })
  topicIds!: string[];

  @IsArray()
  @ArrayMaxSize(ARTICLE_LIMITS.tags * 2)
  @IsUUID('all', { each: true })
  tagIds!: string[];

  @IsString()
  @MaxLength(ARTICLE_LIMITS.seoTitle + SLACK)
  seoTitle!: string;

  @IsString()
  @MaxLength(ARTICLE_LIMITS.seoDescription + SLACK)
  seoDescription!: string;

  @IsArray()
  @ArrayMaxSize(ARTICLE_LIMITS.sources)
  @ValidateNested({ each: true })
  @Type(() => ArticleSourceDto)
  sources!: ArticleSourceDto[];
}

export class CreateArticleDto extends ArticleDraftDto {
  /** Generated once per new-article editor so a retried create cannot duplicate the draft. */
  @IsUUID()
  creationKey!: string;

  @IsUUID()
  saveId!: string;
}

export class SaveDraftDto extends ArticleDraftDto {
  @IsInt()
  @Min(0)
  lockVersion!: number;

  /** Client ID for this save, echoed back so an uncertain result can be reconciled. */
  @IsUUID()
  saveId!: string;
}

export class LockVersionDto {
  @IsInt()
  @Min(0)
  lockVersion!: number;
}

/** `all` is every article that is not archived. */
export const ARTICLE_LIST_STATUSES = [
  'all',
  'draft',
  'in_review',
  'changes_requested',
  'approved',
  'rejected',
  'published',
  'unpublished',
  'archived',
] as const;
export type ArticleListStatus = (typeof ARTICLE_LIST_STATUSES)[number];
export const ARTICLE_LIST_SORTS = ['updated', 'created', 'title'] as const;

export class ArticleListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @IsIn(ARTICLE_LIST_STATUSES)
  status?: ArticleListStatus;

  @IsOptional()
  @IsIn(ARTICLE_LIST_SORTS)
  sort?: (typeof ARTICLE_LIST_SORTS)[number];

  @IsOptional()
  @Matches(/^[1-9]\d{0,4}$/)
  page?: string;

  @IsOptional()
  @Matches(/^[1-9]\d?$/)
  pageSize?: string;
}

export class TagSearchQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  q?: string;
}
