import { Injectable } from '@nestjs/common';
import type { Prisma } from '@witquarry/database';
import { requestContext } from '../common/request-context.js';
import { PrismaService } from '../database/prisma.service.js';
import type { DbClient } from './catalog.js';

export type AuditInput = {
  action: string;
  targetType: string;
  actorId?: string | null;
  targetId?: string | null;
  requestId?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
};

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  record(input: AuditInput, db: DbClient = this.prisma.client): Promise<void> {
    return this.write(db, input);
  }

  private async write(db: DbClient, input: AuditInput): Promise<void> {
    await db.auditEvent.create({
      data: {
        action: input.action,
        targetType: input.targetType,
        actorId: input.actorId ?? null,
        targetId: input.targetId ?? null,
        requestId:
          input.requestId ?? requestContext.getStore()?.requestId ?? null,
        metadata: input.metadata as Prisma.InputJsonValue | undefined,
      },
    });
  }
}
