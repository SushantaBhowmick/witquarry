import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { CurrentUser, type AuthState } from '../auth/auth-state.js';
import { TopicSelectionDto } from '../topics/dto.js';
import { ReaderPreferenceService } from './reader-preference.service.js';

class PersonalizationDto {
  @IsOptional()
  @IsBoolean()
  personalizationEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  readingHistoryEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  historyPersonalizationEnabled?: boolean;
}

@ApiTags('Reader preferences')
@Controller('me/preferences')
export class ReaderPreferenceController {
  constructor(private readonly preferences: ReaderPreferenceService) {}

  @Get()
  @ApiOperation({ summary: 'Read the current user reading preferences' })
  get(@CurrentUser() user: AuthState) {
    return this.preferences.get(user.userId, user.locale);
  }

  @Post('onboarding')
  @HttpCode(200)
  @ApiOperation({ summary: 'Complete or skip reader onboarding' })
  onboard(@CurrentUser() user: AuthState, @Body() body: TopicSelectionDto) {
    return this.preferences.completeOnboarding(user.userId, user.locale, body.topicIds);
  }

  @Put('interests')
  @ApiOperation({ summary: 'Replace reading interests' })
  setInterests(@CurrentUser() user: AuthState, @Body() body: TopicSelectionDto) {
    return this.preferences.setInterests(user.userId, user.locale, body.topicIds);
  }

  @Delete('interests')
  @ApiOperation({ summary: 'Reset reading interests to the defaults' })
  reset(@CurrentUser() user: AuthState) {
    return this.preferences.resetInterests(user.userId, user.locale);
  }

  @Patch()
  @ApiOperation({ summary: 'Update personalization and reading-history privacy preferences' })
  update(@CurrentUser() user: AuthState, @Body() body: PersonalizationDto) {
    return this.preferences.updatePreferences(user.userId, user.locale, body);
  }
}
