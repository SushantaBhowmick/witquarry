import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsCleanText } from '../common/text.js';
import { SLUG_MAX, SLUG_PATTERN } from './slug.js';

export const CATEGORY_NAME_MAX = 80;
export const CATEGORY_DESCRIPTION_MAX = 500;
export const TAG_NAME_MAX = 60;

export class TaxonomyListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';

  @IsOptional()
  @Matches(/^[1-9]\d{0,4}$/)
  page?: string;

  @IsOptional()
  @Matches(/^[1-9]\d?$/)
  pageSize?: string;
}

export class CreateCategoryDto {
  @IsString()
  @IsCleanText(CATEGORY_NAME_MAX, 2)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(SLUG_MAX)
  @Matches(SLUG_PATTERN)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(CATEGORY_DESCRIPTION_MAX + 20)
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  displayOrder?: number;

  @IsOptional()
  @IsUUID()
  imageAssetId?: string;
}

/** The slug is fixed after creation so future category URLs stay stable. */
export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @IsCleanText(CATEGORY_NAME_MAX, 2)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(CATEGORY_DESCRIPTION_MAX + 20)
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  displayOrder?: number;

  /** null removes the image. */
  @IsOptional()
  @IsUUID()
  imageAssetId?: string | null;
}

export class CreateTagDto {
  @IsString()
  @IsCleanText(TAG_NAME_MAX, 2)
  name!: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateTagDto {
  @IsOptional()
  @IsString()
  @IsCleanText(TAG_NAME_MAX, 2)
  name?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
