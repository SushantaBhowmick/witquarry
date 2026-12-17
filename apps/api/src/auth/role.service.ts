import { Injectable } from '@nestjs/common';
import type { Prisma } from '@witquarry/database';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from './audit.service.js';
import type { AuthState } from './auth-state.js';
import {
  assertUnscoped,
  isRoleKey,
  permissionsCover,
} from './catalog.js';
import { authError } from './http.js';

@Injectable()
export class RoleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async grant(
    actor: AuthState,
    userId: string,
    roleKey: string,
    requestId?: string | null,
  ): Promise<{ status: 'granted' }> {
    assertUnscoped();
    await this.change(actor, userId, roleKey, requestId, 'grant');
    return { status: 'granted' };
  }

  async revoke(
    actor: AuthState,
    userId: string,
    roleKey: string,
    requestId?: string | null,
  ): Promise<{ status: 'revoked' }> {
    assertUnscoped();
    await this.change(actor, userId, roleKey, requestId, 'revoke');
    return { status: 'revoked' };
  }

  async setSuspension(
    actor: AuthState,
    userId: string,
    suspended: boolean,
    requestId?: string | null,
  ): Promise<{ status: 'updated' }> {
    if (actor.userId === userId) {
      throw authError(403, 'SELF_ROLE_CHANGE', 'You cannot change your own account');
    }

    await this.prisma.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(18420011::bigint)`;
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) {
        throw authError(404, 'NOT_FOUND', 'The requested resource was not found');
      }

      if (suspended && (await this.isLastOwner(tx, userId))) {
        throw authError(409, 'LAST_OWNER', 'The last owner cannot be removed');
      }

      const next = suspended ? 'SUSPENDED' : 'ACTIVE';
      if (suspended && user.status !== 'ACTIVE') {
        throw authError(409, 'CONFLICT', 'Only an active account can be suspended');
      }
      if (!suspended && user.status !== 'SUSPENDED') {
        throw authError(409, 'CONFLICT', 'Only a suspended account can be restored');
      }

      await tx.user.update({ where: { id: userId }, data: { status: next } });
      if (suspended) {
        const now = new Date();
        await tx.session.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.refreshToken.updateMany({
          where: { session: { userId }, revokedAt: null },
          data: { revokedAt: now },
        });
      }
      await this.audit.record(
        {
          action: suspended ? 'auth.user.suspended' : 'auth.user.restored',
          targetType: 'user',
          actorId: actor.userId,
          targetId: userId,
          requestId,
        },
        tx,
      );
    });

    return { status: 'updated' };
  }

  private async change(
    actor: AuthState,
    userId: string,
    roleKey: string,
    requestId: string | null | undefined,
    action: 'grant' | 'revoke',
  ): Promise<void> {
    if (!isRoleKey(roleKey)) {
      throw authError(400, 'VALIDATION_ERROR', 'Request validation failed');
    }

    await this.prisma.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(18420011::bigint)`;
      const role = await tx.role.findUnique({
        where: { key: roleKey },
        include: { permissions: { include: { permission: true } } },
      });
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!role || !user) {
        throw authError(404, 'NOT_FOUND', 'The requested resource was not found');
      }

      const keys = role.permissions.map((link) => link.permission.key);
      if (!permissionsCover(actor.permissions, keys)) {
        throw authError(403, 'FORBIDDEN', 'You cannot grant a role beyond your own access');
      }

      if (roleKey === 'OWNER' && action === 'revoke') {
        const targetIsOwner = await tx.userRole.findFirst({
          where: { userId, roleId: role.id, revokedAt: null },
        });
        if (targetIsOwner && (await this.ownerCount(tx)) <= 1) {
          throw authError(409, 'LAST_OWNER', 'The last owner cannot be removed');
        }
      }
      if (actor.userId === userId) {
        throw authError(403, 'SELF_ROLE_CHANGE', 'You cannot change your own roles');
      }

      const existing = await tx.userRole.findFirst({
        where: {
          userId,
          roleId: role.id,
          revokedAt: null,
          scopeType: null,
          scopeId: null,
        },
      });

      if (action === 'grant') {
        if (!existing) {
          await tx.userRole.create({
            data: { userId, roleId: role.id, grantorId: actor.userId },
          });
        }
      } else if (!existing) {
        throw authError(404, 'NOT_FOUND', 'The requested resource was not found');
      } else {
        await tx.userRole.update({
          where: { id: existing.id },
          data: { revokedAt: new Date() },
        });
      }

      await this.audit.record(
        {
          action: action === 'grant' ? 'auth.role.granted' : 'auth.role.revoked',
          targetType: 'user',
          actorId: actor.userId,
          targetId: userId,
          requestId,
          metadata: { role: roleKey },
        },
        tx,
      );
    });
  }

  private async isLastOwner(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<boolean> {
    const grant = await tx.userRole.findFirst({
      where: { userId, revokedAt: null, role: { key: 'OWNER' } },
    });
    if (!grant) {
      return false;
    }

    return (await this.ownerCount(tx)) <= 1;
  }

  private ownerCount(tx: Prisma.TransactionClient): Promise<number> {
    return tx.userRole.count({
      where: {
        revokedAt: null,
        role: { key: 'OWNER' },
        user: { status: 'ACTIVE' },
      },
    });
  }
}
