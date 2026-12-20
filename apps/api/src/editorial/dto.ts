import { Equals, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { SUBMISSION_STATUSES, type SubmissionStatus } from './editorial-state.js';

export const EDITORIAL_LIMITS = {
  feedback: 2000,
  feedbackMin: 10,
  internalNote: 2000,
  selfApprovalReason: 500,
  selfApprovalReasonMin: 20,
  unpublishReason: 500,
  unpublishReasonMin: 10,
} as const;

const SLACK = 40;

// Control characters plus bidi overrides/isolates; line breaks are removed before testing.
const FORBIDDEN = /[\p{Cc}\u2028\u2029\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;

/** Multi-line reviewer text: trims, keeps paragraphs, or returns null when unusable. */
export function cleanNote(value: unknown, max: number, min = 0): string | null {
  if (value === undefined || value === null) {
    return min === 0 ? '' : null;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const text = value
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[^\S\n]+/gu, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (FORBIDDEN.test(text.replaceAll('\n', ''))) {
    return null;
  }
  const length = Array.from(text).length;
  return length < min || length > max ? null : text;
}

export class WithdrawSubmissionDto {
  @IsUUID()
  submissionId!: string;
}

export class ReviewDecisionDto {
  /** The exact version the reviewer read; a mismatch means the page is stale. */
  @IsUUID()
  revisionId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(EDITORIAL_LIMITS.feedback + SLACK)
  feedback?: string;

  @IsOptional()
  @IsString()
  @MaxLength(EDITORIAL_LIMITS.internalNote + SLACK)
  internalNote?: string;
}

export class ApproveSubmissionDto extends ReviewDecisionDto {
  /** Required, together with a reason, when the owner approves their own article. */
  @IsOptional()
  @IsBoolean()
  selfApproval?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(EDITORIAL_LIMITS.selfApprovalReason + SLACK)
  selfApprovalReason?: string;
}

export class PublishSubmissionDto {
  @IsUUID()
  revisionId!: string;
}

export class UnpublishArticleDto {
  /** The live version the editor saw; a mismatch means it changed meanwhile. */
  @IsUUID()
  revisionId!: string;

  @IsString()
  @MaxLength(EDITORIAL_LIMITS.unpublishReason + SLACK)
  reason!: string;

  @Equals(true)
  confirm!: true;
}

export const QUEUE_STATUSES = ['active', 'all', ...SUBMISSION_STATUSES] as const;
export type QueueStatus = 'active' | 'all' | SubmissionStatus;
export const QUEUE_SORTS = ['oldest', 'newest'] as const;

export class EditorialQueueQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @IsIn(QUEUE_STATUSES)
  status?: QueueStatus;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsUUID()
  authorId?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;

  @IsOptional()
  @IsIn(QUEUE_SORTS)
  sort?: (typeof QUEUE_SORTS)[number];

  @IsOptional()
  @Matches(/^[1-9]\d{0,4}$/)
  page?: string;

  @IsOptional()
  @Matches(/^[1-9]\d?$/)
  pageSize?: string;
}
