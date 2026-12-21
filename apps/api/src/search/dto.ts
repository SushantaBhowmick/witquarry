import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { SEARCH_ALIAS_MAX_LENGTH } from '../public/search-aliases.js';

export class SearchAliasListQueryDto {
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

export class SearchAliasWriteDto {
  @IsOptional()
  @IsString()
  @MaxLength(SEARCH_ALIAS_MAX_LENGTH)
  alias?: string;

  @IsOptional()
  @IsString()
  @MaxLength(SEARCH_ALIAS_MAX_LENGTH)
  canonicalTerm?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class SearchAliasCreateDto {
  @IsString()
  @MaxLength(SEARCH_ALIAS_MAX_LENGTH)
  alias!: string;

  @IsString()
  @MaxLength(SEARCH_ALIAS_MAX_LENGTH)
  canonicalTerm!: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class SearchAliasStatusDto {
  @IsBoolean()
  isActive!: boolean;
}

export class SearchInsightsQueryDto {
  @IsOptional()
  @IsIn(['today', '7d', '30d', 'month', 'quarter', 'year', 'custom'])
  preset?: 'today' | '7d' | '30d' | 'month' | 'quarter' | 'year' | 'custom';

  @IsOptional()
  @IsString()
  @MaxLength(10)
  from?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
