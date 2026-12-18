import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ROLE_KEYS } from './catalog.js';
import { IsFullName } from './full-name.js';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_PATTERN,
  PASSWORD_PATTERN_MESSAGE,
} from './password-policy.js';

export class RegisterDto {
  @IsString()
  @IsFullName()
  fullName!: string;

  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(PASSWORD_MAX_LENGTH)
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_PATTERN_MESSAGE })
  password!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z]{2}(-[A-Z]{2})?$/)
  locale?: string;
}

export class UpdateProfileDto {
  @IsString()
  @IsFullName()
  fullName!: string;
}

export class LoginDto {
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class EmailDto {
  @IsEmail()
  @MaxLength(320)
  email!: string;
}

export class TokenDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  token!: string;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  token!: string;

  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(PASSWORD_MAX_LENGTH)
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_PATTERN_MESSAGE })
  password!: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(PASSWORD_MAX_LENGTH)
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_PATTERN_MESSAGE })
  password!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/)
  code?: string;
}

export class ReauthenticateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/)
  code?: string;
}

export class MfaConfirmDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  challengeId!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;
}

export class MfaVerifyDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  challengeId?: string;

  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;
}

export class MfaRecoverDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  challengeId?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(80)
  recoveryCode!: string;
}

export class RoleChangeDto {
  @IsUUID()
  userId!: string;

  @IsIn(ROLE_KEYS)
  role!: string;
}

export class SuspensionDto {
  @IsBoolean()
  suspended!: boolean;
}

export class SessionParamsDto {
  @IsUUID()
  id!: string;
}
