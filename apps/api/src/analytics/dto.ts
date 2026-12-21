import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { DateGroupBy, DateRangePreset } from './analytics-utils.js';

export class IngestAnalyticsEventDto {
  @IsUUID()
  eventId!: string;

  @IsIn(['PAGE_VIEW', 'ARTICLE_VIEW', 'QUALIFIED_READ'])
  eventType!: 'PAGE_VIEW' | 'ARTICLE_VIEW' | 'QUALIFIED_READ';

  @IsString()
  @MaxLength(200)
  routePath!: string;

  @IsOptional()
  @IsUUID()
  articleId?: string;

  @IsOptional()
  @IsUUID()
  publishedRevisionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  referrer?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  utmSource?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  utmMedium?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  utmCampaign?: string;

  @IsOptional()
  @IsBoolean()
  consentGranted?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(86_400)
  activeSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercent?: number;
}

export class UpdateAnalyticsPreferenceDto {
  @IsBoolean()
  analyticsEnabled!: boolean;
}

export class UpdateAnalyticsConsentDto {
  @IsBoolean()
  granted!: boolean;
}

export class IngestSearchDemandDto {
  @IsUUID()
  eventId!: string;

  @IsString()
  @MaxLength(800)
  receipt!: string;

  @IsOptional()
  @IsBoolean()
  consentGranted?: boolean;
}

export class AnalyticsRangeQueryDto {
  @IsOptional()
  @IsIn(['today', '7d', '30d', 'month', 'quarter', 'year', 'custom'])
  preset?: DateRangePreset;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  from?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  to?: string;

  @IsOptional()
  @IsIn(['day', 'week', 'month'])
  groupBy?: DateGroupBy;
}

export class AnalyticsPagingQueryDto extends AnalyticsRangeQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;
}
