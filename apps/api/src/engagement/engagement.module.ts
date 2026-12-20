import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PublicModule } from '../public/public.module.js';
import { EngagementController } from './engagement.controller.js';
import { EngagementService } from './engagement.service.js';

/** Reactions, bookmarks and author follows for signed-in readers. */
@Module({
  imports: [AuthModule, PublicModule],
  controllers: [EngagementController],
  providers: [EngagementService],
})
export class EngagementModule {}
