import { IsIn, IsOptional, Matches } from 'class-validator';
import { PublicPageQueryDto } from '../public/dto.js';

export const REACTION_TYPES = ['LIKE', 'DISLIKE'] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

/** Enough for every card on one page; larger requests are rejected rather than truncated. */
export const VIEWER_STATE_MAX_IDS = 50;
const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const UUID_LIST = new RegExp(`^${UUID}(,${UUID}){0,${VIEWER_STATE_MAX_IDS - 1}}$`);

/** The desired state, so a retried request can never flip a like into its opposite. */
export class ReactionDto {
  @IsIn(REACTION_TYPES)
  type!: ReactionType;
}

export class ViewerStateQueryDto {
  @IsOptional()
  @Matches(UUID_LIST)
  articles?: string;

  @IsOptional()
  @Matches(UUID_LIST)
  authors?: string;
}

export class ReactionListQueryDto extends PublicPageQueryDto {
  @IsIn(REACTION_TYPES)
  type!: ReactionType;
}

export function idList(value: string | undefined): string[] {
  return value ? [...new Set(value.toLowerCase().split(','))] : [];
}
