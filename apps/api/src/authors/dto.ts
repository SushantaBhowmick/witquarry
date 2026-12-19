import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { IsCleanText } from '../common/text.js';
import { MAX_SELECTED_TOPICS } from '../topics/catalog.js';
import { AUTHOR_STATUSES } from './author-access.js';
import { REASON_MAX } from './author-admin.service.js';
import { BIO_MAX, DISPLAY_NAME_MAX } from './author.service.js';
import { USERNAME_MAX_LENGTH } from './username.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class AuthorOnboardingDto {
  @IsString()
  @IsCleanText(DISPLAY_NAME_MAX, 2)
  displayName!: string;

  @IsString()
  @MaxLength(USERNAME_MAX_LENGTH + 1)
  username!: string;

  @IsString()
  @Matches(ISO_DATE)
  dateOfBirth!: string;

  @IsOptional()
  @IsString()
  @MaxLength(BIO_MAX + 20)
  bio?: string;

  @IsArray()
  @ArrayMaxSize(MAX_SELECTED_TOPICS)
  @IsUUID('all', { each: true })
  topicIds!: string[];

  @IsString()
  @MaxLength(32)
  termsVersion!: string;

  @IsBoolean()
  acceptTerms!: boolean;

  @IsOptional()
  @IsUUID()
  avatarAssetId?: string;

  @IsOptional()
  @IsBoolean()
  useAccountPhoto?: boolean;
}

/** Exactly one of an uploaded author photo or the user's own account photo. */
export class AuthorAvatarDto {
  @IsOptional()
  @IsUUID()
  assetId?: string;

  @IsOptional()
  @IsBoolean()
  useAccountPhoto?: boolean;
}

export class UpdateAuthorDto {
  @IsOptional()
  @IsString()
  @IsCleanText(DISPLAY_NAME_MAX, 2)
  displayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(BIO_MAX + 20)
  bio?: string;
}

export class AuthorSuspensionDto {
  @IsBoolean()
  suspended!: boolean;

  @IsString()
  @IsCleanText(REASON_MAX, 3)
  reason!: string;
}

export class AuthorListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @IsIn(AUTHOR_STATUSES)
  status?: (typeof AUTHOR_STATUSES)[number];

  @IsOptional()
  @Matches(ISO_DATE)
  joinedFrom?: string;

  @IsOptional()
  @Matches(ISO_DATE)
  joinedTo?: string;

  @IsOptional()
  @Matches(/^[1-9]\d{0,4}$/)
  page?: string;

  @IsOptional()
  @Matches(/^[1-9]\d?$/)
  pageSize?: string;
}
