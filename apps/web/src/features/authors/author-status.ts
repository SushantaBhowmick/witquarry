import type { AuthorStatus } from '@/lib/api/types';

export const AUTHOR_STATUS_TONE = {
  DRAFT_ONLY: 'primary',
  ACTIVE: 'success',
  SUSPENDED: 'error',
  INACTIVE: 'neutral',
} as const satisfies Record<AuthorStatus, string>;
