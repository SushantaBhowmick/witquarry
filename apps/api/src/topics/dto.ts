import {
  ArrayMaxSize,
  IsArray,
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
import {
  MAX_SELECTED_TOPICS,
  TOPIC_ICONS,
  TOPIC_SLUG_PATTERN,
  type TopicIcon,
} from './catalog.js';

export class TopicSelectionDto {
  @IsArray()
  @ArrayMaxSize(MAX_SELECTED_TOPICS)
  @IsUUID('all', { each: true })
  topicIds!: string[];
}

export class UpdateTopicDto {
  @IsOptional()
  @IsString()
  @IsCleanText(80, 2)
  name?: string;

  @IsOptional()
  @IsString()
  @IsCleanText(280, 0)
  description?: string;

  @IsOptional()
  @IsIn(TOPIC_ICONS)
  icon?: TopicIcon;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  showInOnboarding?: boolean;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  displayOrder?: number;
}

export class CreateTopicDto {
  @IsString()
  @MaxLength(64)
  @Matches(TOPIC_SLUG_PATTERN)
  slug!: string;

  @IsString()
  @IsCleanText(80, 2)
  name!: string;

  @IsOptional()
  @IsString()
  @IsCleanText(280, 0)
  description?: string;

  @IsIn(TOPIC_ICONS)
  icon!: TopicIcon;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  showInOnboarding?: boolean;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  displayOrder?: number;
}
