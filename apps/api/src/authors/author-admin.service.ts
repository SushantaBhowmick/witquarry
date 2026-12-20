import { Injectable } from '@nestjs/common';
import type { Prisma } from '@witquarry/database';
import { cleanText } from '../common/text.js';
import { ResponseEnvelope } from '../common/response.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../auth/audit.service.js';
import type { AuthState } from '../auth/auth-state.js';
import { CatalogService } from '../auth/catalog.service.js';
import { authError } from '../auth/http.js';
import { MailerService } from '../auth/mailer.service.js';
import { mediaUrl } from '../media/media-url.js';
import { resolveContentLocale } from '../topics/catalog.js';
import {
  AUTHOR_WITH_INTERESTS,
  grantAuthorRole,
  lockAuthor,
  revokeAuthorRole,
  toAuthorView,
  type AuthorStatus,
  type AuthorView,
} from './author-access.js';

export const REASON_MAX = 500;
const MAX_PAGE_SIZE = 50;
const HISTORY_LIMIT = 50;

export type AuthorListQuery = {
  q?: string;
  status?: AuthorStatus;
  joinedFrom?: string;
  joinedTo?: string;
  page?: string;
  pageSize?: string;
};

export type AdminAuthorRow = {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  status: AuthorStatus;
  onboardedAt: Date;
  topicCount: number;
};

/** Admin view: account email is included for support, date of birth never is. */
export type AdminAuthorDetail = {
  author: AuthorView;
  account: { id: string; email: string; fullName: string | null; status: string; roles: string[] };
  history: Array<{
    id: string;
    action: string;
    createdAt: Date;
    actorName: string | null;
    bySelf: boolean;
    reason: string | null;
  }>;
};

@Injectable()
export class AuthorAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly catalog: CatalogService,
    private readonly mailer: MailerService,
  ) {}

  async list(query: AuthorListQuery): Promise<ResponseEnvelope<AdminAuthorRow[]>> {
    const page = Math.max(1, Number(query.page ?? 1));
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(query.pageSize ?? 20)));
    const search = query.q?.trim().replace(/^@/, '');
    const onboardedAt: Prisma.DateTimeFilter = {};
    if (query.joinedFrom) {
      onboardedAt.gte = new Date(`${query.joinedFrom}T00:00:00.000Z`);
    }
    if (query.joinedTo) {
      onboardedAt.lt = new Date(new Date(`${query.joinedTo}T00:00:00.000Z`).getTime() + 86_400_000);
    }
    const where: Prisma.AuthorProfileWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.joinedFrom || query.joinedTo ? { onboardedAt } : {}),
      ...(search
        ? {
            OR: [
              { displayName: { contains: search, mode: 'insensitive' } },
              { username: { contains: search.toLowerCase() } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.client.authorProfile.count({ where }),
      this.prisma.client.authorProfile.findMany({
        where,
        orderBy: [{ onboardedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          displayName: true,
          username: true,
          status: true,
          onboardedAt: true,
          avatarAssetId: true,
          _count: { select: { interests: true } },
        },
      }),
    ]);
    return new ResponseEnvelope(
      rows.map(({ _count, avatarAssetId, ...row }) => ({
        ...row,
        avatarUrl: mediaUrl(avatarAssetId),
        topicCount: _count.interests,
      })),
      { page, pageSize, total },
    );
  }

  async detail(id: string, locale: string): Promise<AdminAuthorDetail> {
    const author = await this.prisma.client.authorProfile.findUnique({
      where: { id },
      include: {
        ...AUTHOR_WITH_INTERESTS,
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            status: true,
            roleGrants: {
              where: { revokedAt: null, scopeType: null, scopeId: null },
              select: { role: { select: { key: true } } },
            },
          },
        },
      },
    });
    if (!author) {
      throw authError(404, 'NOT_FOUND', 'The requested resource was not found');
    }

    const events = await this.prisma.client.auditEvent.findMany({
      where: { targetType: 'author', targetId: id },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT,
      select: {
        id: true,
        action: true,
        createdAt: true,
        metadata: true,
        actorId: true,
        actor: { select: { fullName: true } },
      },
    });

    const { user } = author;
    return {
      author: toAuthorView(author, resolveContentLocale(locale)),
      account: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        status: user.status,
        roles: user.roleGrants.map((grant) => grant.role.key).sort(),
      },
      history: events.map((event) => ({
        id: event.id,
        action: event.action,
        createdAt: event.createdAt,
        actorName: event.actor?.fullName ?? null,
        bySelf: event.actorId === user.id,
        reason: readReason(event.metadata),
      })),
    };
  }

  async setSuspension(
    actor: AuthState,
    id: string,
    input: { suspended: boolean; reason: string },
    requestId?: string | null,
  ): Promise<{ status: AuthorStatus }> {
    const reason = cleanText(input.reason, REASON_MAX, 3);
    if (!reason) {
      throw authError(400, 'VALIDATION_ERROR', 'Request validation failed');
    }
    await this.catalog.ensureReady();

    const outcome = await this.prisma.client.$transaction(async (tx) => {
      const target = await tx.authorProfile.findUnique({ where: { id }, select: { userId: true } });
      if (!target) {
        throw authError(404, 'NOT_FOUND', 'The requested resource was not found');
      }
      if (target.userId === actor.userId) {
        throw authError(403, 'SELF_ROLE_CHANGE', 'You cannot change your own author status');
      }
      await lockAuthor(tx, target.userId);
      const author = await tx.authorProfile.findUniqueOrThrow({
        where: { id },
        include: { user: { select: { email: true, fullName: true, locale: true } } },
      });

      if (input.suspended === (author.status === 'SUSPENDED')) {
        throw authError(
          409,
          'CONFLICT',
          input.suspended ? 'This author is already suspended' : 'This author is not suspended',
        );
      }

      // A restored author whose articles are still published stays publicly active.
      const live = input.suspended
        ? 0
        : await tx.articleLocale.count({ where: { publishedRevisionId: { not: null }, article: { authorId: id } } });
      const next: AuthorStatus = input.suspended ? 'SUSPENDED' : live > 0 ? 'ACTIVE' : 'DRAFT_ONLY';
      await tx.authorProfile.update({ where: { id }, data: { status: next } });
      if (input.suspended) {
        await revokeAuthorRole(tx, author.userId);
      } else {
        await grantAuthorRole(tx, author.userId, actor.userId);
      }
      await this.audit.record(
        {
          action: input.suspended ? 'author.suspended' : 'author.restored',
          targetType: 'author',
          actorId: actor.userId,
          targetId: id,
          requestId,
          metadata: { reason, previousStatus: author.status },
        },
        tx,
      );
      return { next, recipient: author.user };
    });

    await this.mailer.send(
      outcome.recipient,
      input.suspended
        ? { kind: 'author-suspended' }
        : {
            kind: 'author-restored',
            link: this.mailer.url(outcome.recipient.locale, '/creator'),
          },
    );
    return { status: outcome.next };
  }
}

function readReason(metadata: Prisma.JsonValue): string | null {
  if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    const reason = metadata.reason;
    return typeof reason === 'string' ? reason : null;
  }
  return null;
}
