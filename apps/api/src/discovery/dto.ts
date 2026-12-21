import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class SaveReadingProgressDto {
  @IsUUID()
  publishedRevisionId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercent!: number;

  /** Client timestamp when the reading session began; used to prevent stale writes after Clear History. */
  @IsOptional()
  @IsISO8601()
  sessionStartedAt?: string;
}

export class ContinueReadingQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  limit?: number;
}
