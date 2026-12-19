import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppConfigModule } from '../config/app-config.module.js';
import { AuditService } from './audit.service.js';
import { AuthController } from './auth.controller.js';
import { CatalogService } from './catalog.service.js';
import { GoogleController } from './google.controller.js';
import { GoogleIdentityService } from './google-identity.service.js';
import { GoogleService } from './google.service.js';
import { AccessTokenGuard, CsrfGuard, PermissionGuard } from './guards.js';
import { IdentityService } from './identity.service.js';
import { LoginService } from './login.service.js';
import { MailerService } from './mailer.service.js';
import { MfaController } from './mfa.controller.js';
import { MfaService } from './mfa.service.js';
import { PasswordService } from './password.service.js';
import { RateLimitService } from './rate-limit.service.js';
import { RoleController } from './role.controller.js';
import { RoleService } from './role.service.js';
import { SessionService } from './session.service.js';

@Module({
  imports: [AppConfigModule],
  controllers: [AuthController, MfaController, GoogleController, RoleController],
  providers: [
    CatalogService,
    RateLimitService,
    AuditService,
    MailerService,
    PasswordService,
    SessionService,
    MfaService,
    IdentityService,
    LoginService,
    GoogleIdentityService,
    GoogleService,
    RoleService,
    { provide: APP_GUARD, useClass: AccessTokenGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
  ],
  exports: [AuditService, CatalogService, MailerService, RateLimitService],
})
export class AuthModule {}
