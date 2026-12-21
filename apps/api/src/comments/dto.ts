import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { PublicPageQueryDto } from '../public/dto.js';

export const COMMENT_MAX_LENGTH = 2000;
export const COMMENT_DISPLAY_NAME_MIN = 2;
export const COMMENT_DISPLAY_NAME_MAX = 80;
export const REPORT_DESCRIPTION_MAX = 500;
export const MODERATION_REASON_MIN = 3;
export const MODERATION_REASON_MAX = 500;

export const COMMENT_REPORT_REASONS = [
  'SPAM',
  'HARASSMENT',
  'HATE',
  'INAPPROPRIATE',
  'PRIVACY',
  'OTHER',
] as const;

export type CommentReportReasonValue = (typeof COMMENT_REPORT_REASONS)[number];

export const COMMENT_REPORT_STATUSES = ['OPEN', 'RESOLVED', 'DISMISSED', 'ALL'] as const;
export type CommentReportStatusFilter = (typeof COMMENT_REPORT_STATUSES)[number];

export class CreateCommentDto {
  @IsString()
  @MaxLength(COMMENT_MAX_LENGTH)
  body!: string;

  @IsOptional()
  @IsUUID()
  parentId?: string;

  @IsOptional()
  @IsString()
  @MinLength(COMMENT_DISPLAY_NAME_MIN)
  @MaxLength(COMMENT_DISPLAY_NAME_MAX)
  displayName?: string;
}

export class UpdateCommentDto {
  @IsString()
  @MaxLength(COMMENT_MAX_LENGTH)
  body!: string;
}

export class ReportCommentDto {
  @IsIn(COMMENT_REPORT_REASONS)
  reason!: CommentReportReasonValue;

  @IsOptional()
  @IsString()
  @MaxLength(REPORT_DESCRIPTION_MAX)
  description?: string;
}

export class ModerateCommentDto {
  @IsString()
  @MinLength(MODERATION_REASON_MIN)
  @MaxLength(MODERATION_REASON_MAX)
  reason!: string;
}

export class ResolveReportDto {
  @IsString()
  @MinLength(MODERATION_REASON_MIN)
  @MaxLength(MODERATION_REASON_MAX)
  note!: string;
}

export class ToggleArticleCommentsDto {
  @IsBoolean()
  enabled!: boolean;

  @IsString()
  @MinLength(MODERATION_REASON_MIN)
  @MaxLength(MODERATION_REASON_MAX)
  reason!: string;
}

export class AdminModerationQueryDto extends PublicPageQueryDto {
  @IsOptional()
  @IsIn(COMMENT_REPORT_STATUSES)
  status?: CommentReportStatusFilter;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
