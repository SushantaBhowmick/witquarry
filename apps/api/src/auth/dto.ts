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

export class RegisterDto {
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z]{2}(-[A-Z]{2})?$/)
  locale?: string;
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
  @MinLength(12)
  @MaxLength(128)
  password!: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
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
